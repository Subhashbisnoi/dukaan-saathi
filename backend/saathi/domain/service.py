"""Application services: everything the API and the voice tools need. Python computes every number here."""
from __future__ import annotations

import json
import secrets
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Optional

import pandas as pd

from .. import db
from ..config import get_settings
from ..money import inr
from . import gap as G
from . import ledger
from .forecast import Festival, ForecastResult, forecast
from .lending import RANKING_RULE, KFS_TEMPLATE_VERSION, kfs_segments, kfs_validate, quote, rank

OFFER_TTL_H = 72


class DomainError(Exception):
    def __init__(self, code: str, message: str, status: int = 409, extra: Optional[dict] = None):
        super().__init__(message)
        self.code, self.message, self.status, self.extra = code, message, status, extra or {}


@dataclass
class Analysis:
    forecast: ForecastResult
    gap: G.GapResult
    outflows: list[dict]


_cache: dict[str, Analysis] = {}
_otps: dict[tuple[str, str], str] = {}
_as_of: Optional[date] = None


async def as_of() -> date:
    global _as_of
    if _as_of is None:
        s = get_settings()
        if s.demo_as_of:
            _as_of = s.demo_as_of
        else:
            row = await db.fetch_one("SELECT value FROM app_settings WHERE key='demo_as_of'")
            _as_of = date.fromisoformat(row["value"]["v"]) if row else date.today()
    return _as_of


async def festivals() -> list[Festival]:
    return [Festival(r["day"], r["name"], r["uplift_pct"]) for r in await db.fetch_all("SELECT * FROM festivals")]


async def merchant(mid: str) -> dict:
    try:
        uuid.UUID(str(mid))
    except ValueError:
        row = await db.fetch_one("SELECT * FROM merchants WHERE slug=:s", s=mid)
    else:
        row = await db.fetch_one("SELECT * FROM merchants WHERE id=:m", m=mid)
    if not row:
        raise DomainError("MERCHANT_NOT_FOUND", "Unknown merchant", 404)
    row["id"] = str(row["id"])
    return row


async def active_loan(mid: str) -> Optional[dict]:
    row = await db.fetch_one(
        "SELECT l.*, o.amount_paise, o.daily_paise, o.tenor_days, le.name AS lender_name, "
        "(SELECT count(*) FROM loan_deductions d WHERE d.loan_id=l.id) AS paid_days "
        "FROM loans l JOIN offers o ON o.id=l.offer_id JOIN lenders le ON le.id=o.lender_id "
        "WHERE l.merchant_id=:m AND l.status IN ('BOOKED','ACTIVE') ORDER BY l.booked_at DESC LIMIT 1", m=mid)
    return _loan_out(row) if row else None


def _loan_out(r: dict) -> dict:
    return {"id": str(r["id"]), "booking_ref": r["booking_ref"], "status": r["status"],
            "lender_name": r["lender_name"], "amount_paise": r["amount_paise"], "daily_paise": r["daily_paise"],
            "tenor_days": r["tenor_days"], "outstanding_paise": r["outstanding_paise"],
            "paid_days": int(r.get("paid_days") or 0), "cooling_off_until": r["cooling_off_until"].isoformat()}


async def summary(m: dict) -> dict:
    loan = await active_loan(m["id"])
    return {"id": m["id"], "slug": m["slug"], "display_name": m["display_name"], "category": m["category"],
            "city": m["city"], "demo_role": m["demo_role"], "has_loan": loan is not None}


async def merchants() -> list[dict]:
    rows = await db.fetch_all("SELECT * FROM merchants ORDER BY created_at, display_name")
    out = []
    order = ["ramesh-kirana", "sunita-medical", "raju-chai", "vinod-garments", "asha-stores"]
    for r in sorted(rows, key=lambda r: order.index(r["slug"]) if r["slug"] in order else 99):
        r["id"] = str(r["id"])
        out.append(await summary(r))
    return out


async def history(mid: str, until: date) -> pd.Series:
    rows = await db.fetch_all("SELECT day, inflow_paise FROM daily_txns WHERE merchant_id=:m AND day<=:d ORDER BY day",
                              m=mid, d=until)
    return pd.Series([r["inflow_paise"] / 100 for r in rows], index=pd.DatetimeIndex([r["day"] for r in rows]))


async def analyse(m: dict, refresh: bool = False, jev_crosscheck=None) -> Analysis:
    """Forecast + gap + suitability, cached per merchant. jev_crosscheck(features) -> (class, probs) | None."""
    if not refresh and m["id"] in _cache:
        return _cache[m["id"]]
    today = await as_of()
    fest = await festivals()
    fc = forecast(await history(m["id"], today), fest, today)
    outs = [{"day": r["day"], "amount_rs": r["amount_paise"] // 100, "kind": r["kind"], "source": r["source"]}
            for r in await db.fetch_all(
        "SELECT day, kind, amount_paise, source FROM outflow_plans WHERE merchant_id=:m AND day>:d "
        "ORDER BY day, amount_paise DESC",
        m=m["id"], d=today)]
    g = G.detect(fc, outs, fest)
    jc, jp = (None, None)
    if g.rule_class != "NONE" and jev_crosscheck is not None:
        res = await jev_crosscheck(g.features)
        if res:
            jc, jp = res
    G.finalize(g, jc, jp)
    loan = await active_loan(m["id"])
    g.suitability = G.suitability(g, m["vintage_months"], m["credit_alert_opt_in"], loan is not None,
                                  get_settings().repay_cap_pct) if g.rule_class != "NONE" else None
    a = Analysis(fc, g, outs)
    _cache[m["id"]] = a
    return a


def forecast_out(a: Analysis) -> dict:
    fc = a.forecast
    hist = fc.history.iloc[-60:]
    return {
        "model_version": fc.model_version, "as_of": fc.as_of.isoformat(),
        "history": [{"day": d.date().isoformat(), "inflow_paise": int(round(v * 100))} for d, v in hist.items()],
        "points": [{"day": d.date().isoformat(), "yhat_paise": int(round(fc.yhat[d] * 100)),
                    "lo_paise": int(round(fc.lo[d] * 100)), "hi_paise": int(round(fc.hi[d] * 100))}
                   for d in fc.yhat.index],
        "outflows": [{"day": o["day"].isoformat(), "kind": o["kind"], "amount_paise": o["amount_rs"] * 100,
                      "source": o.get("source") or "voice"}
                     for o in a.outflows],
        "drivers": [{"key": d["key"], "label_en": d["label_en"], "label_hi": d["label_hi"],
                     "impact_paise": d["impact_rs"] * 100} for d in fc.drivers],
        "mape": fc.mape, "baseline_mape": fc.baseline_mape,
    }


def gap_out(a: Analysis) -> dict:
    g = a.gap
    f = g.features
    s = g.suitability
    return {
        "gap_paise": g.gap_rs * 100, "gap_date": g.gap_date.isoformat() if g.gap_date else None,
        "rule_class": g.rule_class, "jev_class": g.jev_class, "jev_probs": g.jev_probs, "final_class": g.final_class,
        "features": {"inflow_14_paise": f.get("inflow_14_rs", 0) * 100, "outflow_14_paise": f.get("outflow_14_rs", 0) * 100,
                     "pre_avg_paise": f.get("pre_avg_rs", 0) * 100, "post_avg_paise": f.get("post_avg_rs", 0) * 100,
                     "slope_pct_per_week": f.get("slope_pct_per_week", 0.0), "rebound": bool(f.get("rebound", True))},
        "suitability": None if s is None else {
            "passed": s["passed"], "reasons": s["reasons"],
            "need_paise": s["need_rs"] * 100 if s["need_rs"] else None,
            "max_daily_paise": s["max_daily_rs"] * 100 if s["max_daily_rs"] is not None else None},
        "risk_flag": g.risk_flag,
    }


async def sales(m: dict) -> dict:
    today = await as_of()
    rows = await db.fetch_all("SELECT day, inflow_paise, txn_count, peak_hour FROM daily_txns WHERE merchant_id=:m "
                              "AND day > :d ORDER BY day", m=m["id"], d=today - timedelta(days=35))
    by = {r["day"]: r for r in rows}
    t = by.get(today, {"inflow_paise": 0, "txn_count": 0, "peak_hour": 0})
    week = sum(r["inflow_paise"] for d, r in by.items() if d > today - timedelta(days=7))
    last_week = sum(r["inflow_paise"] for d, r in by.items() if today - timedelta(days=14) < d <= today - timedelta(days=7))
    month = sum(r["inflow_paise"] for d, r in by.items() if d > today - timedelta(days=30))
    return {"today_paise": t["inflow_paise"], "txn_today": t["txn_count"], "week_paise": week,
            "last_week_paise": last_week, "month_paise": month, "peak_hour": t["peak_hour"]}


async def dashboard(m: dict, jev_crosscheck=None) -> dict:
    a = await analyse(m, jev_crosscheck=jev_crosscheck)
    return {"merchant": await summary(m), "as_of": (await as_of()).isoformat(), "sales": await sales(m),
            "forecast": forecast_out(a), "gap": gap_out(a), "loan": await active_loan(m["id"])}


# ---- offers ---------------------------------------------------------------------------------------

async def request_suitability(m: dict) -> dict:
    """Merchant-initiated loans: no gap needed and no alert opt-in (asking is the consent), but the same
    guards: no structural decline, vintage, no active loan, and the daily-repayment cap from forecast sales."""
    a = await analyse(m)
    g = a.gap
    s = G.suitability(g, m["vintage_months"], True, (await active_loan(m["id"])) is not None,
                      get_settings().repay_cap_pct)
    reasons = [r for r in s["reasons"] if r != "NO_GAP"]
    return {**s, "reasons": reasons, "passed": not reasons}


async def safe_amount(m: dict, max_daily_rs: int) -> int:
    """Largest amount (₹5k steps, up to ₹2 L) the cheapest lender can fund within the daily cap."""
    lenders = await db.fetch_all("SELECT * FROM lenders ORDER BY apr_bps LIMIT 1")
    best = 0
    for amt in range(5000, 200001, 5000):
        if lenders and quote(lenders[0], amt, max_daily_rs):
            best = amt
        else:
            break
    return best


async def make_offers(m: dict, session_id: Optional[str], amount_rs: Optional[int] = None) -> dict:
    a = await analyse(m)
    s = await request_suitability(m) if amount_rs else a.gap.suitability
    if not s or not s["passed"]:
        reasons = s["reasons"] if s else ["NO_GAP"]
        raise DomainError("NOT_SUITABLE", "No offer for this merchant right now", 409, {"reasons": reasons})
    need = amount_rs or s["need_rs"]
    lenders = await db.fetch_all("SELECT * FROM lenders ORDER BY id")
    qs = rank([q for q in (quote(le, need, s["max_daily_rs"]) for le in lenders) if q])
    if not qs:
        raise DomainError("NOT_SUITABLE", "No lender can fit the repayment cap", 409, {"reasons": ["NO_QUOTE"]})
    set_id = str(uuid.uuid4())
    exp = datetime.now(timezone.utc) + timedelta(hours=OFFER_TTL_H)
    async with db.engine().begin() as c:
        await db.execute("INSERT INTO offer_sets (id, merchant_id, ranking_rule, expires_at) VALUES (:i,:m,:r,:e)",
                         c, i=set_id, m=m["id"], r=RANKING_RULE, e=exp)
        for q in qs:
            await db.execute(
                "INSERT INTO offers (offer_set_id, lender_id, amount_paise, apr_bps, tenor_days, daily_paise, fee_paise, "
                "total_cost_paise, rank) VALUES (:s,:l,:a,:apr,:t,:d,:f,:tc,:r)", c, s=set_id, l=q.lender_id,
                a=q.amount_paise, apr=q.apr_bps, t=q.tenor_days, d=q.daily_paise, f=q.fee_paise, tc=q.total_cost_paise,
                r=q.rank)
    out = await offer_set(set_id)
    await ledger.append(m["id"], "OFFERS_SHOWN", {"offer_set_id": set_id, "ranking_rule": RANKING_RULE,
                                                  "lenders": [o["lender"]["id"] for o in out["offers"]]}, session_id)
    return out


async def offer_row(offer_id: str) -> dict:
    try:
        uuid.UUID(str(offer_id))
    except ValueError as e:
        raise DomainError("OFFER_NOT_FOUND", "Unknown offer", 404) from e
    r = await db.fetch_one(
        "SELECT o.*, os.merchant_id, os.expires_at, le.name AS lender_name, le.cooling_off_days, le.grievance, "
        "le.kind, le.tat_days, le.docs "
        "FROM offers o JOIN offer_sets os ON os.id=o.offer_set_id JOIN lenders le ON le.id=o.lender_id WHERE o.id=:o",
        o=offer_id)
    if not r:
        raise DomainError("OFFER_NOT_FOUND", "Unknown offer", 404)
    r["id"], r["merchant_id"] = str(r["id"]), str(r["merchant_id"])
    r["total_repay_paise"] = r["daily_paise"] * r["tenor_days"]
    return r


def offer_out(r: dict) -> dict:
    docs = r.get("docs")
    return {"id": str(r["id"]), "lender": {"id": r["lender_id"], "name": r["lender_name"],
                                           "cooling_off_days": r["cooling_off_days"], "grievance": r["grievance"],
                                           **({"kind": r["kind"], "tat_days": r["tat_days"],
                                               "docs": docs if isinstance(docs, list) else json.loads(docs or "[]")}
                                              if r.get("kind") else {})},
            "amount_paise": r["amount_paise"], "apr_bps": r["apr_bps"], "tenor_days": r["tenor_days"],
            "daily_paise": r["daily_paise"], "fee_paise": r["fee_paise"], "total_cost_paise": r["total_cost_paise"],
            "total_repay_paise": r["daily_paise"] * r["tenor_days"], "rank": r["rank"]}


async def offer_set(set_id: str) -> dict:
    s = await db.fetch_one("SELECT * FROM offer_sets WHERE id=:i", i=set_id)
    rows = await db.fetch_all(
        "SELECT o.*, le.name AS lender_name, le.cooling_off_days, le.grievance, le.kind, le.tat_days, le.docs FROM offers o "
        "JOIN lenders le ON le.id=o.lender_id WHERE o.offer_set_id=:i ORDER BY o.rank", i=set_id)
    return {"id": str(s["id"]), "ranking_rule": s["ranking_rule"], "expires_at": s["expires_at"].isoformat(),
            "offers": [offer_out(r) for r in rows]}


async def kfs(offer_id: str, lang: str = "hi") -> dict:
    o = await offer_row(offer_id)
    segs = kfs_segments(o)
    valid = kfs_validate(o, segs)
    await db.execute("INSERT INTO kfs_renders (offer_id, lang, template_version, segments, valid) "
                     "VALUES (:o, :l, :t, CAST(:s AS jsonb), :v)", o=offer_id, l=lang, t=KFS_TEMPLATE_VERSION,
                     s=ledger.canonical_json(segs), v=valid)
    return {"offer_id": offer_id, "lang": "hi" if lang != "en" else "en", "template_version": KFS_TEMPLATE_VERSION,
            "valid": valid, "segments": segs}


# ---- consent gate, OTP, booking -------------------------------------------------------------------

REQUIRED_STEPS = ["LENDER_APPROVED", "KFS_ACK", "CONSENT_GIVEN", "CONFIRM_TAP"]


async def missing_steps(merchant_id: str, session_id: str, offer_id: str) -> list[str]:
    evs = await ledger.session_types(merchant_id, session_id)
    have = {e["type"] for e in evs if (e["payload"] or {}).get("offer_id") == offer_id}
    return [s for s in REQUIRED_STEPS if s not in have]


async def send_otp(offer_id: str, session_id: str) -> dict:
    """Requesting the OTP from the confirm screen *is* the confirm tap, so record it here if the UI's ws
    confirm has not landed yet (avoids a race between the two)."""
    o = await offer_row(offer_id)
    missing = await missing_steps(o["merchant_id"], session_id, offer_id)
    if missing == ["CONFIRM_TAP"]:
        await ledger.append(o["merchant_id"], "CONFIRM_TAP", {"offer_id": offer_id, "via": "otp_request"}, session_id)
        missing = []
    if missing:
        raise DomainError("CONSENT_INCOMPLETE", "Finish the earlier steps first", 409, {"missing": missing})
    code = f"{secrets.randbelow(10**6):06d}"
    _otps[(session_id, offer_id)] = code
    ref = uuid.uuid4().hex[:10]
    await ledger.append(o["merchant_id"], "OTP_SENT", {"offer_id": offer_id, "otp_ref": ref, "channel": "sms"},
                        session_id)
    return {"otp_ref": ref, "demo_otp": code}


async def accept(offer_id: str, session_id: str, otp: str, idem: str) -> dict:
    existing = await db.fetch_one("SELECT l.id FROM loans l WHERE l.idempotency_key=:k", k=idem)
    if existing:
        return await loan_by_id(str(existing["id"]))
    o = await offer_row(offer_id)
    if o["expires_at"] < datetime.now(timezone.utc):
        raise DomainError("OFFER_EXPIRED", "This offer has expired. Ask for fresh offers.", 410)
    missing = await missing_steps(o["merchant_id"], session_id, offer_id)
    if missing:
        raise DomainError("CONSENT_INCOMPLETE", "Consent steps are missing", 409, {"missing": missing})
    if _otps.get((session_id, offer_id)) != str(otp).strip():
        raise DomainError("OTP_INVALID", "OTP galat hai. Dobara try karein.", 400)
    _otps.pop((session_id, offer_id), None)
    await ledger.append(o["merchant_id"], "OTP_VERIFIED", {"offer_id": offer_id}, session_id)
    if await active_loan(o["merchant_id"]):
        raise DomainError("ACTIVE_LOAN", "A loan is already active", 409)
    today = await as_of()
    ref = f"{o['lender_id'][-1].upper()}-DEMO-{secrets.randbelow(10**6):06d}"
    lid = str(uuid.uuid4())
    await db.execute(
        "INSERT INTO loans (id, offer_id, merchant_id, booking_ref, status, outstanding_paise, cooling_off_until, "
        "idempotency_key) VALUES (:i,:o,:m,:r,'BOOKED',:out,:c,:k)", i=lid, o=offer_id, m=o["merchant_id"], r=ref,
        out=o["daily_paise"] * o["tenor_days"], c=today + timedelta(days=o["cooling_off_days"]), k=idem)
    await ledger.append(o["merchant_id"], "LOAN_BOOKED", {"offer_id": offer_id, "booking_ref": ref,
                                                          "lender_id": o["lender_id"], "handoff": "pi_reminders"},
                        session_id)
    _cache.pop(o["merchant_id"], None)
    return await loan_by_id(lid)


async def loan_by_id(lid: str) -> dict:
    r = await db.fetch_one(
        "SELECT l.*, o.amount_paise, o.daily_paise, o.tenor_days, le.name AS lender_name, "
        "(SELECT count(*) FROM loan_deductions d WHERE d.loan_id=l.id) AS paid_days "
        "FROM loans l JOIN offers o ON o.id=l.offer_id JOIN lenders le ON le.id=o.lender_id WHERE l.id=:i", i=lid)
    if not r:
        raise DomainError("LOAN_NOT_FOUND", "Unknown loan", 404)
    return _loan_out(r)


async def cancel(lid: str, session_id: Optional[str]) -> dict:
    loan = await loan_by_id(lid)
    if loan["status"] not in ("BOOKED", "ACTIVE"):
        raise DomainError("NOT_CANCELLABLE", "Loan is not active", 409)
    if date.fromisoformat(loan["cooling_off_until"]) < await as_of():
        raise DomainError("COOLING_OFF_OVER", "Cooling-off period is over; prepayment rules apply", 409)
    r = await db.fetch_one("SELECT merchant_id FROM loans WHERE id=:i", i=lid)
    await db.execute("UPDATE loans SET status='CANCELLED_COOLING_OFF', outstanding_paise=0 WHERE id=:i", i=lid)
    await ledger.append(str(r["merchant_id"]), "LOAN_CANCELLED", {"loan_id": lid, "booking_ref": loan["booking_ref"],
                                                                  "within_cooling_off": True}, session_id)
    _cache.pop(str(r["merchant_id"]), None)
    return await loan_by_id(lid)


# ---- nightly pipeline -----------------------------------------------------------------------------

async def nightly(merchant_ids: Optional[list[str]], jev_crosscheck=None) -> dict:
    """Forecast every merchant, persist the analysis, queue alerts and risk flags. Returns the alerts made."""
    alerts, flags = [], 0
    for s in await merchants():
        if merchant_ids and s["id"] not in merchant_ids and s["slug"] not in merchant_ids:
            continue
        m = await merchant(s["id"])
        a = await analyse(m, refresh=True, jev_crosscheck=jev_crosscheck)
        fo, g = forecast_out(a), a.gap
        async with db.engine().begin() as c:
            fid = str(uuid.uuid4())
            await db.execute("INSERT INTO forecasts (id, merchant_id, model_version, points, drivers, mape) "
                             "VALUES (:i,:m,:v,CAST(:p AS jsonb),CAST(:d AS jsonb),:mape)", c, i=fid, m=m["id"],
                             v=fo["model_version"], p=ledger.canonical_json(fo["points"]),
                             d=ledger.canonical_json(fo["drivers"]), mape=fo["mape"])
            gid = str(uuid.uuid4())
            await db.execute("INSERT INTO gap_assessments (id, forecast_id, gap_paise, gap_date, rule_class, jev_class, "
                             "jev_probs, final_class, features) VALUES (:i,:f,:g,:gd,:r,:j,CAST(:jp AS jsonb),:fc,"
                             "CAST(:ft AS jsonb))", c, i=gid, f=fid, g=g.gap_rs * 100, gd=g.gap_date, r=g.rule_class,
                             j=g.jev_class, jp=ledger.canonical_json(g.jev_probs) if g.jev_probs else None,
                             fc=g.final_class, ft=ledger.canonical_json(g.features))
            if g.suitability:
                sid = str(uuid.uuid4())
                su = g.suitability
                await db.execute("INSERT INTO suitability_decisions (id, gap_id, passed, reasons, need_paise, "
                                 "max_daily_paise) VALUES (:i,:g,:p,CAST(:r AS jsonb),:n,:md)", c, i=sid, g=gid,
                                 p=su["passed"], r=ledger.canonical_json(su["reasons"]),
                                 n=su["need_rs"] * 100 if su["need_rs"] else None, md=su["max_daily_rs"] * 100)
                if su["passed"]:
                    await db.execute("INSERT INTO alerts (suitability_id, status) VALUES (:s,'QUEUED')", c, s=sid)
                    alerts.append({"merchant_id": m["id"], "card": alert_card(a)})
            if g.final_class == "STRUCTURAL":
                flags += 1
                await db.execute("INSERT INTO risk_flags (merchant_id, reason, evidence) VALUES (:m,:r,CAST(:e AS jsonb))",
                                 c, m=m["id"], r=g.risk_flag, e=ledger.canonical_json(g.features))
    return {"alerts": alerts, "flags": flags}


def alert_card(a: Analysis) -> dict:
    g, s = a.gap, a.gap.suitability or {}
    k = max(1, round(g.gap_rs / 1000))
    return {"gap_paise": g.gap_rs * 100, "gap_date": g.gap_date.isoformat() if g.gap_date else None,
            "need_paise": (s.get("need_rs") or 0) * 100,
            "headline_hi": f"Agle 2 hafte mein lagbhag ₹{k} hazaar ki kami dikh rahi hai",
            "headline_en": f"About {inr(g.gap_rs * 100)} short in the next 2 weeks"}


async def reset() -> None:
    """Remove everything created during demos; keep the seed (seeded loan, consent events cannot be deleted)."""
    seed_loan = "seed-sunita-2026-05"
    async with db.engine().begin() as c:
        for t in ("ai_decisions", "handoffs", "turns", "conversations", "notifications", "alerts",
                  "suitability_decisions", "gap_assessments", "forecasts", "risk_flags"):
            await db.execute(f"DELETE FROM {t}", c)
        await db.execute("DELETE FROM loans WHERE idempotency_key <> :k", c, k=seed_loan)
        await db.execute("DELETE FROM offer_sets WHERE id NOT IN (SELECT os.id FROM offer_sets os JOIN offers o "
                         "ON o.offer_set_id=os.id JOIN loans l ON l.offer_id=o.id)", c)
    _cache.clear()
    _otps.clear()
