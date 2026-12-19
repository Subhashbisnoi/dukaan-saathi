"""Voice-assisted loan application: the part rural merchants get stuck on.

Saathi fills the lender's form from what Paytm already knows, from DigiLocker / Account Aggregator pulls and from
a few taps. Identity numbers and OTPs are never spoken: KYC is a DigiLocker consent or a photo of the card, OTPs are
auto-read from SMS into a box, consents are taps. The voice is a guide: what to tap next and what a screen means. Providers (UIDAI/DigiLocker, Udyam, AA, bureau, liveness, lender underwriting) are SIMULATED
with realistic responses; the flow, the masking and the consent records are real.

PII: with DigiLocker the raw Aadhaar never reaches us (masked XML). With a card photo the number is read on the
server, masked in the same function and the image is discarded (only its hash is kept). The database stores masked
values and keyed hashes only.
"""
from __future__ import annotations

import hashlib
import json
import re
import secrets
import uuid
from datetime import timedelta
from typing import Optional

from .. import db
from ..money import inr
from . import ledger, pii
from .service import DomainError, active_loan, as_of, history, offer_row

STEPS = ["KYC", "BUSINESS", "INCOME", "PHOTO", "REVIEW"]
STEP_LABEL = {"KYC": "Pehchaan (KYC)", "BUSINESS": "Dukaan ki jaankari", "INCOME": "Kamai ka saboot",
              "PHOTO": "Dukaan ki photo", "REVIEW": "Jaanch kar bhejein"}

# Synthetic owners of the demo shops. Aadhaar numbers use UIDAI's 9999 test prefix + a valid check digit.
OWNERS = {
    "ramesh-kirana": ("Ramesh Kumar", "1981", "M", "Shastri Nagar, Meerut, UP", "ABCPK4821R"),
    "sunita-medical": ("Sunita Verma", "1986", "F", "Aliganj, Lucknow, UP", "BQWPV7710S"),
    "raju-chai": ("Raju Yadav", "1990", "M", "Civil Lines, Prayagraj, UP", "CTRPY2290J"),
    "vinod-garments": ("Vinod Gupta", "1978", "M", "Naveen Market, Kanpur, UP", "AFHPG6612K"),
    "asha-stores": ("Asha Devi", "1984", "F", "Malviya Nagar, Jaipur, RJ", "DKLPD3398M"),
}
CATEGORY_HI = {"kirana": "Kirana (rashan)", "pharmacy": "Dawai ki dukaan", "tea_stall": "Chai ki dukaan",
               "apparel": "Kapde ki dukaan", "general_store": "General store"}


def demo_aadhaar(slug: str) -> str:
    base = "99990000" + f"{sum(map(ord, slug)) % 1000:03d}"
    return base + pii.verhoeff_digit(base)


def _owner(m: dict) -> tuple:
    return OWNERS.get(m["slug"], (m["display_name"].split()[0] + " Kumar", "1985", "M", m["city"], "ABCPX1234Z"))


# ---- the form: every field the lender wants, and who filled it -----------------------------------------
# source: paytm (already on the Paytm profile) · digilocker · udyam · aa (Account Aggregator / Paytm settlements)
#         · ocr (read off a card photo) · tap / voice (merchant chose or said it) · camera
def _form(m: dict, app: dict) -> list[dict]:
    s, o = app["steps"], _owner(m)
    k, b, inc, ph = (s.get(x, {}) for x in ("KYC", "BUSINESS", "INCOME", "PHOTO"))
    kd, bd, idata = k.get("data", {}), b.get("data", {}), inc.get("data", {})
    ks = kd.get("source", "digilocker")
    by = bd.get("by", {})

    def f(group, label, value, source):
        return {"group": group, "label": label, "value": value, "source": source if value else None}

    return [
        f("Aap", "Mobile", _mobile_masked(m), "paytm"),
        f("Aap", "Naam", kd.get("name"), ks),
        f("Aap", "Janm varsh", kd.get("yob"), ks),
        f("Aap", "Ling", kd.get("gender"), ks),
        f("Aap", "Pata", kd.get("address"), ks),
        f("Aap", "Aadhaar", kd.get("aadhaar_masked"), ks),
        f("Aap", "PAN", kd.get("pan_masked"), ks),
        f("Dukaan", "Dukaan ka naam", m["display_name"], "paytm"),
        f("Dukaan", "Shahar", m["city"], "paytm"),
        f("Dukaan", "Kaam", bd.get("shop_type") or CATEGORY_HI.get(m["category"]), by.get("shop_type", "paytm")),
        f("Dukaan", "Kitne saal se", f"{bd['years']}{'+' if by.get('years') == 'tap' else ''} saal" if bd.get("years") else None, by.get("years", "tap")),
        f("Dukaan", "Mahine ki bikri", inr(bd["monthly_sales_rs"] * 100) if bd.get("monthly_sales_rs") else None,
          by.get("monthly_sales_rs", "paytm")),
        f("Dukaan", "Udyam number", bd.get("udyam"), "udyam"),
        f("Kamai", "Paytm settlement (12 mahine)", idata.get("paytm_months") and f"{idata['paytm_months']} mahine", "aa"),
        f("Kamai", "Ausat mahina aamdani", idata.get("avg_monthly_rs") and inr(idata["avg_monthly_rs"] * 100), "aa"),
        f("Kamai", "Bank khata", idata.get("account_masked"), "aa"),
        f("Kamai", "Bounce / return", idata.get("bounces") is not None and f"{idata['bounces']}" or None, "aa"),
        f("Loan", "Rakam", inr(app["amount_paise"]), "paytm"),
        f("Loan", "Kaam ke liye", app.get("purpose") or "Dukaan ka maal", "voice" if app.get("purpose") else "paytm"),
        f("Loan", "Kisht", "Roz, Paytm settlement se", "paytm"),
        f("Photo", "Dukaan ki photo", ph.get("data", {}).get("shop") and "Li gayi, jagah match", "camera"),
        f("Photo", "Selfie (liveness)", ph.get("data", {}).get("selfie") and "Asli vyakti ✓", "camera"),
    ]


async def _lender(offer: dict) -> dict:
    r = await db.fetch_one("SELECT id, name, kind, tat_days, docs FROM lenders WHERE id=:i", i=offer["lender_id"])
    docs = r["docs"] if isinstance(r["docs"], list) else json.loads(r["docs"] or "[]")
    return {"id": r["id"], "name": r["name"], "kind": r["kind"], "tat_days": r["tat_days"], "docs": docs}


def out(m: dict, app: dict) -> dict:
    """What the phone may see: masked values only."""
    form = _form(m, app)
    filled = [x for x in form if x["value"]]
    return {
        "id": app["id"], "offer_id": app["offer_id"], "status": app["status"], "step": app["step"],
        "steps": [{"key": k, "label": STEP_LABEL[k], "status": app["steps"][k]["status"],
                   **({"note": app["steps"][k]["note"]} if app["steps"][k].get("note") else {})}
                  for k in app["order"]],
        "lender": app["lender"], "amount_paise": app["amount_paise"], "purpose": app.get("purpose"),
        "form": form,
        "touch": {"fields": len(form), "filled": len(filled),
                  "by_saathi": sum(1 for x in filled if x["source"] not in ("voice", "tap")),
                  "taps": app.get("taps", 0), "typed": 0, "spoken": app.get("spoken", 0)},
        "docs": app.get("docs", {}),
        "business": {k: v for k, v in app["steps"].get("BUSINESS", {}).get("data", {}).items() if k != "by"},
        "aa_consent": AA_CONSENT if app["step"] == "INCOME" else None,
        "pii": app.get("pii_public", []),
        "otp": app.get("otp_public"),
        "decision": app.get("decision"),
    }


async def _save(app: dict) -> None:
    await db.execute(
        "UPDATE applications SET status=:s, steps=CAST(:st AS jsonb), pii=CAST(:p AS jsonb), decision=CAST(:d AS jsonb), "
        "updated_at=now() WHERE id=:i", s=app["status"], st=ledger.canonical_json({"order": app["order"], "step": app["step"],
                                                                                    "steps": app["steps"], "taps": app.get("taps", 0),
                                                                                    "spoken": app.get("spoken", 0), "docs": app.get("docs", {}),
                                                                                    "purpose": app.get("purpose")}),
        p=ledger.canonical_json(app.get("pii_store", {})), d=ledger.canonical_json(app.get("decision")), i=app["id"])


async def start(m: dict, session_id: str, offer_id: str, purpose: Optional[str] = None) -> dict:
    o = await offer_row(offer_id)
    if o["merchant_id"] != m["id"]:
        raise DomainError("OFFER_NOT_FOUND", "Offer belongs to another merchant", 404)
    lender = await _lender(o)
    order = [s for s in STEPS[:-1] if s in lender["docs"]] + ["REVIEW"]
    app = {"id": str(uuid.uuid4()), "offer_id": offer_id, "status": "DRAFT", "order": order, "step": order[0],
           "steps": {k: {"status": "todo"} for k in order}, "lender": lender, "amount_paise": o["amount_paise"],
           "purpose": purpose, "taps": 1, "spoken": 0, "docs": {}, "pii_public": [], "pii_store": {}}
    app["steps"][order[0]]["status"] = "active"
    await db.execute("INSERT INTO applications (id, merchant_id, session_id, offer_id) VALUES (:i,:m,:s,:o)",
                     i=app["id"], m=m["id"], s=session_id, o=offer_id)
    await _save(app)
    return app


def _advance(app: dict) -> None:
    cur = app["step"]
    app["steps"][cur]["status"] = "done"
    i = app["order"].index(cur)
    if i + 1 < len(app["order"]):
        app["step"] = app["order"][i + 1]
        app["steps"][app["step"]]["status"] = "active"


# ---- one-time passwords: auto-read from SMS, typed into a box, never spoken ---------------------------
def _mobile_masked(m: dict) -> str:
    return "XXXXXX" + str(sum(map(ord, m["slug"])) * 37 % 10000).zfill(4)


def otp_start(m: dict, app: dict, purpose: str) -> dict:
    app["otp_code"] = f"{secrets.randbelow(10**6):06d}"
    app["otp_public"] = {"purpose": purpose, "to": _mobile_masked(m), "auto_read": True, "demo_otp": app["otp_code"]}
    return app["otp_public"]


def otp_check(app: dict, otp: str) -> Optional[str]:
    """Returns the purpose the OTP was for, or None."""
    pub = app.get("otp_public")
    if not pub or not app.get("otp_code") or re.sub(r"\D", "", otp or "") != app["otp_code"]:
        return None
    app.pop("otp_code", None)
    app["otp_public"] = None
    return pub["purpose"]


def tap(app: dict, n: int = 1) -> None:
    app["taps"] = app.get("taps", 0) + n


# ---- KYC, way 1: DigiLocker (we never see the Aadhaar number) ------------------------------------------
def digilocker_consent(m: dict, app: dict) -> dict:
    app["steps"]["KYC"]["note"] = "DigiLocker: OTP bheja"
    tap(app)
    return otp_start(m, app, "DIGILOCKER")


def kyc_from_digilocker(m: dict, app: dict) -> dict:
    name, yob, gender, address, pan = _owner(m)
    aad = demo_aadhaar(m["slug"])
    a_masked, p_masked = pii._mask("AADHAAR", aad), pii._mask("PAN", pan)
    app["steps"]["KYC"]["data"] = {"name": name, "yob": yob, "gender": {"M": "Purush", "F": "Mahila"}[gender],
                                   "address": address, "aadhaar_masked": a_masked, "pan_masked": p_masked,
                                   "method": "DigiLocker", "source": "digilocker"}
    app["pii_store"]["AADHAAR"] = {"masked": a_masked, "fp": pii.fingerprint(aad), "via": "DigiLocker (masked XML)"}
    app["pii_store"]["PAN"] = {"masked": p_masked, "fp": pii.fingerprint(pan), "via": "DigiLocker"}
    app["pii_public"] += [{"kind": "AADHAAR", "masked": a_masked, "where": "DigiLocker se masked aaya, number humne dekha hi nahi"},
                          {"kind": "PAN", "masked": p_masked, "where": "DigiLocker → lender"}]
    app["steps"]["KYC"]["note"] = "DigiLocker se verify"
    tap(app)
    _advance(app)
    return app["steps"]["KYC"]["data"]


# ---- KYC, way 2 + photos: a document photo, read on the server, image thrown away ---------------------
DOC_KINDS = {"AADHAAR": "KYC", "PAN": "KYC", "SHOP": "PHOTO", "SELFIE": "PHOTO"}
DOC_LABEL = {"AADHAAR": "Aadhaar card", "PAN": "PAN card", "SHOP": "Dukaan ki photo", "SELFIE": "Selfie"}
MAX_DOC_BYTES = 8_000_000


def _ocr(m: dict, kind: str) -> str:
    """Simulated OCR / document AI: the text a real model would read off this merchant's card."""
    name, yob, gender, address, pan = _owner(m)
    if kind == "AADHAAR":
        a = demo_aadhaar(m["slug"])
        return (f"Government of India\n{name}\nYear of Birth: {yob}\n{'Male' if gender == 'M' else 'Female'}\n"
                f"{a[:4]} {a[4:8]} {a[8:]}\n{address}")
    if kind == "PAN":
        return f"INCOME TAX DEPARTMENT\n{name.upper()}\n{yob}\nPermanent Account Number\n{pan}"
    return ""


def document(m: dict, app: dict, kind: str, content: bytes, mime: str) -> dict:
    if kind not in DOC_KINDS:
        raise DomainError("BAD_DOC", "Unknown document kind", 400)
    if not content or len(content) > MAX_DOC_BYTES or not (mime or "").startswith("image/"):
        raise DomainError("BAD_DOC", "Photo nahi mili", 400)
    step = DOC_KINDS[kind]
    if step not in app["steps"] or app["step"] != step:
        raise DomainError("WRONG_STEP", "Is samay ye kaagaz nahi chahiye", 409)
    sha = hashlib.sha256(content).hexdigest()
    res = {"kind": kind, "label": DOC_LABEL[kind], "bytes": len(content), "sha256": sha[:12],
           "image_stored": False, "quality": "ok"}
    docs = app.setdefault("docs", {})
    if step == "KYC":
        raw = _ocr(m, kind)
        masked_text, found = pii.mask_text(raw)          # mask at capture: the raw number never leaves this function
        res["ocr_masked"] = masked_text
        res["pii"] = pii.public(found)
        for f in found:
            app["pii_store"][f.kind] = {"masked": f.masked, "fp": pii.fingerprint(f.raw), "via": "card photo (OCR)"}
            app["pii_public"].append({"kind": f.kind, "masked": f.masked, "where": "photo se padha, turant mask, photo delete"})
        name, yob, gender, address, _ = _owner(m)
        d = app["steps"]["KYC"].setdefault("data", {"source": "ocr", "method": "Card photo"})
        d.update({"name": name, "yob": yob})
        if kind == "AADHAAR":
            d.update({"gender": {"M": "Purush", "F": "Mahila"}[gender], "address": address,
                      "aadhaar_masked": app["pii_store"]["AADHAAR"]["masked"]})
        else:
            d["pan_masked"] = app["pii_store"]["PAN"]["masked"]
    else:
        res["checks"] = ({"geo_match": True, "shop_board": True} if kind == "SHOP"
                         else {"liveness": 0.97, "face_match_kyc": 0.93})
    docs[kind] = {k: v for k, v in res.items() if k not in ("ocr_masked",)}
    tap(app)
    need = [k for k, s in DOC_KINDS.items() if s == step]
    missing = [k for k in need if k not in docs]
    if step == "KYC":
        app["steps"]["KYC"]["note"] = "Card se padha" if missing else "Card photo se verify (OCR + naam match)"
    else:
        if not missing:
            app["steps"]["PHOTO"]["data"] = {"shop": True, "selfie": True, "liveness": 0.97, "face_match": 0.93,
                                             "geo_match": True}
        app["steps"]["PHOTO"]["note"] = "Liveness 0.97 · chehra KYC se match" if not missing else "Ek aur photo"
    res["step_done"] = not missing
    res["missing"] = missing
    if not missing:
        _advance(app)
    return res


# ---- business details: pre-filled from Paytm, merchant just checks (tap, or says it) -------------------
_NUM_WORDS = {"ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6, "chhah": 6,
              "saat": 7, "aath": 8, "nau": 9, "das": 10, "barah": 12, "pandrah": 15, "bees": 20}


def _amount_rs(text: str) -> Optional[int]:
    t = text.lower().replace(",", "")
    mm = re.search(r"(\d+(?:\.\d+)?)\s*(lakh|lac|laakh)", t)
    if mm:
        return int(float(mm.group(1)) * 100000)
    mm = re.search(r"(\d+(?:\.\d+)?)\s*(hazaar|hazar|hajar|hajaar|thousand|k\b)", t)
    if mm:
        return int(float(mm.group(1)) * 1000)
    for w, n in _NUM_WORDS.items():
        if re.search(rf"\b{w}\s*(hazaar|hazar|hajar)", t):
            return n * 1000
        if re.search(rf"\b{w}\s*(lakh|lac)", t):
            return n * 100000
    mm = re.search(r"₹?\s*(\d{4,7})\b", t)
    return int(mm.group(1)) if mm else None


def business_rules(text: str) -> dict:
    t = text.lower()
    years = None
    mm = re.search(r"(\d{1,2})\s*(saal|sal|varsh|years?)", t)
    if mm:
        years = int(mm.group(1))
    else:
        for w, n in _NUM_WORDS.items():
            if re.search(rf"\b{w}\s*(saal|sal)", t):
                years = n
                break
    sales = None
    seg = re.search(r"(bikri|sale|kamai|aamdani|mahine)[^.]*", t)
    if seg:
        sales = _amount_rs(seg.group(0))
    shop = None
    for kw, label in (("kirana", "Kirana (rashan)"), ("rashan", "Kirana (rashan)"), ("chai", "Chai ki dukaan"),
                      ("dawa", "Dawai ki dukaan"), ("medical", "Dawai ki dukaan"), ("kapd", "Kapde ki dukaan"),
                      ("sabzi", "Sabzi ki dukaan"), ("general", "General store")):
        if kw in t:
            shop = label
            break
    return {"shop_type": shop, "years": years, "monthly_sales_rs": sales}


BUSINESS_SCHEMA = {"type": "object", "additionalProperties": False, "required": ["shop_type", "years", "monthly_sales_rs"],
                   "properties": {"shop_type": {"type": ["string", "null"]}, "years": {"type": ["integer", "null"]},
                                  "monthly_sales_rs": {"type": ["integer", "null"]}}}
BUSINESS_SYSTEM = ("Extract a small Indian shopkeeper's business details from what they said (Hindi/Hinglish). "
                   "shop_type: short Hinglish label like 'Kirana (rashan)' or null. years: years in business or null. "
                   "monthly_sales_rs: monthly sales in rupees (25 hazaar = 25000, 1 lakh = 100000) or null. "
                   "Never guess: null when not said. The text may contain masked IDs like [PAN ...]; ignore them.")
YEAR_CHOICES = [1, 3, 5, 10]


async def business_prefill(m: dict, app: dict) -> dict:
    """What Paytm already knows: category, and sales from 6 months of settlements. Years: one tap."""
    d = app["steps"]["BUSINESS"].setdefault("data", {})
    if d.get("prefilled"):
        return d
    h = await history(m["id"], await as_of())
    last = h[h.index > (h.index.max() - timedelta(days=182))]
    d.update({"shop_type": CATEGORY_HI.get(m["category"], "Dukaan"), "monthly_sales_rs": int(round(last.sum() / 6, -3)),
              "years": None, "prefilled": True, "year_choices": YEAR_CHOICES,
              "udyam": f"UDYAM-{m['city'][:2].upper()}-{sum(map(ord, m['slug'])) % 90 + 10:02d}-"
                       f"00{sum(map(ord, m['slug'])) * 7 % 100000:05d}"})
    app["steps"]["BUSINESS"]["note"] = "Paytm se bhara, aap bas dekh lein"
    return d


def business_set(app: dict, fields: dict, by: str) -> dict:
    d = app["steps"]["BUSINESS"].setdefault("data", {})
    for k in ("shop_type", "years", "monthly_sales_rs"):
        if fields.get(k):
            d[k] = fields[k]
            d.setdefault("by", {})[k] = by
    if by == "voice":
        app["spoken"] = app.get("spoken", 0) + 1
    else:
        tap(app)
    return d


def business_missing(app: dict) -> list[str]:
    d = app["steps"]["BUSINESS"].get("data", {})
    return [k for k in ("years", "monthly_sales_rs") if not d.get(k)]


def business_confirm(app: dict) -> None:
    app["steps"]["BUSINESS"]["note"] = "Aapne confirm kiya"
    tap(app)
    _advance(app)


# ---- income via Account Aggregator + Paytm settlements (real sales history) ---------------------------
def aa_consent(m: dict, app: dict) -> dict:
    tap(app)
    app["steps"]["INCOME"]["note"] = "AA sahmati: OTP bheja"
    return otp_start(m, app, "AA")


AA_CONSENT = {"purpose": "Loan underwriting", "fi_types": ["DEPOSIT"], "range_months": 12, "expires_days": 1,
              "fetch": "ONETIME", "aa": "Account Aggregator (simulated)"}


async def income(m: dict, app: dict) -> dict:
    today = await as_of()
    h = await history(m["id"], today)
    last = h[h.index > (h.index.max() - timedelta(days=182))]
    months = max(1, round(len(h) / 30))
    avg_monthly = int(last.sum() / 6)
    acct = "XXXX" + str(sum(map(ord, m["slug"])) * 13 % 10000).zfill(4)
    data = {"paytm_months": min(12, months), "avg_monthly_rs": avg_monthly, "active_days_6m": int((last > 0).sum()),
            "account_masked": acct, "bounces": 0, "consent": AA_CONSENT}
    app["steps"]["INCOME"]["data"] = data
    app["steps"]["INCOME"]["note"] = "Account Aggregator se, sahmati ke saath"
    app["pii_store"]["ACCOUNT"] = {"masked": acct}
    app["pii_public"].append({"kind": "ACCOUNT", "masked": acct, "where": "AA → lender"})
    tap(app)
    _advance(app)
    return data


# ---- submit: simulated lender underwriting --------------------------------------------------------------
async def submit(m: dict, app: dict, daily_cap_rs: int) -> dict:
    o = await offer_row(app["offer_id"])
    if await active_loan(m["id"]):
        raise DomainError("ACTIVE_LOAN", "A loan is already active", 409)
    inc = app["steps"].get("INCOME", {}).get("data", {})
    daily_rs = o["daily_paise"] // 100
    foir = round(daily_rs * 30 / max(1, inc.get("avg_monthly_rs", 1)), 3) if inc else None
    bureau = {"type": "soft pull (simulated)", "result": "New to credit" if m.get("vintage_months", 0) < 36 else "CMR-4"}
    ok = daily_rs <= max(daily_cap_rs, 1) and (foir is None or foir <= 0.5)
    tap(app)
    app["steps"]["REVIEW"]["status"] = "done"
    app["status"] = "APPROVED" if ok else "REFERRED"
    app["decision"] = {"status": app["status"], "sanction_ref": f"SAN-{secrets.token_hex(3).upper()}",
                       "amount_paise": o["amount_paise"], "lender": o["lender_name"], "bureau": bureau,
                       "repayment_to_income": foir, "simulated": True,
                       "reason": "Kisht aamdani ke hisaab se theek" if ok else "Lender ko aur jaanch chahiye"}
    return app["decision"]


async def log(m: dict, session_id: str, etype: str, app: dict, extra: Optional[dict] = None) -> dict:
    return await ledger.append(m["id"], etype, {"offer_id": app["offer_id"], "application_id": app["id"], **(extra or {})},
                               session_id)
