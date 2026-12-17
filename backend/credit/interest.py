"""Money arithmetic. Everything is whole paise; interest is simple, daily, on the unpaid amount."""
from decimal import ROUND_HALF_UP, Decimal

YEAR = 365


def daily_interest(principal, rate_bps, days=1):
    return Decimal(principal) * rate_bps * days / (10_000 * YEAR)


def to_paise(value):
    return int(Decimal(value).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def run_down(principal, rate_bps, payments):
    """Pay off `principal` with one payment a day. Returns (day cleared or None, interest, left)."""
    left, accrued, interest = Decimal(principal), Decimal(0), Decimal(0)
    for day, pay in enumerate(payments, 1):
        today = daily_interest(left, rate_bps)
        accrued += today
        interest += today
        pay = Decimal(pay)
        to_interest = min(pay, accrued)
        accrued -= to_interest
        left -= min(pay - to_interest, left)
        if left <= 0 and accrued < 1:
            return day, to_paise(interest), 0
    return None, to_paise(interest), to_paise(left + accrued)


def largest_clearing(rate_bps, payments, ceiling):
    """Largest principal, in paise, that these payments clear in time."""
    low, high = 0, ceiling
    while low < high:
        mid = (low + high + 1) // 2
        if run_down(mid, rate_bps, payments)[0] is not None:
            low = mid
        else:
            high = mid - 1
    return low
