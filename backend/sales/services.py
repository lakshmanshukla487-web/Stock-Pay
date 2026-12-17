from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Sum
from django.utils import timezone

from accounts.models import audit
from config.errors import Problem

from .importer import digest, parse
from .models import DailySales, SalesTxn, SalesUpload


def today():
    return timezone.localdate()


def import_file(shop, name, raw, mapping=None):
    parsed = parse(name, raw, today(), mapping)
    with transaction.atomic():
        upload = SalesUpload.objects.create(
            shop=shop, filename=name[:200], sha256=digest(raw), rows_read=parsed.rows_read, rows_added=0,
            rows_skipped=parsed.skipped, first_date=parsed.first, last_date=parsed.last)
        if parsed.per_txn:
            refs = {t[0] for t in parsed.txns}
            known = set(SalesTxn.objects.filter(shop=shop).values_list("reference", flat=True)) & refs
            fresh = [t for t in parsed.txns if t[0] not in known]
            SalesTxn.objects.bulk_create(
                [SalesTxn(shop=shop, upload=upload, reference=r, date=d, amount=a, payer=p) for r, d, a, p in fresh],
                batch_size=500)
            touched = {t[1] for t in parsed.txns}
            sums = {row["date"]: row for row in SalesTxn.objects.filter(shop=shop, date__gte=parsed.first,
                                                                        date__lte=parsed.last)
                    .values("date").annotate(total=Sum("amount"), n=Count("id"))}
            totals = {d: [max(sums[d]["total"], 0), sums[d]["n"]] for d in touched}
            upload.rows_added, upload.rows_skipped = len(fresh), parsed.skipped + len(known)
        else:
            totals = parsed.totals
            upload.rows_added = sum(v[1] for v in totals.values())
        upload.save(update_fields=["rows_added", "rows_skipped"])
        DailySales.objects.bulk_create(
            [DailySales(shop=shop, date=d, amount=a, count=n, source=DailySales.UPLOAD, updated_at=timezone.now())
             for d, (a, n) in totals.items()],
            batch_size=500, update_conflicts=True, unique_fields=["shop", "date"],
            update_fields=["amount", "count", "source", "updated_at"])
        audit(shop.user, "sales_uploaded", f"shop:{shop.pk}", file=upload.filename, added=upload.rows_added,
              skipped=upload.rows_skipped)
    return upload


def add_day(shop, day, amount):
    now = today()
    if day > now:
        raise Problem("day_future", "Pick today or an earlier day.", 400)
    if day < now - timedelta(days=60):
        raise Problem("day_old", "Days older than 60 days must come from an uploaded file.", 400)
    with transaction.atomic():
        old = DailySales.objects.filter(shop=shop, date=day).first()
        if old and old.source == DailySales.UPLOAD:
            raise Problem("day_uploaded", "This day came from your uploaded file, so it can't be typed over.")
        row, _ = DailySales.objects.update_or_create(shop=shop, date=day,
                                                     defaults={"amount": amount, "source": DailySales.MANUAL, "count": 0})
        audit(shop.user, "sales_typed", f"shop:{shop.pk}", date=str(day), amount=amount,
              previous=old.amount if old else None)
    return row


def series(shop, days=None, until=None):
    """Daily totals with gaps filled by zero. A day with no record counts as no sales,
    which can only make the loan limit smaller."""
    rows = list(shop.days.values_list("date", "amount", "source"))
    if until:
        rows = [r for r in rows if r[0] <= until]
    if not rows:
        return [], [], []
    by_day = {d: (a, s) for d, a, s in rows}
    first, last = rows[0][0], rows[-1][0]
    if days:
        first = max(first, last - timedelta(days=days - 1))
    dates = [first + timedelta(days=i) for i in range((last - first).days + 1)]
    return dates, [by_day.get(d, (0, None))[0] for d in dates], [by_day.get(d, (0, None))[1] for d in dates]


def sales_between(shop, start, end):
    return dict(shop.days.filter(date__gte=start, date__lte=end).values_list("date", "amount"))


def payer_totals(shop, since):
    totals = defaultdict(int)
    for payer, total in (shop.txns.filter(date__gte=since, amount__gt=0).exclude(payer="")
                         .values_list("payer").annotate(t=Sum("amount"))):
        totals[payer] += total
    return totals
