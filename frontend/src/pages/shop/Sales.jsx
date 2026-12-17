import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { api, ApiError, useAction, useApi } from "../../api.js";
import { useText } from "../../i18n.jsx";
import { Button, Empty, ErrorText, Input, Load, Note } from "../../ui.jsx";
import { SalesChart } from "../../charts.jsx";
import { DaySales, WhyLimit } from "./Home.jsx";

function Uploader({ onDone }) {
  const { t, tp, date } = useText();
  const picker = useRef(null);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState(null);
  const [ask, setAsk] = useState(null);          // { file, headers, sample }
  const [cols, setCols] = useState({ date: "", amount: "" });

  const send = useAction(async (file, mapping) => {
    setResult(null);
    const form = new FormData();
    form.append("file", file);
    if (mapping) form.append("mapping", JSON.stringify(mapping));
    try {
      const out = await api("shop/sales/upload", { form });
      setAsk(null); setResult(out); onDone();
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) { setCols({ date: "", amount: "" }); setAsk({ file, ...e.params }); return; }
      throw e;
    }
  });
  const take = (files) => files?.[0] && send.run(files[0]);

  return (
    <div className="panel stack">
      <h2>{t("sales.upload_title")}</h2>
      <p className="muted">{t("sales.upload_body")}</p>
      {ask ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); send.run(ask.file, { date: Number(cols.date), amount: Number(cols.amount) }); }}>
          <div><h3>{t("sales.pick_title")}</h3><p className="small muted">{t("sales.pick_body")}</p></div>
          <div className="tablewrap"><table><thead><tr>{ask.headers.map((h, i) => <th key={i}>{h || `#${i + 1}`}</th>)}</tr></thead><tbody>{ask.sample.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
          <div className="pair">
            {["date", "amount"].map((k) => <Input key={k} as="select" required label={t("sales.pick_" + k)} value={cols[k]} onChange={(v) => setCols((c) => ({ ...c, [k]: v }))}>
              <option value="" />{ask.headers.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}</Input>)}
          </div>
          <ErrorText error={send.error} />
          <div className="row"><Button type="submit" busy={send.busy}>{t("sales.pick_go")}</Button><Button kind="quiet" onClick={() => setAsk(null)}>{t("go.back")}</Button></div>
        </form>
      ) : (
        <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
          <FileUp size={34} aria-hidden="true" />
          <Button busy={send.busy} onClick={() => picker.current.click()}>{t(send.busy ? "sales.reading" : "sales.choose")}</Button>
          <span className="small muted">{t("sales.drop")}</span>
          <input ref={picker} type="file" hidden accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        </div>
      )}
      {!ask && <ErrorText error={send.error} />}
      {result && <Note tone="good">
        <p><strong>{t("sales.result", { added: result.upload.added.toLocaleString("en-IN"), first: date(result.upload.first), last: date(result.upload.last) })}</strong></p>
        {result.upload.skipped > 0 && <p className="small">{t("sales.skipped", { n: result.upload.skipped.toLocaleString("en-IN") })}</p>}
        {result.assessment.blockers.map((b) => <p key={b.code}>{tp("block." + b.code, b.params)}</p>)}
      </Note>}
    </div>
  );
}

export default function Sales() {
  const { t, date } = useText();
  const state = useApi("shop/sales", { every: 60000 });
  const { data: terms } = useApi("terms", { every: 0 });
  return (
    <div className="page">
      <h1>{t("sales.title")}</h1>
      <Load state={state}>
        {(s) => (
          <div className="cols">
            <div className="stack loose">
              <div className="panel">{s.days.length ? <SalesChart days={s.days} forecast={s.assessment.forecast} /> : <Empty title={t("sales.none")}>{t("sales.none_body")}</Empty>}</div>
              {terms && <WhyLimit a={s.assessment} share={terms.share_bps} />}
            </div>
            <div className="stack loose">
              <Uploader onDone={state.reload} />
              <div className="panel stack"><h2>{t("sales.day_title")}</h2><DaySales withDate onAdded={state.reload} /></div>
              {s.uploads.length > 0 && <div className="panel flush"><h2 className="listhead">{t("sales.files")}</h2><ul className="list">{s.uploads.map((u) => (
                <li key={u.id}><div className="item"><div className="grow"><strong style={{ overflowWrap: "anywhere" }}>{u.filename}</strong><p className="small muted">{t("sales.result", { added: u.added.toLocaleString("en-IN"), first: date(u.first), last: date(u.last) })}</p></div></div></li>))}</ul></div>}
            </div>
          </div>
        )}
      </Load>
    </div>
  );
}
