"""Shop and distributor endpoints."""
import re
import uuid
from urllib.parse import parse_qs, urlparse

from django.conf import settings
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from PIL import Image
from rest_framework import serializers as s
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.auth import IsDistributor, IsShop
from accounts.models import Distributor
from accounts.serializers import distributor_json
from accounts.validators import clean_utr
from accounts.views import valid
from config.errors import Problem
from credit.limits import assess
from credit.models import Policy

from . import services
from .balance import position
from .models import Loan
from .present import brief, full, repay_link
from .upi import receive_link

LOANS = Loan.objects.select_related("shop__user", "distributor__user").prefetch_related("repayments")


class ShopHome(APIView):
    permission_classes = [IsShop]

    def get(self, request):
        shop, policy = request.user.shop, Policy.current()
        assessment = assess(shop, policy)
        current = LOANS.filter(shop=shop, status__in=Loan.OPEN).first()
        last = LOANS.filter(shop=shop).exclude(status__in=Loan.OPEN).first()
        blockers = [b for b in services.shop_blockers(shop, policy) if b["code"] != "open_loan"]
        return Response({"assessment": assessment, "blockers": blockers + assessment["blockers"],
                         "loan": full(current, "shop") if current else None, "last": brief(last, "shop") if last else None,
                         "closed_count": shop.loans.filter(status=Loan.CLOSED).count(), "min_loan": policy.min_loan})


def find_distributor(text):
    """Accepts what a QR scan returns, a UPI ID, or a mobile number."""
    text = (text or "").strip()
    if text.lower().startswith("upi:"):
        text = (parse_qs(urlparse(text).query).get("pa") or [""])[0]
    text = text.strip().lower()
    digits = re.sub(r"\D", "", text)
    query = Q(vpa=text)
    if "@" not in text and len(digits) >= 10:
        query |= Q(user__phone=digits[-10:])
    return Distributor.objects.select_related("user").filter(query).first() if text else None


class Distributors(APIView):
    permission_classes = [IsShop]

    def get(self, request):
        q = request.query_params.get("q")
        if q is not None:
            hit = find_distributor(q[:500])
            if not hit:
                raise Problem("dist_unknown", "This distributor is not on Stock Pay yet.", 404)
            return Response({"distributor": distributor_json(hit, full=False)})
        ids = list(Loan.objects.filter(shop=request.user.shop).order_by().values_list("distributor", flat=True).distinct())
        rows = Distributor.objects.filter(pk__in=ids, status="verified")
        return Response({"recent": [distributor_json(d, full=False) for d in rows]})


class LoanIn(s.Serializer):
    distributor = s.IntegerField()
    amount = s.IntegerField(min_value=1, max_value=10**10)


class LoanRequestIn(LoanIn):
    bill_no = s.CharField(max_length=40)
    accepted = s.CharField(max_length=64)


class Quote(APIView):
    permission_classes = [IsShop]

    def post(self, request):
        d = valid(LoanIn, request.data)
        dist = get_object_or_404(Distributor.objects.select_related("user"), pk=d["distributor"])
        facts, mark, _, _ = services.quote(request.user.shop, dist, d["amount"])
        return Response({"facts": facts, "hash": mark})


def save_photo(file):
    """Re-encodes the picture, which drops location data and anything hidden in the file."""
    if file.size > settings.BILL_UPLOAD_MAX_BYTES:
        raise Problem("photo_big", "This photo is larger than 5 MB.", 400)
    try:
        Image.MAX_IMAGE_PIXELS = 50_000_000
        image = Image.open(file)
        if image.format not in ("JPEG", "PNG", "WEBP"):
            raise ValueError
        from PIL import ImageOps
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((1800, 1800))
        settings.MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
        name = f"{uuid.uuid4().hex}.jpg"
        image.save(settings.MEDIA_ROOT / name, "JPEG", quality=82)
        return name
    except Exception:
        raise Problem("photo_bad", "This photo could not be read. Use a JPG or PNG.", 400)


class ShopLoans(APIView):
    permission_classes = [IsShop]

    def get(self, request):
        return Response({"loans": [brief(x, "shop") for x in LOANS.filter(shop=request.user.shop)[:100]]})

    def post(self, request):
        d = valid(LoanRequestIn, request.data)
        dist = get_object_or_404(Distributor.objects.select_related("user"), pk=d["distributor"])
        services.quote(request.user.shop, dist, d["amount"])
        photo = save_photo(request.FILES["photo"]) if request.FILES.get("photo") else ""
        try:
            loan = services.request_loan(request.user.shop, dist, d["amount"], d["bill_no"], d["accepted"], photo)
        except Exception:
            if photo:
                (settings.MEDIA_ROOT / photo).unlink(missing_ok=True)
            raise
        return Response({"id": loan.pk}, status=201)


def owned(request, pk):
    """The loan, only if the person asking is part of it. Anyone else gets a plain 404."""
    role = request.user.role
    rows = LOANS
    if role == "shop":
        rows = rows.filter(shop=request.user.shop)
    elif role == "distributor":
        rows = rows.filter(distributor=request.user.distributor)
    elif role != "lender":
        rows = rows.none()
    return get_object_or_404(rows, pk=pk)


class LoanDetail(APIView):
    def get(self, request, pk):
        return Response(full(owned(request, pk), request.user.role))


class LoanPhoto(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        loan = owned(request, pk)
        path = settings.MEDIA_ROOT / loan.bill_photo
        if not loan.bill_photo or not path.is_file():
            raise Problem("not_found", "There is no photo for this bill.", 404)
        return FileResponse(open(path, "rb"), content_type="image/jpeg", headers={"Cache-Control": "private, no-store"})


class LoanCancel(APIView):
    permission_classes = [IsShop]

    def post(self, request, pk):
        services.cancel(owned(request, pk).pk, request.user)
        return Response(full(owned(request, pk), "shop"))


class RepaymentIn(s.Serializer):
    amount = s.IntegerField(min_value=1, max_value=10**10)
    paid_on = s.DateField()
    utr = s.CharField()

    def validate_utr(self, value):
        return clean_utr(value)


class Repay(APIView):
    permission_classes = [IsShop]

    def get(self, request, pk):
        loan = owned(request, pk)
        pos = position(loan)
        if not pos or loan.status not in Loan.OPEN_PAID:
            raise Problem("loan_moved_on", "There is nothing to repay on this loan.")
        raw = request.query_params.get("amount", "")
        amount = int(raw) if raw.isdigit() and len(raw) < 12 else pos["due_now"] or pos["payoff"]
        if amount <= 0 or amount > pos["payoff"]:
            raise Problem("amount_over", "This is more than you owe.", 400, left=pos["payoff"])
        return Response({**repay_link(loan, amount), "due_now": pos["due_now"], "payoff": pos["payoff"]})

    def post(self, request, pk):
        d = valid(RepaymentIn, request.data)
        services.add_repayment(owned(request, pk).pk, request.user, d["amount"], d["paid_on"], d["utr"])
        return Response(full(owned(request, pk), "shop"), status=201)


# ---------------------------------------------------------------- distributor

class DistributorHome(APIView):
    permission_classes = [IsDistributor]

    def get(self, request):
        dist = request.user.distributor
        loans = list(LOANS.filter(distributor=dist)[:200])
        paid = [x for x in loans if x.disbursed_on]
        return Response({"status": dist.status, "status_note": dist.status_note,
                         "qr": receive_link(dist.vpa, dist.name), "vpa": dist.vpa, "name": dist.name,
                         "received": sum(x.payout_amount for x in paid if x.received_at), "paid_count": len(paid),
                         "fee_bps": Policy.current().distributor_fee_bps,
                         "loans": [brief(x, "distributor") for x in loans]})


class DistributorAction(APIView):
    permission_classes = [IsDistributor]
    actions = {"accept": services.distributor_accept, "decline": services.distributor_decline,
               "received": services.distributor_received, "not-received": services.distributor_not_received}

    def post(self, request, pk, action):
        self.actions[action](owned(request, pk).pk, request.user)
        return Response(full(owned(request, pk), "distributor"))
