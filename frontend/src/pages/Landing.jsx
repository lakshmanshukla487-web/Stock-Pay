import { useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api.js";
import { rupees, useText } from "../i18n.jsx";
import { Brand, LanguageButton } from "../ui.jsx";
import { pct } from "../loanparts.jsx";

const FALLBACK = { share_bps: 1500, tenor_days: 30, rate_bps: 3600, distributor_fee_bps: 100, cooling_off_days: 3, lender_name: "" };

// Same arithmetic as the server: simple daily interest on what is unpaid.
function runDown(bill, share, rateBps, days) {
  let left = bill, interest = 0, owed = 0;
  for (let d = 1; d <= days; d++) {
    const today = (left * rateBps) / 3650000;
    interest += today; owed += today;
    const toInterest = Math.min(share, owed);
    owed -= toInterest;
    left -= Math.min(share - toInterest, left);
    if (left <= 0) return { days: d, interest };
  }
  return null;
}

function Calculator({ terms }) {
  const { t, days } = useText();
  const [bill, setBill] = useState(8000);
  const [sales, setSales] = useState(2500);
  const share = (sales * terms.share_bps) / 10000;
  const out = runDown(bill, share, terms.rate_bps, terms.tenor_days);
  let fits = 0;
  while (runDown(fits + 100, share, terms.rate_bps, terms.tenor_days)) fits += 100;
  return (
    <div className="book">
      <div className="under y" aria-hidden="true" /><div className="under p" aria-hidden="true" />
      <div className="slip white stack">
        <h2>{t("land.calc_title")}</h2>
        {[["calc_bill", bill, setBill, 1000, 20000, 500], ["calc_sales", sales, setSales, 1000, 6000, 100]].map(([key, value, set, min, max, step]) => (
          <label key={key} className="stack tight" style={{ gap: 2 }}>
            <span className="row between"><span>{t("land." + key)}</span><strong className="midnum">{rupees(value * 100)}</strong></span>
            <input className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
          </label>
        ))}
        <hr className="tear" />
        <div aria-live="polite" style={{ minHeight: 148 }}>
          {out ? (
            <dl className="facts">
              <div><dt>{t("land.calc_share")}</dt><dd>{rupees(Math.round(share) * 100)}</dd></div>
              <div><dt>{t("land.calc_interest")}</dt><dd>{rupees(Math.round(out.interest) * 100)}</dd></div>
              <div className="total"><dt>{t("land.calc_done")}</dt><dd>{days(out.days)}</dd></div>
            </dl>
          ) : <p><strong>{t("land.calc_big", { days: terms.tenor_days, amount: rupees(fits * 100) })}</strong></p>}
        </div>
        <p className="small muted">{t("land.calc_note")}</p>
      </div>
    </div>
  );
}

export default function Landing() {
  const { t } = useText();
  const { data } = useApi("terms", { every: 0 });
  const terms = data || FALLBACK;
  const fill = { share: pct(terms.share_bps), days: terms.tenor_days, fee: pct(terms.distributor_fee_bps), rate: pct(terms.rate_bps) };
  return (
    <>
      <div className="land-top">
        <header className="land-bar"><Brand /><span className="grow" /><LanguageButton /><Link className="btn second small" to="/signin">{t("nav.signin")}</Link></header>
        <main className="hero">
          <div className="stack loose">
            <h1>{t("land.title")}</h1>
            <p className="lead">{t("land.lead", fill)}</p>
            <div className="row"><Link className="btn big" to="/join">{t("nav.join")}</Link></div>
          </div>
          <Calculator terms={terms} />
        </main>
      </div>
      <section className="band">
        <div className="stack tight"><h2>{t("land.how")}</h2><p className="lead" style={{ maxWidth: "56ch", fontSize: 19 }}>{t("land.how_lead")}</p></div>
        <ol className="copies">
          {[["shop", "var(--yellow)"], ["dist", "var(--pink)"], ["lender", "var(--white)"]].map(([k, color]) => (
            <li className="slip" key={k} style={{ "--copy": color }}>
              <p className="copyname">{t(k === "dist" ? "copy.distributor" : "copy." + k)}</p>
              <h3 className="midnum">{t(`land.${k}_title`)}</h3>
              <p>{t(`land.${k}_body`, fill)}</p>
            </li>
          ))}
        </ol>
      </section>
      <section style={{ background: "var(--white)" }}>
        <div className="band split">
          <h2>{t("land.fair")}</h2>
          <ul className="fair">{[1, 2, 3, 4].map((n) => <li key={n}>{t("land.fair_" + n, n === 4 ? { days: terms.cooling_off_days } : fill)}</li>)}</ul>
        </div>
      </section>
      <section style={{ background: "var(--pink)" }}>
        <div className="band split">
          <h2>{t("land.for_dist")}</h2>
          <div className="stack"><p style={{ fontSize: 19, maxWidth: "52ch" }}>{t("land.for_dist_body")}</p><div><Link className="btn" to="/join/distributor">{t("land.join_dist")}</Link></div></div>
        </div>
      </section>
      <footer className="foot"><div className="band">
        {terms.lender_name && <p>{t("land.loans_by", { lender: terms.lender_name })}{terms.grievance?.name && <> {t("land.complaints", terms.grievance)}</>}</p>}
        <p>{t("land.foot")}</p>
      </div></footer>
    </>
  );
}
