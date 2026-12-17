"""Lender endpoints."""
import csv
from datetime import timedelta

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import get_random_string
from rest_framework import serializers as s
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.auth import IsLender
from accounts.models import AuditEvent, Distributor, Shop, audit, notify
from accounts.serializers import distributor_json, shop_json
from accounts.validators import clean_utr
from accounts.views import valid
from config.errors import Problem
from credit.limits import assess
from credit.models import Assessment, Policy
from credit.risk import check
from credit.views import policy_json
from sales.services import series, today

from . import ledger, services
from .models import JournalLine, Loan, Repayment
from .present import brief, full, repayment_json
from .views import LOANS


class Desk(APIView):
    permission_classes = [IsLender]


class Overview(Desk):
    def get(self, request):
        policy, accounts = Policy.current(), ledger.totals()
        tests = [a.result["forecast"] for a in Assessment.objects.all() if a.result.get("forecast")]
        money_out = []
        for i in range(29, -1, -1):
            money_out.append({"date": today() - timedelta(days=i), "lent": 0, "repaid": 0})
        by_day = {m["date"]: m for m in money_out}
        for loan in Loan.objects.filter(disbursed_on__gte=money_out[0]["date"]):
            by_day[loan.disbursed_on]["lent"] += loan.principal
        for r in Repayment.objects.filter(status="confirmed", paid_on__gte=money_out[0]["date"]):
            by_day[r.paid_on]["repaid"] += r.amount
        return Response({
            "policy": policy_json(policy), "book": services.book(),
            "todo": {
                "shops": Shop.objects.filter(status="pending").count(),
                "distributors": Distributor.objects.filter(status="pending").count(),
                "review": Loan.objects.filter(status=Loan.IN_REVIEW).count(),
                "payout": Loan.objects.filter(status__in=[Loan.APPROVED, Loan.PAYOUT_ISSUE]).count(),
                "repayments": Repayment.objects.filter(status="pending").count(),
            },
            "earned": {"interest": -accounts.get("interest_income", 0), "fees": -accounts.get("distributor_fees", 0)},
            "forecast": {"shops": len(tests), "better": sum(t["learned_miss"] < t["flat_miss"] for t in tests),
                         "learned_miss": sum(t["learned_miss"] for t in tests) / len(tests) if tests else None,
                         "flat_miss": sum(t["flat_miss"] for t in tests) / len(tests) if tests else None},
            "flow": money_out})


class Loans(Desk):
    groups = {"review": [Loan.IN_REVIEW], "payout": [Loan.APPROVED, Loan.PAYOUT_ISSUE], "open": Loan.OPEN_PAID,
              "waiting": [Loan.AWAITING_DISTRIBUTOR], "done": [Loan.CLOSED, Loan.DECLINED, Loan.CANCELLED]}

    def get(self, request):
        group = request.query_params.get("group")
        rows = LOANS.filter(status__in=self.groups[group]) if group in self.groups else LOANS
        return Response({"loans": [brief(x, "lender") for x in rows[:200]]})


class LoanView(Desk):
    def get(self, request, pk):
        loan = get_object_or_404(LOANS, pk=pk)
        out = full(loan, "lender")
        if loan.status in Loan.OPEN:
            out["risk"] = check(loan.shop, loan.distributor, loan)
        dates, amounts, sources = series(loan.shop, days=60)
        out["sales"] = [{"date": d, "amount": a, "source": x} for d, a, x in zip(dates, amounts, sources)]
        return Response(out)


class NoteIn(s.Serializer):
    note = s.CharField(max_length=300, allow_blank=True, default="")


class DeclineIn(NoteIn):
    reason = s.ChoiceField(services.DECLINE_REASONS)


class PayoutIn(s.Serializer):
    utr = s.CharField()
    paid_on = s.DateField()

    def validate_utr(self, value):
        return clean_utr(value)


class LoanAction(Desk):
    def post(self, request, pk, action):
        get_object_or_404(Loan, pk=pk)
        if action == "approve":
            services.approve(pk, request.user, valid(NoteIn, request.data)["note"].strip())
        elif action == "decline":
            d = valid(DeclineIn, request.data)
            services.decline(pk, request.user, d["reason"], d["note"])
        else:
            d = valid(PayoutIn, request.data)
            services.record_payout(pk, request.user, d["utr"], d["paid_on"])
        return Response(full(get_object_or_404(LOANS, pk=pk), "lender"))


class Repayments(Desk):
    def get(self, request):
        rows = Repayment.objects.select_related("loan__shop")
        if request.query_params.get("status") in ("pending", "confirmed", "rejected"):
            rows = rows.filter(status=request.query_params["status"])
        return Response({"repayments": [{**repayment_json(r), "loan": r.loan_id, "ref": r.loan.ref,
                                         "shop": r.loan.shop.name} for r in rows[:200]]})


class RepaymentAction(Desk):
    def post(self, request, pk, action):
        get_object_or_404(Repayment, pk=pk)
        if action == "confirm":
            row = services.confirm_repayment(pk, request.user)
        else:
            note = valid(NoteIn, request.data)["note"].strip()
            if not note:
                raise Problem("note_needed", "Tell the shop what was wrong.", 400)
            row = services.reject_repayment(pk, request.user, note)
        return Response(repayment_json(row))


class People(Desk):
    """Shops or distributors, depending on the address."""
    model, show = None, None

    def get(self, request):
        rows = self.model.objects.select_related("user").order_by("-pk")
        if request.query_params.get("status") in ("pending", "verified", "rejected"):
            rows = rows.filter(status=request.query_params["status"])
        return Response({"items": [self.show(x) for x in rows[:300]]})


class Shops(People):
    model, show = Shop, staticmethod(shop_json)


class Distributors(People):
    model, show = Distributor, staticmethod(distributor_json)


class ShopView(Desk):
    def get(self, request, pk):
        shop = get_object_or_404(Shop.objects.select_related("user"), pk=pk)
        dates, amounts, sources = series(shop, days=90)
        return Response({"shop": shop_json(shop), "assessment": assess(shop),
                         "sales": [{"date": d, "amount": a, "source": x} for d, a, x in zip(dates, amounts, sources)],
                         "uploads": [{"filename": u.filename, "added": u.rows_added, "first": u.first_date,
                                      "last": u.last_date, "at": u.created_at} for u in shop.uploads.all()[:10]],
                         "loans": [brief(x, "lender") for x in LOANS.filter(shop=shop)[:50]]})


class DistributorView(Desk):
    def get(self, request, pk):
        dist = get_object_or_404(Distributor.objects.select_related("user"), pk=pk)
        return Response({"distributor": distributor_json(dist),
                         "loans": [brief(x, "lender") for x in LOANS.filter(distributor=dist)[:50]]})


class CheckIn(s.Serializer):
    status = s.ChoiceField(["verified", "rejected"])
    note = s.CharField(max_length=300, allow_blank=True, default="")
    visited_on = s.DateField(required=False, allow_null=True)


class Verify(Desk):
    def post(self, request, kind, pk):
        model = Shop if kind == "shops" else Distributor
        party = get_object_or_404(model.objects.select_related("user"), pk=pk)
        d = valid(CheckIn, request.data)
        if d["status"] == "rejected" and not d["note"].strip():
            raise Problem("note_needed", "Tell them what to fix.", 400)
        if d.get("visited_on") and d["visited_on"] > today():
            raise Problem("day_future", "Pick today or an earlier day.", 400)
        party.status, party.status_note = d["status"], d["note"].strip()
        party.checked_by, party.checked_at = request.user, timezone.now()
        if model is Distributor and d.get("visited_on"):
            party.visited_on = d["visited_on"]
        party.save()
        audit(request.user, f"{kind[:-1]}_{d['status']}", f"{kind[:-1]}:{pk}", note=d["note"])
        notify(party.user, "verified" if d["status"] == "verified" else "not_verified", "/")
        return Response(shop_json(party) if model is Shop else distributor_json(party))


class TemporaryPassword(Desk):
    """For someone who forgot theirs. Shown once, and signs them out everywhere."""

    def post(self, request, kind, pk):
        party = get_object_or_404((Shop if kind == "shops" else Distributor).objects.select_related("user"), pk=pk)
        password = "-".join(get_random_string(4, "abcdefghjkmnpqrstuvwxyz23456789") for _ in range(3))
        party.user.set_password(password)
        party.user.save(update_fields=["password"])
        audit(request.user, "password_reset", f"{kind[:-1]}:{pk}")
        return Response({"password": password})


class Ledger(Desk):
    def get(self, request):
        rows = JournalLine.objects.select_related("loan").order_by("-id")
        return Response({"totals": ledger.totals(), "lines": [
            {"id": x.pk, "entry": str(x.entry), "date": x.date, "ref": x.loan.ref, "loan": x.loan_id,
             "account": x.account, "amount": x.amount, "memo": x.memo} for x in rows[:300]]})


class LedgerFile(Desk):
    def get(self, request):
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="stock-pay-ledger-{today()}.csv"'
        out = csv.writer(response)
        out.writerow(["Entry", "Date", "Loan", "Account", "Debit (INR)", "Credit (INR)", "Memo"])
        for x in JournalLine.objects.select_related("loan"):
            rupees = f"{abs(x.amount) / 100:.2f}"
            out.writerow([x.entry, x.date, x.loan.ref, x.account, rupees if x.amount > 0 else "",
                          rupees if x.amount < 0 else "", x.memo])
        return response


class Audit(Desk):
    def get(self, request):
        rows = AuditEvent.objects.select_related("actor")[:200]
        return Response({"events": [{"id": e.pk, "actor": e.actor.name if e.actor else "", "action": e.action,
                                     "subject": e.subject, "detail": e.detail, "at": e.created_at} for e in rows]})
