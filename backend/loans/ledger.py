import uuid

from django.db.models import Sum

from .models import JournalLine as J


def post(loan, date, memo, lines):
    """`lines` is [(account, paise)], debits positive. Refuses to save an entry that does not balance."""
    lines = [(a, v) for a, v in lines if v]
    if sum(v for _, v in lines) != 0:
        raise ValueError("Journal entry does not balance")
    entry = uuid.uuid4()
    J.objects.bulk_create([J(entry=entry, loan=loan, account=a, amount=v, memo=memo, date=date) for a, v in lines])


def payout(loan):
    post(loan, loan.disbursed_on, f"Paid distributor, UTR {loan.payout_utr}",
         [(J.LOANS, loan.principal), (J.BANK, -loan.payout_amount), (J.FEES, -loan.distributor_fee)])


def undo_payout(loan):
    post(loan, loan.disbursed_on, f"Payout not received, UTR {loan.payout_utr}",
         [(J.LOANS, -loan.principal), (J.BANK, loan.payout_amount), (J.FEES, loan.distributor_fee)])


def repayment(payment, before, after):
    """Posts how this payment changed the split. Replaying handles payments confirmed out of order."""
    interest = after.interest_paid - before.interest_paid
    principal = after.principal_paid - before.principal_paid
    post(payment.loan, payment.paid_on, f"Repayment, UTR {payment.utr}",
         [(J.BANK, payment.amount), (J.INTEREST, -interest), (J.LOANS, -principal)])


def totals():
    return {row["account"]: row["t"] for row in J.objects.values("account").annotate(t=Sum("amount"))}
