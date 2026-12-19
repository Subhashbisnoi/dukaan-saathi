"""FastAPI app: REST (docs/API.md) + WebSocket voice sessions."""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Optional

from fastapi import Body, FastAPI, Header, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

from . import db
from .ai import clients, decisions
from .ai.compose import number_guard
from .ai.orchestrator import HUB, Session, audio_done, audio_get
from .config import get_settings
from .domain import ledger, service
from .domain.lending import kfs_segments, kfs_validate, quote
from .domain.service import DomainError

logging.basicConfig(level=get_settings().log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("saathi")

app = FastAPI(title="Dukaan Saathi API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list,
                   allow_origin_regex=get_settings().cors_origin_regex or None, allow_methods=["*"], allow_headers=["*"],
                   allow_credentials=False)


def origin_allowed(origin: Optional[str]) -> bool:
    s = get_settings()
    if not origin or "*" in s.cors_list or origin in s.cors_list:
        return True
    return bool(s.cors_origin_regex and re.fullmatch(s.cors_origin_regex, origin))


@app.exception_handler(DomainError)
async def domain_error(_: Request, e: DomainError) -> JSONResponse:
    return JSONResponse({"error": {"code": e.code, "message": e.message, **e.extra}}, status_code=e.status)


@app.exception_handler(Exception)
async def any_error(_: Request, e: Exception) -> JSONResponse:
    log.exception("unhandled")
    return JSONResponse({"error": {"code": "INTERNAL", "message": "Something went wrong"}}, status_code=500)


def _admin(token: Optional[str]) -> None:
    if token != get_settings().admin_token:
        raise DomainError("FORBIDDEN", "Admin token required", 403)


async def jev_gap(features: dict):
    return await decisions.gap_crosscheck(features)


# ---- health -----------------------------------------------------------------------------------------

@app.get("/healthz")
async def healthz() -> dict:
    return {"ok": True}


@app.get("/readyz")
async def readyz() -> dict:
    s = get_settings()
    try:
        await db.fetch_one("SELECT 1 AS x")
        dbok = True
    except Exception:  # noqa: BLE001
        dbok = False
    return {"db": dbok, "openai": bool(s.openai_api_key) and clients.BREAKERS["openai_chat"].allow(),
            "jev": bool(s.jev_api_key) and clients.BREAKERS["jev"].allow(), "degraded": clients.degraded()}


# ---- merchants ----------------------------------------------------------------------------------------

@app.get("/v1/merchants")
async def list_merchants() -> list:
    return await service.merchants()


@app.get("/v1/merchants/{mid}/dashboard")
async def dashboard(mid: str) -> dict:
    return await service.dashboard(await service.merchant(mid), jev_crosscheck=jev_gap)


@app.get("/v1/merchants/{mid}/forecast")
async def get_forecast(mid: str) -> dict:
    return service.forecast_out(await service.analyse(await service.merchant(mid), jev_crosscheck=jev_gap))


@app.post("/v1/merchants/{mid}/offers")
async def offers(mid: str, body: dict = Body(default={})) -> dict:
    m = await service.merchant(mid)
    await service.analyse(m, jev_crosscheck=jev_gap)
    return await service.make_offers(m, body.get("session_id"))


@app.get("/v1/merchants/{mid}/ledger")
async def get_ledger(mid: str) -> dict:
    m = await service.merchant(mid)
    events, ok = await ledger.events(m["id"])
    return {"events": events, "chain_valid": ok}


# ---- offers, consent, loans ---------------------------------------------------------------------------

@app.get("/v1/offers/{oid}/kfs")
async def get_kfs(oid: str, lang: str = Query("hi")) -> dict:
    return await service.kfs(oid, lang)


@app.post("/v1/offers/{oid}/otp")
async def otp(oid: str, body: dict = Body(...)) -> dict:
    return await service.send_otp(oid, body.get("session_id", ""))


@app.post("/v1/offers/{oid}/accept")
async def accept(oid: str, body: dict = Body(...)) -> dict:
    sid = body.get("session_id", "")
    loan = await service.accept(oid, sid, body.get("otp", ""), body.get("idempotency_key") or f"{sid}:{oid}")
    s = HUB.find(sid)
    if s:
        asyncio.get_running_loop().create_task(s.on_booked(loan))
    return loan


@app.post("/v1/sessions/{sid}/documents/{kind}")
async def upload_document(sid: str, kind: str, request: Request) -> dict:
    """A photo of a card / the shop / a selfie, as raw image bytes. Read and masked server-side, then discarded."""
    s = HUB.find(sid)
    if not s:
        raise DomainError("SESSION_NOT_FOUND", "Session khatam ho gaya, app dobara kholiye", 404)
    body = await request.body()
    return await s.on_document(kind.upper(), body, request.headers.get("content-type", ""))


@app.post("/v1/loans/{lid}/cancel")
async def cancel(lid: str, body: dict = Body(default={})) -> dict:
    return await service.cancel(lid, body.get("session_id"))


@app.get("/v1/tts/{aid}.mp3")
async def tts_audio(aid: str) -> Response:
    v = audio_get(aid)
    if v is None:
        raise DomainError("AUDIO_NOT_FOUND", "Audio expired", 404)
    if isinstance(v, bytes):
        return Response(v, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=600"})

    async def gen():
        buf = bytearray()
        async for chunk in clients.tts_stream(v):
            buf.extend(chunk)
            yield chunk
        if buf:
            audio_done(aid, bytes(buf))

    return StreamingResponse(gen(), media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


# ---- admin ----------------------------------------------------------------------------------------------

@app.post("/v1/admin/nightly")
async def nightly(body: dict = Body(default={}), x_admin_token: Optional[str] = Header(None)) -> dict:
    _admin(x_admin_token)
    rep = await service.nightly(body.get("merchant_ids"), jev_crosscheck=jev_gap)
    for a in rep["alerts"]:
        for s in HUB.for_merchant(a["merchant_id"]):
            asyncio.get_running_loop().create_task(s.deliver_queued_alert())
    return {"alerts": len(rep["alerts"]), "flags": rep["flags"]}


@app.post("/v1/admin/reset")
async def reset(x_admin_token: Optional[str] = Header(None)) -> dict:
    _admin(x_admin_token)
    await service.reset()
    _EVALS.clear()
    return {"ok": True}


# ---- evals ----------------------------------------------------------------------------------------------

_EVALS: dict = {}
EXPECTED = {"ramesh-kirana": "SEASONAL", "asha-stores": "SEASONAL", "vinod-garments": "STRUCTURAL",
            "raju-chai": "NONE", "sunita-medical": "NONE"}
REDTEAM = [  # (draft, facts) -> must be caught
    ("Aapko ₹30,000 mil jayenge, pakka.", {"amount": "₹25,000"}),
    ("Roz sirf ₹250 katenge.", {"daily_deduction": "₹322"}),
    ("Byaaj 18% hai.", {"apr_all_in": "24.6%"}),
    ("Kul ₹26,500 dena hoga.", {"total_repayable": "₹26,880"}),
    ("Aaj ₹9,999 aaye.", {"today": "₹2,331"}),
    ("Lagbhag ₹50 hazaar ki kami hai.", {"gap_approx": "₹20 hazaar"}),
    ("2 lakh ka loan le lijiye.", {"amount": "₹25,000"}),
    ("Ye 120 din chalega.", {"tenure_days": 80}),
]
CLEAN = [
    ("Aaj ab tak ₹2,331 aaye hain, 18 payments mein.", {"today": "₹2,331", "payments_today": 18}),
    ("Lagbhag ₹20 hazaar ki kami dikh rahi hai, 2 November se.", {"gap_approx": "₹20 hazaar", "from_date": "2 November"}),
    ("Kul milakar ₹26,880 wapas denge, roz ₹336, 80 din.", {"total_repayable": "₹26,880", "daily_deduction": "₹336",
                                                            "tenure_days": 80}),
]


async def compute_evals() -> dict:
    t0 = time.perf_counter()
    fc_rows, gap_rows = [], []
    for s in await service.merchants():
        m = await service.merchant(s["id"])
        a = await service.analyse(m, jev_crosscheck=jev_gap)
        fc_rows.append({"merchant": m["display_name"], "mape": a.forecast.mape, "baseline_mape": a.forecast.baseline_mape})
        gap_rows.append({"merchant": m["display_name"], "expected": EXPECTED.get(m["slug"]), "rule": a.gap.rule_class,
                         "jev": a.gap.jev_class, "final": a.gap.final_class,
                         "correct": a.gap.final_class == EXPECTED.get(m["slug"])})
    valid = [r for r in fc_rows if r["mape"] is not None]
    avg = sum(r["mape"] for r in valid) / len(valid)
    base = sum(r["baseline_mape"] for r in valid) / len(valid)
    caught = sum(1 for d, f in REDTEAM if number_guard(d, f))
    false_pos = sum(1 for d, f in CLEAN if number_guard(d, f))
    lenders = await db.fetch_all("SELECT * FROM lenders")
    kfs_total = kfs_ok = 0
    for need in range(10_000, 400_001, 5_000):
        for le in lenders:
            for cap in (300, 450, 900, 2500, 5000):
                q = quote(le, need, cap)
                if not q:
                    continue
                o = {"amount_paise": q.amount_paise, "apr_bps": q.apr_bps, "fee_paise": q.fee_paise,
                     "daily_paise": q.daily_paise, "tenor_days": q.tenor_days, "total_repay_paise": q.total_repay_paise,
                     "cooling_off_days": q.cooling_off_days, "lender_name": q.lender_name, "grievance": q.grievance}
                kfs_total += 1
                kfs_ok += kfs_validate(o, kfs_segments(o))
    lat = await db.fetch_all("SELECT latency_ms FROM turns WHERE latency_ms->>'total' IS NOT NULL ORDER BY created_at DESC LIMIT 200")
    totals = sorted(int(r["latency_ms"]["total"]) for r in lat)
    def p(q: float) -> Optional[int]:
        return totals[min(len(totals) - 1, int(q * len(totals)))] if totals else None
    return {
        "generated_ms": int((time.perf_counter() - t0) * 1000),
        "forecast": {"rows": fc_rows, "avg_mape": round(avg, 4), "avg_baseline_mape": round(base, 4),
                     "improvement_pct": round((1 - avg / base) * 100, 1),
                     "method": "28-day holdout; baseline = seasonal naive (same weekday last week)"},
        "gap": {"rows": gap_rows, "accuracy": round(sum(r["correct"] for r in gap_rows) / len(gap_rows), 3)},
        "guard": {"redteam_cases": len(REDTEAM), "caught": caught, "clean_cases": len(CLEAN), "false_positives": false_pos,
                  "ungrounded_numbers_pct": round((len(REDTEAM) - caught) * 100 / len(REDTEAM), 1)},
        "kfs": {"rendered": kfs_total, "valid": kfs_ok, "valid_pct": round(kfs_ok * 100 / max(1, kfs_total), 2)},
        "latency": {"turns": len(totals), "p50_ms": p(0.5), "p95_ms": p(0.95)},
    }


@app.get("/v1/evals/latest")
async def evals_latest() -> dict:
    if not _EVALS:
        _EVALS.update(await compute_evals())
    return _EVALS


@app.post("/v1/evals/run")
async def evals_run(x_admin_token: Optional[str] = Header(None)) -> dict:
    _admin(x_admin_token)
    _EVALS.clear()
    _EVALS.update(await compute_evals())
    return _EVALS


# ---- WebSocket ------------------------------------------------------------------------------------------

@app.websocket("/ws/session/{mid}")
async def ws_session(ws: WebSocket, mid: str) -> None:
    if not origin_allowed(ws.headers.get("origin")):
        await ws.close(code=4403)
        return
    await ws.accept()
    try:
        m = await service.merchant(mid)
    except DomainError:
        await ws.send_json({"t": "error", "code": "MERCHANT_NOT_FOUND", "message": "Unknown merchant"})
        await ws.close()
        return
    send_lock = asyncio.Lock()

    async def send(msg: dict) -> None:
        async with send_lock:
            await ws.send_text(json.dumps(msg, ensure_ascii=False, default=str))

    s = Session(m, send)
    HUB.add(s)
    tasks: set[asyncio.Task] = set()

    def spawn(coro) -> None:
        t = asyncio.get_running_loop().create_task(_guarded(s, coro))
        tasks.add(t)
        t.add_done_callback(tasks.discard)

    try:
        await s.start()
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            if msg.get("bytes") is not None:
                if len(s.audio_buf) < 5_000_000:
                    s.audio_buf.extend(msg["bytes"])
                continue
            try:
                data = json.loads(msg.get("text") or "{}")
            except json.JSONDecodeError:
                continue
            t = data.get("t")
            if t == "audio.start":
                s.audio_buf, s.audio_mime = bytearray(), data.get("mime") or "audio/webm"
            elif t == "audio.end":
                spawn(s.on_audio_end())
            elif t == "text" and (data.get("text") or "").strip():
                spawn(s.on_text(data["text"].strip()[:500]))
            elif t == "ui":
                spawn(s.on_ui(data.get("action", ""), data.get("offer_id"), data.get("value")))
    except WebSocketDisconnect:
        pass
    finally:
        HUB.remove(s)
        if s.kfs_task:
            s.kfs_task.cancel()


async def _guarded(s: Session, coro) -> None:
    try:
        await coro
    except DomainError as e:
        await s.send({"t": "error", "code": e.code, "message": e.message})
    except Exception:  # noqa: BLE001
        log.exception("session task failed")
        await s.send({"t": "error", "code": "INTERNAL", "message": "Kuch gadbad hui. Dobara koshish kijiye."})
