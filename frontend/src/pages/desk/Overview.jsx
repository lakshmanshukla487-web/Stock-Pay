import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { api, useAction } from "../../api.js";
import { rupees } from "../../i18n.jsx";
import { Button, ErrorText, Note, Tag, useToast } from "../../ui.jsx";
import { FlowChart } from "../../charts.jsx";
import { percent } from "./words.js";

const STOP = 0.018, TARGET = 0.01;

export function LendingSwitch({ policy, onChange }) {
  const toast = useToast();
  const flip = useAction(async () => {
    await api("desk/lending", { body: { open: !policy.lending_open } });
    toast(policy.lending_open ? "Lending paused" : "Lending opened");
    onChange();
  });
  return (
    <div className="row">
      <Tag tone={policy.lending_open ? "good" : "warn"}>{policy.lending_open ? "Lending is open" : "Lending is paused"}</Tag>
      <Button kind="second" size="small" busy={flip.busy} disabled={!policy.lending_open && policy.missing.length > 0} onClick={() => flip.run()}>{policy.lending_open ? "Pause new loans" : "Open lending"}</Button>
      <ErrorText error={flip.error} />
    </div>
  );
}

export default function Overview({ d, reload }) {
  const { book: b, todo, policy, forecast: f } = d;
  const jobs = [
    [todo.review, "loan needs a decision", "loans need a decision", "/desk/loans?group=review"], [todo.payout, "approved loan to pay", "approved loans to pay", "/desk/loans?group=payout"],
    [todo.repayments, "repayment to match with your bank", "repayments to match with your bank", "/desk/repayments"], [todo.shops, "shop to check", "shops to check", "/desk/shops?status=pending"],
    [todo.distributors, "distributor to check", "distributors to check", "/desk/distributors?status=pending"],
  ].filter(([n]) => n > 0);
  return (
    <div className="page">
      <div className="row between"><h1>Overview</h1><LendingSwitch policy={policy} onChange={reload} /></div>
      {policy.missing.length > 0 && <Note tone="warn"><strong>Finish your lender details before lending.</strong><p>Shops can't request loans until your name, repayment UPI ID and complaints contact are filled in. <Link to="/desk/rules">Open lending rules</Link></p></Note>}
      {b.unpaid_rate > STOP && <Note tone="bad"><strong>{percent(b.unpaid_rate)} of lent value is still unpaid 7 days after its due date.</strong><p>That is above the {percent(STOP)} stop line. Pause new loans until you know why.</p></Note>}
      <div className="stats">
        <div><span className="muted">Out with shops</span><span className="midnum">{rupees(b.out)}</span><span className="small muted">{b.open_count} open {b.open_count === 1 ? "loan" : "loans"}</span></div>
        <div><span className="muted">Due in 7 days</span><span className="midnum">{rupees(b.due_week)}</span></div>
        <div><span className="muted">Overdue</span><span className="midnum">{rupees(b.overdue)}</span><span className="small muted">{b.overdue_count} {b.overdue_count === 1 ? "loan" : "loans"}</span></div>
        <div><span className="muted">Unpaid 7 days late</span><span className="midnum">{b.unpaid_rate == null ? "None yet" : percent(b.unpaid_rate)}</span><span className="small muted">{b.unpaid_rate == null ? "No loan has reached that point" : `Target ${percent(TARGET)}, stop at ${percent(STOP)}`}</span></div>
        <div><span className="muted">Earned</span><span className="midnum">{rupees(d.earned.interest + d.earned.fees)}</span><span className="small muted">{rupees(d.earned.interest)} interest, {rupees(d.earned.fees)} fees</span></div>
      </div>
      <div className="cols">
        <section className="panel flush"><h2 className="listhead">To do</h2>{jobs.length ? <ul className="list">{jobs.map(([n, one, many, to]) => (
          <li key={to}><Link className="item" to={to}><span className="midnum" style={{ minWidth: 34 }}>{n}</span><span className="grow">{n === 1 ? one : many}</span><ChevronRight size={20} aria-hidden="true" /></Link></li>))}</ul> : <p className="muted" style={{ padding: "0 24px 22px" }}>Nothing is waiting for you.</p>}</section>
        <section className="panel stack"><h2>Forecast check</h2>
          {f.shops ? <><p>Average miss on 30-day sales, tested on {f.shops === 1 ? "1 shop's" : `${f.shops} shops'`} own past.</p>
            <dl className="facts"><div><dt>Stock Pay forecast</dt><dd>{percent(f.learned_miss)}</dd></div><div><dt>Repeating the last 30 days</dt><dd>{percent(f.flat_miss)}</dd></div><div><dt>Shops where the forecast is better</dt><dd>{f.better} of {f.shops}</dd></div></dl></>
            : <p className="muted">Once shops upload enough sales, this compares the forecast with simply repeating the last 30 days.</p>}</section>
      </div>
      <section className="panel stack"><h2>Money lent and repaid, last 30 days</h2><FlowChart rows={d.flow} /></section>
    </div>
  );
}
