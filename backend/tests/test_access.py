from django.test import Client

from accounts.validators import gstin_check_char

from .base import GSTIN, Base


class Access(Base):
    def test_other_people_can_not_see_or_touch_a_loan(self):
        pk = self.active_loan()
        stranger = self.new_shop("9000000012", "other@okbank")
        first14 = "07AAACB1234C1Z"
        rival = self.new_distributor("9000000013", "rival@okbank", first14 + gstin_check_char(first14))
        for client in (stranger, rival):
            self.assertEqual(client.get(f"/api/loans/{pk}").status_code, 404)
            self.assertEqual(client.get(f"/api/loans/{pk}/photo").status_code, 404)
        self.assertEqual(stranger.post(f"/api/loans/{pk}/cancel").status_code, 404)
        self.assertEqual(rival.post(f"/api/distributor/loans/{pk}/received").status_code, 404)

    def test_only_lenders_reach_the_desk(self):
        pk = self.active_loan()
        for path in ("overview", "loans", f"loans/{pk}", "shops", "distributors", "repayments", "policy", "ledger",
                     "ledger.csv", "audit"):
            self.assertEqual(self.lender.get(f"/api/desk/{path}").status_code, 200, path)
            for client in (self.shop, self.dist):
                self.assertEqual(client.get(f"/api/desk/{path}").status_code, 403, path)
            self.assertEqual(Client().get(f"/api/desk/{path}").status_code, 401, path)

    def test_distributor_never_sees_the_shops_loan_details(self):
        pk = self.active_loan()
        seen = self.ok(self.dist.get(f"/api/loans/{pk}"))
        for key in ("left", "position", "assessment", "risk", "key_facts", "repayments", "overdue_days"):
            self.assertNotIn(key, seen)

    def test_shop_never_sees_the_risk_score(self):
        self.open_for_business()
        self.ok(self.upload())
        pk = self.ok(self.request())["id"]
        self.assertNotIn("risk", self.ok(self.shop.get(f"/api/loans/{pk}")))

    def test_nobody_can_sign_up_as_a_lender(self):
        client = self.new_shop("9000000014", "sneaky@okbank", role="lender")
        self.assertEqual(self.ok(client.get("/api/me"))["user"]["role"], "shop")

    def test_requests_without_a_csrf_token_are_refused(self):
        client = Client(enforce_csrf_checks=True)
        body = {"phone": "9000000002", "password": "shop-pass-12"}
        self.assertEqual(client.post("/api/login", body, content_type="application/json").status_code, 403)
        client.get("/api/me")
        token = client.cookies["csrftoken"].value
        self.assertEqual(client.post("/api/login", body, content_type="application/json",
                                     headers={"X-CSRFToken": token}).status_code, 200)
        self.assertEqual(client.post("/api/logout").status_code, 403)

    def test_login_is_rate_limited(self):
        codes = [Client().post("/api/login", {"phone": "9000000002", "password": "x"},
                               content_type="application/json").status_code for _ in range(12)]
        self.assertIn(429, codes)

    def test_signup_checks(self):
        from rest_framework.test import APIClient
        out = APIClient().post("/api/register/distributor", {
            "phone": "12", "password": "12345678", "person": "A", "name": "B", "supplies": "C",
            "gstin": GSTIN[:-1] + "A", "address": "D", "city": "E", "pincode": "0", "vpa": "nope"}, format="json")
        self.assertEqual({k: v["code"] for k, v in out.json()["fields"].items()},
                         {"phone": "phone", "password": "password", "gstin": "gstin", "pincode": "pincode",
                          "vpa": "vpa"})

    def test_changing_the_upi_id_needs_a_fresh_check(self):
        self.open_for_business()
        body = {"name": "Verma Traders", "address": "x", "city": "Gurugram", "pincode": "122016", "vpa": "new@okbank"}
        self.assertEqual(self.ok(self.dist.put("/api/profile", body, format="json"))["user"]["distributor"]["status"],
                         "pending")
        self.bad(self.shop.post("/api/shop/quote", {"distributor": self.dist_id("new@okbank"), "amount": 2000_00},
                                format="json"), "not_eligible")

    def test_upi_id_is_locked_while_a_loan_is_open(self):
        self.active_loan()
        body = {"name": "Verma Traders", "address": "x", "city": "Gurugram", "pincode": "122016", "vpa": "new@okbank"}
        self.bad(self.dist.put("/api/profile", body, format="json"), "profile_locked")
