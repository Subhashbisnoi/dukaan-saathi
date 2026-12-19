"""Gap detection, rule classification, suitability and sizing (LLD §7.2–7.3)."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Optional

import numpy as np

from .forecast import Festival, ForecastResult, clean_weekly_slope, festival_window_mask

GAP_WINDOW = 14
REBOUND_RATIO = 0.95
DECLINE_SLOPE = -0.02
BUFFER = 1.10
STEP_RS = 5000
MIN_LOAN_RS = 10000
MIN_DAILY_RS = 100


@dataclass
class GapResult:
    gap_rs: int                      # ≥ 0, size of the shortfall
    gap_date: Optional[date]         # first day cumulative net goes negative
    rule_class: str                  # NONE | SEASONAL | STRUCTURAL
    features: dict = field(default_factory=dict)
    jev_class: Optional[str] = None
    jev_probs: Optional[dict] = None
    final_class: str = "NONE"
    suitability: Optional[dict] = None
    risk_flag: Optional[str] = None


def detect(fc: ForecastResult, outflows: list[dict], festivals: list[Festival]) -> GapResult:
    """outflows: [{day: date, amount_rs: int, kind: str}] planned by the merchant."""
    days = [d.date() for d in fc.yhat.index[:GAP_WINDOW]]
    inflow = fc.yhat.to_numpy()[:GAP_WINDOW]
    out = np.zeros(GAP_WINDOW)
    for o in outflows:
        k = (o["day"] - fc.as_of).days - 1
        if 0 <= k < GAP_WINDOW:
            out[k] += o["amount_rs"]
    net = inflow - out
    cum = np.cumsum(net)
    net14 = float(cum[-1])
    gap_date = None
    neg = np.where(cum < 0)[0]
    if len(neg) and net14 < 0:
        gap_date = days[int(neg[0])]

    hist = fc.history
    clean = hist[~festival_window_mask(hist.index, festivals)].iloc[-28:]
    pre = float(clean.mean())
    post = float(fc.yhat.iloc[15:30].mean())
    slope = clean_weekly_slope(hist, festivals)
    rebound = post >= REBOUND_RATIO * pre
    features = {
        "inflow_14_rs": round(float(inflow.sum())), "outflow_14_rs": round(float(out.sum())),
        "net_14_rs": round(net14), "min_cum_net_rs": round(float(cum.min())),
        "pre_avg_rs": round(pre), "post_avg_rs": round(post),
        "slope_pct_per_week": round(slope * 100, 2), "rebound": bool(rebound),
    }
    # LLD §7.2: the gap is the 14-day net shortfall (planned outflows minus expected inflow).
    shortfall = max(0.0, -net14)
    if shortfall <= 0:
        return GapResult(0, None, "NONE", features, final_class="NONE")
    rule = "STRUCTURAL" if (slope < DECLINE_SLOPE or not rebound) else "SEASONAL"
    return GapResult(round(shortfall), gap_date, rule, features)


def finalize(g: GapResult, jev_class: Optional[str], jev_probs: Optional[dict]) -> GapResult:
    """SEASONAL only if the rules and Jev agree (or Jev is unavailable and rules say SEASONAL)."""
    g.jev_class, g.jev_probs = jev_class, jev_probs
    if g.rule_class == "NONE":
        g.final_class = "NONE"
    elif g.rule_class == "SEASONAL" and jev_class in ("SEASONAL", None):
        g.final_class = "SEASONAL"
    else:
        g.final_class = "STRUCTURAL"
    if g.final_class == "STRUCTURAL":
        g.risk_flag = ("Business trend is declining" if g.features.get("slope_pct_per_week", 0) < DECLINE_SLOPE * 100
                       else "Sales are not expected to recover after the gap")
    return g


def suitability(g: GapResult, vintage_months: int, opted_in: bool, has_active_loan: bool,
                repay_cap: float = 0.18) -> dict:
    reasons: list[str] = []
    if g.final_class != "SEASONAL":
        reasons.append("GAP_NOT_SEASONAL" if g.final_class == "STRUCTURAL" else "NO_GAP")
    if not opted_in:
        reasons.append("NOT_OPTED_IN")
    if vintage_months < 6:
        reasons.append("VINTAGE_UNDER_6_MONTHS")
    if has_active_loan:
        reasons.append("ACTIVE_LOAN")
    need = max(MIN_LOAN_RS, math.ceil(g.gap_rs * BUFFER / STEP_RS) * STEP_RS) if g.gap_rs else None
    max_daily = math.floor(g.features.get("post_avg_rs", 0) * repay_cap)
    if max_daily < MIN_DAILY_RS:
        reasons.append("REPAYMENT_CAPACITY_TOO_LOW")
    return {"passed": not reasons, "reasons": reasons, "need_rs": need, "max_daily_rs": max_daily}


def next_days(start: date, n: int) -> list[date]:
    return [start + timedelta(days=i) for i in range(n)]
