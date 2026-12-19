"""PII shield: find and mask personal identifiers before text reaches an AI model, a log or the database.

Rules (UIDAI / DPDP / RBI digital lending):
- An Aadhaar number is never stored or shown in full: only the last 4 digits ("XXXX XXXX 1234").
- AI models (ASR text → intent, reply drafting, field extraction) only ever see masked text.
- The raw value lives only in the in-memory vault for the length of the application, keyed by a token,
  and is handed to the verifying provider (UIDAI / NSDL / bank) directly, never to a model.
- What we persist is the masked value plus a keyed hash (to detect re-use), never the raw value.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from typing import Optional

# Verhoeff tables (Aadhaar check digit)
_D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
      [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
      [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
      [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]]
_P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
      [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
      [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]]


def verhoeff_ok(num: str) -> bool:
    c = 0
    for i, ch in enumerate(reversed(num)):
        c = _D[c][_P[i % 8][int(ch)]]
    return c == 0


def verhoeff_digit(num: str) -> str:
    """The check digit to append to `num` (used by the demo to make valid synthetic Aadhaar numbers)."""
    c = 0
    for i, ch in enumerate(reversed(num)):
        c = _D[c][_P[(i + 1) % 8][int(ch)]]
    inv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9]
    return str(inv[c])


@dataclass
class Found:
    kind: str     # AADHAAR | PAN | MOBILE | ACCOUNT | IFSC | EMAIL | VID
    raw: str
    masked: str
    start: int
    end: int


def _digits(s: str) -> str:
    return re.sub(r"\D", "", s)


_SEP = r"[ \-]?"
_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("VID", re.compile(r"(?<!\d)\d{4}" + _SEP + r"\d{4}" + _SEP + r"\d{4}" + _SEP + r"\d{4}(?!\d)")),
    ("AADHAAR", re.compile(r"(?<!\d)[2-9]\d{3}" + _SEP + r"\d{4}" + _SEP + r"\d{4}(?!\d)")),
    ("PAN", re.compile(r"\b[A-Za-z]{3}[PCHABGJLFTpchabgjlft][A-Za-z]\d{4}[A-Za-z]\b")),
    ("IFSC", re.compile(r"\b[A-Za-z]{4}0[A-Za-z0-9]{6}\b")),
    ("EMAIL", re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b")),
    ("MOBILE", re.compile(r"(?<!\d)(?:\+?91[ \-]?)?[6-9]\d{4}[ \-]?\d{5}(?!\d)")),
    ("ACCOUNT", re.compile(r"(?i)(?:a/?c|account|khata|khaata)\D{0,12}(\d{9,18})")),
]


def _mask(kind: str, raw: str) -> str:
    d = _digits(raw)
    if kind == "AADHAAR":
        return f"XXXX XXXX {d[-4:]}"
    if kind == "VID":
        return f"XXXX XXXX XXXX {d[-4:]}"
    if kind == "PAN":
        r = raw.upper()
        return f"{r[:2]}XXXXX{r[-3:]}"  # first 2 and last 3, like lenders' masked display
    if kind == "MOBILE":
        return f"XXXXXX{d[-4:]}"
    if kind == "ACCOUNT":
        return f"XXXX{d[-4:]}"
    if kind == "IFSC":
        return raw[:4].upper() + "0XXXXXX"
    if kind == "EMAIL":
        user, _, dom = raw.partition("@")
        return f"{user[:1]}***@{dom}"
    return "[REDACTED]"


def scan(text: str) -> list[Found]:
    """All identifiers in `text`, longest/most specific first, non-overlapping."""
    found: list[Found] = []
    taken: list[tuple[int, int]] = []

    def free(a: int, b: int) -> bool:
        return all(b <= s or a >= e for s, e in taken)

    for kind, rx in _PATTERNS:
        for m in rx.finditer(text):
            if kind == "ACCOUNT":
                a, b = m.span(1)
            else:
                a, b = m.span()
            raw = text[a:b]
            if kind == "AADHAAR" and not verhoeff_ok(_digits(raw)):
                continue
            if not free(a, b):
                continue
            taken.append((a, b))
            found.append(Found(kind, raw, _mask(kind, raw), a, b))
    return sorted(found, key=lambda f: f.start)


_OTP = re.compile(r"(?<!\d)\d{4,8}(?!\d)")


def mask_text(text: str, otp: bool = False) -> tuple[str, list[Found]]:
    """Text safe to send to a model or store: each identifier replaced by its masked form in brackets.
    otp=True (while an application is open) also hides bare 4-8 digit codes: an OTP must never be said aloud."""
    items = scan(text)
    if otp:
        taken = [(f.start, f.end) for f in items]
        for mm in _OTP.finditer(text):
            if not any(a <= mm.start() < b for a, b in taken):
                items.append(Found("OTP", mm.group(0), "•" * len(mm.group(0)), mm.start(), mm.end()))
        items.sort(key=lambda f: f.start)
    out, pos = [], 0
    for f in items:
        out.append(text[pos:f.start])
        out.append(f"[{f.kind} {f.masked}]")
        pos = f.end
    out.append(text[pos:])
    return "".join(out), items


# ---- vault: raw values for the life of an application, never persisted, never sent to a model -----------
_KEY = secrets.token_bytes(32)          # per process; tokens are not meant to outlive the demo session
_VAULT: dict[str, str] = {}


def fingerprint(raw: str) -> str:
    """Keyed hash for de-duplication / fraud checks. Not reversible without the key."""
    return hmac.new(_KEY, _digits(raw).encode() or raw.encode(), hashlib.sha256).hexdigest()[:24]


def vault_put(kind: str, raw: str) -> str:
    tok = f"tok_{kind.lower()}_{secrets.token_hex(6)}"
    _VAULT[tok] = raw
    return tok


def vault_get(tok: str) -> Optional[str]:
    return _VAULT.get(tok)


def vault_drop(tok: str) -> None:
    _VAULT.pop(tok, None)


def public(items: list[Found]) -> list[dict]:
    """What may leave the server about found PII: kind and masked form only."""
    return [{"kind": f.kind, "masked": f.masked} for f in items]
