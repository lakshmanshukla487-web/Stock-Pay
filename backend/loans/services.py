"""Every change to a loan goes through one of these functions.

Each runs in a write-locked transaction, re-reads the loan, checks who is acting
and what state the loan is in, then records the event, the audit line and the
notifications together."""
import hashlib
import json
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from accounts.models import Shop, audit, notify, notify_lenders
from config.errors import Problem
from credit.limits import assess, estimate
from credit.models import Policy
from credit.risk import check
from sales.services import today

from . import ledger
from .balance import balance
from .models import Loan, LoanEvent, Repayment

DECLINE_REASONS = ["sales_unclear", "distributor_unclear", "bill_unclear", "income", "fraud_signs", "details_mismatch",
                   "other_debt", "not_lending"]


def _event(loan, kind, actor, note="", private=False, **params):
    LoanEvent.objects.create(loan=loan, kind=kind, actor=actor, note=note, private=private, params=params)
    audit(actor, f"loan_{kind}", f"loan:{loan.pk}", note=note, **params)


def _locked(loan_id, *statuses):
    loan = (Loan.objects.select_for_update().select_related("shop__user", "distributor__user").get(pk=loan_id))
    if statuses and loan.status not in statuses:
        raise Problem("loan_moved_on", "This loan has already moved to another step. Refresh to see it.")
    return loan


def _unique(save):
    try:
        with transaction.atomic():
            save()
    except IntegrityError:
        raise Problem("utr_used", "This UTR is already recorded for another payment.")


# ---------------------------------------------------------------- shop

def shop_blockers(shop, policy):
    """Reasons this shop can't start a loan right now, apart from its limit."""
    out = []
    if not policy.can_lend:
        out.append({"code": "lending_closed", "params": {}})
    if shop.status == Shop.REJECTED:
        out.append({"code": "shop_rejected", "params": {}})
    elif shop.status != Shop.VERIFIED:
        out.append({"code": "shop_pending", "params": {}})
    if shop.loans.filter(status__in=Loan.OPEN).exists():
        out.append({"code": "open_loan", "params": {}})
    return out


def key_facts(shop, distributor, amount, policy, assessment):
    cost = estimate(amount, assessment, policy)
    return {
        "version": 1, "lender": policy.lender_name, "registration_no": policy.registration_no,
        "borrower": shop.name, "paid_to": distributor.name, "paid_to_vpa": distributor.vpa,
        "amount": amount, "rate_bps": policy.rate_bps, "apr_bps": policy.rate_bps, "fees_to_shop": 0,
        "distributor_fee": amount * policy.distributor_fee_bps // 10_000,
        "share_bps": policy.share_bps, "tenor_days": policy.tenor_days, "cooling_off_days": policy.cooling_off_days,
        "expected_days": cost["days"], "expected_interest": cost["interest"],
        "expected_total": amount + cost["interest"], "max_interest": cost["interest_max"],
        "max_total": amount + cost["interest_max"], "late_fee": 0,
        "grievance": {"name": policy.grievance_name, "phone": policy.grievance_phone, "email": policy.grievance_email},
    }


def _hash(facts):
    return hashlib.sha256(json.dumps(facts, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def quote(shop, distributor, amount):
    policy = Policy.current()
    assessment = assess(shop, policy)
    blockers = shop_blockers(shop, policy) + assessment["blockers"]
    if blockers:
        raise Problem("not_eligible", "You can't start a loan right now.", blockers=blockers)
    if distributor.status != "verified" or not distributor.user.is_active:
        raise Problem("dist_not_verified", "The lender has not verified this distributor yet.")
    if distributor.vpa == shop.vpa:
        raise Problem("dist_same_vpa", "You can't pay your own UPI ID.")
    if amount < policy.min_loan:
        raise Problem("amount_low", "This is below the smallest loan.", 400, min=policy.min_loan)
    if amount > assessment["limit"]:
        raise Problem("amount_high", "This is more than your limit.", 400, limit=assessment["limit"])
    facts = key_facts(shop, distributor, amount, policy, assessment)
    return facts, _hash(facts), policy, assessment


def request_loan(shop, distributor, amount, bill_no, accepted_hash, bill_photo=""):
    with transaction.atomic():
        facts, mark, policy, assessment = quote(shop, distributor, amount)
        if accepted_hash != mark:
            raise Problem("facts_changed", "The terms changed while you were reading. Check them again.")
        try:
            with transaction.atomic():
                loan = Loan.objects.create(
                    shop=shop, distributor=distributor, principal=amount, distributor_fee=facts["distributor_fee"],
                    rate_bps=policy.rate_bps, share_bps=policy.share_bps, tenor_days=policy.tenor_days,
                    cooling_off_days=policy.cooling_off_days, bill_no=bill_no, bill_photo=bill_photo,
                    key_facts=facts, key_facts_hash=mark, accepted_at=timezone.now(), assessment=assessment)
        except IntegrityError:
            raise Problem("not_eligible", "You already have a loan open.",
                          blockers=[{"code": "open_loan", "params": {}}])
        loan.risk = check(shop, distributor, loan)
        loan.save(update_fields=["risk"])
        _event(loan, "requested", shop.user, amount=amount)
        notify(distributor.user, "dist_new_order", f"/orders/{loan.pk}", shop=shop.name, amount=amount)
    return loan


def cancel(loan_id, user):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.AWAITING_DISTRIBUTOR, Loan.IN_REVIEW)
        loan.status = Loan.CANCELLED
        loan.save(update_fields=["status"])
        _event(loan, "cancelled", user)
        notify(loan.distributor.user, "dist_cancelled", f"/orders/{loan.pk}", shop=loan.shop.name, ref=loan.ref)
    return loan


def add_repayment(loan_id, user, amount, paid_on, utr):
    with transaction.atomic():
        loan = _locked(loan_id, *Loan.OPEN_PAID)
        if paid_on > today() or paid_on < loan.disbursed_on:
            raise Problem("paid_on_range", "The payment date must be between the payout and today.", 400)
        if Loan.objects.filter(payout_utr=utr).exists():
            raise Problem("utr_used", "This UTR is already recorded for another payment.")
        left = balance(loan, statuses=(Repayment.CONFIRMED, Repayment.PENDING)).total
        if amount > left:
            raise Problem("amount_over", "This is more than you owe.", 400, left=max(left, 0))
        payment = Repayment(loan=loan, amount=amount, paid_on=paid_on, utr=utr)
        _unique(payment.save)
        _event(loan, "repayment_sent", user, amount=amount, utr=utr)
        notify_lenders("lender_repayment", "/desk/repayments", shop=loan.shop.name, amount=amount)
    return payment


# ---------------------------------------------------------------- distributor

def distributor_accept(loan_id, user):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.AWAITING_DISTRIBUTOR)
        loan.status, loan.distributor_accepted_at = Loan.IN_REVIEW, timezone.now()
        loan.save(update_fields=["status", "distributor_accepted_at"])
        _event(loan, "distributor_accepted", user, fee=loan.distributor_fee)
        notify(loan.shop.user, "shop_dist_accepted", f"/loans/{loan.pk}", distributor=loan.distributor.name)
        notify_lenders("lender_new_loan", f"/desk/loans/{loan.pk}", shop=loan.shop.name, amount=loan.principal)
    return loan


def distributor_decline(loan_id, user):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.AWAITING_DISTRIBUTOR)
        loan.status = Loan.DECLINED
        loan.decline_reason = "distributor"
        loan.save(update_fields=["status", "decline_reason"])
        _event(loan, "distributor_declined", user)
        notify(loan.shop.user, "shop_dist_declined", f"/loans/{loan.pk}", distributor=loan.distributor.name)
    return loan


def distributor_received(loan_id, user):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.PAID_OUT)
        loan.status, loan.received_at = Loan.ACTIVE, timezone.now()
        loan.save(update_fields=["status", "received_at"])
        _event(loan, "received", user, amount=loan.payout_amount)
        notify(loan.shop.user, "shop_active", f"/loans/{loan.pk}", distributor=loan.distributor.name)
    return loan


def distributor_not_received(loan_id, user):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.PAID_OUT)
        if loan.repayments.exclude(status=Repayment.REJECTED).exists():
            raise Problem("has_repayments", "The shop has started repaying, so call the lender to sort this out.")
        ledger.undo_payout(loan)
        _event(loan, "not_received", user, utr=loan.payout_utr)
        loan.status, loan.payout_utr, loan.disbursed_on, loan.due_on = Loan.PAYOUT_ISSUE, "", None, None
        loan.save(update_fields=["status", "payout_utr", "disbursed_on", "due_on"])
        notify_lenders("lender_not_received", f"/desk/loans/{loan.pk}", distributor=loan.distributor.name, ref=loan.ref)
        notify(loan.shop.user, "shop_not_received", f"/loans/{loan.pk}", distributor=loan.distributor.name)
    return loan


# ---------------------------------------------------------------- lender

def approve(loan_id, user, note):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.IN_REVIEW)
        policy = Policy.current()
        if not policy.can_lend:
            raise Problem("lending_closed", "Lending is paused.")
        if loan.shop.status != "verified" or loan.distributor.status != "verified":
            raise Problem("not_verified", "Verify both the shop and the distributor first.")
        loan.risk = check(loan.shop, loan.distributor, loan)
        if loan.risk["high"] and len(note) < 10:
            raise Problem("note_needed", "This loan has a serious warning. Write why you are approving it.", 400)
        loan.status, loan.decided_by, loan.decided_at = Loan.APPROVED, user, timezone.now()
        loan.save(update_fields=["status", "decided_by", "decided_at", "risk"])
        _event(loan, "override" if loan.risk["high"] else "reviewed", user, note=note, private=True,
               score=loan.risk["score"], flags=[f["code"] for f in loan.risk["flags"]])
        _event(loan, "approved", user)
        notify(loan.shop.user, "shop_approved", f"/loans/{loan.pk}", amount=loan.principal)
    return loan


def decline(loan_id, user, reason, note):
    if reason not in DECLINE_REASONS:
        raise Problem("reason_needed", "Pick a reason the shop can act on.", 400)
    with transaction.atomic():
        loan = _locked(loan_id, Loan.IN_REVIEW, Loan.APPROVED, Loan.PAYOUT_ISSUE)
        loan.status, loan.decline_reason = Loan.DECLINED, reason
        loan.decided_by, loan.decided_at = user, timezone.now()
        loan.save(update_fields=["status", "decline_reason", "decided_by", "decided_at"])
        _event(loan, "declined", user, reason=reason)
        if note:
            _event(loan, "lender_note", user, note=note, private=True)
        notify(loan.shop.user, "shop_declined", f"/loans/{loan.pk}", ref=loan.ref)
        notify(loan.distributor.user, "dist_declined", f"/orders/{loan.pk}", shop=loan.shop.name, ref=loan.ref)
    return loan


def record_payout(loan_id, user, utr, paid_on):
    with transaction.atomic():
        loan = _locked(loan_id, Loan.APPROVED, Loan.PAYOUT_ISSUE)
        if paid_on > today() or paid_on < timezone.localdate(loan.decided_at):
            raise Problem("paid_on_range", "The payout date must be between the approval and today.", 400)
        if Repayment.objects.filter(utr=utr).exclude(status=Repayment.REJECTED).exists():
            raise Problem("utr_used", "This UTR is already recorded for another payment.")
        loan.status, loan.payout_utr, loan.disbursed_on = Loan.PAID_OUT, utr, paid_on
        loan.due_on = paid_on + timedelta(days=loan.tenor_days)
        _unique(lambda: loan.save(update_fields=["status", "payout_utr", "disbursed_on", "due_on"]))
        ledger.payout(loan)
        _event(loan, "paid_out", user, utr=utr, amount=loan.payout_amount)
        notify(loan.distributor.user, "dist_paid", f"/orders/{loan.pk}", amount=loan.payout_amount, utr=utr,
               shop=loan.shop.name)
        notify(loan.shop.user, "shop_paid_out", f"/loans/{loan.pk}", distributor=loan.distributor.name,
               amount=loan.payout_amount)
    return loan


def confirm_repayment(payment_id, user):
    with transaction.atomic():
        payment = Repayment.objects.select_for_update().get(pk=payment_id)
        if payment.status != Repayment.PENDING:
            raise Problem("payment_done", "This payment is already dealt with.")
        loan = _locked(payment.loan_id, *Loan.OPEN_PAID)
        before = balance(loan)
        payment.status, payment.decided_by, payment.decided_at = Repayment.CONFIRMED, user, timezone.now()
        payment.save(update_fields=["status", "decided_by", "decided_at"])
        loan = _locked(payment.loan_id)
        after = balance(loan)
        payment.loan = loan
        ledger.repayment(payment, before, after)
        _event(loan, "repayment_confirmed", user, amount=payment.amount, utr=payment.utr)
        if after.total <= 0:
            loan.status, loan.closed_on = Loan.CLOSED, payment.paid_on
            loan.save(update_fields=["status", "closed_on"])
            _event(loan, "closed", user)
            notify(loan.shop.user, "shop_closed", f"/loans/{loan.pk}", ref=loan.ref)
        else:
            notify(loan.shop.user, "shop_repayment_ok", f"/loans/{loan.pk}", amount=payment.amount, left=after.total)
    return payment


def reject_repayment(payment_id, user, note):
    with transaction.atomic():
        payment = Repayment.objects.select_for_update().select_related("loan__shop__user").get(pk=payment_id)
        if payment.status != Repayment.PENDING:
            raise Problem("payment_done", "This payment is already dealt with.")
        payment.status, payment.note = Repayment.REJECTED, note
        payment.decided_by, payment.decided_at = user, timezone.now()
        payment.save(update_fields=["status", "note", "decided_by", "decided_at"])
        _event(payment.loan, "repayment_rejected", user, note=note, amount=payment.amount, utr=payment.utr)
        notify(payment.loan.shop.user, "shop_repayment_bad", f"/loans/{payment.loan_id}", amount=payment.amount,
               utr=payment.utr)
    return payment


def book(policy=None):
    """The lender's whole book in a handful of numbers, including the pilot's stop rule."""
    now = today()
    open_loans = list(Loan.objects.filter(status__in=Loan.OPEN_PAID).select_related("shop").prefetch_related("repayments"))
    left = overdue = late_count = due_week = 0
    for loan in open_loans:
        total = max(balance(loan, now).total, 0)
        left += total
        if loan.due_on < now:
            overdue += total
            late_count += 1
        elif (loan.due_on - now).days <= 7:
            due_week += total
    # Loan value still unpaid 7 days after the due date, over all loans that reached that point.
    matured = list(Loan.objects.filter(disbursed_on__isnull=False, due_on__lte=now - timedelta(days=7))
                   .prefetch_related("repayments"))
    lent = sum(loan.principal for loan in matured)
    unpaid = sum(max(balance(loan, loan.due_on + timedelta(days=7)).principal_left, 0) for loan in matured)
    return {"open_count": len(open_loans), "out": left, "overdue": overdue, "overdue_count": late_count,
            "due_week": due_week, "matured_count": len(matured), "unpaid_rate": round(unpaid / lent, 4) if lent else None}
