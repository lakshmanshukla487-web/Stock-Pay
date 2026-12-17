from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    def create_user(self, phone, password, **extra):
        user = self.model(phone=phone, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user


class User(AbstractBaseUser):
    SHOP, DISTRIBUTOR, LENDER = "shop", "distributor", "lender"
    ROLES = [(SHOP, "Shop"), (DISTRIBUTOR, "Distributor"), (LENDER, "Lender")]

    phone = models.CharField(max_length=10, unique=True)
    name = models.CharField(max_length=80)
    role = models.CharField(max_length=12, choices=ROLES)
    language = models.CharField(max_length=2, default="en", choices=[("en", "English"), ("hi", "Hindi")])
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = ["name"]
    objects = UserManager()

    def __str__(self):
        return f"{self.name} ({self.role})"


class Verifiable(models.Model):
    """Someone the lender must check before money moves."""
    PENDING, VERIFIED, REJECTED = "pending", "verified", "rejected"
    STATUSES = [(PENDING, "Waiting for checks"), (VERIFIED, "Verified"), (REJECTED, "Not verified")]

    status = models.CharField(max_length=10, choices=STATUSES, default=PENDING, db_index=True)
    status_note = models.CharField(max_length=300, blank=True)
    checked_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    checked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        abstract = True


class Shop(Verifiable):
    CATEGORIES = ["kirana", "dairy", "medical", "stationery", "mobile", "clothing", "food", "hardware", "other"]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="shop")
    name = models.CharField(max_length=100)
    category = models.CharField(max_length=20, choices=[(c, c) for c in CATEGORIES])
    address = models.CharField(max_length=200)
    city = models.CharField(max_length=60)
    pincode = models.CharField(max_length=6)
    vpa = models.CharField("UPI ID", max_length=80, unique=True)
    household_income = models.BigIntegerField(help_text="Yearly household income, paise")
    other_emis = models.BigIntegerField(default=0, help_text="Other loan repayments a month, paise")
    consent_at = models.DateTimeField(null=True, blank=True)
    consent_version = models.CharField(max_length=20, blank=True)

    def __str__(self):
        return self.name


class Distributor(Verifiable):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="distributor")
    name = models.CharField(max_length=100)
    supplies = models.CharField(max_length=120)
    gstin = models.CharField("GSTIN", max_length=15, unique=True)
    address = models.CharField(max_length=200)
    city = models.CharField(max_length=60)
    pincode = models.CharField(max_length=6)
    vpa = models.CharField("UPI ID", max_length=80, unique=True)
    visited_on = models.DateField(null=True, blank=True)

    def __str__(self):
        return self.name


class Notification(models.Model):
    """`kind` is translated by the website; `params` fills in the blanks."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=40)
    params = models.JSONField(default=dict)
    link = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]
        indexes = [models.Index(fields=["user", "read_at"])]


class AuditEvent(models.Model):
    """Append-only record of every decision. Nothing in the app edits or deletes these."""
    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    action = models.CharField(max_length=40, db_index=True)
    subject = models.CharField(max_length=60, db_index=True)
    detail = models.JSONField(default=dict)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]


def notify(user, kind, link="", **params):
    Notification.objects.create(user=user, kind=kind, link=link, params=params)


def notify_lenders(kind, link="", **params):
    for user in User.objects.filter(role=User.LENDER, is_active=True):
        notify(user, kind, link, **params)


def audit(actor, action, subject, **detail):
    AuditEvent.objects.create(actor=actor, action=action, subject=subject, detail=detail)
