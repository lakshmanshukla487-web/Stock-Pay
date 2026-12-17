import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { useState } from "react";
import { api, useAction, useApi } from "../../api.js";
import { localISO, rupees, toPaise, useText } from "../../i18n.jsx";
import { Button, Input, Load, LoanTag, Note, useToast } from "../../ui.jsx";
import { SalesChart } from "../../charts.jsx";
import { pct } from "../../loanparts.jsx";
import { useUser } from "../../App.jsx";
import { NowText } from "./Loan.jsx";

export function DaySales({ onAdded, withDate }) {
  const { t } = useText();
  const toast = useToast();
  const [date, setDate] = useState(localISO());
  const [amount, setAmount] = useState("");
  const [bad, setBad] = useState(null);
  const add = useAction(async () => {
    const paise = toPaise(amount);
    if (paise == null) { setBad({ code: "invalid", message: "Enter the day's total in rupees." }); return; }
    await api("shop/sales/day", { body: { date: withDate ? date : localISO(), amount: paise } });
    setAmount("");
    toast(t("home.added"));
    onAdded?.();
  });
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); add.run(); }}>
      {withDate && <Input label={t("sales.day_date")} type="date" max={localISO()} min={localISO(-60)} value={date} onChange={setDate} />}
      <Input label={t(withDate ? "sales.day_amount" : "home.add_today")} hint={withDate ? undefined : t("home.add_today_hint")} money value={amount}
        onChange={(v) => { setAmount(v); setBad(null); add.setError(null); }} error={bad || add.error} />
      <Button type="submit" kind="second" busy={add.busy} disabled={!amount.trim()}>{t("home.add")}</Button>
    </form>
  );
}

export function WhyLimit({ a, share }) {
  const { t, tp } = useText();
  const f = a.forecast;
  if (!f) return null;
  const pc = (v) => (v * 100).toFixed(v < 0.1 ? 1 : 0);
  return (
    <div className="panel stack">
      <h2>{t("why.title")}</h2>
      <dl className="facts">
        <div><dt>{t("why.expected", { days: f.daily.length })}</dt><dd>{rupees(Math.round(f.expected_total / 100) * 100)}</dd></div>
        <div><dt>{t("why.weak")}</dt><dd>{rupees(Math.round(f.weak_total / 100) * 100)}</dd></div>
        <div><dt>{t("why.share", { share: pct(share) })}</dt><dd>{rupees(Math.round((f.weak_total * share) / 1e6) * 100)}</dd></div>
        {a.limit > 0 && <div className="total"><dt>{t("why.limit")}</dt><dd>{rupees(a.limit)}</dd></div>}
      </dl>
      {a.notes.map((n) => <Note key={n.code}>{tp("note." + n.code, n.params)}</Note>)}
      <p className="small muted">{t(f.model === "learned" ? "why.check" : "why.check_flat", { learned: pc(f.learned_miss), flat: pc(f.flat_miss) })}</p>
    </div>
  );
}

function GetReady({ home, shop, terms }) {
  const { t, tp } = useText();
  const a = home.assessment;
  const hasSales = !!a.sales_to && !a.blockers.some((b) => ["no_sales", "short_history", "old_sales"].includes(b.code));
  const steps = [
    ["upload", hasSales, false], ["check", shop.status === "verified", shop.status === "pending"], ["limit", a.limit > 0, false],
  ];
  return (
    <div className="slip">
      <p className="copyname">{t("copy.shop")}</p>
      <h1 style={{ margin: "6px 0 12px" }}>{t("home.steps")}</h1>
      <ol>
        {steps.map(([key, done, wait], i) => (
          <li key={key} className={`todo ${done ? "done" : wait ? "wait" : ""}`}>
            <span className="mark">{done ? <Check size={18} aria-hidden="true" /> : i + 1}</span>
            <div><strong>{t("home.step_" + key)}</strong><p className="small">{done ? t("home.done") : t(`home.step_${key}_body`, { days: terms?.min_history_days || 180 })}</p></div>
          </li>
        ))}
      </ol>
      {!hasSales && <Link className="btn big wide" style={{ marginTop: 16 }} to="/sales">{t("home.upload")}</Link>}
      {a.limit === 0 && hasSales && a.blockers.map((b) => <p key={b.code} style={{ marginTop: 12 }}><strong>{tp("block." + b.code, b.params)}</strong></p>)}
    </div>
  );
}

function LimitSlip({ home, terms }) {
  const { t, tp, date } = useText();
  const ready = home.blockers.length === 0;
  return (
    <div className="slip">
      <p className="copyname">{t("copy.shop")}</p>
      <p style={{ marginTop: 10, fontSize: 19, fontWeight: 600 }}>{ready ? t("home.limit") : t("home.no_limit")}</p>
      {ready ? <p className="bignum" style={{ margin: "6px 0 18px" }}>{rupees(home.assessment.limit)}</p>
        : <ul className="stack tight" style={{ margin: "10px 0 16px" }}>{home.blockers.map((b) => <li key={b.code}>{tp("block." + b.code, b.params)}</li>)}</ul>}
      {ready ? <Link className="btn big wide" to="/pay">{t("home.pay")}</Link> : <Link className="btn second wide" to={home.blockers.some((b) => ["no_consent", "shop_rejected"].includes(b.code)) ? "/account" : "/sales"}>{t(home.blockers.some((b) => ["no_consent", "shop_rejected"].includes(b.code)) ? "nav.account" : "nav.sales")}</Link>}
      {terms && <><hr className="tear" /><p>{t("home.terms", { share: pct(terms.share_bps), days: terms.tenor_days })}</p></>}
      {home.last?.status === "closed" && <p className="small" style={{ marginTop: 6 }}>{t("home.repaid", { date: date(home.last.closed_on) })}</p>}
    </div>
  );
}

function LoanSlip({ loan }) {
  const { t, date, days } = useText();
  const p = loan.position;
  const owing = ["paid_out", "active"].includes(loan.status);
  if (!owing) return (
    <div className="slip">
      <div className="row between"><p className="copyname">{t("copy.shop")}, {loan.ref}</p><LoanTag loan={loan} /></div>
      <p className="bignum" style={{ margin: "14px 0 6px" }}>{rupees(loan.principal)}</p>
      <p>{loan.distributor}, {t("loan.bill", { no: loan.bill_no })}</p>
      <hr className="tear" />
      <p style={{ marginBottom: 14 }}><strong><NowText loan={loan} /></strong></p>
      <Link className="btn second wide" to={`/loans/${loan.id}`}>{t("home.view_loan")}</Link>
    </div>
  );
  const base = p.paid + p.payoff + p.pending;
  return (
    <div className="slip">
      <div className="row between"><p className="copyname">{t("copy.shop")}, {loan.ref}</p><LoanTag loan={loan} /></div>
      <p style={{ marginTop: 10, fontSize: 19, fontWeight: 600 }}>{t("home.left")}</p>
      <p className="bignum" style={{ margin: "4px 0 14px" }}>{rupees(p.payoff)}</p>
      <div className="meter" role="img" aria-label={`${t("loan.paid")}: ${rupees(p.paid)}`}><i style={{ width: `${(p.paid / base) * 100}%` }} />{p.pending > 0 && <i className="pending" style={{ width: `${(p.pending / base) * 100}%` }} />}</div>
      <div className="row between small" style={{ marginTop: 8 }}>
        <span>{t("loan.paid")}: <strong>{rupees(p.paid)}</strong></span>
        <span>{t("loan.due_on", { date: date(loan.due_on) })}, <strong>{p.overdue_days ? t("loan.days_late", { days: days(p.overdue_days) }) : t("loan.days_left", { days: days(p.days_left) })}</strong></span>
      </div>
      <hr className="tear" />
      <div className="row between" style={{ marginBottom: 14 }}><span>{t(p.due_now <= 0 ? "home.due_none" : p.due_now === p.payoff ? "home.due_all" : "home.due_now")}</span>{p.due_now > 0 && <strong className="midnum">{rupees(p.due_now)}</strong>}</div>
      <div className="pair">
        <Link className="btn" to={`/loans/${loan.id}?repay=1`}>{p.due_now > 0 ? t("home.repay", { amount: rupees(p.due_now) }) : t("home.repay_any")}</Link>
        <Link className="btn second" to={`/loans/${loan.id}`}>{t("home.view_loan")}</Link>
      </div>
    </div>
  );
}

export default function ShopHome() {
  const { t } = useText();
  const { user } = useUser();
  const home = useApi("shop/home");
  const me = useApi("me", { every: 30000 });
  const sales = useApi("shop/sales", { every: 60000 });
  const { data: terms } = useApi("terms", { every: 0 });
  const shop = me.data?.user?.shop || user.shop;
  const refresh = () => { home.reload(); sales.reload(); };
  return (
    <div className="page">
      <h1 className="sr">{shop.name}</h1>
      <Load state={home} height={320}>
        {(h) => {
          const fresh = !h.loan && h.closed_count === 0 && h.blockers.some((b) => ["no_sales", "short_history", "shop_pending"].includes(b.code));
          return (
            <div className="cols">
              <div className="stack loose">
                {h.loan ? <LoanSlip loan={h.loan} /> : fresh ? <GetReady home={h} shop={shop} terms={terms} /> : <LimitSlip home={h} terms={terms} />}
                {h.assessment.sales_to && <div className="panel"><DaySales onAdded={refresh} /></div>}
              </div>
              <div className="stack loose">
                {sales.data?.days.length > 0 && <div className="panel stack"><div className="row between"><h2>{t("sales.title")}</h2><Link to="/sales">{t("go.see_all")}</Link></div><SalesChart days={sales.data.days} forecast={h.assessment.forecast} show={30} /></div>}
                {!h.loan && terms && h.assessment.limit > 0 && <WhyLimit a={h.assessment} share={terms.share_bps} />}
              </div>
            </div>
          );
        }}
      </Load>
    </div>
  );
}
