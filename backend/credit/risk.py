"""Checks for fake distributors, money flowing back, and inflated sales.

These are explicit rules, not a black box: each one says what it saw, so the
person deciding can agree or overrule it with a written note.
"""
from datetime import timedelta

from django.utils import timezone

from accounts.models import Shop
from sales.services import payer_totals, series, today

POINTS = {"high": 40, "medium": 15}


def _flag(code, level, **params):
    return {"code": code, "level": level, "params": params}


def check(shop, distributor, loan=None):
    from loans.models import Loan
    flags, now = [], today()

    if Shop.objects.filter(vpa=distributor.vpa).exists():
        flags.append(_flag("dist_is_shop", "high"))
    # Payers appear in exports as a UPI ID, a phone number or a name.
    marks = [distributor.vpa, distributor.user.phone, distributor.name.lower()]
    since = now - timedelta(days=90)
    inbound = {p: t for p, t in payer_totals(shop, since).items() if any(m and m in p for m in marks)}
    if inbound:
        flags.append(_flag("money_back", "high", amount=sum(inbound.values())))
    if shop.vpa in (distributor.vpa,) or shop.user.name.strip().lower() == distributor.user.name.strip().lower():
        flags.append(_flag("same_person", "high"))

    paid = Loan.objects.filter(distributor=distributor, disbursed_on__isnull=False)
    if loan:
        paid = paid.exclude(pk=loan.pk)
    total, mine = paid.count(), paid.filter(shop=shop).count()
    if total >= 3 and mine / total > 0.6:
        flags.append(_flag("one_shop", "medium", mine=mine, total=total))
    if total >= 5:
        late = sum(1 for item in paid.filter(status__in=Loan.OPEN_PAID) if item.due_on and item.due_on < now)
        if late / total > 0.1:
            flags.append(_flag("dist_late", "high", late=late, total=total))
    burst = Loan.objects.filter(distributor=distributor, requested_at__gte=timezone.now() - timedelta(hours=24)).count()
    if burst >= 5:
        flags.append(_flag("burst", "medium", count=burst))
    if distributor.checked_at and timezone.now() - distributor.checked_at < timedelta(days=14):
        flags.append(_flag("new_dist", "medium"))
    if not distributor.visited_on:
        flags.append(_flag("no_visit", "medium"))

    _, amounts, sources = series(shop, days=63)
    if len(amounts) >= 42:
        before, after = amounts[:-7], amounts[-7:]
        usual = sum(before) / len(before)
        if usual > 0 and sum(after) / 7 > 2.2 * usual:
            flags.append(_flag("sales_spike", "high", times=round(sum(after) / 7 / usual, 1)))
    if sources and sources[-60:].count("manual") / len(sources[-60:]) > 0.3:
        flags.append(_flag("typed_sales", "medium"))
    recent = payer_totals(shop, now - timedelta(days=60))
    whole = sum(recent.values())
    if whole > 0:
        top = max(recent.values())
        if top / whole > 0.35:
            flags.append(_flag("one_payer", "high", percent=round(top / whole * 100)))

    if loan and loan.disbursed_on:
        big = shop.txns.filter(date__gte=loan.disbursed_on, date__lte=loan.disbursed_on + timedelta(days=10),
                               amount__gte=loan.principal // 2).order_by("-amount").first()
        if big:
            flags.append(_flag("big_inflow", "high", amount=big.amount, date=big.date.isoformat()))
    return {"score": min(100, sum(POINTS[f["level"]] for f in flags)),
            "high": any(f["level"] == "high" for f in flags), "flags": flags}
