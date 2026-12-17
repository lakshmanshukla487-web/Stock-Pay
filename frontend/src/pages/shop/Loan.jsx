import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { api, useAction, useApi } from "../../api.js";
import { localISO, rupees, toPaise, useText } from "../../i18n.jsx";
import { Back, Button, Confirm, Dialog, ErrorText, Input, Load, LoanTag, Note, Tag, useToast } from "../../ui.jsx";
import { KeyFacts, RepaymentStrip, Timeline, UpiPay } from "../../loanparts.jsx";

export function NowText({ loan }) {
  const { t, date } = useText();
  if (loan.overdue_days > 0) return t("now.overdue", { date: date(loan.due_on) });
  if (loan.status === "declined") return t("no." + loan.decline_reason, { distributor: loan.distributor });
  if (loan.status === "active") return null;
  return t("now." + loan.status, { distributor: loan.distributor, fee: rupees(loan.key_facts.distributor_fee), date: date(loan.closed_on) });
}

function Repay({ loan, onClose, onPaid }) {
  const { t } = useText();
  const toast = useToast();
  const p = loan.position;
  const [pick, setPick] = useState(p.due_now > 0 ? "due" : "all");
  const [other, setOther] = useState("");
  const [upi, setUpi] = useState(null);
  const [utr, setUtr] = useState("");
  const [paidOn, setPaidOn] = useState(localISO());
  const amount = pick === "due" ? p.due_now : pick === "all" ? p.payoff : toPaise(other);
  const show = useAction(async () => setUpi(await api(`loans/${loan.id}/repay?amount=${amount}`)));
  const done = useAction(async () => {
    const next = await api(`loans/${loan.id}/repay`, { body: { amount: upi.amount, paid_on: paidOn, utr } });
    toast(t("repay.sent"));
    onPaid(next);
  });
  return (
    <Dialog title={t("repay.title")} onClose={onClose}>
      {!upi ? <form className="stack" onSubmit={(e) => { e.preventDefault(); if (amount > 0) show.run(); }}>
        <p className="legend">{t("repay.amount")}</p>
        <div className="choices">
          {[p.due_now > 0 && p.due_now < p.payoff && ["due", t("repay.due", { amount: rupees(p.due_now) })], ["all", t("repay.all", { amount: rupees(p.payoff) })], ["other", t("repay.other")]].filter(Boolean).map(([k, label]) => (
            <label key={k} className="choice"><input type="radio" name="amount" checked={pick === k} onChange={() => setPick(k)} /><strong>{label}</strong></label>))}
        </div>
        {pick === "other" && <Input label={t("repay.amount")} money="big" autoFocus value={other} onChange={setOther} />}
        <ErrorText error={show.error} />
        <Button type="submit" size="big" busy={show.busy} disabled={!(amount > 0)}>{t("repay.show")}</Button>
      </form> : <>
        <UpiPay {...upi} />
        <hr style={{ border: 0, borderTop: "1px solid var(--line)", width: "100%" }} />
        <form className="stack" onSubmit={(e) => { e.preventDefault(); done.run(); }}>
          <h3>{t("repay.then")}</h3>
          <Input label={t("repay.utr")} hint={t("repay.utr_hint")} inputMode="numeric" maxLength={16} value={utr} onChange={setUtr} error={done.error?.fields?.utr || (done.error?.code === "utr_used" ? done.error : null)} />
          <Input label={t("repay.date")} type="date" min={loan.disbursed_on} max={localISO()} value={paidOn} onChange={setPaidOn} />
          {!done.error?.fields?.utr && done.error?.code !== "utr_used" && <ErrorText error={done.error} />}
          <div className="pair"><Button kind="second" onClick={() => setUpi(null)}>{t("go.back")}</Button><Button type="submit" busy={done.busy} disabled={utr.replace(/\s/g, "").length < 12}>{t("repay.done")}</Button></div>
        </form>
      </>}
    </Dialog>
  );
}

export default function Loan() {
  const { id } = useParams();
  const { t, date, days } = useText();
  const state = useApi(`loans/${id}`);
  const [search, setSearch] = useSearchParams();
  const [asking, setAsking] = useState(false);
  const cancel = useAction(async () => { state.setData(await api(`loans/${id}/cancel`, { method: "POST" })); setAsking(false); });
  return (
    <div className="page">
      <Back to="/loans" />
      <Load state={state} height={320}>
        {(loan) => {
          const p = loan.position;
          const owing = ["paid_out", "active"].includes(loan.status);
          const base = p ? p.paid + p.payoff + p.pending || 1 : 1;
          const now = <NowText loan={loan} />;
          return (
            <>
              <div className="cols">
                <div className="stack loose">
                  <div className="slip">
                    <div className="row between"><h1 style={{ fontSize: 21 }}>{t("loan.title", { ref: loan.ref })}</h1><LoanTag loan={loan} /></div>
                    <p>{loan.distributor}, {t("loan.bill", { no: loan.bill_no })}</p>
                    {owing ? <>
                      <p style={{ marginTop: 16, fontSize: 19, fontWeight: 600 }}>{t("home.left")}</p>
                      <p className="bignum" style={{ margin: "4px 0 14px" }}>{rupees(p.payoff)}</p>
                      <div className="meter" role="img" aria-label={`${t("loan.paid")}: ${rupees(p.paid)}`}><i style={{ width: `${(p.paid / base) * 100}%` }} />{p.pending > 0 && <i className="pending" style={{ width: `${(p.pending / base) * 100}%` }} />}</div>
                      <dl className="facts" style={{ marginTop: 8 }}>
                        <div><dt>{t("kfs.amount")}</dt><dd>{rupees(loan.principal)}</dd></div>
                        <div><dt>{t("loan.interest")}</dt><dd>{rupees(p.interest_paid + p.interest_due)}</dd></div>
                        <div><dt>{t("loan.paid")}</dt><dd>{rupees(p.paid)}</dd></div>
                        <div><dt>{t("loan.due_on", { date: date(loan.due_on) })}</dt><dd>{p.overdue_days ? t("loan.days_late", { days: days(p.overdue_days) }) : t("loan.days_left", { days: days(p.days_left) })}</dd></div>
                      </dl>
                      {p.pending > 0 && <p style={{ marginBottom: 12 }}><strong>{t("loan.pending", { amount: rupees(p.pending) })}</strong></p>}
                      {p.payoff > 0 && <Button size="big" wide className="noprint" onClick={() => setSearch({ repay: 1 }, { replace: true })}>{p.due_now > 0 ? t("home.repay", { amount: rupees(p.due_now) }) : t("home.repay_any")}</Button>}
                    </> : <p className="bignum" style={{ margin: "16px 0 4px" }}>{rupees(loan.principal)}</p>}
                  </div>
                  {loan.status !== "active" || loan.overdue_days ? <Note tone={loan.overdue_days || loan.status === "declined" ? "bad" : loan.status === "payout_issue" ? "warn" : ["closed", "approved"].includes(loan.status) ? "good" : ""}><strong>{now}</strong></Note> : null}
                  {owing && p.in_cooling_off && p.payoff > 0 && <Note>{t("loan.cooling", { date: date(p.cooling_off_until), amount: rupees(p.payoff) })}</Note>}
                  {["awaiting_distributor", "in_review"].includes(loan.status) && <Button kind="second" onClick={() => setAsking(true)}>{t("loan.cancel")}</Button>}
                  {p && <div className="panel"><RepaymentStrip position={p} shareBps={loan.share_bps} /></div>}
                </div>
                <div className="stack loose">
                  {p && <div className="panel flush"><h2 className="listhead">{t("loan.repayments")}</h2>{loan.repayments.length ? <ul className="list">{loan.repayments.map((r) => (
                    <li key={r.id}><div className="item"><span className="grow"><strong className="num">{rupees(r.amount)}</strong><span className="small muted" style={{ display: "block" }}>{date(r.paid_on)}, UTR {r.utr}</span>{r.note && <span className="small" style={{ display: "block" }}>{r.note}</span>}</span>
                      <Tag tone={{ pending: "info", confirmed: "good", rejected: "bad" }[r.status]}>{t("rp." + r.status)}</Tag></div></li>))}</ul> : <p className="muted" style={{ padding: "0 24px 20px" }}>{t("loan.repayments_none")}</p>}</div>}
                  <div className="panel stack"><h2>{t("loan.history")}</h2><Timeline events={loan.events} label={(e) => t("ev." + e.kind, { amount: rupees(e.params.amount) })} /></div>
                  <div className="panel stack">
                    <div className="row between"><h2>{t("kfs.title")}</h2><Button kind="quiet" size="small" className="noprint" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />{t("go.print")}</Button></div>
                    <KeyFacts facts={loan.key_facts} acceptedAt={loan.accepted_at} />
                    {loan.has_photo && <a className="noprint" href={`/api/loans/${loan.id}/photo`} target="_blank" rel="noreferrer">{t("loan.photo")}</a>}
                  </div>
                </div>
              </div>
              {search.get("repay") && owing && p.payoff > 0 && <Repay loan={loan} onClose={() => setSearch({}, { replace: true })} onPaid={(next) => { state.setData(next); setSearch({}, { replace: true }); }} />}
              {asking && <Confirm title={t("loan.cancel")} body={t("loan.cancel_ask", { distributor: loan.distributor })} yes={t("loan.cancel")} no={t("loan.keep")} danger busy={cancel.busy} error={cancel.error} onYes={() => cancel.run()} onNo={() => setAsking(false)} />}
            </>
          );
        }}
      </Load>
    </div>
  );
}
