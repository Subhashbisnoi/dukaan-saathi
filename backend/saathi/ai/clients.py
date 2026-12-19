"""HTTP clients for Jev (decisions) and OpenAI (speech in, words out, speech out).

Neither client ever raises into a conversation: on timeout or error they return None and the caller
falls back to rules or templates (and the UI is told the service is degraded)."""
from __future__ import annotations

import hashlib
import json
import logging
import time
from typing import Any, Optional

import httpx

from ..config import get_settings

log = logging.getLogger("saathi.ai")
_http: Optional[httpx.AsyncClient] = None


def http() -> httpx.AsyncClient:
    global _http
    if _http is None:
        _http = httpx.AsyncClient(timeout=10, limits=httpx.Limits(max_connections=20))
    return _http


class Breaker:
    """Open after 3 consecutive failures; half-open after 30 s."""

    def __init__(self, name: str):
        self.name, self.fails, self.opened = name, 0, 0.0

    def allow(self) -> bool:
        return self.fails < 3 or time.time() - self.opened > 30

    def ok(self) -> None:
        self.fails = 0

    def fail(self) -> None:
        self.fails += 1
        if self.fails >= 3:
            self.opened = time.time()


BREAKERS = {k: Breaker(k) for k in ("jev", "openai_chat", "openai_asr", "openai_tts")}


def degraded() -> list[str]:
    return [k for k, b in BREAKERS.items() if b.fails >= 3]


def input_hash(v: Any) -> str:
    return hashlib.sha256(json.dumps(v, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()[:16]


# ---- Jev ------------------------------------------------------------------------------------------

async def jev(state: dict, questions: dict, timeout: Optional[float] = None) -> tuple[Optional[dict], int]:
    """POST /v1/systemone. Returns (answers | None, latency_ms)."""
    s = get_settings()
    b = BREAKERS["jev"]
    t0 = time.perf_counter()
    if not s.jev_api_key or not b.allow():
        return None, 0
    try:
        r = await http().post(f"{s.jev_base_url}/v1/systemone",
                              json={"model": s.jev_model, "state": state, "questions": questions},
                              headers={"Authorization": f"Bearer {s.jev_api_key}"},
                              timeout=timeout or s.timeout_jev_s)
        r.raise_for_status()
        b.ok()
        return r.json().get("answers"), int((time.perf_counter() - t0) * 1000)
    except Exception as e:  # noqa: BLE001
        b.fail()
        log.warning("jev failed: %s", type(e).__name__)
        return None, int((time.perf_counter() - t0) * 1000)


# ---- OpenAI ---------------------------------------------------------------------------------------

def _oa_headers() -> dict:
    return {"Authorization": f"Bearer {get_settings().openai_api_key}"}


async def chat_json(system: str, user: str, schema: dict, name: str = "reply") -> tuple[Optional[dict], int]:
    s = get_settings()
    b = BREAKERS["openai_chat"]
    t0 = time.perf_counter()
    if not s.openai_api_key or not b.allow():
        return None, 0
    try:
        r = await http().post(f"{s.openai_base_url}/chat/completions", headers=_oa_headers(), timeout=s.timeout_llm_s,
                              json={"model": s.openai_chat_model, "temperature": 0.3, "max_tokens": 220,
                                    "messages": [{"role": "system", "content": system},
                                                 {"role": "user", "content": user}],
                                    "response_format": {"type": "json_schema", "json_schema": {
                                        "name": name, "strict": True, "schema": schema}}})
        r.raise_for_status()
        b.ok()
        return json.loads(r.json()["choices"][0]["message"]["content"]), int((time.perf_counter() - t0) * 1000)
    except Exception as e:  # noqa: BLE001
        b.fail()
        log.warning("openai chat failed: %s", type(e).__name__)
        return None, int((time.perf_counter() - t0) * 1000)


async def transcribe(audio: bytes, mime: str = "audio/webm") -> tuple[Optional[str], int]:
    s = get_settings()
    b = BREAKERS["openai_asr"]
    t0 = time.perf_counter()
    if not s.openai_api_key or not b.allow() or len(audio) < 1200:
        return None, 0
    ext = "webm" if "webm" in mime else ("ogg" if "ogg" in mime else ("mp4" if "mp4" in mime else "wav"))
    prompt = ("Kirana shop owner talking to a payments speaker in Hindi or Hinglish about sales, loan offers, "
              "byaaj, kisht, KFS, OTP. Example: 'aaj kitna aaya', 'offers dikhao', 'haan le lo'.")
    for model in (s.openai_asr_model, s.openai_asr_fallback_model):
        try:
            r = await http().post(f"{s.openai_base_url}/audio/transcriptions", headers=_oa_headers(),
                                  timeout=s.timeout_asr_s,
                                  data={"model": model, "prompt": prompt, "response_format": "json"},
                                  files={"file": (f"turn.{ext}", audio, mime)})
            r.raise_for_status()
            b.ok()
            return (r.json().get("text") or "").strip(), int((time.perf_counter() - t0) * 1000)
        except Exception as e:  # noqa: BLE001
            log.warning("asr %s failed: %s", model, type(e).__name__)
    b.fail()
    return None, int((time.perf_counter() - t0) * 1000)


async def tts(text: str, timeout: Optional[float] = None) -> tuple[Optional[bytes], int]:
    s = get_settings()
    b = BREAKERS["openai_tts"]
    t0 = time.perf_counter()
    if not s.openai_api_key or not b.allow() or not text.strip():
        return None, 0
    try:
        r = await http().post(f"{s.openai_base_url}/audio/speech", headers=_oa_headers(),
                              timeout=timeout or s.timeout_tts_s,
                              json={"model": s.openai_tts_model, "voice": s.openai_tts_voice, "input": text,
                                    "response_format": "mp3",
                                    "instructions": "Speak warm, clear Hindi like a helpful shop assistant in "
                                                    "North India. Read rupee amounts slowly and clearly."})
        r.raise_for_status()
        b.ok()
        return r.content, int((time.perf_counter() - t0) * 1000)
    except Exception as e:  # noqa: BLE001
        b.fail()
        log.warning("tts failed: %s", type(e).__name__)
        return None, int((time.perf_counter() - t0) * 1000)


async def tts_stream(text: str):
    """Yield mp3 bytes as OpenAI produces them (first audio in ~0.5-1 s instead of waiting for the whole file)."""
    s = get_settings()
    b = BREAKERS["openai_tts"]
    if not s.openai_api_key or not b.allow():
        return
    try:
        async with http().stream("POST", f"{s.openai_base_url}/audio/speech", headers=_oa_headers(), timeout=30,
                                 json={"model": s.openai_tts_model, "voice": s.openai_tts_voice, "input": text,
                                       "response_format": "mp3",
                                       "instructions": "Speak warm, clear Hindi like a helpful shop assistant in "
                                                       "North India. Read rupee amounts slowly and clearly."}) as r:
            r.raise_for_status()
            async for chunk in r.aiter_bytes():
                yield chunk
        b.ok()
    except Exception as e:  # noqa: BLE001
        b.fail()
        log.warning("tts stream failed: %s", type(e).__name__)
