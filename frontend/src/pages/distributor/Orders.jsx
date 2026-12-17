import { Link } from "react-router-dom";
import { useApi } from "../../api.js";
import { rupees, useText } from "../../i18n.jsx";
import { Empty, Load, LoanTag, Note } from "../../ui.jsx";

function Bills({ title, loans }) {
  const { t, date } = useText();
  return (
    <section className="panel flush"><h2 className="listhead">{title}</h2><ul className="list">{loans.map((x) => (
      <li key={x.id}><Link className="item" to={`/orders/${x.id}`}>
        <span className="grow"><strong>{x.shop}</strong><span className="small muted" style={{ display: "block" }}>{t("loan.bill", { no: x.bill_no })}, {date(x.requested_at)}</span></span>
        <span className="end"><strong className="num">{rupees(x.payout_amount)}</strong><LoanTag loan={x} prefix="dist.st." /></span></Link></li>))}</ul></section>
  );
}

export default function Orders() {
  const { t } = useText();
  const state = useApi("distributor/home", { every: 10000 });
  return (
    <div className="page">
      <h1 className="sr">{t("nav.orders")}</h1>
      <Load state={state}>
        {(h) => {
          const need = h.loans.filter((x) => ["awaiting_distributor", "paid_out"].includes(x.status));
          const rest = h.loans.filter((x) => !need.includes(x));
          return (
            <div className="cols">
              <div className="stack loose">
                {h.status === "pending" && <Note tone="warn"><strong>{t("dist.pending_title")}</strong><p>{t("dist.pending_body")}</p></Note>}
                {h.status === "rejected" && <Note tone="bad"><strong>{t("dist.rejected_title")}</strong><p>{h.status_note}</p></Note>}
                {need.length > 0 && <Bills title={t("dist.need")} loans={need} />}
                {rest.length > 0 && <Bills title={t("dist.all")} loans={rest} />}
                {!h.loans.length && <div className="panel"><Empty title={t("dist.none")} action={<Link className="btn" to="/qr">{t("dist.show_qr")}</Link>}>{t("dist.none_body")}</Empty></div>}
              </div>
              <div className="slip">
                <p className="copyname">{t("copy.distributor")}</p>
                <p style={{ marginTop: 10, fontSize: 19, fontWeight: 600 }}>{t("dist.received")}</p>
                <p className="bignum" style={{ margin: "6px 0 4px" }}>{rupees(h.received)}</p>
                <hr className="tear" />
                <p className="row between"><span>{t("dist.bills_paid")}</span><strong>{h.paid_count}</strong></p>
              </div>
            </div>
          );
        }}
      </Load>
    </div>
  );
}
