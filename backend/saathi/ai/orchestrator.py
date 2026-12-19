"""One voice session per WebSocket: transcript -> Jev intent -> Python tools -> OpenAI words -> guards -> TTS."""
from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections import OrderedDict
from datetime import date
from typing import Any, Awaitable, Callable, Optional

from .. import db
from ..domain import ledger, service
from ..domain.service import DomainError
from ..money import inr, pct, words_en
from . import clients, decisions
from .compose import compose, first_digits, guard_template

log = logging.getLogger("saathi.session")

# --- audio store for /v1/tts/{id}.mp3 -----------------------------------------------------------------
_AUDIO: "OrderedDict[str, bytes | str]" = OrderedDict()   # id -> finished mp3 bytes, or the text still to speak


def audio_get(aid: str):
    return _AUDIO.get(aid)


def audio_put(v) -> str:
    aid = uuid.uuid4().hex[:16]
    _AUDIO[aid] = v
    while len(_AUDIO) > 300:
        _AUDIO.popitem(last=False)
    return aid


def audio_done(aid: str, b: bytes) -> None:
    if aid in _AUDIO:
        _AUDIO[aid] = b


MONTHS_HI = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
             "November", "December"]


def day_text(d: Optional[date]) -> str:
    return f"{d.day} {MONTHS_HI[d.month]}" if d else ""


def approx_k(rs: int) -> str:
    return f"₹{max(1, round(rs / 1000))} hazaar"


Send = Callable[[dict], Awaitable[None]]


class Session:
    """States: IDLE → ALERTED → OFFERS → KFS → KFS_ACKED → CONSENTED → CONFIRMED → BOOKED (or HANDOFF)."""

    def __init__(self, merchant: dict, send: Send):
        self.m = merchant
        self.mid = merchant["id"]
        self.send_raw = send
        self.id = str(uuid.uuid4())
        self.state = "IDLE"
        self.offer_set: Optional[dict] = None
        self.offer: Optional[dict] = None   # selected offer (offer_out shape)
        self.turn_idx = 0
        self.turn_id: Optional[str] = None
        self.lock = asyncio.Lock()
        self.audio_buf = bytearray()
        self.audio_mime = "audio/webm"
        self.kfs_task: Optional[asyncio.Task] = None

    # ---------- plumbing ----------
    async def send(self, msg: dict) -> None:
        try:
            await self.send_raw(msg)
        except Exception:  # noqa: BLE001  socket closed mid-turn
            pass

    def emit(self, msg: dict) -> None:
        asyncio.get_running_loop().create_task(self.send(msg))

    async def log_event(self, etype: str, payload: dict) -> dict:
        ev = await ledger.append(self.mid, etype, payload, self.id)
        await self.send({"t": "ledger.event", "seq": ev["seq"], "type": etype, "hash": ev["hash"], "ts": ev["ts"],
                         "payload": payload})
        return ev

    async def tool(self, name: str, fn: Callable[[], Awaitable[Any]]) -> Any:
        t0 = time.perf_counter()
        data = await fn()
        ms = int((time.perf_counter() - t0) * 1000)
        await self.send({"t": "panel.tool", "name": name, "data": data, "ms": ms})
        return data

    async def record_ai(self, provider: str, kind: str, model: str, inp: Any, out: Any, ms: int, fallback: bool) -> None:
        try:
            await db.execute("INSERT INTO ai_decisions (turn_id, provider, kind, model, input_hash, output, latency_ms, "
                             "fallback_used) VALUES (:t,:p,:k,:m,:h,CAST(:o AS jsonb),:ms,:f)", t=self.turn_id,
                             p=provider, k=kind, m=model, h=clients.input_hash(inp),
                             o=ledger.canonical_json(out), ms=ms, f=fallback)
        except Exception:  # noqa: BLE001  audit write must never break a turn
            log.exception("ai_decisions insert failed")

    async def start(self) -> None:
        await db.execute("INSERT INTO conversations (id, merchant_id, state, disclosed) VALUES (:i,:m,'IDLE',true)",
                         i=self.id, m=self.mid)
        await self.send({"t": "session", "session_id": self.id, "as_of": (await service.as_of()).isoformat()})
        await self.log_event("AI_DISCLOSED", {"lang": "hi", "text_id": "disclosure.v1",
                                              "text": "Main ek AI sahayak hoon. Loan ka faisla aapka aur lender ka hai."})
        if clients.degraded():
            await self.send({"t": "degraded", "services": clients.degraded()})
        await self.deliver_queued_alert()

    async def speak(self, text: str, stages: dict, kfs: bool = False) -> None:
        """Send the words now; the audio URL streams TTS on first fetch (GET /v1/tts/{id}.mp3)."""
        url = None
        if "openai_tts" in clients.degraded():
            await self.send({"t": "degraded", "services": ["openai_tts"]})
        else:
            url = f"/v1/tts/{audio_put(text)}.mp3"
        await self.send({"t": "turn.reply", "text": text, "audio_url": url, "digits": first_digits(text)})

    # ---------- alerts ----------
    async def deliver_queued_alert(self) -> None:
        row = await db.fetch_one(
            "SELECT a.id FROM alerts a JOIN suitability_decisions s ON s.id=a.suitability_id JOIN gap_assessments g "
            "ON g.id=s.gap_id JOIN forecasts f ON f.id=g.forecast_id WHERE f.merchant_id=:m AND a.status='QUEUED' "
            "ORDER BY a.queued_at DESC LIMIT 1", m=self.mid)
        if row:
            a = await service.analyse(self.m)
            await db.execute("UPDATE alerts SET status='DELIVERED', delivered_at=now() WHERE id=:i", i=row["id"])
            await self.push_alert(service.alert_card(a))

    async def push_alert(self, card: dict) -> None:
        self.state = "ALERTED"
        await self.send({"t": "alert.new", "card": card})
        await self.log_event("ALERT_SHOWN", {"gap_paise": card["gap_paise"], "need_paise": card["need_paise"]})
        a = await service.analyse(self.m)
        name = self.m["display_name"].split()[0]
        text = (f"{name} ji, agle 2 hafte mein lagbhag {approx_k(a.gap.gap_rs)} ki kami dikh rahi hai. "
                f"Kaaran sunne ke liye 'kyun' boliye, ya 'offers dikhao' boliye.")
        await self.send({"t": "ui.show", "screen": "S2", "payload": {"gap": service.gap_out(a),
                                                                      "forecast": service.forecast_out(a)}})
        await self.speak(text, {})

    # ---------- inputs ----------
    async def on_audio_end(self) -> None:
        audio, self.audio_buf = bytes(self.audio_buf), bytearray()
        stages: dict = {}
        text, ms = await clients.transcribe(audio, self.audio_mime)
        stages["asr"] = ms
        if not text:
            await self.send({"t": "error", "code": "ASR_EMPTY",
                             "message": "Awaaz saaf nahi aayi. Dobara boliye ya neeche likhiye."})
            return
        await self.on_text(text, stages)

    async def on_text(self, text: str, stages: Optional[dict] = None) -> None:
        async with self.lock:
            stages = stages or {}
            t_total = time.perf_counter()
            await self.send({"t": "turn.transcript", "text": text})
            self.turn_idx += 1
            self.turn_id = str(uuid.uuid4())
            await db.execute("INSERT INTO turns (id, conversation_id, idx, user_text) VALUES (:i,:c,:n,:u)",
                             i=self.turn_id, c=self.id, n=self.turn_idx, u=text)
            ctx = {"selected_offer": self.offer is not None, "has_loan": (await service.active_loan(self.mid)) is not None}
            d, mood = await decisions.intent(text, self.state, ctx)
            stages["intent"] = d.ms
            await self.send(d.panel())
            await self.record_ai(d.source, "intent", "jev" if d.source == "jev" else "rules", {"u": text}, d.panel(), d.ms,
                                 d.source != "jev")
            intent = d.choice or "OFF_TOPIC"
            if d.extra.get("low_confidence"):
                intent = decisions.rules_intent(text) if decisions.rules_intent(text) != "OFF_TOPIC" else "CLARIFY"
            if mood and (mood.get("frustration") or 0) >= 1.5:
                intent = "HUMAN"
            reply, meta = await self.handle(intent, text, stages)
            stages["total_before_tts"] = int((time.perf_counter() - t_total) * 1000) + stages.get("asr", 0)
            await self.speak(reply, stages, kfs=meta.get("kfs", False))
            stages["total"] = int((time.perf_counter() - t_total) * 1000) + stages.get("asr", 0)
            await self.send({"t": "panel.latency", "stages": stages})
            await db.execute("UPDATE turns SET intent=:i, reply_text=:r, latency_ms=CAST(:l AS jsonb) WHERE id=:t",
                             i=intent, r=reply, l=ledger.canonical_json(stages), t=self.turn_id)
            await db.execute("UPDATE conversations SET state=:s, selected_offer_id=:o WHERE id=:i", s=self.state,
                             o=self.offer["id"] if self.offer else None, i=self.id)

    async def on_ui(self, action: str, offer_id: Optional[str]) -> None:
        mapping = {"show_offers": "SHOW_OFFERS", "why_gap": "ASK_WHY_GAP", "dismiss": "DISMISS"}
        async with self.lock:
            stages: dict = {}
            t0 = time.perf_counter()
            if action in mapping:
                reply, meta = await self.handle(mapping[action], f"[tap:{action}]", stages)
            elif action == "select_offer" and offer_id:
                reply, meta = await self.select_offer(offer_id)
            elif action == "kfs_ack" and offer_id:
                reply, meta = await self.kfs_ack(offer_id)
            elif action == "confirm" and offer_id:
                reply, meta = await self.confirm(offer_id)
            else:
                return
            await self.speak(reply, stages, kfs=meta.get("kfs", False))
            stages["total"] = int((time.perf_counter() - t0) * 1000)
            await self.send({"t": "panel.latency", "stages": stages})

    # ---------- intent handlers ----------
    async def handle(self, intent: str, text: str, stages: dict) -> tuple[str, dict]:
        t0 = time.perf_counter()
        try:
            if self.state == "KFS_ACKED_CHECK" and not text.startswith("[tap:"):
                if intent == "AGREE":
                    await self.log_event("KFS_COMPREHENSION", {"offer_id": self.offer["id"], "skipped": True})
                    self.state = "KFS_ACKED"
                    return await self.h_agree(text)
                return await self.h_comprehension(text)
            if intent in ("SALES_TODAY", "SALES_PERIOD"):
                return await self.h_sales(intent, text, stages)
            if intent == "ASK_WHY_GAP":
                return await self.h_why(text, stages)
            if intent == "SHOW_OFFERS" or (intent == "AGREE" and self.state in ("IDLE", "ALERTED")):
                return await self.h_offers(stages)
            if intent == "KFS_QUESTION":
                return await self.h_kfs_question(text, stages)
            if intent == "AGREE":
                return await self.h_agree(text)
            if intent in ("LOAN_STATUS", "LOAN_DEDUCTION_WHY"):
                return await self.h_loan(intent, text, stages)
            if intent == "CANCEL_LOAN":
                return await self.h_cancel()
            if intent == "RATE_NEGOTIATION":
                return await self.h_handoff("RATE_NEGOTIATION",
                                            "Byaaj aur fees lender tay karta hai, main inhe badal nahi sakta. Saare "
                                            "offers kul kharch ke hisaab se lage hain. Chahein to main aapko insaan "
                                            "se jod doon?")
            if intent == "HUMAN":
                return await self.h_handoff("HUMAN", "Theek hai, main aapko hamari team ke insaan se jod raha hoon. "
                                                     "Wo jaldi call karenge.")
            if intent in ("DISAGREE_OR_CHANGE", "DISMISS"):
                return await self.h_dismiss(intent)
            if intent == "CLARIFY":
                return "Maaf kijiye, samajh nahi paaya. Kya aap bikri, loan offers ya loan ke baare mein pooch rahe hain?", {}
            return ("Main dukaan ki bikri, aane wali kami aur loan ki jaankari mein madad karta hoon. "
                    "Isme kya jaanna chahenge?", {})
        except DomainError as e:
            return f"Abhi ye nahi ho paaya: {e.message}.", {}
        finally:
            stages["tools+llm"] = int((time.perf_counter() - t0) * 1000)

    async def h_sales(self, intent: str, text: str, stages: dict) -> tuple[str, dict]:
        s = await self.tool("get_sales_summary", lambda: service.sales(self.m))
        change = round((s["week_paise"] - s["last_week_paise"]) * 100 / s["last_week_paise"]) if s["last_week_paise"] else 0
        facts = {"today": inr(s["today_paise"]), "payments_today": s["txn_today"], "this_week": inr(s["week_paise"]),
                 "last_week": inr(s["last_week_paise"]), "week_change_pct": f"{abs(change)}%",
                 "last_30_days": inr(s["month_paise"])}
        if intent == "SALES_TODAY":
            tpl = f"Aaj ab tak {facts['today']} aaye hain, {s['txn_today']} payments mein."
        else:
            tpl = (f"Is hafte {facts['this_week']} aaye, pichle hafte {facts['last_week']} the. "
                   f"Yaani {abs(change)}% {'zyada' if change >= 0 else 'kam'}.")
        await guard_template(tpl, facts, self.emit)
        return tpl, {}

    async def h_why(self, text: str, stages: dict) -> tuple[str, dict]:
        a = await service.analyse(self.m)
        g = a.gap
        if g.gap_rs <= 0:
            return "Agle 2 hafte mein koi kami nahi dikh rahi. Bikri aur kharch dono theek chal rahe hain.", {}
        biggest = max(a.outflows, key=lambda o: o["amount_rs"]) if a.outflows else None
        facts = {"why": "planned payments in the next 14 days are bigger than the money expected to come in",
                 "shortfall": inr(g.gap_rs * 100), "shortfall_approx": approx_k(g.gap_rs),
                 "shortfall_starts_on": day_text(g.gap_date),
                 "expected_inflow_next_14_days": inr(g.features["inflow_14_rs"] * 100),
                 "planned_payments_next_14_days": inr(g.features["outflow_14_rs"] * 100),
                 "biggest_planned_payment": ({"what": {"festival_stock": "tyohaar ka maal", "supplier": "supplier ka "
                                              "bhugtan", "rent": "kiraya", "salary": "tankhwah"}.get(biggest["kind"],
                                              biggest["kind"]), "amount": inr(biggest["amount_rs"] * 100),
                                              "date": day_text(biggest["day"]),
                                              "known_from": {"voice": "the merchant told Saathi", "upi_autopay":
                                              "a UPI AutoPay mandate", "paytm_payouts": "regular supplier payouts on "
                                              "Paytm", "paytm_bills": "a recurring bill paid on Paytm", "aa_bank":
                                              "the bank statement (Account Aggregator, with consent)"}.get(
                                                  biggest.get("source", "voice"), "the merchant")}
                                             if biggest else None),
                 "inflow_is_boosted_by": [d["label_hi"] for d in a.forecast.drivers if d["impact_rs"] > 0],
                 "business_trend": "stable, sales recover after the festival" if g.final_class == "SEASONAL"
                 else "declining"}
        await self.tool("explain_gap", lambda: _async(facts))
        await self.send({"t": "ui.show", "screen": "S2", "payload": {"gap": service.gap_out(a),
                                                                      "forecast": service.forecast_out(a)}})
        tpl = (f"Agle 2 hafte mein lagbhag {facts['expected_inflow_next_14_days']} aane ki ummeed hai, par "
               f"{facts['planned_payments_next_14_days']} ka kharch hai"
               + (f", jaise {biggest['day'].day} {MONTHS_HI[biggest['day'].month]} ko {facts['biggest_planned_payment']['amount']} ka {facts['biggest_planned_payment']['what']}"
                  if biggest else "") + f". Isliye {facts['shortfall_approx']} ki kami dikh rahi hai.")
        return await self._compose("ASK_WHY_GAP", facts, text, tpl)

    async def h_offers(self, stages: dict) -> tuple[str, dict]:
        a = await service.analyse(self.m)
        g = a.gap
        if g.final_class == "STRUCTURAL":
            await self.tool("check_suitability", lambda: _async(service.gap_out(a)))
            await self.log_event("NO_OFFER_RISK_GUARD", {"reason": g.risk_flag, "slope_pct_per_week":
                                                         g.features.get("slope_pct_per_week")})
            await self.send({"t": "ui.show", "screen": "S2", "payload": {"gap": service.gap_out(a),
                                                                          "forecast": service.forecast_out(a)}})
            return ("Abhi main loan ka sujhav nahi doonga. Pichle kuch hafton se bikri lagataar ghat rahi hai, aur "
                    "naya karz bojh badha sakta hai. Chahein to kharch kam karne mein madad ke liye team se baat "
                    "karwa doon?"), {}
        try:
            os_ = await self.tool("get_lender_offers", lambda: service.make_offers(self.m, self.id))
        except DomainError as e:
            reasons = e.extra.get("reasons", [])
            if "ACTIVE_LOAN" in reasons:
                return "Aapka ek loan abhi chal raha hai, isliye naya offer nahi dikha sakta.", {}
            if "NO_GAP" in reasons:
                return "Abhi aapko paise ki kami nahi dikh rahi, isliye loan ki zaroorat nahi lagti.", {}
            return "Abhi koi offer nahi ban paaya. Main team ko bata deta hoon.", {}
        self.offer_set, self.offer, self.state = os_, None, "OFFERS"
        await self.send({"t": "ui.show", "screen": "S3", "payload": os_})
        n = len(os_["offers"])
        amt = inr(os_["offers"][0]["amount_paise"])
        return (f"{n} lenders ke offers screen par hain, {amt} ke liye. Ye kul kharch ke hisaab se lage hain, sabse "
                f"kam kharch upar. Jo theek lage, us par tap kijiye. Faisla aapka hai."), {}

    async def select_offer(self, offer_id: str) -> tuple[str, dict]:
        o = await service.offer_row(offer_id)
        if o["merchant_id"] != self.mid:
            raise DomainError("OFFER_NOT_FOUND", "Offer belongs to another merchant", 404)
        self.offer = service.offer_out(o)
        self.state = "KFS"
        await self.log_event("OFFER_SELECTED", {"offer_id": offer_id, "lender_id": o["lender_id"],
                                                "rank": o["rank"], "by": "merchant_tap"})
        doc = await self.tool("render_kfs", lambda: service.kfs(offer_id))
        if not doc["valid"]:
            return "Is offer ki jaankari mein gadbad hai, isliye abhi nahi padh sakta. Team ko bata diya hai.", {}
        await self.send({"t": "ui.show", "screen": "S4", "payload": doc})
        await self.log_event("KFS_PLAYED", {"offer_id": offer_id, "template_version": doc["template_version"],
                                            "segments": len(doc["segments"])})
        speech = " ".join(s["speech_hi"] for s in doc["segments"])
        intro = "Loan ki zaroori baatein suniye. "
        full = intro + speech + " Samajh gaye hon to 'Samajh gaya' dabaiye."
        if self.kfs_task:
            self.kfs_task.cancel()
        self.kfs_task = asyncio.get_running_loop().create_task(self._kfs_ticker(doc["segments"], len(intro)))
        return full, {"kfs": True}

    async def _kfs_ticker(self, segments: list[dict], lead_chars: int) -> None:
        """Approximate highlight sync: ~13 spoken characters per second after the audio starts."""
        try:
            await asyncio.sleep(1.5 + lead_chars / 13)
            for i, s in enumerate(segments):
                await self.send({"t": "kfs.segment", "field": s["field"], "idx": i})
                await asyncio.sleep(max(1.5, len(s["speech_hi"]) / 13))
        except asyncio.CancelledError:
            pass

    async def kfs_ack(self, offer_id: str) -> tuple[str, dict]:
        if not self.offer or self.offer["id"] != offer_id:
            self.offer = service.offer_out(await service.offer_row(offer_id))
        await self.log_event("KFS_ACK", {"offer_id": offer_id})
        self.state = "KFS_ACKED_CHECK"
        return "Dhanyavaad. Ek chhota sa sawaal: is loan mein roz kitne paise katenge?", {}

    async def h_comprehension(self, text: str) -> tuple[str, dict]:
        daily = inr(self.offer["daily_paise"])
        d = await decisions.comprehension(text, daily)
        await self.send(d.panel())
        await self.record_ai(d.source, "comprehension", d.source, {"a": text}, d.panel(), d.ms, d.source != "jev")
        self.state = "KFS_ACKED"
        ok = (d.score or 0) >= 0.8
        await self.log_event("KFS_COMPREHENSION", {"offer_id": self.offer["id"], "understood": ok,
                                                   "score": round(d.score or 0, 3)})
        pre = "Bilkul sahi." if ok else f"Dhyan dijiye, roz {daily} katenge."
        return (f"{pre} Agar aap ye loan lena chahte hain to saaf boliye: 'Haan, mujhe ye loan chahiye'. "
                f"Nahi chahiye to 'nahi' boliye."), {}

    async def h_agree(self, text: str) -> tuple[str, dict]:
        if not self.offer:
            return "Pehle screen par ek offer chuniye, phir main uski poori jaankari padhunga.", {}
        if self.state in ("KFS",):
            return "Pehle loan ki baatein sun lijiye aur 'Samajh gaya' dabaiye.", {}
        o = self.offer
        info = {"lender": o["lender"]["name"], "amount": inr(o["amount_paise"]), "daily": inr(o["daily_paise"]),
                "tenor_days": o["tenor_days"]}
        d = await decisions.consent(text, info, "Agar aap ye loan lena chahte hain to saaf boliye: "
                                                "'Haan, mujhe ye loan chahiye'. Nahi chahiye to 'nahi' boliye.")
        await self.send(d.panel())
        await self.record_ai(d.source, "consent", d.source, {"u": text, **info}, d.panel(), d.ms, d.source != "jev")
        from ..config import get_settings
        if (d.score or 0) < get_settings().jev_accept_min_noul:
            return (f"Pakka karne ke liye saaf boliye: 'Haan, mujhe {info['amount']} ka ye loan chahiye'."), {}
        self.state = "CONSENTED"
        await self.log_event("CONSENT_GIVEN", {"offer_id": o["id"], "utterance": text, "noul": round(d.score or 0, 3),
                                               "source": d.source})
        await self.log_event("READBACK", {"offer_id": o["id"], "amount_paise": o["amount_paise"],
                                          "daily_paise": o["daily_paise"], "tenor_days": o["tenor_days"]})
        await self.send({"t": "ui.show", "screen": "S5", "payload": {"offer": o, "otp_ref": None, "demo_otp": None,
                                                                      "amount_words_en": words_en(o["amount_paise"])}})
        return (f"Dobara pakka kar raha hoon: {info['lender']} se {info['amount']}, roz {info['daily']}, "
                f"{o['tenor_days']} din. Sahi hai to 'Confirm' dabaiye aur OTP daaliye."), {}

    async def confirm(self, offer_id: str) -> tuple[str, dict]:
        if self.state == "CONFIRMED":
            return "OTP aapke mobile par bheja ja raha hai. Use daal dijiye.", {}
        if self.state != "CONSENTED" or not self.offer or self.offer["id"] != offer_id:
            return "Pehle loan ki baatein sun kar 'haan' boliye, phir confirm kijiye.", {}
        if "CONFIRM_TAP" in await service.missing_steps(self.mid, self.id, offer_id):
            await self.log_event("CONFIRM_TAP", {"offer_id": offer_id})
        self.state = "CONFIRMED"
        return "OTP aapke mobile par bheja ja raha hai. Use daal dijiye.", {}

    async def on_booked(self, loan: dict) -> None:
        self.state = "BOOKED"
        await self.send({"t": "ui.show", "screen": "S6", "payload": loan})
        await self.speak(f"Badhai ho! {loan['lender_name']} ka loan book ho gaya. Paise jald aapke khaate mein aayenge. "
                         f"{day_text(date.fromisoformat(loan['cooling_off_until']))} tak aap bina penalty cancel kar sakte hain. "
                         f"SMS bhej diya hai.", {})

    async def h_kfs_question(self, text: str, stages: dict) -> tuple[str, dict]:
        if not self.offer:
            if self.offer_set:
                return "Pehle ek offer chuniye, phir uski poori jaankari bataunga.", {}
            loan = await service.active_loan(self.mid)
            if loan:
                return await self.h_loan("LOAN_STATUS", text, stages)
            return "Abhi koi loan offer khula nahi hai. 'Offers dikhao' boliye.", {}
        o = self.offer
        facts = {"lender": o["lender"]["name"], "amount": inr(o["amount_paise"]), "apr_all_in": pct(o["apr_bps"]),
                 "processing_fee": inr(o["fee_paise"]), "daily_deduction": inr(o["daily_paise"]),
                 "tenure_days": o["tenor_days"], "total_repayable": inr(o["total_repay_paise"]),
                 "interest_only": inr(o["total_cost_paise"] - o["fee_paise"]),
                 "interest_plus_fee": inr(o["total_cost_paise"]),
                 "cooling_off_days": o["lender"]["cooling_off_days"]}
        await self.tool("kfs_lookup", lambda: _async(facts))
        tpl = (f"Kul milakar aap {facts['total_repayable']} wapas denge, roz {facts['daily_deduction']}, "
               f"{o['tenor_days']} din tak. Byaaj aur fees mila kar kharch {facts['interest_plus_fee']} hai.")
        return await self._compose("KFS_QUESTION", facts, text, tpl)

    async def h_loan(self, intent: str, text: str, stages: dict) -> tuple[str, dict]:
        loan = await self.tool("get_loan_status", lambda: service.active_loan(self.mid))
        if not loan:
            return "Aapka koi loan abhi chal nahi raha.", {}
        left = max(0, loan["tenor_days"] - loan["paid_days"])
        facts = {"lender": loan["lender_name"], "loan_amount": inr(loan["amount_paise"]),
                 "outstanding": inr(loan["outstanding_paise"]), "daily_deduction": inr(loan["daily_paise"]),
                 "instalments_paid": loan["paid_days"], "instalments_left": left}
        if intent == "LOAN_DEDUCTION_WHY":
            tpl = (f"Roz {facts['daily_deduction']} aapke {loan['lender_name']} wale loan ki kisht hai, jo settlement "
                   f"se apne aap katti hai. Ab {facts['outstanding']} baaki hai.")
        else:
            tpl = (f"Aapke loan mein {facts['outstanding']} baaki hai. {left} kishtein bachi hain, roz "
                   f"{facts['daily_deduction']}.")
        await self.send({"t": "ui.show", "screen": "S7", "payload": await service.dashboard(self.m)})
        if intent == "LOAN_STATUS":
            await guard_template(tpl, facts, self.emit)
            return tpl, {}
        return await self._compose(intent, facts, text, tpl)

    async def h_cancel(self) -> tuple[str, dict]:
        loan = await service.active_loan(self.mid)
        if not loan:
            return "Aapka koi loan abhi chal nahi raha.", {}
        await self.send({"t": "ui.show", "screen": "S6", "payload": loan})
        return (f"Aap {day_text(date.fromisoformat(loan['cooling_off_until']))} tak bina penalty cancel kar sakte hain. Screen par 'Cancel' dabaiye. "
                f"Uske baad lender ke prepayment niyam lagenge."), {}

    async def h_handoff(self, reason: str, text: str) -> tuple[str, dict]:
        await db.execute("INSERT INTO handoffs (conversation_id, reason, target) VALUES (:c,:r,'human_agent')",
                         c=self.id, r=reason)
        await self.tool("handoff_human", lambda: _async({"reason": reason, "target": "human_agent"}))
        await self.log_event("HANDOFF", {"reason": reason})
        if reason == "HUMAN":
            self.state = "HANDOFF"
        return text, {}

    async def h_dismiss(self, intent: str) -> tuple[str, dict]:
        if self.state in ("ALERTED", "OFFERS", "KFS", "KFS_ACKED", "KFS_ACKED_CHECK", "CONSENTED"):
            await self.log_event("DECLINED", {"state": self.state, "offer_id": self.offer["id"] if self.offer else None})
            self.state, self.offer = "IDLE", None
            await self.send({"t": "ui.show", "screen": "S7", "payload": await service.dashboard(self.m)})
            return "Koi baat nahi. Jab zaroorat ho, bas puchh lijiye.", {}
        return "Theek hai.", {}

    async def _compose(self, intent: str, facts: dict, text: str, tpl: str) -> tuple[str, dict]:
        if text.startswith("[tap:"):
            await guard_template(tpl, facts, self.emit)
            return tpl, {}
        reply, meta = await compose(intent, facts, text, tpl, self.emit)
        await self.record_ai("openai" if meta["source"] == "openai" else "rules", "reply", "chat", {"i": intent, "f": facts},
                             {"reply": reply, **meta}, meta.get("ms", 0), meta["source"] != "openai")
        return reply, meta


async def _async(v: Any) -> Any:
    return v


class Hub:
    """Open sessions by merchant, so the nightly job can push alerts."""

    def __init__(self) -> None:
        self.sessions: dict[str, set[Session]] = {}

    def add(self, s: Session) -> None:
        self.sessions.setdefault(s.mid, set()).add(s)

    def remove(self, s: Session) -> None:
        self.sessions.get(s.mid, set()).discard(s)

    def for_merchant(self, mid: str) -> list[Session]:
        return list(self.sessions.get(mid, set()))

    def find(self, session_id: str) -> Optional[Session]:
        for ss in self.sessions.values():
            for s in ss:
                if s.id == session_id:
                    return s
        return None


HUB = Hub()
