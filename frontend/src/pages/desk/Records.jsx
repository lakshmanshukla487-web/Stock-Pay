import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { useApi } from "../../api.js";
import { rupees, useText } from "../../i18n.jsx";
import { Empty, Load } from "../../ui.jsx";
import { ACCOUNTS, ACTIONS } from "./words.js";

export function Ledger() {
  const { date } = useText();
  const state = useApi("desk/ledger", { every: 30000 });
  return (
    <div className="page">
      <div className="row between"><div className="stack tight"><h1>Ledger</h1><p className="muted">Every rupee is entered twice, so debits always equal credits.</p></div><a className="btn second" href="/api/desk/ledger.csv" download><Download size={19} aria-hidden="true" />Download CSV</a></div>
      <Load state={state}>{(d) => <>
        <div className="stats">{Object.entries(ACCOUNTS).map(([k, label]) => { const v = d.totals[k] || 0, income = k === "interest_income" || k === "distributor_fees"; return <div key={k}><span className="muted">{label}</span><span className="midnum">{(income ? -v : v) < 0 ? "−" : ""}{rupees(Math.abs(v))}</span></div>; })}</div>
        <div className="panel flush">{d.lines.length ? <div className="tablewrap"><table><thead><tr><th>Date</th><th>Loan</th><th>Account</th><th>Reason</th><th className="r">Debit</th><th className="r">Credit</th></tr></thead>
          <tbody>{d.lines.map((x) => <tr key={x.id}><td>{date(x.date)}</td><td><Link to={`/desk/loans/${x.loan}`}>{x.ref}</Link></td><td>{ACCOUNTS[x.account]}</td><td>{x.memo}</td><td className="r">{x.amount > 0 ? rupees(x.amount, { exact: true }) : ""}</td><td className="r">{x.amount < 0 ? rupees(-x.amount, { exact: true }) : ""}</td></tr>)}</tbody></table></div> : <Empty title="No entries yet">Entries appear when you record a payout or match a repayment.</Empty>}</div></>}</Load>
    </div>
  );
}

const show = (d) => Object.entries(d).filter(([, v]) => v !== "" && v != null && !(Array.isArray(v) && !v.length))
  .map(([k, v]) => `${k.replace(/_/g, " ")}: ${["amount", "fee", "previous"].includes(k) && typeof v === "number" ? rupees(v) : Array.isArray(v) ? v.join(" to ") : v}`).join(", ");

export function AuditLog() {
  const { moment } = useText();
  const state = useApi("desk/audit", { every: 30000 });
  return (
    <div className="page">
      <div className="stack tight"><h1>Activity log</h1><p className="muted">The last 200 actions. No screen can edit or delete them.</p></div>
      <Load state={state}>{({ events }) => <div className="panel flush">{events.length ? <div className="tablewrap"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>About</th><th>Details</th></tr></thead>
        <tbody>{events.map((e) => <tr key={e.id}><td style={{ whiteSpace: "nowrap" }}>{moment(e.at)}</td><td>{e.actor}</td><td>{ACTIONS[e.action] || e.action}</td><td>{e.subject.replace(":", " ")}</td><td className="small" style={{ overflowWrap: "anywhere" }}>{show(e.detail)}</td></tr>)}</tbody></table></div> : <Empty title="Nothing yet" />}</div>}</Load>
    </div>
  );
}
