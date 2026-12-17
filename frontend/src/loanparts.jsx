// Pieces of a loan that more than one screen shows.
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Smartphone } from "lucide-react";
import { rupees, useText } from "./i18n.jsx";
import { CopyButton } from "./ui.jsx";

export const pct = (bps) => String(bps / 100);

export function KeyFacts({ facts: f, acceptedAt }) {
  const { t, moment } = useText();
  const rows = [
    ["lender", f.lender], f.registration_no && ["reg", f.registration_no], ["paid_to", `${f.paid_to}, ${f.paid_to_vpa}`],
    ["amount", rupees(f.amount)], ["rate", t("kfs.rate_v", { rate: pct(f.rate_bps) })], ["apr", `${pct(f.apr_bps)}%`],
    ["fees", t("kfs.fees_v")], ["dist_fee", rupees(f.distributor_fee)],
    ["repay", t("kfs.repay_v", { share: pct(f.share_bps), days: f.tenor_days })],
    ["expected", t("kfs.expected_v", { total: rupees(f.expected_total), days: f.expected_days })],
    ["max", rupees(f.max_total)], ["late", t("kfs.late_v")], ["cooling", t("kfs.cooling_v", { days: f.cooling_off_days })],
    ["grievance", `${f.grievance.name}, ${f.grievance.phone}, ${f.grievance.email}`],
  ].filter(Boolean);
  return (
    <div className="stack">
      <dl className="facts long">
        {rows.map(([k, v]) => <div key={k}><dt>{t("kfs." + k, { days: f.tenor_days })}</dt><dd>{v}</dd></div>)}
      </dl>
      {acceptedAt && <p className="small muted">{t("kfs.accepted", { date: moment(acceptedAt) })}</p>}
    </div>
  );
}

// Thirty days, one bar each: the share of that day's sales that goes to the loan.
export function RepaymentStrip({ position, shareBps }) {
  const { t, date } = useText();
  const days = position.days;
  const last = days.filter((d) => !d.future).length - 1;
  const [sel, setSel] = useState(Math.max(last, 0));
  const top = Math.max(...days.map((d) => d.share || 0), 1);
  const d = days[sel];
  return (
    <div className="stack tight">
      <div><h3>{t("loan.strip", { share: pct(shareBps) })}</h3><p className="small muted">{t("loan.strip_hint")}</p></div>
      <div>
        <div className="strip">
          {days.map((x, i) => (
            <button key={x.date} type="button" onClick={() => setSel(i)} onPointerEnter={(e) => e.pointerType === "mouse" && setSel(i)} onFocus={() => setSel(i)}
              className={`${x.future ? "future" : x.share == null ? "none" : ""} ${i === sel ? "sel" : ""}`}
              style={{ "--h": x.share ? `${Math.max((x.share / top) * 94, 6)}%` : x.future ? "6%" : "12%" }}
              aria-label={`${t("loan.day", { n: x.day })}, ${date(x.date)}`}>
              {x.paid > 0 && <span className="p" />}
            </button>
          ))}
        </div>
        <div className="stripfoot"><span>{date(days[0].date)}</span><span>{date(days.at(-1).date)}</span></div>
      </div>
      <dl className="row" style={{ gap: "4px 22px" }} aria-live="polite">
        <div><dt className="small muted">{t("loan.day", { n: d.day })}</dt><dd><strong>{date(d.date)}</strong></dd></div>
        {d.sales == null ? (!d.future && <div><dt className="small muted">{t("loan.day_sales")}</dt><dd>{t("loan.day_none")}</dd></div>) : <>
          <div><dt className="small muted">{t("loan.day_sales")}</dt><dd><strong>{rupees(d.sales)}</strong></dd></div>
          <div><dt className="small muted">{t("loan.day_share")}</dt><dd><strong>{rupees(d.share)}</strong></dd></div></>}
        {d.paid > 0 && <div><dt className="small muted">{t("loan.day_paid")}</dt><dd><strong>{rupees(d.paid)}</strong></dd></div>}
      </dl>
    </div>
  );
}

export function UpiPay({ link, vpa, name, amount }) {
  const { t } = useText();
  return (
    <div className="stack" style={{ textAlign: "center" }}>
      <h3>{t("repay.pay", { amount: rupees(amount), name })}</h3>
      <div className="qr"><QRCodeSVG value={link} level="M" marginSize={0} size={216} title={t("repay.pay", { amount: rupees(amount), name })} fgColor="#1b2559" /></div>
      <p className="small muted">{t("repay.scan")}</p>
      <a className="btn second" href={link}><Smartphone size={20} aria-hidden="true" />{t("repay.open")}</a>
      <div className="copyline"><span>{vpa}</span><CopyButton text={vpa} /></div>
    </div>
  );
}

export function Timeline({ events, label }) {
  const { moment } = useText();
  return (
    <ol className="timeline">
      {events.map((e, i) => {
        const text = label(e);
        return text && <li key={i}><div><strong>{text}</strong>{e.note && <p className="small">{e.note}</p>}<p className="small muted">{moment(e.at)}</p></div></li>;
      })}
    </ol>
  );
}
