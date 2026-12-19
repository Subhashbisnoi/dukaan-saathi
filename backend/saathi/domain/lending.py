"""Mock multi-lender marketplace, neutral ranking (LLD §7.4) and the KFS renderer/validator."""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional

from ..money import inr, pct

RANKING_RULE = ("Sorted by total cost to you (interest + fees), lowest first. "
                "Ties: lower APR, then lender id. No lender pays for placement.")
TENOR_STEP = 10
TENOR_MIN, TENOR_MAX = 60, 365
KFS_TEMPLATE_VERSION = "kfs-hi.v1"


@dataclass
class Quote:
    lender_id: str
    lender_name: str
    cooling_off_days: int
    grievance: str
    amount_paise: int
    apr_bps: int          # all-in APR incl. fee (what the KFS shows)
    nominal_bps: int      # lender's quoted rate on reducing balance
    tenor_days: int
    daily_paise: int
    fee_paise: int
    total_repay_paise: int
    total_cost_paise: int  # interest + fee
    rank: int = 0


def _annuity_daily(principal: float, annual_rate: float, days: int) -> float:
    r = annual_rate / 365
    return principal * r / (1 - (1 + r) ** (-days)) if r > 0 else principal / days


def _all_in_apr(net_disbursed: float, daily: float, days: int) -> float:
    """Annual rate r such that the PV of `days` daily payments equals the net amount received (bisection)."""
    lo, hi = 0.0, 5.0
    for _ in range(80):
        mid = (lo + hi) / 2
        r = mid / 365
        pv = daily * (1 - (1 + r) ** (-days)) / r if r > 0 else daily * days
        lo, hi = (mid, hi) if pv > net_disbursed else (lo, mid)
    return (lo + hi) / 2


def quote(lender: dict, need_rs: int, max_daily_rs: int) -> Optional[Quote]:
    """Shortest tenor (in 10-day steps) whose daily repayment fits under max_daily."""
    rate = lender["apr_bps"] / 10_000
    for days in range(TENOR_MIN, TENOR_MAX + 1, TENOR_STEP):
        daily = math.ceil(_annuity_daily(need_rs, rate, days))
        if daily <= max_daily_rs:
            fee = round(need_rs * lender["fee_bps"] / 10_000)
            repay = daily * days
            apr = _all_in_apr(need_rs - fee, daily, days)
            return Quote(lender["id"], lender["name"], lender["cooling_off_days"], lender["grievance"],
                         need_rs * 100, round(apr * 10_000), lender["apr_bps"], days, daily * 100, fee * 100,
                         repay * 100, (repay - need_rs + fee) * 100)
    return None


def rank(quotes: list[Quote]) -> list[Quote]:
    out = sorted(quotes, key=lambda q: (q.total_cost_paise, q.apr_bps, q.lender_id))
    for i, q in enumerate(out, start=1):
        q.rank = i
    return out


# ---- KFS -------------------------------------------------------------------------------------------

def kfs_segments(o: dict) -> list[dict]:
    """o: offer row joined with lender. All numbers come from the offer; the template is fixed text."""
    amount, daily, fee, repay = o["amount_paise"], o["daily_paise"], o["fee_paise"], o["total_repay_paise"]
    return [
        {"field": "lender", "label_hi": "Lender", "label_en": "Lender", "value_text": o["lender_name"],
         "speech_hi": f"Yeh loan {o['lender_name']} dega. Paytm sirf madad kar raha hai, loan lender ka hai."},
        {"field": "amount", "label_hi": "Loan rakam", "label_en": "Loan amount", "value_text": inr(amount),
         "speech_hi": f"Loan ki rakam {inr(amount)} hai."},
        {"field": "apr", "label_hi": "Saalana byaaj (APR, sab milakar)", "label_en": "APR (all-in)",
         "value_text": pct(o["apr_bps"]),
         "speech_hi": f"Saalana byaaj, fees milakar, {pct(o['apr_bps'])} hai."},
        {"field": "fee", "label_hi": "Processing fee", "label_en": "Processing fee", "value_text": inr(fee),
         "speech_hi": f"Processing fee {inr(fee)} hai, jo loan ki rakam se kategi."},
        {"field": "daily", "label_hi": "Roz ki kisht", "label_en": "Daily repayment", "value_text": inr(daily),
         "speech_hi": f"Har din aapki settlement se {inr(daily)} katenge."},
        {"field": "tenor", "label_hi": "Muddat", "label_en": "Tenure", "value_text": f"{o['tenor_days']} din",
         "speech_hi": f"Yeh {o['tenor_days']} din chalega."},
        {"field": "total_repay", "label_hi": "Kul wapasi", "label_en": "Total repayable", "value_text": inr(repay),
         "speech_hi": f"Kul milakar aap {inr(repay)} wapas denge."},
        {"field": "cooling_off", "label_hi": "Cooling-off", "label_en": "Cooling-off period",
         "value_text": f"{o['cooling_off_days']} din",
         "speech_hi": f"{o['cooling_off_days']} din ke andar aap bina penalty ke loan cancel kar sakte hain."},
        {"field": "grievance", "label_hi": "Shikayat", "label_en": "Grievance", "value_text": o["grievance"],
         "speech_hi": "Shikayat ke liye lender ka number screen par hai."},
    ]


def kfs_validate(o: dict, segments: list[dict]) -> bool:
    """Recompute every numeric field and check the rendered text matches the offer exactly."""
    expect = {"amount": inr(o["amount_paise"]), "apr": pct(o["apr_bps"]), "fee": inr(o["fee_paise"]),
              "daily": inr(o["daily_paise"]), "tenor": f"{o['tenor_days']} din",
              "total_repay": inr(o["total_repay_paise"]), "cooling_off": f"{o['cooling_off_days']} din"}
    by = {s["field"]: s for s in segments}
    if o["daily_paise"] * o["tenor_days"] != o["total_repay_paise"]:
        return False
    return all(by[k]["value_text"] == v and v in by[k]["speech_hi"] for k, v in expect.items())
