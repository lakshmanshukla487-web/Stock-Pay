from django.db import models
from django.db.models import Q
from django.utils import timezone

from accounts.models import Distributor, Shop, User


class Loan(models.Model):
    AWAITING_DISTRIBUTOR = "awaiting_distributor"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    PAID_OUT = "paid_out"
    PAYOUT_ISSUE = "payout_issue"
    ACTIVE = "active"
    CLOSED = "closed"
    DECLINED = "declined"
    CANCELLED = "cancelled"
    STATUSES = [
        (AWAITING_DISTRIBUTOR, "Waiting for distributor"), (IN_REVIEW, "With lender"), (APPROVED, "Approved, to be paid"),
        (PAID_OUT, "Paid, waiting for receipt"), (PAYOUT_ISSUE, "Distributor says money not received"),
        (ACTIVE, "Being repaid"), (CLOSED, "Repaid"), (DECLINED, "Declined"), (CANCELLED, "Cancelled"),
    ]
    OPEN = [AWAITING_DISTRIBUTOR, IN_REVIEW, APPROVED, PAID_OUT, PAYOUT_ISSUE, ACTIVE]
    OPEN_PAID = [PAID_OUT, ACTIVE]

    shop = models.ForeignKey(Shop, on_delete=models.PROTECT, related_name="loans")
    distributor = models.ForeignKey(Distributor, on_delete=models.PROTECT, related_name="loans")
    status = models.CharField(max_length=24, choices=STATUSES, default=AWAITING_DISTRIBUTOR, db_index=True)

    # Terms are copied from the policy so later policy changes never touch this loan.
    principal = models.BigIntegerField()
    distributor_fee = models.BigIntegerField()
    rate_bps = models.PositiveIntegerField()
    share_bps = models.PositiveIntegerField()
    tenor_days = models.PositiveIntegerField()
    cooling_off_days = models.PositiveIntegerField()

    bill_no = models.CharField(max_length=40)
    bill_photo = models.CharField(max_length=80, blank=True)
    key_facts = models.JSONField()
    key_facts_hash = models.CharField(max_length=64)
    accepted_at = models.DateTimeField(help_text="When the shop accepted the key facts")
    assessment = models.JSONField()
    risk = models.JSONField(default=dict)

    requested_at = models.DateTimeField(default=timezone.now)
    distributor_accepted_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    decided_at = models.DateTimeField(null=True, blank=True)
    decline_reason = models.CharField(max_length=40, blank=True)
    payout_utr = models.CharField(max_length=12, blank=True)
    disbursed_on = models.DateField(null=True, blank=True)
    due_on = models.DateField(null=True, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    closed_on = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["shop"], name="one_open_loan_per_shop",
                                    condition=Q(status__in=["awaiting_distributor", "in_review", "approved",
                                                            "paid_out", "payout_issue", "active"])),
            models.UniqueConstraint(fields=["payout_utr"], name="payout_utr_once", condition=~Q(payout_utr="")),
            models.CheckConstraint(condition=Q(principal__gt=0) & Q(distributor_fee__gte=0), name="loan_amounts_valid"),
        ]

    @property
    def ref(self):
        return f"SP-{self.pk:05d}"

    @property
    def payout_amount(self):
        return self.principal - self.distributor_fee


class LoanEvent(models.Model):
    """What happened to a loan, in order. Shown as the loan's history."""
    loan = models.ForeignKey(Loan, on_delete=models.CASCADE, related_name="events")
    kind = models.CharField(max_length=40)
    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="+")
    note = models.CharField(max_length=300, blank=True)
    private = models.BooleanField(default=False, help_text="Only the lender sees it")
    params = models.JSONField(default=dict)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["id"]


class Repayment(models.Model):
    PENDING, CONFIRMED, REJECTED = "pending", "confirmed", "rejected"
    STATUSES = [(PENDING, "Waiting for lender"), (CONFIRMED, "Received"), (REJECTED, "Not found")]

    loan = models.ForeignKey(Loan, on_delete=models.PROTECT, related_name="repayments")
    amount = models.BigIntegerField()
    paid_on = models.DateField()
    utr = models.CharField(max_length=12)
    status = models.CharField(max_length=10, choices=STATUSES, default=PENDING, db_index=True)
    note = models.CharField(max_length=200, blank=True)
    decided_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT, related_name="+")
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["utr"], name="repayment_utr_once", condition=~Q(status="rejected")),
            models.CheckConstraint(condition=Q(amount__gt=0), name="repayment_positive"),
        ]


class JournalLine(models.Model):
    """Double-entry ledger. Lines with the same `entry` always add up to zero."""
    BANK, LOANS, INTEREST, FEES = "bank", "loans", "interest_income", "distributor_fees"

    entry = models.UUIDField(db_index=True)
    loan = models.ForeignKey(Loan, on_delete=models.PROTECT, related_name="journal")
    account = models.CharField(max_length=20)
    amount = models.BigIntegerField(help_text="Paise; debit positive, credit negative")
    memo = models.CharField(max_length=120)
    date = models.DateField()
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["id"]
