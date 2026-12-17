from django.db import models
from django.utils import timezone

from accounts.models import Shop


class SalesUpload(models.Model):
    shop = models.ForeignKey(Shop, on_delete=models.CASCADE, related_name="uploads")
    filename = models.CharField(max_length=200)
    sha256 = models.CharField(max_length=64)
    rows_read = models.PositiveIntegerField()
    rows_added = models.PositiveIntegerField()
    rows_skipped = models.PositiveIntegerField()
    first_date = models.DateField()
    last_date = models.DateField()
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]


class SalesTxn(models.Model):
    """One payment a customer made to the shop, when the export lists them."""
    shop = models.ForeignKey(Shop, on_delete=models.CASCADE, related_name="txns")
    upload = models.ForeignKey(SalesUpload, on_delete=models.CASCADE, related_name="txns")
    reference = models.CharField(max_length=80)
    date = models.DateField()
    amount = models.BigIntegerField(help_text="Paise; negative for a refund")
    payer = models.CharField(max_length=100, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["shop", "reference"], name="one_row_per_reference")]
        indexes = [models.Index(fields=["shop", "date"]), models.Index(fields=["shop", "payer"])]


class DailySales(models.Model):
    UPLOAD, MANUAL = "upload", "manual"

    shop = models.ForeignKey(Shop, on_delete=models.CASCADE, related_name="days")
    date = models.DateField()
    amount = models.BigIntegerField(help_text="Paise")
    count = models.PositiveIntegerField(default=0)
    source = models.CharField(max_length=6, choices=[(UPLOAD, "Upload"), (MANUAL, "Typed in")])
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["date"]
        constraints = [
            models.UniqueConstraint(fields=["shop", "date"], name="one_total_per_day"),
            models.CheckConstraint(condition=models.Q(amount__gte=0), name="daily_sales_not_negative"),
        ]
