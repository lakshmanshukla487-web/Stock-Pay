from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import transaction
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from config.errors import Problem
from credit.models import Policy
from loans.models import Loan

from .models import Distributor, Shop, User, audit, notify_lenders
from .serializers import Account, Business, DistributorSignup, ShopMoney, ShopSignup, user_json
from .validators import clean_phone

CONSENT_VERSION = "2026-12"


def valid(serializer_class, data, **kwargs):
    serializer = serializer_class(data=data, **kwargs)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


@method_decorator(ensure_csrf_cookie, name="dispatch")
class Me(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"user": user_json(request.user) if request.user.is_authenticated else None})

    def patch(self, request):
        if not request.user.is_authenticated:
            raise Problem("not_authenticated", "Sign in first.", 401)
        language = request.data.get("language")
        if language in ("en", "hi"):
            request.user.language = language
            request.user.save(update_fields=["language"])
        return Response({"user": user_json(request.user)})


# DRF skips CSRF checks for visitors who are not signed in, so ask for them here.
@method_decorator(csrf_protect, name="dispatch")
class Open(APIView):
    permission_classes = [AllowAny]


class Login(Open):
    throttle_scope = "login"

    def get_throttles(self):
        from rest_framework.throttling import ScopedRateThrottle
        return [ScopedRateThrottle()]

    def post(self, request):
        wrong = Problem("wrong_login", "The mobile number or password is wrong.", 400)
        try:
            phone = clean_phone(request.data.get("phone"))
        except Exception:
            raise wrong
        user = authenticate(request, username=phone, password=str(request.data.get("password") or ""))
        if not user:
            raise wrong
        login(request, user)
        return Response({"user": user_json(user)})


class Logout(APIView):
    def post(self, request):
        logout(request)
        return Response({"ok": True})


class _Register(Open):
    throttle_scope = "register"

    def get_throttles(self):
        from rest_framework.throttling import ScopedRateThrottle
        return [ScopedRateThrottle()]

    def finish(self, request, user, http=201):
        login(request, user)
        return Response({"user": user_json(user)}, status=http)


class RegisterShop(_Register):
    def post(self, request):
        d = valid(ShopSignup, request.data)
        with transaction.atomic():
            user = User.objects.create_user(d["phone"], d["password"], name=d["person"], role=User.SHOP,
                                            language=d["language"])
            shop = Shop.objects.create(
                user=user, name=d["name"], category=d["category"], address=d["address"], city=d["city"],
                pincode=d["pincode"], vpa=d["vpa"], household_income=d["household_income"],
                other_emis=d["other_emis"], consent_at=timezone.now(), consent_version=CONSENT_VERSION)
            audit(user, "shop_joined", f"shop:{shop.pk}", consent=CONSENT_VERSION)
            notify_lenders("lender_new_shop", f"/desk/shops/{shop.pk}", shop=shop.name)
        return self.finish(request, user)


class RegisterDistributor(_Register):
    def post(self, request):
        d = valid(DistributorSignup, request.data)
        with transaction.atomic():
            user = User.objects.create_user(d["phone"], d["password"], name=d["person"], role=User.DISTRIBUTOR,
                                            language=d["language"])
            dist = Distributor.objects.create(user=user, name=d["name"], supplies=d["supplies"], gstin=d["gstin"],
                                              address=d["address"], city=d["city"], pincode=d["pincode"], vpa=d["vpa"])
            audit(user, "distributor_joined", f"distributor:{dist.pk}")
            notify_lenders("lender_new_distributor", f"/desk/distributors/{dist.pk}", distributor=dist.name)
        return self.finish(request, user)


class Password(APIView):
    def post(self, request):
        if not request.user.check_password(str(request.data.get("current") or "")):
            raise Problem("wrong_password", "Your current password is wrong.", 400)
        new = Account().fields["password"].run_validation(request.data.get("new"))
        new = Account().validate_password(new)
        request.user.set_password(new)
        request.user.save(update_fields=["password"])
        update_session_auth_hash(request, request.user)
        audit(request.user, "password_changed", f"user:{request.user.pk}")
        return Response({"ok": True})


class Profile(APIView):
    """Shop and distributor details. Changing who gets paid sends the account back for checks."""

    def put(self, request):
        user = request.user
        if user.role not in (User.SHOP, User.DISTRIBUTOR):
            raise Problem("not_found", "There is no business profile on this account.", 404)
        party = getattr(user, user.role)
        open_loan = party.loans.filter(status__in=Loan.OPEN).exists()
        fields = valid(Business, request.data, instance=party)
        if user.role == User.SHOP:
            fields.update(valid(ShopMoney, request.data))
        changed = {k: v for k, v in fields.items() if getattr(party, k) != v}
        sensitive = {"name", "vpa", "household_income"} & changed.keys()
        if open_loan and {"name", "vpa"} & changed.keys():
            raise Problem("profile_locked", "Name and UPI ID can't change while a loan is open.")
        with transaction.atomic():
            for key, value in changed.items():
                setattr(party, key, value)
            if sensitive and party.status == "verified":
                party.status, party.status_note = "pending", ""
                notify_lenders("lender_recheck", f"/desk/{user.role}s/{party.pk}", name=party.name)
            party.save()
            if changed:
                audit(user, "profile_changed", f"{user.role}:{party.pk}", fields=sorted(changed))
        return Response({"user": user_json(user)})


class Notifications(APIView):
    def get(self, request):
        rows = request.user.notifications.all()[:40]
        return Response({"unread": request.user.notifications.filter(read_at=None).count(),
                         "items": [{"id": n.pk, "kind": n.kind, "params": n.params, "link": n.link,
                                    "at": n.created_at, "read": bool(n.read_at)} for n in rows]})

    def post(self, request):
        request.user.notifications.filter(read_at=None).update(read_at=timezone.now())
        return Response({"unread": 0})


class PublicTerms(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        p = Policy.current()
        return Response({"lender_name": p.lender_name, "registration_no": p.registration_no, "open": p.can_lend,
                         "rate_bps": p.rate_bps, "share_bps": p.share_bps, "tenor_days": p.tenor_days,
                         "distributor_fee_bps": p.distributor_fee_bps, "cooling_off_days": p.cooling_off_days,
                         "min_loan": p.min_loan, "max_loan": p.max_loan, "min_history_days": p.min_history_days,
                         "grievance": {"name": p.grievance_name, "phone": p.grievance_phone,
                                       "email": p.grievance_email}})
