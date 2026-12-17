from django.db import transaction
from rest_framework import serializers as s
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.auth import IsLender
from accounts.models import audit
from accounts.validators import clean_phone, clean_vpa
from config.errors import Problem

from .models import Policy

DETAILS = ["lender_name", "registration_no", "lender_vpa", "grievance_name", "grievance_phone", "grievance_email"]
RULES = ["rate_bps", "share_bps", "distributor_fee_bps", "tenor_days", "cooling_off_days", "min_loan", "max_loan",
         "min_history_days", "min_selling_days", "max_sales_age_days"]


class PolicyIn(s.ModelSerializer):
    class Meta:
        model = Policy
        fields = DETAILS + RULES

    def validate_lender_vpa(self, value):
        return clean_vpa(value) if value else ""

    def validate_grievance_phone(self, value):
        return clean_phone(value) if value else ""

    def validate(self, data):
        low = data.get("min_loan", self.instance.min_loan)
        if low > data.get("max_loan", self.instance.max_loan):
            raise s.ValidationError({"max_loan": s.ErrorDetail("The largest loan must be more than the smallest.",
                                                              code="max_below_min")})
        return data


def policy_json(p):
    return {**{f: getattr(p, f) for f in DETAILS + RULES}, "lending_open": p.lending_open, "missing": p.missing,
            "updated_at": p.updated_at}


class PolicyView(APIView):
    permission_classes = [IsLender]

    def get(self, request):
        return Response(policy_json(Policy.current()))

    def put(self, request):
        with transaction.atomic():
            policy = Policy.current()
            before = policy_json(policy)
            form = PolicyIn(policy, data=request.data, partial=True)
            form.is_valid(raise_exception=True)
            policy = form.save()
            if policy.missing and policy.lending_open:
                policy.lending_open = False
                policy.save(update_fields=["lending_open"])
            after = policy_json(policy)
            changed = {k: [before[k], after[k]] for k in DETAILS + RULES if before[k] != after[k]}
            if changed:
                audit(request.user, "policy_changed", "policy", **changed)
        return Response(after)


class LendingSwitch(APIView):
    permission_classes = [IsLender]

    def post(self, request):
        wanted = bool(request.data.get("open"))
        with transaction.atomic():
            policy = Policy.current()
            if wanted and policy.missing:
                raise Problem("policy_incomplete", "Fill in the lender details first.", missing=policy.missing)
            policy.lending_open = wanted
            policy.save(update_fields=["lending_open", "updated_at"])
            audit(request.user, "lending_opened" if wanted else "lending_paused", "policy")
        return Response(policy_json(policy))
