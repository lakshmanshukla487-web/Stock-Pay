from datetime import timedelta

from django.db.models import Sum

from loans.models import JournalLine, Loan

from .base import Base


class LoanJourney(Base):
    def test_full_journey_to_closed(self):
        pk = self.active_loan()
        loan = Loan.objects.get(pk=pk)
        self.assertEqual((loan.status, loan.payout_amount), ("active", 7920_00))
        self.assertEqual((loan.due_on - loan.disbursed_on).days, 30)
        self.forward(10)
        self.assertEqual(self.left(pk), 8000_00 + 7890)          # 8000 x 36% x 10/365 = 78.90
        self.pay(pk, 4000_00, "100000000002")
        self.forward(10)
        # 4,078.90 left as principal after interest is taken first, then 10 more days
        self.assertEqual(self.left(pk), 4078_90 + 4023)
        self.pay(pk, self.left(pk), "100000000003")
        loan.refresh_from_db()
        self.assertEqual(loan.status, "closed")
        self.assertEqual(self.left(pk), 0)

        sums = dict(JournalLine.objects.values_list("account").annotate(Sum("amount")))
        self.assertEqual(sum(sums.values()), 0)
        self.assertEqual(sums["loans"], 0)
        self.assertEqual(sums["distributor_fees"], -80_00)
        self.assertEqual(sums["interest_income"], -(7890 + 4023))
        self.assertEqual(sums["bank"], 80_00 + 7890 + 4023)
        self.ok(self.upload())
        self.assertEqual(self.ok(self.request())["id"], pk + 1)          # a repaid shop can borrow again

    def test_payments_confirmed_out_of_order_give_the_same_result(self):
        pk = self.active_loan()
        self.forward(5)
        first = self.pay(pk, 1000_00, "100000000002", confirm=False)
        self.forward(5)
        self.pay(pk, 1000_00, "100000000003")
        self.ok(self.lender.post(f"/api/desk/repayments/{first}/confirm"))
        interest = -JournalLine.objects.filter(account="interest_income").aggregate(t=Sum("amount"))["t"]
        position = self.ok(self.shop.get(f"/api/loans/{pk}"))["position"]
        self.assertEqual(interest, position["interest_paid"])
        self.assertEqual(JournalLine.objects.aggregate(t=Sum("amount"))["t"], 0)
        owed = JournalLine.objects.filter(account="loans").aggregate(t=Sum("amount"))["t"]
        self.assertEqual(owed, position["principal_left"])

    def test_due_now_is_the_share_of_reported_sales(self):
        pk = self.active_loan()
        self.forward(2)
        for back, amount in ((1, 2000_00), (0, 3000_00)):
            self.ok(self.shop.post("/api/shop/sales/day",
                                   {"date": str(self.today - timedelta(days=back)), "amount": amount}, format="json"))
        self.assertEqual(self.ok(self.shop.get(f"/api/loans/{pk}"))["position"]["due_now"], 750_00)
        self.pay(pk, 750_00, "100000000002", confirm=False)
        self.assertEqual(self.ok(self.shop.get(f"/api/loans/{pk}"))["position"]["due_now"], 0)

    def test_overdue_owes_everything_and_blocks_a_new_loan(self):
        pk = self.active_loan()
        self.forward(31)
        position = self.ok(self.shop.get(f"/api/loans/{pk}"))["position"]
        self.assertEqual((position["overdue_days"], position["due_now"]), (1, position["payoff"]))
        self.ok(self.upload(self.csv(30)))
        self.bad(self.shop.post("/api/shop/quote", {"distributor": self.dist_id(), "amount": 2000_00}, format="json"),
                 "not_eligible")
        self.forward(7)
        self.assertEqual(self.ok(self.lender.get("/api/desk/overview"))["book"]["unpaid_rate"], 1.0)

    def test_not_received_reverses_the_payout(self):
        self.open_for_business()
        self.ok(self.upload())
        pk = self.ok(self.request())["id"]
        self.ok(self.dist.post(f"/api/distributor/loans/{pk}/accept"))
        self.ok(self.lender.post(f"/api/desk/loans/{pk}/approve", {"note": "Checked by phone"}, format="json"))
        body = {"utr": "100000000001", "paid_on": str(self.today)}
        self.ok(self.lender.post(f"/api/desk/loans/{pk}/payout", body, format="json"))
        self.ok(self.dist.post(f"/api/distributor/loans/{pk}/not-received"))
        for row in JournalLine.objects.values("account").annotate(t=Sum("amount")):
            self.assertEqual(row["t"], 0, row)
        self.assertIsNone(Loan.objects.get(pk=pk).disbursed_on)
        self.ok(self.lender.post(f"/api/desk/loans/{pk}/payout", {**body, "utr": "100000000009"}, format="json"))
        self.assertEqual(Loan.objects.get(pk=pk).status, "paid_out")

    def test_steps_can_not_be_skipped_or_repeated(self):
        self.open_for_business()
        self.ok(self.upload())
        pk = self.ok(self.request())["id"]
        self.bad(self.lender.post(f"/api/desk/loans/{pk}/approve", {}, format="json"), "loan_moved_on")
        self.ok(self.dist.post(f"/api/distributor/loans/{pk}/accept"))
        self.bad(self.dist.post(f"/api/distributor/loans/{pk}/accept"), "loan_moved_on")
        self.bad(self.lender.post(f"/api/desk/loans/{pk}/payout", {"utr": "100000000001", "paid_on": str(self.today)},
                                  format="json"), "loan_moved_on")
        self.ok(self.shop.post(f"/api/loans/{pk}/cancel"))
        self.bad(self.lender.post(f"/api/desk/loans/{pk}/approve", {}, format="json"), "loan_moved_on")

    def test_a_utr_counts_once(self):
        pk = self.active_loan()
        self.bad(self.shop.post(f"/api/loans/{pk}/repay",
                                {"amount": 100_00, "paid_on": str(self.today), "utr": "100000000001"}, format="json"),
                 "utr_used")
        rid = self.pay(pk, 100_00, "100000000002", confirm=False)
        again = {"amount": 100_00, "paid_on": str(self.today), "utr": "100000000002"}
        self.bad(self.shop.post(f"/api/loans/{pk}/repay", again, format="json"), "utr_used")
        self.ok(self.lender.post(f"/api/desk/repayments/{rid}/reject", {"note": "Not in our bank"}, format="json"))
        self.ok(self.shop.post(f"/api/loans/{pk}/repay", again, format="json"))

    def test_can_not_overpay_or_date_a_payment_wrongly(self):
        pk = self.active_loan()
        body = {"amount": 8000_01, "paid_on": str(self.today), "utr": "100000000002"}
        self.bad(self.shop.post(f"/api/loans/{pk}/repay", body, format="json"), "amount_over")
        self.bad(self.shop.post(f"/api/loans/{pk}/repay", {**body, "amount": 100, "paid_on": "2026-12-25"},
                                format="json"), "paid_on_range")

    def test_terms_must_be_the_ones_accepted(self):
        self.open_for_business()
        self.ok(self.upload())
        dist = self.dist_id()
        quote = self.ok(self.shop.post("/api/shop/quote", {"distributor": dist, "amount": 8000_00}, format="json"))
        self.policy(rate_bps=4000)
        self.bad(self.shop.post("/api/shop/loans", {"distributor": dist, "amount": 8000_00, "bill_no": "1",
                                                    "accepted": quote["hash"]}, format="json"), "facts_changed")

    def test_a_ten_rupee_loan_works_for_trying_real_upi(self):
        self.policy(min_loan=10_00)
        pk = self.active_loan(10_00)
        loan = Loan.objects.get(pk=pk)
        self.assertEqual((loan.distributor_fee, loan.payout_amount), (10, 9_90))
        self.pay(pk, self.left(pk), "100000000002")
        loan.refresh_from_db()
        self.assertEqual(loan.status, "closed")

    def test_policy_changes_do_not_touch_open_loans(self):
        pk = self.active_loan()
        self.policy(rate_bps=100, share_bps=3000, tenor_days=90)
        self.forward(10)
        self.assertEqual(self.left(pk), 8000_00 + 7890)

    def test_pausing_lending_stops_new_loans(self):
        self.open_for_business()
        self.ok(self.upload())
        self.ok(self.lender.post("/api/desk/lending", {"open": False}, format="json"))
        out = self.bad(self.shop.post("/api/shop/quote", {"distributor": self.dist_id(), "amount": 8000_00},
                                      format="json"), "not_eligible")
        self.assertEqual(out["params"]["blockers"][0]["code"], "lending_closed")


class Warnings(Base):
    def flags(self, pk):
        return {f["code"] for f in self.ok(self.lender.get(f"/api/desk/loans/{pk}"))["risk"]["flags"]}

    def test_money_coming_back_from_the_distributor_needs_a_note(self):
        self.open_for_business()
        day = self.today - timedelta(days=4)
        self.ok(self.upload(self.csv(extra=[f"BACK1,{day:%d-%m-%Y},5000,SUCCESS,verma@okbank"])))
        pk = self.ok(self.request())["id"]
        self.ok(self.dist.post(f"/api/distributor/loans/{pk}/accept"))
        self.assertIn("money_back", self.flags(pk))
        self.bad(self.lender.post(f"/api/desk/loans/{pk}/approve", {"note": "ok"}, format="json"), "note_needed")
        self.ok(self.lender.post(f"/api/desk/loans/{pk}/approve", {"note": "Refund for damaged stock, saw credit note"},
                                 format="json"))
        self.assertNotIn("note", [e for e in self.ok(self.shop.get(f"/api/loans/{pk}"))["events"] if e["private"]])

    def test_one_payer_making_most_sales_is_flagged(self):
        self.open_for_business()
        self.ok(self.upload(self.csv(payer="cousin@upi")))
        self.assertIn("one_payer", self.flags(self.ok(self.request())["id"]))

    def test_clean_shop_has_no_serious_warning(self):
        self.open_for_business()
        self.ok(self.upload())
        pk = self.ok(self.request())["id"]
        self.assertFalse(self.ok(self.lender.get(f"/api/desk/loans/{pk}"))["risk"]["high"])
