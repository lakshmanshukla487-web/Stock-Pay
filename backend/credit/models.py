from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from accounts.models import Shop


class Policy(models.Model):
    """The lender's own rules and details. There is exactly one row."""
    lender_name = models.CharField(max_length=120, blank=True)
    registration_no = models.CharField("RBI registration number", max_length=40, blank=True)
    lender_vpa = models.CharField("UPI ID that receives repayments", max_length=80, blank=True)
    grievance_name = models.CharField(max_length=80, blank=True)
    grievance_phone = models.CharField(max_length=10, blank=True)
    grievance_email = models.EmailField(blank=True)

    lending_open = models.BooleanField(default=False)
    rate_bps = models.PositiveIntegerField("Yearly interest, 1/100 of a percent", default=3600,
                                           validators=[MaxValueValidator(6000)])
    share_bps = models.PositiveIntegerField("Share of daily sales", default=1500,
                                            validators=[MinValueValidator(100), MaxValueValidator(3000)])
    distributor_fee_bps = models.PositiveIntegerField(default=100, validators=[MaxValueValidator(500)])
    tenor_days = models.PositiveIntegerField(default=30, validators=[MinValueValidator(7), MaxValueValidator(90)])
    cooling_off_days = models.PositiveIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(15)])
    min_loan = models.BigIntegerField(default=1000_00, validators=[MinValueValidator(100)])
    max_loan = models.BigIntegerField(default=20000_00, validators=[MinValueValidator(100)])
    min_history_days = models.PositiveIntegerField(default=180, validators=[MinValueValidator(150)])
    min_selling_days = models.PositiveIntegerField(default=20, validators=[MaxValueValidator(30)])
    max_sales_age_days = models.PositiveIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(15)])
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def current(cls):
        return cls.objects.get_or_create(pk=1)[0]

    @property
    def missing(self):
        needed = ["lender_name", "lender_vpa", "grievance_name", "grievance_phone", "grievance_email"]
        return [f for f in needed if not getattr(self, f)]

    @property
    def can_lend(self):
        return self.lending_open and not self.missing


class Assessment(models.Model):
    """The latest forecast and limit for a shop. A loan keeps its own copy."""
    shop = models.OneToOneField(Shop, on_delete=models.CASCADE, related_name="assessment")
    fingerprint = models.CharField(max_length=64)
    result = models.JSONField()
    created_at = models.DateTimeField(default=timezone.now)
