"""Turns a forecast into a loan limit, and says why in plain reason codes."""
import hashlib
import json
from datetime import timedelta

from django.utils import timezone

from sales.services import series, today

from .forecast import forecast
from .interest import largest_clearing, run_down, to_paise
from .models import Assessment, Policy

LOW_INCOME = 300_000_00          # ₹3 lakh a year: RBI's line for the 50% repayment cap
STEP = 100_00


def _reason(code, **params):
    return {"code": code, "params": params}


def compute(shop, policy, now):
    dates, amounts, sources = series(shop, until=now)
    out = {"limit": 0, "blockers": [], "notes": [], "forecast": None, "history_days": len(dates),
           "sales_from": dates[0].isoformat() if dates else None, "sales_to": dates[-1].isoformat() if dates else None}
    if not shop.consent_at:
        out["blockers"].append(_reason("no_consent"))
        return out
    if not dates:
        out["blockers"].append(_reason("no_sales"))
        return out
    if len(dates) < policy.min_history_days:
        out["blockers"].append(_reason("short_history", have=len(dates), need=policy.min_history_days))
    age = (now - dates[-1]).days
    if age > policy.max_sales_age_days:
        out["blockers"].append(_reason("old_sales", days=age, max=policy.max_sales_age_days))
    recent = amounts[-90:]
    selling = sum(a > 0 for a in recent) * 30 / max(len(recent), 1)
    if selling < policy.min_selling_days:
        out["blockers"].append(_reason("few_selling_days", have=round(selling), need=policy.min_selling_days))

    # Today is still being sold, so the forecast learns from complete days only.
    full = len(dates) - 1 if dates[-1] == now else len(dates)
    start = now + timedelta(days=1)
    gap = (start - dates[full - 1]).days - 1 if full else 0
    result = forecast(dates[:full], amounts[:full], dates[full - 1] + timedelta(days=1),
                      horizon=policy.tenor_days + gap) if full else None
    if result is None:
        if not out["blockers"]:
            out["blockers"].append(_reason("short_history", have=len(dates), need=policy.min_history_days))
        return out
    daily = result["daily"][gap:]
    result.update(daily=daily, start=start.isoformat(), expected_total=sum(daily),
                  weak_total=int(sum(daily) * result["weak_factor"]),
                  flat_total=int(result["flat_total"] * len(daily) / (len(daily) + gap)))
    out["forecast"] = result

    weak = [d * result["weak_factor"] * policy.share_bps / 10_000 for d in daily]
    from_sales = largest_clearing(policy.rate_bps, [to_paise(p) for p in weak], 10 * policy.max_loan)
    flat_daily = result["flat_total"] / max(len(daily), 1) * policy.share_bps / 10_000
    out["flat_rule_limit"] = largest_clearing(policy.rate_bps, [to_paise(flat_daily)] * len(daily), 10 * policy.max_loan)
    limit = from_sales
    out["from_sales"] = from_sales

    window = sources[-60:]
    typed = window.count("manual") / len(window)
    out["typed_share"] = round(typed, 3)
    if typed > 0:
        limit = int(limit * (1 - typed / 2))
        out["notes"].append(_reason("typed_days", percent=round(typed * 100)))

    if shop.household_income <= LOW_INCOME:
        room = max(shop.household_income // 12 // 2 - shop.other_emis, 0)
        full_cost = 1 + policy.rate_bps * policy.tenor_days / (10_000 * 365)
        income_cap = int(room / full_cost)
        out["income_cap"] = income_cap
        if income_cap < limit:
            limit = income_cap
            out["notes"].append(_reason("income_cap"))
    if limit > policy.max_loan:
        limit = policy.max_loan
        out["notes"].append(_reason("policy_max", amount=policy.max_loan))
    step = STEP if policy.min_loan >= STEP else 100
    limit = limit // step * step
    if limit < policy.min_loan:
        out["blockers"].append(_reason("limit_too_small", amount=max(limit, 0), min=policy.min_loan))
    out["limit"] = 0 if out["blockers"] else limit
    return out


def _fingerprint(shop, policy, now):
    latest = shop.days.order_by("-updated_at").values_list("updated_at", flat=True).first()
    parts = [now, latest, shop.days.count(), shop.consent_at, shop.household_income, shop.other_emis, policy.updated_at]
    return hashlib.sha256(json.dumps([str(p) for p in parts]).encode()).hexdigest()


def assess(shop, policy=None):
    policy = policy or Policy.current()
    now = today()
    mark = _fingerprint(shop, policy, now)
    row = Assessment.objects.filter(shop=shop).first()
    if row and row.fingerprint == mark:
        return row.result
    result = compute(shop, policy, now)
    result["as_of"] = now.isoformat()
    Assessment.objects.update_or_create(shop=shop, defaults={"fingerprint": mark, "result": result,
                                                             "created_at": timezone.now()})
    return result


def estimate(principal, assessment, policy):
    """What this loan would cost if sales follow the forecast, and at worst by the due date."""
    daily = (assessment.get("forecast") or {}).get("daily") or []
    share = policy.share_bps / 10_000
    cleared, interest, _ = run_down(principal, policy.rate_bps, [to_paise(d * share) for d in daily])
    worst = to_paise(principal * policy.rate_bps * policy.tenor_days / (10_000 * 365))
    if cleared is None:
        cleared, interest = policy.tenor_days, min(interest, worst)
    return {"days": cleared, "interest": interest, "interest_max": worst}
