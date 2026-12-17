# Stock Pay architecture

**Status:** Accepted
**Date:** 18 December 2026
**Deciders:** Team SHH

## The system

```mermaid
flowchart LR
  subgraph Browser["React website"]
    S["Shop<br/>English and Hindi"]
    D["Distributor<br/>English and Hindi"]
    L["Lender desk"]
  end
  subgraph Server["One Django process"]
    A["accounts<br/>sign-in, verification, log"]
    SA["sales<br/>file reader, daily totals"]
    C["credit<br/>forecast, limit, risk"]
    LO["loans<br/>steps, balance, ledger"]
  end
  DB[("SQLite")]
  UPI["Any UPI app"]
  S & D & L -->|"JSON, session cookie, CSRF token"| Server
  SA --> C --> LO
  Server --> DB
  LO -. "payment QR" .-> UPI
  UPI -. "UTR typed in, then matched" .-> LO
```

Django serves both the API and the built website from one address, so there is one thing to run and no cross-site setup.

## How a loan moves

```mermaid
stateDiagram-v2
  [*] --> awaiting_distributor: shop accepts key facts
  awaiting_distributor --> in_review: distributor accepts fee
  awaiting_distributor --> declined: distributor declines
  awaiting_distributor --> cancelled
  in_review --> cancelled
  in_review --> approved: lender approves
  in_review --> declined
  approved --> paid_out: lender pays, enters UTR
  approved --> declined
  paid_out --> active: distributor confirms
  paid_out --> payout_issue: money not received
  payout_issue --> paid_out: new UTR
  payout_issue --> declined
  active --> closed: fully repaid
  paid_out --> closed: fully repaid
```

Every arrow is one function in `loans/services.py`. Each takes the database write lock, re-reads the loan, checks its state, then saves the change, history, activity log and notifications together. "Overdue" is not a stored state: it is worked out from the due date.

## How the limit is set

1. **Daily sales.** Files are read by column name; repeated payments are ignored. A day with no record counts as zero.
2. **Forecast** (`credit/forecast.py`). Two models are averaged: a recent-weighted level with a weekday pattern, and a ridge regression on trend, weekday, time of month and festivals.
3. **Test on the shop's own past.** Up to 12 earlier dates are replayed. The learned forecast is used only if it beats repeating the last 30 days. Otherwise the simple rule is used, and the shop is told.
4. **Weak month.** The spread of past misses gives a total the shop should beat about nine times in ten.
5. **Limit.** The largest loan that 15% of a weak month clears, with interest, by day 30. It is then reduced for typed-in days, RBI's 50% cap for households earning up to ₹3 lakh, and the lender's largest loan.

**Evidence so far:** on 150 simulated shops, the average miss was 10.5% against 11.4% for the simple rule. Actual sales beat the weak month 91% of the time. The simulation is our own, so this shows the code works, not that it works for real shops. The pitch's backtest on real sales is still needed.

## Fraud checks

`credit/risk.py` holds explicit rules, each with a sentence explaining what it saw. A serious warning blocks approval until the lender writes why they are overruling it, and that note is logged.

| Looks for | Serious | Check |
| --- | --- | --- |
| Fake distributor | UPI ID belongs to a shop; same owner name as the shop; over 10% of their loans late | Verified under 14 days ago; no visit recorded; most loans from one shop; many requests in a day |
| Money flowing back | Distributor paid the shop in the last 90 days; large single payment soon after a payout | |
| Inflated sales | Last week far above normal; one customer makes over 35% of sales | Over 30% of days typed in |

## Decisions

### 1. Balances are calculated, not stored

| | Calculate from payments (chosen) | Nightly job updates a balance |
| --- | --- | --- |
| Laptop was off overnight | Still correct | Wrong until the job runs |
| Payment confirmed late or out of order | Uses the real payment date | Needs correcting by hand |
| Cost | A little work on each page | Very cheap to read |

Loans last 30 days with few payments, so recalculating is cheap. Revisit it above roughly 10,000 open loans.

### 2. UPI links with UTR matching, not a payment gateway

| | UPI links (chosen) | Paytm payment gateway | Settlement split |
| --- | --- | --- | --- |
| Works today | Yes | Needs an approved merchant account | Needs Paytm and an NBFC |
| Money goes straight to the right party | Yes | Via the gateway | Yes |
| Confirmation | A person matches the UTR | Automatic | Automatic |

The manual match is the price of working without approvals. Each UTR can be used once. A gateway would call `add_repayment` and `confirm_repayment`, so nothing else has to change.

### 3. SQLite

One file, no setup, and plenty for a pilot on one machine. Write-ahead logging and immediate transactions keep simultaneous actions safe. Moving to PostgreSQL is needed before running more than one server; only the `DATABASES` setting should change.

### 4. Whole paise

All money is stored as whole numbers of paise. Interest uses exact decimals and is rounded once. This avoids the small errors that ordinary decimal numbers cause.

### 5. Session cookies, not tokens

The website and API share one address, so an HttpOnly session cookie with CSRF protection is simpler than tokens in browser storage, and page scripts can't read it.

## Security and privacy

- Passwords are hashed by Django. Sign-in is limited to 10 tries a minute.
- Each person can open only their own loans; others get "not found". Distributors never see a shop's balance or sales.
- Lender accounts can't be created on the website.
- Changing a UPI ID, business name or income sends the account back for checks. UPI IDs are locked while a loan is open.
- Bill photos are re-encoded, which strips location data, and are served only to people on that loan.
- Shops can withdraw permission, which deletes their sales data.
- PAN and Aadhaar are not collected. The lender checks identity outside the app.
- The accepted key facts are stored with a fingerprint, so a later change would show.

## Known limits

- **Sales files can be edited before upload.** Checks and the lender's review reduce this risk; a direct Paytm feed would remove it.
- **Mobile numbers are not verified by OTP**, because that needs a paid SMS service.
- **Matching UTRs is manual**, and a confirmed repayment can't be undone on screen.
- **Nothing is reported to credit bureaus.** The lender has to do that.
- **Festival dates** in `credit/calendar.py` run to 2027 and need extending each year.

## Next

1. [ ] Backtest the forecast on real, consented sales
2. [ ] Agree with an NBFC who lends, and whether the distributor fee is allowed
3. [ ] Replace UTR matching with settlement split or UPI Autopay
4. [ ] Add OTP sign-in and move to PostgreSQL before a public pilot
