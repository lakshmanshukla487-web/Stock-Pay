import json

from django.conf import settings
from django.db import transaction
from rest_framework import serializers as s
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.auth import IsShop
from accounts.models import audit
from accounts.views import CONSENT_VERSION, valid
from config.errors import Problem
from credit.limits import assess
from loans.models import Loan

from .services import add_day, import_file, series


def upload_json(u):
    return {"id": u.pk, "filename": u.filename, "added": u.rows_added, "skipped": u.rows_skipped,
            "first": u.first_date, "last": u.last_date, "at": u.created_at}


def need_consent(shop):
    if not shop.consent_at:
        raise Problem("no_consent", "Give permission to use your sales first.")


class Sales(APIView):
    permission_classes = [IsShop]

    def get(self, request):
        shop = request.user.shop
        dates, amounts, sources = series(shop, days=90)
        return Response({"days": [{"date": d, "amount": a, "source": src} for d, a, src in zip(dates, amounts, sources)],
                         "uploads": [upload_json(u) for u in shop.uploads.all()[:10]],
                         "assessment": assess(shop)})


class Upload(APIView):
    permission_classes = [IsShop]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "upload"

    def post(self, request):
        shop = request.user.shop
        need_consent(shop)
        file = request.FILES.get("file")
        if not file:
            raise Problem("file_missing", "Choose a sales file first.", 400)
        if file.size > settings.SALES_UPLOAD_MAX_BYTES:
            raise Problem("file_big", "This file is larger than 5 MB. Export a shorter period.", 400)
        mapping = None
        if request.data.get("mapping"):
            try:
                raw = json.loads(request.data["mapping"])
                mapping = {k: int(raw[k]) for k in ("date", "amount")}
            except (ValueError, KeyError, TypeError):
                raise Problem("file_columns", "Pick the date and amount columns.", 400)
        upload = import_file(shop, file.name, file.read(), mapping)
        return Response({"upload": upload_json(upload), "assessment": assess(shop)}, status=201)


class DayIn(s.Serializer):
    date = s.DateField()
    amount = s.IntegerField(min_value=0, max_value=10_00_000_00)


class Day(APIView):
    permission_classes = [IsShop]

    def post(self, request):
        shop = request.user.shop
        need_consent(shop)
        d = valid(DayIn, request.data)
        add_day(shop, d["date"], d["amount"])
        return Response({"assessment": assess(shop)}, status=201)


class Consent(APIView):
    """Giving permission again, or withdrawing it, which also deletes the sales data."""
    permission_classes = [IsShop]

    def post(self, request):
        from django.utils import timezone
        shop = request.user.shop
        shop.consent_at, shop.consent_version = timezone.now(), CONSENT_VERSION
        shop.save(update_fields=["consent_at", "consent_version"])
        audit(request.user, "consent_given", f"shop:{shop.pk}", version=CONSENT_VERSION)
        return Response({"ok": True})

    def delete(self, request):
        shop = request.user.shop
        if shop.loans.filter(status__in=Loan.OPEN).exists():
            raise Problem("consent_open_loan", "You can withdraw permission once your open loan is finished.")
        with transaction.atomic():
            shop.uploads.all().delete()
            shop.txns.all().delete()
            shop.days.all().delete()
            shop.consent_at = None
            shop.save(update_fields=["consent_at"])
            audit(request.user, "consent_withdrawn", f"shop:{shop.pk}")
        return Response({"ok": True})
