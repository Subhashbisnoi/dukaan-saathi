"""Unit tests for the deterministic core: money, sizing, ranking, KFS, number guard, ledger hash."""
from datetime import date

import numpy as np
import pandas as pd

from saathi.ai.compose import extract_numbers, number_guard
from saathi.domain import gap as G
from saathi.domain.forecast import Festival, forecast
from saathi.domain.ledger import GENESIS, chain_hash
from saathi.domain.lending import kfs_segments, kfs_validate, quote, rank
from saathi.money import inr, pct, words_en

LENDERS = [
    {"id": "lender_a", "name": "A", "apr_bps": 2100, "fee_bps": 200, "cooling_off_days": 3, "grievance": "g"},
    {"id": "lender_b", "name": "B", "apr_bps": 2400, "fee_bps": 100, "cooling_off_days": 3, "grievance": "g"},
]


def test_inr_indian_grouping():
    assert inr(19450000) == "₹1,94,500"
    assert inr(2500000) == "₹25,000"
    assert inr(99900) == "₹999"
    assert inr(1000000000) == "₹1,00,00,000"
    assert pct(2160) == "21.6%" and pct(2100) == "21%"
    assert words_en(2500000) == "twenty-five thousand rupees"


def test_quote_respects_repayment_cap_and_ranks_by_total_cost():
    qs = rank([quote(le, 25000, 413) for le in LENDERS])
    assert all(q.daily_paise <= 41300 for q in qs)
    assert [q.rank for q in qs] == [1, 2]
    assert qs[0].total_cost_paise <= qs[1].total_cost_paise
    for q in qs:
        assert q.total_repay_paise == q.daily_paise * q.tenor_days
        assert q.apr_bps > q.nominal_bps  # all-in APR includes the fee


def test_quote_returns_none_when_cap_impossible():
    assert quote(LENDERS[0], 300000, 500) is None


def test_kfs_validator_catches_tampering():
    q = quote(LENDERS[0], 25000, 413)
    o = {"amount_paise": q.amount_paise, "apr_bps": q.apr_bps, "fee_paise": q.fee_paise, "daily_paise": q.daily_paise,
         "tenor_days": q.tenor_days, "total_repay_paise": q.total_repay_paise, "cooling_off_days": 3,
         "lender_name": "A", "grievance": "g"}
    segs = kfs_segments(o)
    assert kfs_validate(o, segs)
    segs[4]["speech_hi"] = segs[4]["speech_hi"].replace(inr(o["daily_paise"]), "₹1")
    assert not kfs_validate(o, segs)


def test_number_guard():
    assert extract_numbers("₹20 hazaar aur 2 lakh, 21.6%")[0][1] == 20000
    assert number_guard("Aaj ₹2,176 aaye", {"today": "₹2,176"}) == []
    assert number_guard("Aaj ₹9,999 aaye", {"today": "₹2,176"}) == ["9,999"]
    assert number_guard("Byaaj 18% hai", {"apr": "21.6%"}) == ["18%"]
    assert number_guard("2 options hain", {}) == []  # small list markers allowed


def test_gap_final_needs_rules_and_jev_to_agree():
    g = G.GapResult(20000, date(2026, 11, 2), "SEASONAL", {"slope_pct_per_week": 0.1, "post_avg_rs": 2300})
    assert G.finalize(g, "SEASONAL", {}).final_class == "SEASONAL"
    g = G.GapResult(20000, date(2026, 11, 2), "SEASONAL", {"slope_pct_per_week": 0.1, "post_avg_rs": 2300})
    assert G.finalize(g, "STRUCTURAL", {}).final_class == "STRUCTURAL"
    g = G.GapResult(20000, date(2026, 11, 2), "SEASONAL", {"slope_pct_per_week": 0.1, "post_avg_rs": 2300})
    assert G.finalize(g, None, None).final_class == "SEASONAL"  # Jev down: rules only


def test_sizing():
    g = G.GapResult(20486, date(2026, 11, 2), "SEASONAL", {"post_avg_rs": 2298}, final_class="SEASONAL")
    s = G.suitability(g, 46, True, False)
    assert s == {"passed": True, "reasons": [], "need_rs": 25000, "max_daily_rs": 413}
    assert "ACTIVE_LOAN" in G.suitability(g, 46, True, True)["reasons"]
    assert "VINTAGE_UNDER_6_MONTHS" in G.suitability(g, 3, True, False)["reasons"]


def test_ledger_hash_is_deterministic_and_chained():
    h1 = chain_hash(GENESIS, 1, "KFS_ACK", {"b": 1, "a": "x"}, "2026-10-29T10:00:00Z")
    assert h1 == chain_hash(GENESIS, 1, "KFS_ACK", {"a": "x", "b": 1}, "2026-10-29T10:00:00Z")
    assert h1 != chain_hash(GENESIS, 1, "KFS_ACK", {"a": "y", "b": 1}, "2026-10-29T10:00:00Z")


def test_forecast_learns_festival_uplift():
    rng = np.random.default_rng(1)
    days = pd.date_range("2025-10-30", "2026-10-29", freq="D")
    fest = [Festival(date(2026, 3, 4), "Holi", 35), Festival(date(2026, 8, 28), "Raksha Bandhan", 25),
            Festival(date(2026, 11, 8), "Diwali", 60)]
    base = 2000 * (1 + 0.15 * (days.dayofweek >= 5)) * rng.uniform(0.95, 1.05, len(days))
    for f in fest[:2]:  # last year's festivals lift the 7 days before them
        for k in range(1, 8):
            i = days.get_loc(pd.Timestamp(f.day) - pd.Timedelta(days=k))
            base[i] *= 1 + (f.uplift_pct / 100) * (8 - k) / 7
    fc = forecast(pd.Series(base, index=days), fest, date(2026, 10, 29))
    pre_diwali = fc.yhat[pd.Timestamp("2026-11-07")]
    normal = fc.yhat[pd.Timestamp("2026-11-20")]
    assert pre_diwali > normal * 1.2
    assert fc.mape is not None and fc.mape < 0.1
