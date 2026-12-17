import getpass
import os

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from accounts.models import User, audit
from accounts.validators import clean_phone


class Command(BaseCommand):
    help = "Creates a lender account. Lenders can't sign up on the website."

    def add_arguments(self, parser):
        parser.add_argument("--phone")
        parser.add_argument("--name")
        parser.add_argument("--if-none", action="store_true", help="Do nothing when a lender already exists")

    def handle(self, *args, **options):
        if options["if_none"] and User.objects.filter(role=User.LENDER).exists():
            return
        self.stdout.write("Create the lender account (the person who approves loans and sends payouts).")
        name = options["name"] or input("  Name: ").strip()
        try:
            phone = clean_phone(options["phone"] or input("  Mobile number: "))
        except Exception:
            raise CommandError("Enter a 10-digit Indian mobile number.")
        if User.objects.filter(phone=phone).exists():
            raise CommandError("This mobile number already has an account.")
        password = os.environ.get("LENDER_PASSWORD") or getpass.getpass("  Password (hidden as you type): ")
        try:
            validate_password(password)
        except ValidationError as exc:
            raise CommandError(" ".join(exc.messages))
        user = User.objects.create_user(phone, password, name=name, role=User.LENDER)
        audit(user, "lender_created", f"user:{user.pk}")
        self.stdout.write(self.style.SUCCESS("Lender account ready."))
