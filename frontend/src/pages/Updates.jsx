import { useEffect } from "react";
import { Link } from "react-router-dom";
import { api, useApi } from "../api.js";
import { useText } from "../i18n.jsx";
import { Empty, Load } from "../ui.jsx";

export default function Updates() {
  const { t, tp, moment } = useText();
  const state = useApi("notifications");
  const unread = state.data?.unread;
  useEffect(() => { if (unread) api("notifications", { method: "POST" }).catch(() => {}); }, [unread]);
  return (
    <div className="page narrow">
      <h1>{t("up.title")}</h1>
      <Load state={state}>
        {({ items }) => <div className="panel flush">{items.length ? <ul className="list">{items.map((n) => (
          <li key={n.id}><Link className="item" to={n.link || "/"}><span className="grow"><span style={{ fontWeight: n.read ? 450 : 680 }}>{tp("n." + n.kind, n.params)}</span><span className="small muted" style={{ display: "block" }}>{moment(n.at)}</span></span></Link></li>))}</ul>
          : <Empty title={t("up.none")}>{t("up.none_body")}</Empty>}</div>}
      </Load>
    </div>
  );
}
