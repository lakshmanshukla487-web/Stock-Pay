# Stock Pay design system

## The idea

A wholesale bill book makes three carbon copies of one bill. Stock Pay gives each person their own copy of the same loan:

| Person | Copy | Used for |
| --- | --- | --- |
| Shop | Yellow | Top bar, slip, active tab |
| Distributor | Pink | Top bar, slip, active tab |
| Lender | White | Desk, because dense tables need a plain background |

All writing is carbon-ink blue. The torn-edge **slip** is the one loud element. Everything around it stays quiet.

## Tokens

Defined once at the top of `frontend/src/styles.css`.

| Colour | Value | Use |
| --- | --- | --- |
| `--ink` | `#1B2559` | Text, dark surfaces |
| `--ink-2` | `#47507C` | Secondary text |
| `--action` | `#2B3FBF` | Buttons, links, sales bars |
| `--yellow` | `#FFDD57` | Shop copy |
| `--pink` | `#FFBCCD` | Distributor copy |
| `--ground` | `#EDF0F8` | Page background |
| `--good` `--warn` `--bad` | `#17734A` `#8A5200` `#B3202A` | Status only, always with an icon and words |

**Type:** Anek Latin and Anek Devanagari, one family drawn for both scripts. Headings and big amounts use its narrow width (78–88%) at heavy weights. Body text is 17px.

**Space:** 4, 8, 12, 16, 24, 32, 48, 72px. **Touch targets:** 48px for buttons and fields.

## Components

| Component | Variants and states | Use it for |
| --- | --- | --- |
| Slip | Yellow, pink, white | The one amount that matters on a page |
| Button | Primary, second, quiet, danger; small, big; busy, disabled | One primary per view; label says what happens |
| Field | Text, money, password, select; hint, error | Error text sits under the field it belongs to |
| Tag | Good, warn, bad, idle, info | Status, as icon plus words |
| Note | Info, good, warn, bad | Something to know or act on now |
| Dialog | Bottom sheet on phones, centred on desktop | Repaying, confirming, declining |
| Repayment strip | Sold, not entered, future, selected | 30 days of a loan, one bar a day |
| Sales chart | Uploaded, typed in, forecast, weak month | Past sales and the next 30 days, with a table view |

## Accessibility

- The shop, distributor and lender screens passed the axe WCAG A and AA checks on phone and desktop. Automated checks do not cover everything, so test with a screen reader too.
- Colour never carries meaning alone.
- Everything works with a keyboard, and focus is always visible.
- Animation stops when the device asks for reduced motion.

## Writing

- Say what happens: "Approve ₹8,000", not "Submit".
- Keep one name for each thing. A loan is always a loan.
- Errors say what is wrong and what to do.
- Add English and Hindi together in `strings.js`. Both sit on the same line, so a missing one is easy to see.
