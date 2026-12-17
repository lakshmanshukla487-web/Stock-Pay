# Stock Pay

**Pay the distributor today. Repay as you sell.**

A kirana shop is often short of cash when the distributor arrives, so it orders less and loses sales. With Stock Pay, a lender pays the distributor directly by UPI. The shop repays from 15% of each day's Paytm sales, in full within 30 days.

Built by Team SHH (Lakshman, Aditya Shukla, Nirbhav Sekhri) for the Paytm Build for India hackathon, theme 3: Credit.

![Stock Pay home page with a repayment calculator](docs/images/home.png)

## Contents

- [What it does](#what-it-does)
- [Screens](#screens)
- [Run it](#run-it)
- [First loan, step by step](#first-loan-step-by-step)
- [What is automatic, and what is not](#what-is-automatic-and-what-is-not)
- [How it is built](#how-it-is-built)
- [Tests](#tests)
- [Data and privacy](#data-and-privacy)

## What it does

| For | What they can do |
| --- | --- |
| **Shop** (English and Hindi) | Upload sales, get a limit, scan the distributor's UPI QR, see the full cost before agreeing, repay by UPI |
| **Distributor** (English and Hindi) | Show a QR, accept or decline a bill and its 1% fee, confirm the money arrived |
| **Lender** | Verify people, see the forecast and warnings, approve or decline, pay, match repayments, pause lending |

**Sales forecast.** Two models learn from the shop's own history. They are tested on its past months and used only if they beat repeating the last 30 days. The limit is what 15% of a weak month can repay.

**Fraud warnings.** Clear rules look for fake distributors, money flowing back to the shop and inflated sales. A person makes every decision, and overruling a serious warning needs a written reason.

**Ledger.** Every payment is recorded as a balanced double entry, in whole paise.

## Screens

The names, sales and payment numbers below are made up.

**Shop:** the limit, the cost of a loan, and a loan being repaid

![Three shop screens on a phone](docs/images/shop.png)

**Distributor:** the QR and a bill to accept. On the right, the shop's home page in Hindi

![Two distributor screens and one Hindi shop screen](docs/images/distributor-and-hindi.png)

## Run it

You need [Python 3.11+](https://www.python.org/downloads/) and [Node.js 20.19+, or 22.12+](https://nodejs.org/).

```
python run.py
```

The first run installs everything, builds the website, creates the database and asks you for the lender's name, mobile number and password. Then open http://localhost:8000.

| Command | What it does |
| --- | --- |
| `python run.py --lan` | Lets phones on the same Wi-Fi open the site |
| `python run.py --rebuild` | Rebuilds the website after you change it |
| `python run.py --test` | Runs the backend tests |

## First loan, step by step

Use three browser profiles or three different browsers, because each person signs in separately.

1. **Lender:** sign in, open **Lending rules**, fill in the lender details, save, then press **Open lending**.
2. **Shop:** register, then upload a sales file covering at least 180 days.
3. **Distributor:** register at `/join/distributor` with a valid GSTIN and the UPI ID that should receive money.
4. **Lender:** check and verify both under **Shops** and **Distributors**.
5. **Shop:** press **Pay a distributor**, scan their QR (or type the UPI ID), enter the bill and accept the key facts.
6. **Distributor:** accept the bill and the 1% fee.
7. **Lender:** approve, scan the UPI QR to pay the distributor, then enter the 12-digit UTR.
8. **Distributor:** confirm the money arrived.
9. **Shop:** add each day's sales, pay the amount due through the UPI QR, and enter the UTR.
10. **Lender:** match the UTR with the bank statement under **Repayments**.

**The UPI QR codes are real.** Paying one moves real money to the UPI ID you entered. To show the whole journey cheaply, lower **Smallest loan** in Lending rules to ₹10 and use your own team's UPI IDs.

### No sales file?

Ask a shopkeeper for an export from their Paytm for Business account, with their permission. To try the app without one, make an invented file:

```
python tools/make_sample_sales.py sample-sales.csv
```

Those sales are made up, so say so if you show them to anyone.

## What is automatic, and what is not

| Works by itself | Needs a person |
| --- | --- |
| Reading sales files, forecasting, limits, fraud warnings | Verifying shops and distributors |
| Interest, balances, due dates, overdue status, ledger | Sending the UPI payment and matching UTRs |
| Amount due from each day's sales | Entering or uploading each day's sales |

Taking 15% straight from Paytm settlements needs Paytm's own systems and a partner NBFC. This app works out the amount and collects it by UPI instead.

**Lending to the public as a business needs an RBI-registered lender.** Until one is involved, use Stock Pay only within your team.

## How it is built

| Part | Built with |
| --- | --- |
| Backend | Python, Django, Django REST Framework, NumPy |
| Database | SQLite |
| Website | React, Vite, plain CSS |
| Payments | Standard UPI links and QR codes, matched by UTR |

```
run.py                 starts everything
backend/
  accounts/            sign-up, sign-in, verification, notifications, activity log
  sales/               reading sales files, daily totals, permission
  credit/              forecast, limits, risk checks, lending rules
  loans/               loan steps, balances, ledger, UPI links, lender desk
  tests/               backend tests
frontend/src/
  styles.css           the design system
  strings.js           English and Hindi text
  pages/               shop, distributor and lender screens
docs/
  ARCHITECTURE.md      how it is built and why
  DESIGN_SYSTEM.md     colours, type and components
tools/
  make_sample_sales.py makes an invented sales file
```

Read more in [Architecture](docs/ARCHITECTURE.md) and [Design system](docs/DESIGN_SYSTEM.md).

## Tests

```
python run.py --test
```

37 tests cover the whole loan journey, interest, the ledger, file reading, loan limits, fraud warnings and who can see what.

The forecast has been tested only on simulated shops so far. On 150 of them it missed 30-day sales by 10.5% on average, against 11.4% for repeating the last 30 days. Testing on real sales, with shopkeepers' permission, comes next.

## Data and privacy

- This repository holds no real customer data, passwords or keys. The phone numbers, names and UPI IDs in tests and screenshots are invented.
- `run.py` creates a fresh secret key in `backend/.env` on each computer.
- Accounts and loans are stored in `backend/db.sqlite3`, and bill photos in `backend/private_media/`. Git ignores all of these. Back them up yourself.
- The app does not ask for PAN or Aadhaar. A shop can withdraw permission and delete its sales data.

## Note

This is an independent project. It is not run or endorsed by Paytm.
