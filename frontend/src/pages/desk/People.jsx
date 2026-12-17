import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, useAction, useApi } from "../../api.js";
import { localISO, rupees, useText } from "../../i18n.jsx";
import { Back, Button, CHECK_TONE, CopyButton, Dialog, Empty, ErrorText, Input, Load, Note, Tag, useToast } from "../../ui.jsx";
import { SalesChart } from "../../charts.jsx";
import { CHECK } from "./words.js";
import { LoanTable } from "./Loans.jsx";

const VIEWS = [["", "All"], ["pending", "Needs checks"], ["verified", "Verified"], ["rejected", "Not verified"]];

export function PeopleList({ kind }) {
  const { date, t } = useText();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const status = search.get("status") ?? "";
  const state = useApi(`desk/${kind}?status=${status}`);
  const shops = kind === "shops";
  return (
    <div className="page">
      <h1>{shops ? "Shops" : "Distributors"}</h1>
      <div className="filters" role="group" aria-label="Show">{VIEWS.map(([k, label]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setSearch(k ? { status: k } : {})}>{label}</button>)}</div>
      <Load state={state}>{({ items }) => <div className="panel flush">{items.length ? <div className="tablewrap"><table>
        <thead><tr><th>Name</th><th>Person</th><th>{shops ? "Sells" : "GSTIN"}</th><th>City</th><th>UPI ID</th><th>Joined</th><th>Status</th></tr></thead>
        <tbody>{items.map((b) => <tr key={b.id} className="go" onClick={() => navigate(`/desk/${kind}/${b.id}`)}><td><Link to={`/desk/${kind}/${b.id}`} onClick={(e) => e.stopPropagation()}>{b.name}</Link></td><td>{b.person}</td><td>{shops ? t("cat." + b.category) : b.gstin}</td><td>{b.city}</td><td>{b.vpa}</td><td>{date(b.joined)}</td><td><Tag tone={CHECK_TONE[b.status]}>{CHECK[b.status]}</Tag></td></tr>)}</tbody>
      </table></div> : <Empty title={shops ? "No shops here" : "No distributors here"}>{shops ? "Shops appear once they register on the website." : `Send distributors this link to register: ${window.location.origin}/join/distributor`}</Empty>}</div>}</Load>
    </div>
  );
}

const CHECKS = {
  shops: ["You called or met the owner, and the name matches their ID", "The shop exists at this address", "The UPI ID is the one on the shop's own Paytm QR", "The uploaded sales match what the owner shows in their app"],
  distributors: ["The GSTIN is active on the GST portal, in the same business name", "You visited, and saw stock and a working business", "A ₹1 UPI payment to this ID shows the same business name", "They know Stock Pay and accept the fee"],
};

function Verify({ kind, b, onDone }) {
  const toast = useToast();
  const [ticks, setTicks] = useState([]);
  const [visited, setVisited] = useState(b.visited_on || "");
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const save = useAction(async (status) => { await api(`desk/${kind}/${b.id}/check`, { body: { status, note, visited_on: visited || null } }); toast(status === "verified" ? "Verified" : "Marked as not verified"); setRefusing(false); onDone(); });
  return (
    <div className="panel stack">
      <h2>Checks</h2>
      {b.status === "verified" ? <p>Verified. You can withdraw this if something changes.</p> : <>
        <p className="muted">Do these outside Stock Pay, then tick them off.</p>
        {CHECKS[kind].map((text, i) => <label className="check" key={text}><input type="checkbox" checked={!!ticks[i]} onChange={(e) => setTicks((s) => { const n = [...s]; n[i] = e.target.checked; return n; })} /><span>{text}</span></label>)}
        {kind === "distributors" && <Input label="Date you visited" type="date" max={localISO()} value={visited} onChange={setVisited} hint="Loans carry a warning until a visit is recorded" />}
        {!refusing && <ErrorText error={save.error} />}
        <Button busy={save.busy} disabled={CHECKS[kind].some((_, i) => !ticks[i])} onClick={() => save.run("verified")}>Mark as verified</Button></>}
      {b.status !== "rejected" && <Button kind="second" onClick={() => setRefusing(true)}>{b.status === "verified" ? "Withdraw verification" : "Can't verify"}</Button>}
      {refusing && <Dialog title={`${b.name}: not verified`} onClose={() => setRefusing(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); save.run("rejected"); }}>
        <Input label="What should they fix?" hint="They will see this" maxLength={300} value={note} onChange={setNote} /><ErrorText error={save.error} /><Button kind="danger" type="submit" busy={save.busy} disabled={!note.trim()}>Mark as not verified</Button></form></Dialog>}
    </div>
  );
}

function Reset({ kind, b }) {
  const [password, setPassword] = useState(null);
  const [asking, setAsking] = useState(false);
  const go = useAction(async () => setPassword((await api(`desk/${kind}/${b.id}/password`, { method: "POST" })).password));
  return <>
    <Button kind="quiet" onClick={() => setAsking(true)}>Forgot password? Set a temporary one</Button>
    {asking && <Dialog title="Temporary password" onClose={() => { setAsking(false); setPassword(null); }}>
      {password ? <><p>Read this out to {b.person} on {b.phone}. It is shown only once. Ask them to change it under Account.</p><div className="copyline"><span>{password}</span><CopyButton text={password} /></div></>
        : <><p>{b.person} will be signed out everywhere, and their old password stops working. Call them on {b.phone} first to be sure it's really them asking.</p><ErrorText error={go.error} /><Button busy={go.busy} onClick={() => go.run()}>Set temporary password</Button></>}
    </Dialog>}
  </>;
}

export function Person({ kind, onChange }) {
  const { id } = useParams();
  const { date, tp, t } = useText();
  const state = useApi(`desk/${kind}/${id}`, { every: 30000 });
  return (
    <div className="page">
      <Back to={`/desk/${kind}`} />
      <Load state={state} height={320}>
        {(d) => {
          const shop = kind === "shops", b = shop ? d.shop : d.distributor, a = d.assessment;
          const rows = [["Person", b.person], ["Mobile", <a key="m" href={`tel:+91${b.phone}`}>{b.phone}</a>], ["UPI ID", b.vpa], ["Address", `${b.address}, ${b.city} ${b.pincode}`],
            ...(shop ? [["Sells", t("cat." + b.category)], ["Household income a year", rupees(b.household_income)], ["Other repayments a month", rupees(b.other_emis)], ["Permission to use sales", b.consent_at ? `Given ${date(b.consent_at)}` : "Not given"]]
              : [["GSTIN", b.gstin], ["Supplies", b.supplies], ["Visited", b.visited_on ? date(b.visited_on, { day: "numeric", month: "short", year: "numeric" }) : "Not recorded"]])];
          return <>
            <div className="row between"><h1>{b.name}</h1><Tag tone={CHECK_TONE[b.status]}>{CHECK[b.status]}</Tag></div>
            <div className="cols">
              <div className="stack loose">
                {shop && <section className="panel stack"><h2>Sales and limit</h2>{d.sales.length ? <SalesChart days={d.sales} forecast={a.forecast} /> : <p className="muted">No sales uploaded yet.</p>}
                  {a.limit > 0 ? <p>Limit <strong className="midnum">{rupees(a.limit)}</strong></p> : a.blockers.map((x) => <Note key={x.code} tone="warn">{tp("block." + x.code, x.params)}</Note>)}
                  {d.uploads.length > 0 && <p className="small muted">Last file: {d.uploads[0].filename}, {date(d.uploads[0].first)} to {date(d.uploads[0].last)}</p>}</section>}
                <section className="panel flush"><h2 className="listhead">Loans</h2>{d.loans.length ? <LoanTable loans={d.loans} hideShop={shop} /> : <p className="muted" style={{ padding: "0 24px 22px" }}>No loans yet.</p>}</section>
              </div>
              <div className="stack loose">
                <section className="panel"><dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
                {b.status_note && b.status === "rejected" && <Note tone="bad">{b.status_note}</Note>}
                <Verify key={b.status} kind={kind} b={b} onDone={() => { state.reload(); onChange(); }} />
                <div><Reset kind={kind} b={b} /></div>
              </div>
            </div>
          </>;
        }}
      </Load>
    </div>
  );
}
