import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { api, useAction, useApi } from "../../api.js";
import { localISO, rupees, useText } from "../../i18n.jsx";
import { Back, Button, CHECK_TONE, Dialog, Empty, ErrorText, Input, Load, LOAN_TONE, Note, Tag, useToast } from "../../ui.jsx";
import { SalesChart } from "../../charts.jsx";
import { KeyFacts, pct, RepaymentStrip, Timeline, UpiPay } from "../../loanparts.jsx";
import { CHECK, EVENTS, flagText, percent, REASONS, STATUS } from "./words.js";

const GROUPS = [["review", "Needs decision"], ["payout", "To pay"], ["open", "Open"], ["waiting", "With distributor"], ["done", "Finished"], ["", "All"]];
export const StatusTag = ({ x }) => { const k = x.overdue_days > 0 ? "overdue" : x.status; return <Tag tone={k === "in_review" || k === "approved" ? "warn" : LOAN_TONE[k]}>{STATUS[k]}</Tag>; };
export const RiskTag = ({ risk }) => <Tag tone={risk.high ? "bad" : risk.score >= 30 ? "warn" : "good"}>{risk.high ? "Serious warning" : risk.flags?.length ? `${risk.flags.length} to check` : "No warnings"}</Tag>;

export function LoanTable({ loans, hideShop }) {
  const { date } = useText();
  const navigate = useNavigate();
  return (
    <div className="tablewrap"><table>
      <thead><tr><th>Loan</th>{!hideShop && <th>Shop</th>}<th>Distributor</th><th className="r">Amount</th><th className="r">Left</th><th>Warnings</th><th>Status</th><th>Due</th></tr></thead>
      <tbody>{loans.map((x) => <tr key={x.id} className="go" onClick={() => navigate(`/desk/loans/${x.id}`)}>
        <td><Link to={`/desk/loans/${x.id}`} onClick={(e) => e.stopPropagation()}>{x.ref}</Link></td>{!hideShop && <td>{x.shop}</td>}<td>{x.distributor}</td><td className="r">{rupees(x.principal)}</td><td className="r">{x.left ? rupees(x.left) : ""}</td><td><RiskTag risk={x.risk} /></td><td><StatusTag x={x} /></td><td>{date(x.due_on)}</td></tr>)}</tbody>
    </table></div>
  );
}

export function LoanList() {
  const [search, setSearch] = useSearchParams();
  const group = search.get("group") ?? "";
  const state = useApi(`desk/loans?group=${group}`);
  return (
    <div className="page">
      <h1>Loans</h1>
      <div className="filters" role="group" aria-label="Show">{GROUPS.map(([k, label]) => <button key={k} type="button" aria-pressed={group === k} onClick={() => setSearch(k ? { group: k } : {})}>{label}</button>)}</div>
      <Load state={state}>{({ loans }) => <div className="panel flush">{loans.length ? <LoanTable loans={loans} /> : <Empty title="No loans here">Loans appear once a shop requests one and the distributor accepts.</Empty>}</div>}</Load>
    </div>
  );
}

function Decide({ loan, onDone }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const approve = useAction(async () => { onDone(await api(`desk/loans/${loan.id}/approve`, { body: { note } })); toast("Loan approved"); });
  const decline = useAction(async () => { onDone(await api(`desk/loans/${loan.id}/decline`, { body: { reason, note } })); setDeclining(false); toast("Loan declined"); });
  const blocked = loan.shop_info.status !== "verified" || loan.distributor_info.status !== "verified";
  return (
    <div className="panel stack">
      <h2>{loan.status === "in_review" ? "Your decision" : "Changed your mind?"}</h2>
      {loan.status === "in_review" && <>
        {blocked && <Note tone="warn">Verify both the shop and the distributor before approving.</Note>}
        <Input as="textarea" label={loan.risk.high ? "Why approve despite the serious warning?" : "Note for the record"} hint={loan.risk.high ? "At least 10 characters. Only lenders see this." : "Optional. Only lenders see this."} maxLength={300} value={note} onChange={setNote} />
        <ErrorText error={approve.error} />
        <Button size="big" busy={approve.busy} disabled={blocked || (loan.risk.high && note.trim().length < 10)} onClick={() => approve.run()}>Approve {rupees(loan.principal)}</Button>
      </>}
      {loan.status !== "in_review" && <p className="small muted">Only decline if no money has reached the distributor.</p>}
      <Button kind="second" onClick={() => setDeclining(true)}>Decline</Button>
      {declining && <Dialog title={`Decline ${loan.ref}`} onClose={() => setDeclining(false)}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); decline.run(); }}>
          <p>{loan.shop} will see this reason.</p>
          <Input as="select" label="Reason" required value={reason} onChange={setReason}><option value="" />{Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Input>
          <Input as="textarea" label="Private note" hint="Optional. Only lenders see this." maxLength={300} value={note} onChange={setNote} />
          <ErrorText error={decline.error} />
          <Button kind="danger" type="submit" busy={decline.busy} disabled={!reason}>Decline loan</Button>
        </form>
      </Dialog>}
    </div>
  );
}

function Payout({ loan, onDone }) {
  const toast = useToast();
  const [utr, setUtr] = useState("");
  const [on, setOn] = useState(localISO());
  const save = useAction(async () => { onDone(await api(`desk/loans/${loan.id}/payout`, { body: { utr, paid_on: on } })); toast("Payout recorded"); });
  return (
    <div className="panel stack">
      {loan.status === "payout_issue" && <Note tone="warn"><strong>The distributor says the last payment didn't arrive.</strong><p>Check with your bank before paying again. If the first payment did go through, enter its UTR.</p></Note>}
      <UpiPay link={loan.payout_link} vpa={loan.distributor_info.vpa} name={loan.distributor} amount={loan.payout_amount} />
      <p className="small muted">{rupees(loan.principal)} loan, less the distributor's {rupees(loan.distributor_fee)} fee.</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
        <Input label="UPI reference number (UTR)" hint="12 digits, shown after you pay" inputMode="numeric" maxLength={16} value={utr} onChange={setUtr} error={save.error?.fields?.utr} />
        <Input label="Date paid" type="date" max={localISO()} value={on} onChange={setOn} hint="Interest starts from this date" />
        {!save.error?.fields?.utr && <ErrorText error={save.error} />}
        <Button type="submit" size="big" busy={save.busy} disabled={utr.replace(/\s/g, "").length < 12}>Record payout</Button>
      </form>
    </div>
  );
}

export function LoanReview({ onChange }) {
  const { id } = useParams();
  const { date } = useText();
  const state = useApi(`desk/loans/${id}`);
  const done = () => { state.reload(); onChange(); };
  return (
    <div className="page">
      <Back to="/desk/loans" />
      <Load state={state} height={360}>
        {(x) => {
          const a = x.assessment, f = a.forecast, p = x.position;
          return <>
            <div className="row between"><h1>{x.ref}: {x.shop} to {x.distributor}</h1><StatusTag x={x} /></div>
            <div className="stats">
              <div><span className="muted">Loan</span><span className="midnum">{rupees(x.principal)}</span><span className="small muted">Bill {x.bill_no}</span></div>
              <div><span className="muted">Limit when requested</span><span className="midnum">{rupees(a.limit)}</span><span className="small muted">A flat rule would allow {rupees(Math.floor((a.flat_rule_limit || 0) / 10000) * 10000)}</span></div>
              {p ? <><div><span className="muted">Left to repay</span><span className="midnum">{rupees(p.payoff)}</span><span className="small muted">Due {date(x.due_on)}</span></div>
                <div><span className="muted">Share due from sales</span><span className="midnum">{rupees(p.due_now)}</span><span className="small muted">Last sales entry {date(p.last_sales_on)}</span></div></>
                : <><div><span className="muted">Expected to clear in</span><span className="midnum">{x.key_facts.expected_days} days</span><span className="small muted">{rupees(x.key_facts.expected_interest)} interest</span></div><div><span className="muted">Risk score</span><span className="midnum">{x.risk.score} of 100</span></div></>}
            </div>
            <div className="cols">
              <div className="stack loose">
                <section className="panel stack"><h2>Warnings</h2>
                  {x.risk.flags?.length ? <ul className="stack tight">{x.risk.flags.map((w) => <li key={w.code}><Note tone={w.level === "high" ? "bad" : "warn"}><strong>{w.level === "high" ? "Serious" : "Check"}</strong><p>{flagText(w)}</p></Note></li>)}</ul>
                    : <p className="row nowrap" style={{ gap: 8 }}><ShieldCheck size={21} color="var(--good)" aria-hidden="true" />No signs of a fake distributor, money flowing back or inflated sales.</p>}</section>
                <section className="panel stack"><h2>Sales and forecast</h2><SalesChart days={x.sales} forecast={p ? null : f} />
                  {f && <dl className="facts"><div><dt>Expected next {f.daily.length} days, when requested</dt><dd>{rupees(Math.round(f.expected_total / 100) * 100)}</dd></div><div><dt>Weak month</dt><dd>{rupees(Math.round(f.weak_total / 100) * 100)}</dd></div><div><dt>Average miss on past months</dt><dd>{percent(f.model === "learned" ? f.learned_miss : f.flat_miss)} over {f.tests} tests</dd></div><div><dt>Days typed in by hand</dt><dd>{percent(a.typed_share || 0, 0)}</dd></div></dl>}</section>
                {p && <section className="panel"><RepaymentStrip position={p} shareBps={x.share_bps} /></section>}
              </div>
              <div className="stack loose">
                {["approved", "payout_issue"].includes(x.status) && <Payout loan={x} onDone={done} />}
                {["in_review", "approved", "payout_issue"].includes(x.status) && <Decide loan={x} onDone={done} />}
                {x.status === "awaiting_distributor" && <Note>{x.distributor} has not accepted the fee yet.</Note>}
                {x.status === "paid_out" && <Note>Paid with UTR {x.payout_utr}. {x.distributor} has not confirmed receipt yet.</Note>}
                {x.overdue_days > 0 && <Note tone="bad"><strong>{x.overdue_days} days late.</strong><p>Call {x.shop_info.person} on <a href={`tel:+91${x.shop_info.phone}`}>{x.shop_info.phone}</a>.</p></Note>}
                <section className="panel stack"><h2>Who is involved</h2>
                  {[["shops", x.shop_info], ["distributors", x.distributor_info]].map(([k, b]) => <div key={k} className="row between"><div><Link to={`/desk/${k}/${b.id}`}><strong>{b.name}</strong></Link><p className="small muted">{b.person}, {b.phone}, {b.city}</p></div><Tag tone={CHECK_TONE[b.status]}>{CHECK[b.status]}</Tag></div>)}
                  {x.has_photo ? <a href={`/api/loans/${x.id}/photo`} target="_blank" rel="noreferrer">View bill photo</a> : <p className="small muted row" style={{ gap: 6 }}><AlertTriangle size={16} aria-hidden="true" />No bill photo attached</p>}</section>
                {x.repayments.length > 0 && <section className="panel flush"><h2 className="listhead">Repayments</h2><ul className="list">{x.repayments.map((r) => <li key={r.id}><div className="item"><span className="grow"><strong className="num">{rupees(r.amount)}</strong><span className="small muted" style={{ display: "block" }}>{date(r.paid_on)}, UTR {r.utr}</span></span>{r.status === "pending" ? <Link to="/desk/repayments">Match it</Link> : <Tag tone={r.status === "confirmed" ? "good" : "bad"}>{r.status === "confirmed" ? "Received" : "Not found"}</Tag>}</div></li>)}</ul></section>}
                <section className="panel stack"><h2>History</h2><Timeline events={x.events} label={EVENTS} /></section>
                <details className="panel"><summary><strong>Key facts the shop accepted</strong></summary><div style={{ marginTop: 12 }}><KeyFacts facts={x.key_facts} acceptedAt={x.accepted_at} /><p className="small muted" style={{ overflowWrap: "anywhere" }}>Fingerprint {x.key_facts_hash}. Rate {pct(x.rate_bps)}%.</p></div></details>
              </div>
            </div>
          </>;
        }}
      </Load>
    </div>
  );
}
