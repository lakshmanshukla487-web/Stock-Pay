import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BadgeCheck, ChevronRight, Paperclip } from "lucide-react";
import { api, ApiError, useAction, useApi } from "../../api.js";
import { rupees, toPaise, useText } from "../../i18n.jsx";
import { Back, Button, CopyButton, Empty, ErrorText, Input, Load, Note, useToast } from "../../ui.jsx";
import { KeyFacts } from "../../loanparts.jsx";
import Scanner from "./Scanner.jsx";

function Who({ onPick }) {
  const { t } = useText();
  const [text, setText] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [waiting, setWaiting] = useState(null);
  const { data } = useApi("shop/distributors", { every: 0 });
  const find = useAction(async (q) => {
    setUnknown(false); setWaiting(null);
    try {
      const { distributor } = await api(`shop/distributors?q=${encodeURIComponent(q)}`);
      if (distributor.status === "verified") onPick(distributor); else setWaiting(distributor);
    } catch (e) {
      if (e instanceof ApiError && e.code === "dist_unknown") { setUnknown(true); return; }
      throw e;
    }
  });
  return (
    <div className="stack loose">
      <h1>{t("pay.who")}</h1>
      <div className="panel stack loose">
        <Scanner onRead={(q) => find.run(q)} />
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (text.trim()) find.run(text); }}>
          <Input label={t("pay.type")} value={text} onChange={(v) => { setText(v); setUnknown(false); setWaiting(null); }} autoCapitalize="none" spellCheck={false} />
          <ErrorText error={find.error} />
          <Button type="submit" kind="second" busy={find.busy} disabled={!text.trim()}>{t("pay.find")}</Button>
        </form>
        {waiting && <Note tone="warn"><strong>{waiting.name}: {t("pay.unverified")}</strong><p>{t("pay.unverified_body")}</p></Note>}
        {unknown && <Note tone="warn"><strong>{t("pay.unknown")}</strong><p style={{ marginBottom: 10 }}>{t("pay.unknown_body")}</p><CopyButton text={`${window.location.origin}/join/distributor`} label={t("pay.copy_link")} /></Note>}
      </div>
      {data?.recent.length > 0 && <div className="panel flush"><h2 className="listhead">{t("pay.recent")}</h2><ul className="list">{data.recent.map((d) => (
        <li key={d.id}><button type="button" className="item" onClick={() => onPick(d)}><span className="grow"><strong>{d.name}</strong><span className="small muted" style={{ display: "block" }}>{d.supplies}</span></span><ChevronRight size={20} aria-hidden="true" /></button></li>))}</ul></div>}
    </div>
  );
}

export default function Pay() {
  const { t, tp, days, error: say } = useText();
  const navigate = useNavigate();
  const toast = useToast();
  const home = useApi("shop/home", { every: 0 });
  const [step, setStep] = useState(0);
  const [dist, setDist] = useState(null);
  const [amount, setAmount] = useState("");
  const [billNo, setBillNo] = useState("");
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [bad, setBad] = useState({});
  const [quote, setQuote] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const picker = useRef(null);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  useEffect(() => {
    if (!photo) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(photo); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const price = useAction(async () => {
    const paise = toPaise(amount);
    const gaps = {};
    if (!paise) gaps.amount = { code: "invalid", message: "Enter the bill amount in rupees." };
    if (!billNo.trim()) gaps.bill = { code: "required", message: "Enter the number printed on the bill." };
    setBad(gaps);
    if (Object.keys(gaps).length) return;
    try {
      setQuote(await api("shop/quote", { body: { distributor: dist.id, amount: paise } }));
      setAgreed(false); setStep(2);
    } catch (e) {
      if (["amount_high", "amount_low"].includes(e.code)) { setBad({ amount: { ...e, code: e.code, message: `${say(e)} ${rupees(e.params.limit ?? e.params.min)}` } }); return; }
      throw e;
    }
  });
  const send = useAction(async () => {
    const form = new FormData();
    form.append("distributor", dist.id); form.append("amount", quote.facts.amount);
    form.append("bill_no", billNo.trim()); form.append("accepted", quote.hash);
    if (photo) form.append("photo", photo);
    try {
      const { id } = await api("shop/loans", { form });
      toast(t("pay.sent"));
      navigate(`/loans/${id}`, { replace: true });
    } catch (e) {
      if (e.code === "facts_changed") { setQuote(await api("shop/quote", { body: { distributor: dist.id, amount: quote.facts.amount } })); setAgreed(false); }
      throw e;
    }
  });

  return (
    <div className="page narrow">
      <Back onClick={step ? () => setStep(step - 1) : undefined} />
      <Load state={home}>
        {(h) => (h.loan || h.blockers.length > 0) ? (
          <div className="panel"><Empty title={t("pay.not_now")} action={<Button kind="second" onClick={() => navigate("/")}>{t("nav.home")}</Button>}>
            {(h.loan ? [{ code: "open_loan" }] : h.blockers).map((b) => <span key={b.code} style={{ display: "block" }}>{tp("block." + b.code, b.params)}</span>)}</Empty></div>
        ) : <>
          <ol className="steps" aria-label={t("pay.title")}>{["pay.s1", "pay.s2", "pay.s3"].map((k, i) => <li key={k} className={i <= step ? "on" : ""} aria-current={i === step ? "step" : undefined}>{t(k)}</li>)}</ol>
          {step === 0 && <Who onPick={(d) => { setDist(d); setStep(1); }} />}
          {step === 1 && <form className="stack loose" onSubmit={(e) => { e.preventDefault(); price.run(); }}>
            <div className="stack tight"><h1>{dist.name}</h1><p className="row" style={{ gap: 6 }}><BadgeCheck size={20} color="var(--good)" aria-hidden="true" />{t("pay.verified")}, {dist.vpa}</p></div>
            <div className="panel stack loose">
              <Input label={t("pay.amount")} hint={t("pay.amount_hint", { limit: rupees(h.assessment.limit) })} money="big" autoFocus value={amount} onChange={(v) => { setAmount(v); setBad({ ...bad, amount: null }); }} error={bad.amount && { message: bad.amount.message, code: ["invalid"].includes(bad.amount.code) ? "invalid" : undefined }} />
              <Input label={t("pay.bill_no")} maxLength={40} value={billNo} onChange={(v) => { setBillNo(v); setBad({ ...bad, bill: null }); }} error={bad.bill} />
              <div className="stack tight">
                <p className="legend">{t("pay.photo")}</p>
                {preview && <img src={preview} alt={t("pay.photo")} style={{ maxHeight: 220, borderRadius: 10 }} />}
                <div><Button kind="second" size="small" onClick={() => picker.current.click()}><Paperclip size={18} aria-hidden="true" />{t(photo ? "pay.photo_change" : "pay.photo_add")}</Button></div>
                <p className="small muted">{t("pay.photo_hint")}</p>
                <input ref={picker} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { if (e.target.files[0]) setPhoto(e.target.files[0]); e.target.value = ""; }} />
              </div>
              <ErrorText error={price.error} />
              <Button type="submit" size="big" busy={price.busy}>{t("pay.see_cost")}</Button>
            </div>
          </form>}
          {step === 2 && <div className="stack loose">
            <div className="slip"><p style={{ fontSize: 19, fontWeight: 600 }}>{t("kfs.expected")}</p><p className="bignum" style={{ margin: "8px 0" }}>{rupees(quote.facts.expected_total)}</p>
              <p>{t("kfs.in_days", { days: days(quote.facts.expected_days) })}</p>
              <hr className="tear" /><p>{t("kfs.max", { days: quote.facts.tenor_days })}: <strong>{rupees(quote.facts.max_total)}</strong></p></div>
            <div className="panel stack"><h1>{t("kfs.title")}</h1><KeyFacts facts={quote.facts} /></div>
            <label className="check"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><strong>{t("pay.agree")}</strong></label>
            <ErrorText error={send.error} />
            <Button size="big" wide disabled={!agreed} busy={send.busy} onClick={() => send.run()}>{t("pay.send", { amount: rupees(quote.facts.amount) })}</Button>
          </div>}
        </>}
      </Load>
    </div>
  );
}
