import { Link } from "react-router-dom";
import { useApi } from "../../api.js";
import { rupees, useText } from "../../i18n.jsx";
import { Empty, Load, LoanTag } from "../../ui.jsx";

export default function Loans() {
  const { t, date } = useText();
  const state = useApi("shop/loans");
  return (
    <div className="page narrow">
      <h1>{t("nav.loans")}</h1>
      <Load state={state}>
        {({ loans }) => <div className="panel flush">{loans.length ? <ul className="list">{loans.map((x) => (
          <li key={x.id}><Link className="item" to={`/loans/${x.id}`}>
            <span className="grow"><strong>{x.distributor}</strong><span className="small muted" style={{ display: "block" }}>{x.ref}, {date(x.requested_at)}</span></span>
            <span className="end"><strong className="num">{rupees(x.principal)}</strong><LoanTag loan={x} /></span></Link></li>))}</ul>
          : <Empty title={t("loan.none")} action={<Link className="btn" to="/pay">{t("home.pay")}</Link>}>{t("loan.none_body")}</Empty>}</div>}
      </Load>
    </div>
  );
}
