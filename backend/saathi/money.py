"""Money helpers. Internally everything is integer paise."""
from __future__ import annotations


def rupees(paise: int) -> int:
    return int(round(paise / 100))


def inr(paise: int, symbol: bool = True) -> str:
    """Indian grouping: 194500_00 -> '₹1,94,500'."""
    r = rupees(paise)
    neg, r = r < 0, abs(r)
    s = str(r)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups) + "," + tail
    return ("-" if neg else "") + ("₹" if symbol else "") + s


def pct(bps: int) -> str:
    v = bps / 100
    return f"{v:.1f}%".replace(".0%", "%")


_ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
         "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]


def _two(n: int) -> str:
    return _ONES[n] if n < 20 else (_TENS[n // 10] + ("-" + _ONES[n % 10] if n % 10 else ""))


def words_en(paise: int) -> str:
    """Indian-system words: 3000000 paise -> 'thirty thousand rupees'."""
    n = rupees(paise)
    if n == 0:
        return "zero rupees"
    parts = []
    for unit, size in (("crore", 10_000_000), ("lakh", 100_000), ("thousand", 1000)):
        if n >= size:
            parts.append(f"{_two(n // size) if n // size < 100 else str(n // size)} {unit}")
            n %= size
    if n >= 100:
        parts.append(f"{_ONES[n // 100]} hundred")
        n %= 100
    if n:
        parts.append(_two(n))
    return " ".join(parts) + " rupees"
