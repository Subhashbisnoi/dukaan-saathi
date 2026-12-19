"""Reply composition: OpenAI phrases, NumberGuard + Jev policy check, templates as the safe fallback."""
from __future__ import annotations

import re
from typing import Any, Optional

from . import clients, decisions

SYSTEM = """You are Dukaan Saathi, an AI voice assistant on a small shop's payment speaker in North India.
Speak in simple Hinglish (Hindi in Latin script, a few English words are fine). Max 2 short spoken sentences.
Rules you must never break:
- Use ONLY numbers present in FACTS, written exactly as the FACTS display them (e.g. "₹20,486", "₹20 hazaar", "22.6%"). Never compute, round or invent a number.
- Never promise approval. Never offer to change interest or fees. Never recommend or favour one lender; offers are ranked by total cost only.
- No financial, legal or tax advice beyond FACTS. If FACTS cannot answer, say so and offer a human.
- Address the merchant respectfully with "aap". Do not greet at length.
Return JSON {"reply": string, "numbers_used": [string]} listing every number you used."""

SCHEMA = {"type": "object", "additionalProperties": False, "required": ["reply", "numbers_used"],
          "properties": {"reply": {"type": "string"}, "numbers_used": {"type": "array", "items": {"type": "string"}}}}

_NUM = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(k\b|K\b|lakh|lac|hazaar|hazar|hajar|thousand|crore|%)?", re.IGNORECASE)
_MULT = {"k": 1e3, "hazaar": 1e3, "hazar": 1e3, "hajar": 1e3, "thousand": 1e3, "lakh": 1e5, "lac": 1e5, "crore": 1e7}


def extract_numbers(text: str) -> list[tuple[str, float]]:
    out = []
    for m in _NUM.finditer(text):
        raw, unit = m.group(1), (m.group(2) or "").lower()
        try:
            v = float(raw.replace(",", ""))
        except ValueError:
            continue
        if unit in _MULT:
            v *= _MULT[unit]
        out.append((m.group(0).strip(), round(v, 1)))
    return out


def allowed_values(facts: Any) -> set[float]:
    vals: set[float] = set()

    def walk(x: Any) -> None:
        if isinstance(x, bool):
            return
        if isinstance(x, (int, float)):
            vals.add(round(float(x), 1))
        elif isinstance(x, str):
            for _, v in extract_numbers(x):
                vals.add(v)
        elif isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, (list, tuple)):
            for v in x:
                walk(v)

    walk(facts)
    return vals


def number_guard(reply: str, facts: dict) -> list[str]:
    """Numbers in the reply that are not in FACTS (small list markers ≤ 3 are allowed)."""
    allowed = allowed_values(facts)
    return [raw for raw, v in extract_numbers(reply) if v not in allowed and not (v <= 3 and float(v).is_integer())]


async def compose(intent: str, facts: dict, utterance: str, template: str, emit) -> tuple[str, dict]:
    """Returns (reply, meta). emit(msg) streams panel events. Template is pre-approved and always safe."""
    meta: dict = {"source": "template", "ms": 0}
    for attempt in range(2):
        hint = "" if attempt == 0 else "\nYour previous draft broke a rule. Use only FACTS numbers, stay neutral."
        out, ms = await clients.chat_json(SYSTEM, f"INTENT: {intent}\nMERCHANT SAID: {utterance}\nFACTS: {facts}{hint}",
                                          SCHEMA)
        meta["ms"] += ms
        if not out:
            break
        draft = out["reply"].strip()
        bad = number_guard(draft, facts)
        pol = await decisions.policy(draft, facts)
        meta["policy_ms"] = meta.get("policy_ms", 0) + pol.ms
        blocked = [k for k, v in pol.probs.items() if v >= 0.5]
        emit({"t": "panel.guard", "number": "fail" if bad else "pass", "violations": bad, "policy": pol.probs,
              "policy_source": pol.source, "action": "pass" if not (bad or blocked) else
              ("regenerated" if attempt == 0 else "template")})
        if not bad and not blocked:
            meta["source"] = "openai"
            return draft, meta
    if meta["source"] == "template" and meta["ms"] == 0:
        emit({"t": "panel.guard", "number": "pass", "violations": [], "policy": {}, "action": "template"})
    return template, meta


async def guard_template(reply: str, facts: dict, emit) -> None:
    """Templates are pre-approved; still run the number guard so the panel shows the check."""
    bad = number_guard(reply, facts)
    emit({"t": "panel.guard", "number": "fail" if bad else "pass", "violations": bad, "policy": {},
          "action": "template"})


def first_digits(text: str) -> list[str]:
    return [m.group(0) for m in re.finditer(r"₹\s?[\d,]+", text)]
