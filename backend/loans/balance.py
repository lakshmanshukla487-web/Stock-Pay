"""A loan's balance is always worked out from its payments, never stored.

That means no nightly job has to run: interest and overdue days are right
whenever someone opens the page, even if the server was off for a week.
"""
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal

from credit.interest import daily_interest, to_paise
from sales.services import sales_between, today

from .models import Loan, Repayment


@dataclass
class Balance:
    principal_left: int = 0
    interest_due: int = 0
    interest_paid: int = 0
    principal_paid: int = 0

    @property
    def total(self):
        return self.principal_left + self.interest_due

    @property
    def paid(self):
        return self.interest_paid + self.principal_paid


def balance(loan, as_of=None, extra=(), statuses=(Repayment.CONFIRMED,)):
    """Replays payments in date order. `extra` adds (date, paise) pairs that are not saved."""
    if not loan.disbursed_on:
        return Balance()
    as_of = as_of or today()
    payments = [(r.paid_on, r.amount) for r in loan.repayments.all() if r.status in statuses]
    payments = sorted(payments + list(extra), key=lambda p: p[0])
    left, accrued, cursor = Decimal(loan.principal), Decimal(0), loan.disbursed_on
    out = Balance()
    for day, amount in payments:
        if day > as_of:
            break
        accrued += daily_interest(left, loan.rate_bps, max((day - cursor).days, 0))
        cursor = max(cursor, day)
        to_interest = min(amount, to_paise(accrued))
        accrued = max(accrued - to_interest, Decimal(0))
        out.interest_paid += to_interest
        out.principal_paid += amount - to_interest
        left -= amount - to_interest
    accrued += daily_interest(max(left, Decimal(0)), loan.rate_bps, max((as_of - cursor).days, 0))
    out.principal_left = int(left)
    out.interest_due = to_paise(accrued) if left > 0 else 0
    return out


def schedule(loan, now=None):
    """Each day's sales, the share that was due from them, and what was paid."""
    now = now or today()
    if not loan.disbursed_on:
        return []
    end = min(loan.closed_on or now, loan.due_on, now)
    start = loan.disbursed_on + timedelta(days=1)
    sold = sales_between(loan.shop, start, end) if end >= start else {}
    paid = {}
    for r in loan.repayments.all():
        if r.status == Repayment.CONFIRMED:
            paid[r.paid_on] = paid.get(r.paid_on, 0) + r.amount
    rows = []
    for n in range(1, loan.tenor_days + 1):
        day = loan.disbursed_on + timedelta(days=n)
        sales = sold.get(day)
        rows.append({"day": n, "date": day.isoformat(), "sales": sales,
                     "share": to_paise(Decimal(sales) * loan.share_bps / 10_000) if sales is not None else None,
                     "paid": paid.get(day, 0), "future": day > now})
    if loan.disbursed_on in paid and rows:
        rows[0]["paid"] += paid[loan.disbursed_on]
    return rows


def position(loan, now=None):
    """Everything a screen needs to say about where a loan stands today."""
    now = now or today()
    if not loan.disbursed_on:
        return None
    bal = balance(loan, now)
    with_pending = balance(loan, now, statuses=(Repayment.CONFIRMED, Repayment.PENDING))
    rows = schedule(loan, now)
    share_so_far = sum(r["share"] or 0 for r in rows)
    sent = with_pending.paid
    total = max(with_pending.total, 0)
    open_loan = loan.status in Loan.OPEN_PAID
    overdue_days = max((now - loan.due_on).days, 0) if open_loan else 0
    due_now = total if now >= loan.due_on else min(max(share_so_far - sent, 0), total)
    reported = [r["date"] for r in rows if r["sales"] is not None]
    last = max((d for d in reported), default=loan.disbursed_on.isoformat())
    return {
        "total_left": max(bal.total, 0) if open_loan else 0,
        "principal_left": max(bal.principal_left, 0), "interest_due": bal.interest_due,
        "paid": bal.paid, "interest_paid": bal.interest_paid,
        "pending": with_pending.paid - bal.paid,
        "share_so_far": share_so_far, "due_now": due_now if open_loan else 0, "payoff": total if open_loan else 0,
        "days_left": (loan.due_on - now).days if open_loan else 0, "overdue_days": overdue_days,
        "cooling_off_until": (loan.disbursed_on + timedelta(days=loan.cooling_off_days)).isoformat(),
        "in_cooling_off": open_loan and now <= loan.disbursed_on + timedelta(days=loan.cooling_off_days),
        "last_sales_on": last, "days": rows,
    }
