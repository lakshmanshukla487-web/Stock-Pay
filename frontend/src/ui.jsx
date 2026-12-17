import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Check, CheckCircle2, ChevronLeft, CircleDashed, Clock, Eye, EyeOff, Info, X, XCircle } from "lucide-react";
import { useText } from "./i18n.jsx";

export function Button({ busy, kind = "", size = "", wide, children, className = "", ...props }) {
  return (
    <button type="button" {...props} className={`btn ${kind} ${size} ${wide ? "wide" : ""} ${className}`}
      aria-busy={busy || undefined} disabled={props.disabled || busy}>
      {busy && <span className="spin" aria-hidden="true" />}{children}
    </button>
  );
}

export function ErrorText({ error }) {
  const { error: say } = useText();
  return error ? <p className="error" role="alert">{say(error)}</p> : null;
}

export function Field({ label, hint, error, children }) {
  const id = useId();
  const { error: say } = useText();
  const about = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-describedby": about, "aria-invalid": error ? true : undefined })}
      {hint && <span className="hint" id={`${id}-h`}>{hint}</span>}
      {error && <span className="error" id={`${id}-e`}>{say(error)}</span>}
    </div>
  );
}

export function Input({ label, hint, error, value, onChange, money, as: As = "input", children, ...props }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => {
        const el = (
          <As {...a} {...props} className={`input ${money === "big" ? "money" : ""}`} value={value}
            inputMode={money ? "decimal" : props.inputMode} onChange={(e) => onChange(e.target.value)}>{children}</As>
        );
        return money ? <div className={`money-wrap ${money === "big" ? "" : "plain"}`}>{el}</div> : el;
      }}
    </Field>
  );
}

export function PasswordInput({ label, hint, error, value, onChange, ...props }) {
  const [shown, setShown] = useState(false);
  const { t } = useText();
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <div className="pw">
          <input {...a} {...props} className="input" type={shown ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} />
          <button type="button" className="iconbtn" onClick={() => setShown(!shown)} aria-label={t(shown ? "in.hide" : "in.show")}>
            {shown ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>
      )}
    </Field>
  );
}

const TONES = { good: CheckCircle2, warn: AlertTriangle, bad: XCircle, idle: CircleDashed, info: Clock };
export function Tag({ tone = "info", children }) {
  const Icon = TONES[tone];
  return <span className={`tag ${tone}`}><Icon size={15} aria-hidden="true" />{children}</span>;
}

export const LOAN_TONE = { awaiting_distributor: "info", in_review: "info", approved: "good", paid_out: "info", payout_issue: "warn", active: "info", overdue: "bad", closed: "good", declined: "bad", cancelled: "idle" };
export const CHECK_TONE = { pending: "warn", verified: "good", rejected: "bad" };

export function LoanTag({ loan, prefix = "st." }) {
  const { t } = useText();
  const key = loan.overdue_days > 0 && prefix === "st." ? "overdue" : loan.status;
  const mine = prefix === "dist.st." && ["awaiting_distributor", "paid_out"].includes(key);
  return <Tag tone={mine ? "warn" : prefix === "dist.st." && key === "active" ? "good" : LOAN_TONE[key]}>{t(prefix + key)}</Tag>;
}

export function Note({ tone = "", children }) {
  const Icon = tone === "good" ? Check : tone ? AlertTriangle : Info;
  return <div className={`note ${tone}`}><Icon size={20} aria-hidden="true" /><div>{children}</div></div>;
}

export function Dialog({ title, onClose, children, sheet = true }) {
  const ref = useRef(null);
  const id = useId();
  const { t } = useText();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className={sheet ? "sheet" : ""} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="iconbtn" onClick={onClose} aria-label={t("go.close")}><X size={22} /></button>
      </div>
      <div className="body">{children}</div>
    </dialog>
  );
}

export function Confirm({ title, body, yes, no, danger, busy, error, onYes, onNo }) {
  return (
    <Dialog title={title} onClose={onNo}>
      <p>{body}</p>
      <ErrorText error={error} />
      <div className="pair">
        <Button kind="second" onClick={onNo}>{no}</Button>
        <Button kind={danger ? "danger" : ""} busy={busy} onClick={onYes}>{yes}</Button>
      </div>
    </Dialog>
  );
}

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function Toasts({ children }) {
  const [items, setItems] = useState([]);
  const show = useCallback((text) => {
    const id = Math.random();
    setItems((all) => [...all.slice(-1), { id, text }]);
    setTimeout(() => setItems((all) => all.filter((x) => x.id !== id)), 3800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status">{items.map((x) => <div className="toast" key={x.id}><Check size={19} aria-hidden="true" />{x.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

export function Empty({ title, children, action }) {
  return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

// Shows a placeholder, then the error with a retry, then the page.
export function Load({ state, children, height = 220 }) {
  const { t, error: say } = useText();
  if (state.data) return children(state.data);
  if (state.error) {
    return <div className="panel"><Empty title={state.error.code === "offline" ? t("state.offline") : say(state.error)}
      action={<Button kind="second" onClick={state.reload}>{t("go.retry")}</Button>} /></div>;
  }
  return <div className="stack" role="status" aria-label={t("state.loading")}><div className="skeleton" style={{ height }} /><div className="skeleton" style={{ height: height / 2 }} /></div>;
}

export function Back({ to, onClick }) {
  const { t } = useText();
  const navigate = useNavigate();
  const inside = <><ChevronLeft size={21} aria-hidden="true" />{t("go.back")}</>;
  return to ? <Link className="backlink noprint" to={to}>{inside}</Link>
    : <button type="button" className="backlink noprint" onClick={onClick || (() => navigate(-1))}>{inside}</button>;
}

export function CopyButton({ text, label }) {
  const { t } = useText();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = Object.assign(document.createElement("textarea"), { value: text });
      document.body.append(area); area.select(); document.execCommand("copy"); area.remove();
    }
    setDone(true); setTimeout(() => setDone(false), 1800);
  };
  return <Button kind="second" size="small" onClick={copy}>{done ? t("go.copied") : label || t("go.copy")}</Button>;
}

export function Brand({ to = "/" }) {
  return (
    <Link className="brand" to={to}>
      <svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#1B2559" /><path d="M14 12h22v33l-3.7-3-3.6 3-3.7-3-3.7 3-3.6-3-3.7 3z" fill="#FFDD57" /><path d="M28 19h22v33l-3.7-3-3.6 3-3.7-3-3.7 3-3.6-3-3.7 3z" fill="#fff" /><path d="M33 27h12M33 34h12" stroke="#1B2559" strokeWidth="3" strokeLinecap="round" /></svg>
      Stock Pay
    </Link>
  );
}

export function LanguageButton({ onPick }) {
  const { t, lang, setLang } = useText();
  const next = lang === "en" ? "hi" : "en";
  return <button type="button" className="langbtn" lang={next} aria-label={t("lang.label")} onClick={() => { setLang(next); onPick?.(next); }}>{t("lang.switch")}</button>;
}
