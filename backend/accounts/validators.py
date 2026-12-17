import re

from rest_framework.serializers import ValidationError

VPA = re.compile(r"^[a-z0-9.\-_]{2,60}@[a-z][a-z0-9]{1,30}$")
GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
GSTIN = re.compile(r"^(0[1-9]|[1-3][0-9]|97|99)[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")


def clean_phone(value):
    digits = re.sub(r"\D", "", str(value or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise ValidationError("Enter a 10-digit Indian mobile number.", code="phone")
    return digits


def clean_vpa(value):
    value = str(value or "").strip().lower()
    if not VPA.fullmatch(value):
        raise ValidationError("Enter a UPI ID like name@bank.", code="vpa")
    return value


def gstin_check_char(first14):
    total = 0
    for i, ch in enumerate(first14):
        product = GST_CHARS.index(ch) * (2 if i % 2 else 1)
        total += product // 36 + product % 36
    return GST_CHARS[(36 - total % 36) % 36]


def clean_gstin(value):
    value = re.sub(r"\s", "", str(value or "")).upper()
    if not GSTIN.fullmatch(value) or gstin_check_char(value[:14]) != value[14]:
        raise ValidationError("This GSTIN is not valid. Check it against the GST certificate.", code="gstin")
    return value


def clean_pincode(value):
    value = str(value or "").strip()
    if not re.fullmatch(r"[1-9]\d{5}", value):
        raise ValidationError("Enter a 6-digit PIN code.", code="pincode")
    return value


def clean_utr(value):
    value = re.sub(r"\s", "", str(value or "")).upper()
    if not re.fullmatch(r"\d{12}", value):
        raise ValidationError("Enter the 12-digit UPI reference number (UTR).", code="utr")
    return value
