"""Append-only, hash-chained consent ledger (LLD §6). Spec matches backend/db/seed.py."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import text

from .. import db

GENESIS = "0" * 64


def canonical_json(v: Any) -> str:
    return json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def chain_hash(prev: str, seq: int, etype: str, payload: dict, ts: str) -> str:
    return hashlib.sha256(f"{prev}|{seq}|{etype}|{canonical_json(payload)}|{ts}".encode()).hexdigest()


def ts_str(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


async def append(merchant_id: str, etype: str, payload: dict, session_id: Optional[str] = None) -> dict:
    """Serialised per merchant with an advisory lock so seq and prev_hash never race."""
    async with db.engine().begin() as conn:
        await conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:m))"), {"m": str(merchant_id)})
        last = (await conn.execute(text(
            "SELECT seq, hash FROM consent_events WHERE merchant_id=:m ORDER BY seq DESC LIMIT 1"),
            {"m": merchant_id})).first()
        seq = (last.seq + 1) if last else 1
        prev = last.hash if last else GENESIS
        now = datetime.now(timezone.utc).replace(microsecond=0)
        ts = ts_str(now)
        h = chain_hash(prev, seq, etype, payload, ts)
        await conn.execute(text(
            "INSERT INTO consent_events (merchant_id, seq, type, payload, session_id, prev_hash, hash, ts) "
            "VALUES (:m, :seq, :type, CAST(:payload AS jsonb), :sid, :prev, :hash, :ts)"),
            {"m": merchant_id, "seq": seq, "type": etype, "payload": canonical_json(payload),
             "sid": session_id, "prev": prev, "hash": h, "ts": now})
    return {"seq": seq, "type": etype, "payload": payload, "session_id": session_id,
            "prev_hash": prev, "hash": h, "ts": ts}


async def events(merchant_id: str) -> tuple[list[dict], bool]:
    rows = await db.fetch_all(
        "SELECT seq, type, payload, session_id::text AS session_id, prev_hash, hash, ts "
        "FROM consent_events WHERE merchant_id=:m ORDER BY seq", m=merchant_id)
    prev, ok = GENESIS, True
    out = []
    for r in rows:
        ts = ts_str(r["ts"])
        ok = ok and r["prev_hash"] == prev and chain_hash(prev, r["seq"], r["type"], r["payload"], ts) == r["hash"]
        prev = r["hash"]
        out.append({**r, "ts": ts})
    return out, ok


async def session_types(merchant_id: str, session_id: str) -> list[dict]:
    return await db.fetch_all(
        "SELECT type, payload FROM consent_events WHERE merchant_id=:m AND session_id=:s ORDER BY seq",
        m=merchant_id, s=session_id)
