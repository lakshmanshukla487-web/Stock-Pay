import { useState } from "react";
import { useParams } from "react-router-dom";
import { Phone } from "lucide-react";
import { api, useAction, useApi } from "../../api.js";
import { rupees, useText } from "../../i18n.jsx";
import { Back, Button, Confirm, ErrorText, Load, LoanTag, Note } from "../../ui.jsx";
import { pct, Timeline } from "../../loanparts.jsx";

export default function Order() {
  const { id } = useParams();
  const { t } = useText();
  const state = useApi(`loans/${id}`, { every: 8000 });
  const [ask, setAsk] = useState(null);
  const act = useAction(async (what) => { state.setData(await api(`distributor/loans/${id}/${what}`, { method: "POST" })); setAsk(null); });
  return (
    <div className="page">
      <Back to="/" />
      <Load state={state} height={320}>
        {(x) => (
          <div className="cols">
            <div className="slip">
              <div className="row between"><p className="copyname">{t("copy.distributor")}, {x.ref}</p><LoanTag loan={x} prefix="dist.st." /></div>
              <h1 style={{ margin: "10px 0 2px" }}>{t("dist.order_title", { shop: x.shop })}</h1>
              <p>{t("loan.bill", { no: x.bill_no })}, {x.shop_city}</p>
              <hr className="tear" />
              <dl className="facts">
                <div><dt>{t("dist.bill")}</dt><dd>{rupees(x.principal)}</dd></div>
                <div><dt>{t("dist.fee", { fee: pct(x.fee_bps) })}</dt><dd>−{rupees(x.distributor_fee)}</dd></div>
              </dl>
              <p style={{ marginTop: 10, fontWeight: 600 }}>{t("dist.you_get")}</p>
              <p className="bignum" style={{ margin: "4px 0 18px" }}>{rupees(x.payout_amount)}</p>
              {x.status === "awaiting_distributor" && <div className="stack">
                <p className="small">{t("dist.accept_note")}</p>
                {!ask && <ErrorText error={act.error} />}
                <Button size="big" wide busy={act.busy && !ask} onClick={() => act.run("accept")}>{t("dist.accept", { amount: rupees(x.payout_amount) })}</Button>
                <Button kind="second" wide onClick={() => setAsk("decline")}>{t("dist.decline")}</Button>
              </div>}
              {x.status === "paid_out" && <div className="stack">
                <div><h2>{t("dist.did_arrive", { amount: rupees(x.payout_amount) })}</h2><p>{t("dist.did_arrive_body", { utr: x.payout_utr })}</p></div>
                {!ask && <ErrorText error={act.error} />}
                <Button size="big" wide busy={act.busy && !ask} onClick={() => act.run("received")}>{t("dist.yes")}</Button>
                <Button kind="second" wide onClick={() => setAsk("not-received")}>{t("dist.no")}</Button>
              </div>}
            </div>
            <div className="stack loose">
              {!["awaiting_distributor", "paid_out"].includes(x.status) && <Note tone={["active", "closed", "approved"].includes(x.status) ? "good" : x.status === "in_review" ? "" : "warn"}><strong>{t("dist.wait." + x.status)}</strong></Note>}
              <div className="panel stack"><h2>{t("loan.history")}</h2>
                <Timeline events={x.events} label={(e) => t(e.kind === "requested" ? "ev.bill" : "ev." + e.kind, { amount: rupees(e.params.amount) })} />
                {x.has_photo && <a href={`/api/loans/${x.id}/photo`} target="_blank" rel="noreferrer">{t("loan.photo")}</a>}
              </div>
              <a className="btn second" href={`tel:+91${x.shop_phone}`}><Phone size={19} aria-hidden="true" />{t("dist.call_shop")}</a>
            </div>
            {ask && <Confirm title={t(ask === "decline" ? "dist.decline" : "dist.no")} body={ask === "decline" ? t("dist.decline_ask", { shop: x.shop }) : t("dist.no_ask", { utr: x.payout_utr })}
              yes={t(ask === "decline" ? "dist.decline" : "dist.no")} no={t("go.back")} danger busy={act.busy} error={act.error} onYes={() => act.run(ask)} onNo={() => setAsk(null)} />}
          </div>
        )}
      </Load>
    </div>
  );
}
