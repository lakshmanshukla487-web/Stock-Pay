import { rupees } from "../../i18n.jsx";

export const STATUS = { awaiting_distributor: "Waiting for distributor", in_review: "Needs decision", approved: "Ready to pay", paid_out: "Waiting for receipt", payout_issue: "Money not received", active: "Being repaid", overdue: "Overdue", closed: "Repaid", declined: "Declined", cancelled: "Cancelled" };
export const CHECK = { pending: "Needs checks", verified: "Verified", rejected: "Not verified" };
export const REASONS = { sales_unclear: "Sales could not be confirmed", distributor_unclear: "Distributor could not be confirmed", bill_unclear: "Bill is not clear", income: "Repayments too large for income", fraud_signs: "Safety checks did not pass", details_mismatch: "Details don't match", other_debt: "Too much other debt", not_lending: "Not lending right now" };

export function flagText({ code, params: p }) {
  return {
    dist_is_shop: "This distributor's UPI ID also belongs to a shop on Stock Pay.",
    money_back: `The distributor has paid this shop ${rupees(p.amount)} in the last 90 days. The stock purchase may not be real.`,
    same_person: "The shop and the distributor are registered to the same name.",
    one_shop: `${p.mine} of this distributor's ${p.total} paid bills came from this one shop.`,
    dist_late: `${p.late} of ${p.total} loans paid to this distributor are overdue.`,
    burst: `This distributor received ${p.count} loan requests in the last 24 hours.`,
    new_dist: "This distributor was verified less than 14 days ago.",
    no_visit: "No one has recorded a visit to this distributor.",
    sales_spike: `Sales in the last 7 days are ${p.times} times the usual level.`,
    typed_sales: "More than 30% of recent sales were typed in, not uploaded.",
    one_payer: `One customer made ${p.percent}% of the last 60 days' sales.`,
    big_inflow: `The shop received a single payment of ${rupees(p.amount)} on ${p.date}, soon after this payout.`,
  }[code] || code;
}

export const ACTIONS = { shop_joined: "Shop registered", distributor_joined: "Distributor registered", lender_created: "Lender account created", password_changed: "Password changed", password_reset: "Temporary password set", profile_changed: "Details changed", sales_uploaded: "Sales file uploaded", sales_typed: "Day's sales typed in", consent_given: "Permission given", consent_withdrawn: "Permission withdrawn, sales deleted", policy_changed: "Lending rules changed", lending_opened: "Lending opened", lending_paused: "Lending paused", shop_verified: "Shop verified", shop_rejected: "Shop not verified", distributor_verified: "Distributor verified", distributor_rejected: "Distributor not verified", loan_requested: "Loan requested", loan_cancelled: "Loan cancelled", loan_distributor_accepted: "Distributor accepted", loan_distributor_declined: "Distributor declined", loan_reviewed: "Loan reviewed", loan_override: "Warning overruled", loan_approved: "Loan approved", loan_declined: "Loan declined", loan_lender_note: "Note added", loan_paid_out: "Distributor paid", loan_received: "Receipt confirmed", loan_not_received: "Money not received", loan_repayment_sent: "Repayment reported", loan_repayment_confirmed: "Repayment confirmed", loan_repayment_rejected: "Repayment not found", loan_closed: "Loan repaid in full" };
export const EVENTS = (e) => ({ requested: `Shop requested ${rupees(e.params.amount)}`, repayment_sent: `Shop reported ${rupees(e.params.amount)}, UTR ${e.params.utr}`, repayment_confirmed: `Received ${rupees(e.params.amount)}, UTR ${e.params.utr}`, repayment_rejected: `Not found: ${rupees(e.params.amount)}, UTR ${e.params.utr}`, paid_out: `Paid distributor ${rupees(e.params.amount)}, UTR ${e.params.utr}`, not_received: `Distributor did not receive UTR ${e.params.utr}`, reviewed: `Reviewed with risk score ${e.params.score}`, override: `Approved over a serious warning, risk score ${e.params.score}`, declined: `Declined: ${REASONS[e.params.reason] || "by lender"}` }[e.kind] || ACTIONS["loan_" + e.kind] || e.kind);
export const ACCOUNTS = { bank: "Bank, net change", loans: "Loans outstanding", interest_income: "Interest earned", distributor_fees: "Distributor fees earned" };
export const percent = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
