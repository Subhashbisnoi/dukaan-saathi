"""Async database access (SQLAlchemy Core + asyncpg). Queries live next to the domain code."""
from __future__ import annotations

from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncConnection, create_async_engine

from .config import get_settings

_engine: Optional[AsyncEngine] = None


def engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = create_async_engine(get_settings().database_url, pool_size=5, max_overflow=5, pool_pre_ping=True)
    return _engine


async def fetch_all(sql: str, conn: Optional[AsyncConnection] = None, **params: Any) -> list[dict]:
    if conn is not None:
        res = await conn.execute(text(sql), params)
        return [dict(r._mapping) for r in res]
    async with engine().connect() as c:
        res = await c.execute(text(sql), params)
        return [dict(r._mapping) for r in res]


async def fetch_one(sql: str, conn: Optional[AsyncConnection] = None, **params: Any) -> Optional[dict]:
    rows = await fetch_all(sql, conn, **params)
    return rows[0] if rows else None


async def execute(sql: str, conn: Optional[AsyncConnection] = None, **params: Any) -> None:
    if conn is not None:
        await conn.execute(text(sql), params)
        return
    async with engine().begin() as c:
        await c.execute(text(sql), params)
