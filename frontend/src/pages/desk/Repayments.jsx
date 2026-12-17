import { useState } from "react";
import { Link } from "react-router-dom";
import { api, useAction, useApi } from "../../api.js";
import { rupees, useText } from "../../i18n.jsx";
import { Button, Dialog, Empty, ErrorText, Input, Load, Tag, useToast } from "../../ui.jsx";

const VIEWS = [["pending", "To match"], ["confirmed", "Received"], ["rejected", "Not found"]];

export default function Repayments({ onChange }) {
  const { date } = useText();
  const toast = useToast();
  const [view, setView] = useState("pending");
  const [bad, setBad] = useState(null);
  const [note, setNote] = useState("");
  const state = useApi(`desk/repayments?status=${view}`, { every: 8000 });
  const done = () => { state.reload(); onChange(); };
  const confirm = useAction(async (r) => { await api(`desk/repayments/${r.id}/confirm`, { method: "POST" }); toast(`${rupees(r.amount)} received`); done(); });
  const reject = useAction(async () => { await api(`desk/repayments/${bad.id}/reject`, { body: { note } }); setBad(null); setNote(""); toast("Shop told it wasn't found"); done(); });
  return (
    <div className="page">
      <div className="stack tight"><h1>Repayments</h1><p className="muted">Find each UTR in your bank statement, then mark it received.</p></div>
      <div className="filters" role="group" aria-label="Show">{VIEWS.map(([k, label]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{label}</button>)}</div>
      <ErrorText error={confirm.error} />
      <Load state={state}>{({ repayments }) => <div className="panel flush">{repayments.length ? <div className="tablewrap"><table>
        <thead><tr><th>Shop</th><th>Loan</th><th>UTR</th><th>Paid on</th><th className="r">Amount</th><th>{view === "pending" ? "In your bank?" : "Result"}</th></tr></thead>
        <tbody>{repayments.map((r) => <tr key={r.id}><td>{r.shop}</td><td><Link to={`/desk/loans/${r.loan}`}>{r.ref}</Link></td><td className="num">{r.utr}</td><td>{date(r.paid_on)}</td><td className="r">{rupees(r.amount)}</td>
          <td>{r.status === "pending" ? <div className="row nowrap" style={{ gap: 8 }}><Button size="small" busy={confirm.busy} onClick={() => confirm.run(r)}>Received</Button><Button size="small" kind="second" onClick={() => setBad(r)}>Not found</Button></div> : <><Tag tone={r.status === "confirmed" ? "good" : "bad"}>{r.status === "confirmed" ? "Received" : "Not found"}</Tag>{r.note && <p className="small">{r.note}</p>}</>}</td></tr>)}</tbody>
      </table></div> : <Empty title={view === "pending" ? "Nothing to match" : "Nothing here yet"} />}</div>}</Load>
      {bad && <Dialog title="Payment not found" onClose={() => setBad(null)}><form className="stack" onSubmit={(e) => { e.preventDefault(); reject.run(); }}>
        <p>{bad.shop} will see this note and can send the right UTR.</p>
        <Input label="What was wrong?" hint="For example: no payment with this UTR on 12 December" maxLength={200} value={note} onChange={setNote} />
        <ErrorText error={reject.error} /><Button type="submit" busy={reject.busy} disabled={!note.trim()}>Tell the shop</Button></form></Dialog>}
    </div>
  );
}
