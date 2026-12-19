"""30-day cash-inflow forecast (LLD §7.1). Python computes; no model ever invents a number."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Optional

import numpy as np
import pandas as pd

MODEL_VERSION = "fest-ols-weekday-trend.v1"
HORIZON = 30
BIG_FESTIVALS = {"Diwali", "Holi"}


@dataclass
class Festival:
    day: date
    name: str
    uplift_pct: int


@dataclass
class ForecastResult:
    as_of: date
    model_version: str
    history: pd.Series            # rupees, indexed by date (full history)
    yhat: pd.Series               # rupees, next HORIZON days
    lo: pd.Series
    hi: pd.Series
    drivers: list[dict] = field(default_factory=list)
    mape: Optional[float] = None
    baseline_mape: Optional[float] = None


def festival_features(days: pd.DatetimeIndex, festivals: list[Festival]) -> pd.DataFrame:
    """Exogenous regressors: pre-festival ramp (weighted by uplift), festival day, post-big-festival lull."""
    lead = np.zeros(len(days))
    fday = np.zeros(len(days))
    post = np.zeros(len(days))
    for i, d in enumerate(days.date):
        for f in festivals:
            k = (f.day - d).days
            if 1 <= k <= 7:
                lead[i] += (f.uplift_pct / 100) * (8 - k) / 7
            elif k == 0:
                fday[i] = 1
            elif f.name in BIG_FESTIVALS and -3 <= k <= -1:
                post[i] = 1
    return pd.DataFrame({"fest_lead": lead, "fest_day": fday, "fest_post": post}, index=days)


def festival_window_mask(days: pd.DatetimeIndex, festivals: list[Festival]) -> np.ndarray:
    """True on days distorted by a festival (used to compute clean baselines)."""
    x = festival_features(days, festivals)
    return ((x["fest_lead"] > 0) | (x["fest_day"] > 0) | (x["fest_post"] > 0)).to_numpy()


TREND_WINDOW = 84  # days; recent-trend hinge


def _design(days: pd.DatetimeIndex, festivals: list[Festival], t0: pd.Timestamp, hinge_start: pd.Timestamp) -> np.ndarray:
    """Columns: intercept, 6 weekday dummies, festival lead/day/post, recent trend (weeks since hinge)."""
    x = festival_features(days, festivals)
    dow = days.dayofweek.to_numpy()
    cols = [np.ones(len(days))]
    cols += [(dow == k).astype(float) for k in range(1, 7)]
    cols += [x["fest_lead"].to_numpy(), x["fest_day"].to_numpy(), x["fest_post"].to_numpy()]
    cols.append(np.clip((days - hinge_start).days.to_numpy() / 7.0, 0, None))
    return np.column_stack(cols)


def _fit_predict(y: pd.Series, festivals: list[Festival], fut_idx: pd.DatetimeIndex):
    """Festival-aware log-linear regression (weekday + festival + recent trend). Returns (mean, lo80, hi80, name).

    Chosen over SARIMAX after a backtest: it learns last year's festival uplift directly and is ~100x faster.
    Holt-Winters is the fallback if the fit fails."""
    try:
        ok = y.to_numpy() > 0
        hinge = y.index[-1] - pd.Timedelta(days=TREND_WINDOW)
        X = _design(y.index, festivals, y.index[0], hinge)[ok]
        ly = np.log(y.to_numpy()[ok])
        beta, *_ = np.linalg.lstsq(X, ly, rcond=None)
        resid = ly - X @ beta
        sigma = float(np.std(resid))
        Xf = _design(fut_idx, festivals, y.index[0], hinge)
        # damp the trend into the future so one bad quarter does not run away
        Xf[:, -1] = X[:, -1].max() + 0.5 * (Xf[:, -1] - X[:, -1].max())
        lf = Xf @ beta
        smear = float(np.mean(np.exp(resid)))
        mean = np.exp(lf) * smear
        return mean, np.exp(lf - 1.2816 * sigma), np.exp(lf + 1.2816 * sigma), "fest-ols"
    except Exception:  # noqa: BLE001  fallback by design
        from statsmodels.tsa.holtwinters import ExponentialSmoothing

        r = ExponentialSmoothing(y, trend="add", seasonal="add", seasonal_periods=7).fit()
        mean = r.forecast(len(fut_idx)).to_numpy()
        sd = float(np.std(r.resid)) * 1.2816
        return mean, mean - sd, mean + sd, "holtwinters"


def seasonal_naive(y: pd.Series, steps: int) -> np.ndarray:
    last_week = y.iloc[-7:].to_numpy()
    return np.array([last_week[i % 7] for i in range(steps)])


def mape(actual: np.ndarray, pred: np.ndarray) -> float:
    a = np.asarray(actual, dtype=float)
    p = np.asarray(pred, dtype=float)
    ok = a > 0
    return float(np.mean(np.abs(a[ok] - p[ok]) / a[ok]))


def forecast(history_rs: pd.Series, festivals: list[Festival], as_of: date, backtest: bool = True) -> ForecastResult:
    """history_rs: daily inflow in rupees indexed by DatetimeIndex, ending at as_of."""
    y = history_rs.asfreq("D").fillna(0.0)
    if len(y) < 90:
        raise ValueError("INSUFFICIENT_HISTORY")
    fut_idx = pd.date_range(pd.Timestamp(as_of) + timedelta(days=1), periods=HORIZON, freq="D")
    x_fut = festival_features(fut_idx, festivals)
    mean, lo, hi, kind = _fit_predict(y, festivals, fut_idx)
    mean, lo, hi = np.clip(mean, 0, None), np.clip(lo, 0, None), np.clip(hi, 0, None)
    res = ForecastResult(as_of=as_of, model_version=MODEL_VERSION if kind == "fest-ols" else "holtwinters-add7.v1",
                         history=y, yhat=pd.Series(mean, index=fut_idx), lo=pd.Series(lo, index=fut_idx),
                         hi=pd.Series(hi, index=fut_idx))
    res.drivers = drivers(y, x_fut, mean, festivals, fut_idx)
    if backtest:
        res.mape, res.baseline_mape = backtest_28(y, festivals)
    return res


def backtest_28(y: pd.Series, festivals: list[Festival]) -> tuple[Optional[float], Optional[float]]:
    """Fit on t-28, predict 28 days, compare with a festival-unaware seasonal naive baseline."""
    if len(y) < 120:
        return None, None
    train, test = y.iloc[:-28], y.iloc[-28:]
    mean, _, _, _ = _fit_predict(train, festivals, test.index)
    return round(mape(test.to_numpy(), mean), 4), round(mape(test.to_numpy(), seasonal_naive(train, 28)), 4)


def drivers(y: pd.Series, x_fut: pd.DataFrame, mean: np.ndarray, festivals: list[Festival],
            fut_idx: pd.DatetimeIndex) -> list[dict]:
    """Top-3 plain-language drivers of the next 14 days vs a normal fortnight. Values are rupees."""
    clean = y[~festival_window_mask(y.index, festivals)].iloc[-28:]
    base_day = float(clean.mean()) if len(clean) else float(y.iloc[-28:].mean())
    next14 = float(np.sum(mean[:14]))
    normal14 = base_day * 14
    out = []
    fest_days = [f for f in festivals if fut_idx[0].date() <= f.day <= fut_idx[13].date()]
    uplift = next14 - normal14
    if fest_days and abs(uplift) > 0.02 * normal14:
        names = ", ".join(sorted({f.name for f in fest_days}))
        out.append({"key": "festival", "label_en": f"Festival demand ({names})",
                    "label_hi": f"Tyohaar ki bikri ({names})", "impact_rs": round(uplift)})
    # weekday effect: weekend share in the next 14 days vs average
    wk = y.iloc[-56:]
    wkend = float(wk[wk.index.dayofweek >= 5].mean() - wk[wk.index.dayofweek < 5].mean())
    if abs(wkend) > 0.03 * base_day:
        out.append({"key": "weekday", "label_en": "Weekends sell more" if wkend > 0 else "Weekends are quieter",
                    "label_hi": "Weekend par zyada bikri" if wkend > 0 else "Weekend par kam bikri",
                    "impact_rs": round(wkend * 4)})
    # trend over the last 12 weeks (clean days only)
    slope = clean_weekly_slope(y, festivals)
    if abs(slope) > 0.005:
        out.append({"key": "trend", "label_en": f"Trend {slope * 100:+.1f}% a week",
                    "label_hi": f"Har hafte {abs(slope) * 100:.1f}% {'badh' if slope > 0 else 'ghat'} rahi bikri",
                    "impact_rs": round(slope * base_day * 7 * 2)})
    out.sort(key=lambda d: -abs(d["impact_rs"]))
    return out[:3]


def clean_weekly_slope(y: pd.Series, festivals: list[Festival], weeks: int = 12) -> float:
    """OLS slope of weekly mean inflow on non-festival days, as a fraction of the mean, per week."""
    tail = y.iloc[-weeks * 7:]
    mask = ~festival_window_mask(tail.index, festivals)
    clean = tail[mask]
    if len(clean) < 21:
        return 0.0
    wk_idx = ((clean.index - tail.index[0]).days // 7).to_numpy()
    df = pd.DataFrame({"w": wk_idx, "v": clean.to_numpy()}).groupby("w")["v"].mean()
    if len(df) < 4:
        return 0.0
    b = np.polyfit(df.index.to_numpy(dtype=float), df.to_numpy(), 1)[0]
    return float(b / df.mean())
