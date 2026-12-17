"""Writes a MADE-UP sales export, for trying Stock Pay without a real shop's data.

    python tools/make_sample_sales.py sample-sales.csv --per-day 2500 --days 240

The file name and every payer are invented. If you show it to anyone, say so.
"""
import argparse
import csv
import math
import random
from datetime import date, timedelta

PEAKS = [date(2025, 10, 20), date(2026, 3, 4), date(2026, 8, 28), date(2026, 10, 20), date(2026, 11, 8)]
WEEKDAY = [0.95, 0.9, 0.95, 1.0, 1.05, 1.2, 1.1]


def rows(per_day, days, end, seed):
    rng = random.Random(seed)
    payers = [f"customer{n:03d}@sample" for n in range(140)]
    for i in range(days, 0, -1):
        day = end - timedelta(days=i)
        if rng.random() < 0.03:
            continue                                              # shop shut
        level = per_day * WEEKDAY[day.weekday()] * (1 + 0.12 * math.cos(2 * math.pi * (day.day - 3) / 30))
        near = min((p - day).days % 10_000 for p in PEAKS)
        level *= 1.45 if near <= 7 else 1
        left = level * rng.lognormvariate(0, 0.16)
        n = 0
        while left > 5:
            n += 1
            amount = min(left, round(rng.lognormvariate(4.3, 0.8)) + 5)
            left -= amount
            yield [f"SAMPLE{day:%y%m%d}{n:03d}", f"{day:%d-%m-%Y} {rng.randint(8, 21):02d}:{rng.randint(0, 59):02d}:00",
                   f"{amount:.2f}", "SUCCESS", rng.choice(payers)]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("out")
    ap.add_argument("--per-day", type=float, default=2500)
    ap.add_argument("--days", type=int, default=240)
    ap.add_argument("--end", type=date.fromisoformat, default=date.today())
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    with open(a.out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Transaction ID", "Transaction Date", "Amount (Rs)", "Status", "Customer VPA"])
        w.writerows(rows(a.per_day, a.days, a.end, a.seed))
    print(f"Wrote made-up sales to {a.out}")


if __name__ == "__main__":
    main()
