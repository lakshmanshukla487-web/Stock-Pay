import io
from datetime import date, timedelta

from openpyxl import Workbook

from credit.interest import largest_clearing, run_down
from sales.importer import parse
from sales.models import DailySales

from .base import Base


class Import(Base):
    def test_same_file_twice_changes_nothing(self):
        text = self.csv()
        self.ok(self.upload(text))
        before = list(DailySales.objects.values_list("date", "amount"))
        again = self.ok(self.upload(text))
        self.assertEqual(again["upload"]["added"], 0)
        self.assertEqual(before, list(DailySales.objects.values_list("date", "amount")))

    def test_failed_payments_refunds_and_title_rows(self):
        text = ("Sales report,,,,\n,,,,\nTxn ID,Date,Amount,Status,Transaction Type\n'A1,'01/12/2026,\"1,200.50\",Success,Sale\n"
                "A2,01/12/2026,500,FAILED,Sale\nA3,01/12/2026,200,SUCCESS,Refund\nA4,01/12/2099,10,SUCCESS,Sale\n")
        out = parse("x.csv", text.encode(), date(2026, 12, 18))
        self.assertEqual([(t[0], t[2]) for t in out.txns], [("A1", 120050), ("A3", -20000)])
        self.assertEqual(out.skipped, 2)

    def test_excel_daily_totals(self):
        book = Workbook()
        book.active.append(["Date", "Total Sales"])
        book.active.append([date(2026, 12, 1), 1500])
        raw = io.BytesIO()
        book.save(raw)
        out = parse("x.xlsx", raw.getvalue(), date(2026, 12, 18))
        self.assertEqual(out.totals, {date(2026, 12, 1): [150000, 1]})

    def test_unknown_columns_can_be_picked_by_hand(self):
        text = "kab,kitna\n01-12-2026,900\n02-12-2026,800\n"
        out = self.upload(text)
        self.assertEqual((out.status_code, out.json()["params"]["headers"]), (422, ["kab", "kitna"]))
        self.ok(self.upload(text, mapping='{"date": 0, "amount": 1}'))
        self.assertEqual(DailySales.objects.count(), 2)

    def test_not_a_sales_file(self):
        self.bad(self.upload("\x00\x01\x02garbage"), "file_type")
        self.bad(self.upload("PK\x03\x04broken"), "file_unreadable")

    def test_typed_days(self):
        self.ok(self.upload())
        yesterday = str(self.today - timedelta(days=1))
        self.bad(self.shop.post("/api/shop/sales/day", {"date": yesterday, "amount": 1}, format="json"), "day_uploaded")
        self.ok(self.shop.post("/api/shop/sales/day", {"date": str(self.today), "amount": 2100_00}, format="json"))
        self.bad(self.shop.post("/api/shop/sales/day", {"date": str(self.today + timedelta(days=1)), "amount": 1},
                                format="json"), "day_future")

    def test_withdrawing_consent_deletes_sales(self):
        self.ok(self.upload())
        self.ok(self.shop.delete("/api/shop/consent"))
        self.assertEqual(DailySales.objects.count(), 0)
        self.bad(self.upload(), "no_consent")


class Limit(Base):
    def assess(self):
        return self.ok(self.shop.get("/api/shop/sales"))["assessment"]

    def codes(self):
        return [b["code"] for b in self.assess()["blockers"]]

    def test_limit_fits_fifteen_percent_of_a_weak_month(self):
        self.ok(self.upload())
        out = self.assess()
        weak = out["forecast"]["weak_total"]
        self.assertGreater(out["limit"], 0)
        self.assertLessEqual(out["limit"], weak * 0.15)
        self.assertGreater(out["limit"], weak * 0.15 * 0.95)

    def test_short_old_or_missing_sales_give_no_limit(self):
        self.assertEqual(self.codes(), ["no_sales"])
        self.ok(self.upload(self.csv(60)))
        self.assertIn("short_history", self.codes())
        self.ok(self.upload(self.csv(240)))
        self.assertEqual(self.codes(), [])
        self.forward(5)
        self.assertIn("old_sales", self.codes())

    def test_income_cap_for_low_income_homes(self):
        from accounts.models import Shop
        self.ok(self.upload())
        Shop.objects.update(household_income=120_000_00, other_emis=1_000_00)      # room: 5,000 - 1,000 a month
        out = self.assess()
        self.assertLessEqual(out["limit"] * 1.0296, 4000_00)
        self.assertIn("income_cap", [n["code"] for n in out["notes"]])

    def test_typed_days_lower_the_limit(self):
        self.ok(self.upload())
        before = self.assess()["limit"]
        self.clock += timedelta(seconds=5)
        DailySales.objects.filter(date__gte=self.today - timedelta(days=30)).update(source="manual")
        DailySales.objects.last().save()
        self.assertLess(self.assess()["limit"], before)

    def test_interest_arithmetic(self):
        day, interest, left = run_down(8000_00, 3600, [333_34 + 4_00] * 30)
        self.assertEqual(left, 0)
        self.assertTrue(95_00 < interest < 105_00, interest)                      # the pitch's "about ₹100"
        best = largest_clearing(3600, [300_00] * 30, 10**8)
        self.assertIsNotNone(run_down(best, 3600, [300_00] * 30)[0])
        self.assertIsNone(run_down(best + 1, 3600, [300_00] * 30)[0])
        self.assertTrue(day <= 30)
