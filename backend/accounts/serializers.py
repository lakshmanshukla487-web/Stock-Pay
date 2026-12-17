from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoError
from rest_framework import serializers as s

from .models import Distributor, Shop, User
from .validators import clean_gstin, clean_phone, clean_pincode, clean_vpa


class Account(s.Serializer):
    phone = s.CharField(validators=[])
    password = s.CharField(max_length=128, trim_whitespace=False)
    person = s.CharField(max_length=80)
    language = s.ChoiceField(["en", "hi"], default="en")

    def validate_phone(self, value):
        value = clean_phone(value)
        if User.objects.filter(phone=value).exists():
            raise s.ValidationError("This mobile number already has an account. Sign in instead.", code="phone_taken")
        return value

    def validate_password(self, value):
        try:
            validate_password(value)
        except DjangoError:
            raise s.ValidationError("Use at least 8 characters, not only numbers or a common password.", code="password")
        return value


class Business(s.Serializer):
    name = s.CharField(max_length=100)
    address = s.CharField(max_length=200)
    city = s.CharField(max_length=60)
    pincode = s.CharField()
    vpa = s.CharField()

    def validate_pincode(self, value):
        return clean_pincode(value)

    def validate_vpa(self, value):
        value = clean_vpa(value)
        for model in (Shop, Distributor):
            taken = model.objects.filter(vpa=value)
            if isinstance(self.instance, model):
                taken = taken.exclude(pk=self.instance.pk)
            if taken.exists():
                raise s.ValidationError("This UPI ID is already registered.", code="vpa_taken")
        return value


class ShopMoney(s.Serializer):
    household_income = s.IntegerField(min_value=0, max_value=10**11)
    other_emis = s.IntegerField(min_value=0, max_value=10**10, default=0)


class ShopSignup(Account, Business, ShopMoney):
    category = s.ChoiceField(Shop.CATEGORIES)
    consent = s.BooleanField()

    def validate_consent(self, value):
        if not value:
            raise s.ValidationError("We need your permission to read your sales before we can work out a limit.",
                                    code="consent")
        return value


class DistributorSignup(Account, Business):
    supplies = s.CharField(max_length=120)
    gstin = s.CharField()

    def validate_gstin(self, value):
        value = clean_gstin(value)
        if Distributor.objects.filter(gstin=value).exists():
            raise s.ValidationError("This GSTIN is already registered.", code="gstin_taken")
        return value


def user_json(user):
    out = {"id": user.pk, "phone": user.phone, "person": user.name, "role": user.role, "language": user.language}
    if user.role == User.SHOP:
        out["shop"] = shop_json(user.shop)
    elif user.role == User.DISTRIBUTOR:
        out["distributor"] = distributor_json(user.distributor)
    return out


def shop_json(shop):
    return {"id": shop.pk, "name": shop.name, "category": shop.category, "address": shop.address, "city": shop.city,
            "pincode": shop.pincode, "vpa": shop.vpa, "household_income": shop.household_income,
            "other_emis": shop.other_emis, "status": shop.status, "status_note": shop.status_note,
            "consent_at": shop.consent_at, "person": shop.user.name, "phone": shop.user.phone,
            "joined": shop.user.created_at, "checked_at": shop.checked_at}


def distributor_json(d, full=True):
    out = {"id": d.pk, "name": d.name, "supplies": d.supplies, "city": d.city, "vpa": d.vpa, "status": d.status}
    if full:
        out.update(gstin=d.gstin, address=d.address, pincode=d.pincode, visited_on=d.visited_on,
                   status_note=d.status_note, person=d.user.name, phone=d.user.phone, joined=d.user.created_at,
                   checked_at=d.checked_at)
    return out
