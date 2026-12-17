"""Forecasts a shop's next 30 days of sales from its own history.

Two learned models are averaged:
  * level x weekday: a recent-weighted average with a pattern for each weekday
  * ridge regression: trend, weekday, time of month and festival run-ups

The average is then tested on the shop's own past: we stand at several earlier
dates, forecast the 30 days that followed, and compare with what happened. The
same test is run on the simple rule most lenders use (last 30 days repeated).
The learned forecast is used only when it beats that rule for this shop.

The spread of those past misses gives the weak month: a total the shop should
beat about nine times out of ten.
"""
from datetime import timedelta

import numpy as np

from .calendar import AFTER, RUN_UP

HORIZON = 30
MIN_TRAIN = 90
STEP = 10
MAX_TESTS = 12
WEAK_Z = 1.64                    # wider than the textbook 1.28, because past tests overlap and understate the spread
WEAK_FLOOR, WEAK_CEILING = 0.35, 0.92


def _recency(n, half_life):
    return 0.5 ** (np.arange(n)[::-1] / half_life)


def flat_rule(y, dates, future):
    return np.full(len(future), y[-30:].mean())


def level_weekday(y, dates, future):
    y, dates = y[-84:], dates[-84:]
    dow = np.array([d.weekday() for d in dates])
    mean = y.mean() or 1.0
    index = np.ones(7)
    for k in range(7):
        sample = y[dow == k]
        index[k] = (sample.sum() / mean + 3) / (len(sample) + 3)      # pulled towards 1 when data is thin
    index /= index.mean()
    weights = _recency(len(y), 21)
    level = (weights * y).sum() / max((weights * index[dow]).sum(), 1e-9)
    return level * index[[d.weekday() for d in future]]


def _features(dates, origin):
    rows = []
    for d in dates:
        t = (d - origin).days
        month = 2 * np.pi * (d.day - 1) / 30.4
        rows.append([1.0, t / 180, np.sin(month), np.cos(month), float(d in RUN_UP), float(d in AFTER)]
                    + [float(d.weekday() == k) for k in range(7)])
    return np.array(rows)


def ridge(y, dates, future):
    y, dates = y[-400:], dates[-400:]
    scale = y.mean() or 1.0
    x = _features(dates, dates[-1])
    w = _recency(len(y), 75)
    penalty = np.diag([0.0, 4.0, 1.0, 1.0, 1.0, 1.0] + [1.0] * 7)
    beta = np.linalg.solve((x * w[:, None]).T @ x + penalty + 1e-9 * np.eye(x.shape[1]), (x * w[:, None]).T @ (y / scale))
    out = np.clip(_features(future, dates[-1]) @ beta, 0, None) * scale
    recent = y[-56:].mean()
    total, low, high = out.mean(), 0.5 * recent, 1.6 * recent
    if total > 0:
        out *= np.clip(total, low, high) / total
    return out


def learned(y, dates, future):
    return (level_weekday(y, dates, future) + ridge(y, dates, future)) / 2


def backtest(y, dates):
    """Relative miss on 30-day totals, for the learned forecast and the flat rule."""
    rows = []
    end = len(y) - HORIZON
    while end >= MIN_TRAIN and len(rows) < MAX_TESTS:
        actual = y[end:end + HORIZON].sum()
        if actual > 0:
            args = y[:end], dates[:end], dates[end:end + HORIZON]
            rows.append((learned(*args).sum() / actual, flat_rule(*args).sum() / actual, actual))
        end -= STEP
    return rows


def forecast(dates, paise, start, horizon=HORIZON):
    """`dates` must be consecutive. Returns paise figures for `horizon` days from `start`."""
    y = np.asarray(paise, dtype=float)
    future = [start + timedelta(days=i) for i in range(horizon)]
    tests = backtest(y, dates)
    if not tests:
        return None
    learned_miss = float(np.mean([abs(r[0] - 1) for r in tests]))
    flat_miss = float(np.mean([abs(r[1] - 1) for r in tests]))
    use_learned = learned_miss < flat_miss
    column = 0 if use_learned else 1
    daily = (learned if use_learned else flat_rule)(y, dates, future)

    # actual / forecast: below 1 means we expected too much
    ratios = np.array([1 / r[column] if r[column] > 0 else 0.0 for r in tests])
    spread = ratios.std(ddof=1) if len(ratios) > 1 else 0.25
    factor = min(ratios.mean(), 1.0) - WEAK_Z * spread * np.sqrt(1 + 1 / len(ratios))
    factor = float(np.clip(factor, WEAK_FLOOR, WEAK_CEILING))
    return {
        "model": "learned" if use_learned else "flat",
        "daily": [int(round(v)) for v in daily],
        "expected_total": int(round(daily.sum())),
        "weak_factor": round(factor, 4),
        "weak_total": int(round(daily.sum() * factor)),
        "flat_total": int(round(flat_rule(y, dates, future).sum())),
        "tests": len(tests),
        "learned_miss": round(learned_miss, 4),
        "flat_miss": round(flat_miss, 4),
        "start": start.isoformat(),
    }
