import io
import random
from datetime import datetime, timedelta
from unittest import mock
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import User
from credit.models import Policy

IST = ZoneInfo("Asia/Kolkata")
START = datetime(2026, 12, 18, 11, 0, tzinfo=IST)
GSTIN = "27AAPFU0939F1ZV"


@override_settings(SESSION_COOKIE_AGE=60 * 60 * 24 * 365)
class Base(TestCase):
    """Runs on a fixed clock that tests can move forward."""

    def setUp(self):
        cache.clear()
        self.clock = START
        patch = mock.patch("django.utils.timezone.now", side_effect=lambda: self.clock)
        patch.start()
        self.addCleanup(patch.stop)
        self.lender_user = User.objects.create_user("9000000001", "lender-pass-1", name="Lata", role="lender")
        self.lender = self.sign_in("9000000001", "lender-pass-1")
        self.shop = self.new_shop()
        self.dist = self.new_distributor()

    @property
    def today(self):
        return self.clock.date()

    def forward(self, days):
        self.clock += timedelta(days=days)

    def sign_in(self, phone, password):
        client = APIClient()
        self.ok(client.post("/api/login", {"phone": phone, "password": password}, format="json"))
        return client

    def ok(self, response, status=None):
        if status:
            self.assertEqual(response.status_code, status, response.content)
        else:
            self.assertLess(response.status_code, 300, response.content)
        return response.json()

    def bad(self, response, code):
        self.assertGreaterEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["code"], code, response.content)
        return response.json()

    def new_shop(self, phone="9000000002", vpa="asha@okbank", **extra):
        client = APIClient()
        self.ok(client.post("/api/register/shop", {
            "phone": phone, "password": "shop-pass-12", "person": "Asha Devi", "name": "Asha Kirana",
            "category": "kirana", "address": "12 Sadar Bazaar", "city": "Gurugram", "pincode": "122001", "vpa": vpa,
            "household_income": 480_000_00, "other_emis": 0, "consent": True, **extra}, format="json"))
        return client

    def new_distributor(self, phone="9000000003", vpa="verma@okbank", gstin=GSTIN, **extra):
        client = APIClient()
        self.ok(client.post("/api/register/distributor", {
            "phone": phone, "password": "dist-pass-12", "person": "Ravi Verma", "name": "Verma Traders",
            "supplies": "Biscuits and soap", "gstin": gstin, "address": "4 Udyog Vihar", "city": "Gurugram",
            "pincode": "122016", "vpa": vpa, **extra}, format="json"))
        return client

    def csv(self, days=240, per_day=2500, payer=None, extra=()):
        rng = random.Random(3)
        lines = ["Transaction ID,Transaction Date,Amount (Rs),Status,Customer VPA"]
        for i in range(days, 0, -1):
            day = self.today - timedelta(days=i)
            for n in range(5):
                amount = per_day / 5 * rng.uniform(0.8, 1.2)
                lines.append(f"T{day:%Y%m%d}{n},{day:%d-%m-%Y} 10:0{n}:00,{amount:.2f},SUCCESS,"
                             f"{payer or f'c{rng.randint(1, 90)}@upi'}")
        lines += list(extra)
        return "\n".join(lines)

    def upload(self, text=None, client=None, name="sales.csv", **data):
        file = io.BytesIO((text or self.csv()).encode())
        file.name = name
        return (client or self.shop).post("/api/shop/sales/upload", {"file": file, **data}, format="multipart")

    def open_for_business(self):
        self.ok(self.lender.put("/api/desk/policy", {
            "lender_name": "Sample Finance Ltd", "lender_vpa": "lender@okbank", "grievance_name": "Neha Rao",
            "grievance_phone": "9000000009", "grievance_email": "help@lender.example"}, format="json"))
        self.ok(self.lender.post("/api/desk/lending", {"open": True}, format="json"))
        for kind in ("shops", "distributors"):
            for row in self.ok(self.lender.get(f"/api/desk/{kind}"))["items"]:
                self.ok(self.lender.post(f"/api/desk/{kind}/{row['id']}/check",
                                         {"status": "verified", "visited_on": str(self.today)}, format="json"))

    def dist_id(self, vpa="verma@okbank"):
        return self.ok(self.shop.get("/api/shop/distributors", {"q": vpa}))["distributor"]["id"]

    def request(self, amount=8000_00, client=None):
        client, dist = client or self.shop, self.dist_id()
        quote = self.ok(client.post("/api/shop/quote", {"distributor": dist, "amount": amount}, format="json"))
        return client.post("/api/shop/loans", {"distributor": dist, "amount": amount, "bill_no": "B-17",
                                               "accepted": quote["hash"]}, format="json")

    def active_loan(self, amount=8000_00, utr="100000000001"):
        self.open_for_business()
        self.ok(self.upload())
        pk = self.ok(self.request(amount))["id"]
        self.ok(self.dist.post(f"/api/distributor/loans/{pk}/accept"))
        self.ok(self.lender.post(f"/api/desk/loans/{pk}/approve", {"note": "Checked bill by phone"}, format="json"))
        self.ok(self.lender.post(f"/api/desk/loans/{pk}/payout", {"utr": utr, "paid_on": str(self.today)},
                                 format="json"))
        self.ok(self.dist.post(f"/api/distributor/loans/{pk}/received"))
        return pk

    def pay(self, pk, amount, utr, confirm=True, on=None):
        loan = self.ok(self.shop.post(f"/api/loans/{pk}/repay",
                                      {"amount": amount, "paid_on": str(on or self.today), "utr": utr}, format="json"))
        rid = loan["repayments"][0]["id"]
        if confirm:
            self.ok(self.lender.post(f"/api/desk/repayments/{rid}/confirm"))
        return rid

    def left(self, pk):
        return self.ok(self.shop.get(f"/api/loans/{pk}"))["position"]["payoff"]

    def policy(self, **values):
        Policy.current()
        Policy.objects.filter(pk=1).update(**values)
