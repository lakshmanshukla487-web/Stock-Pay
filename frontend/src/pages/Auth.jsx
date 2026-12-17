import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useAction } from "../api.js";
import { useText, toPaise } from "../i18n.jsx";
import { Back, Brand, Button, ErrorText, Input, LanguageButton, PasswordInput } from "../ui.jsx";
import { useUser } from "../App.jsx";

export const CATEGORIES = ["kirana", "dairy", "medical", "stationery", "mobile", "clothing", "food", "hardware", "other"];

function SignIn() {
  const { t } = useText();
  const { signIn } = useUser();
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const go = useAction(async () => {
    const { user } = await api("login", { body: { phone, password } });
    navigate("/", { replace: true });
    signIn(user);
  });
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); go.run(); }}>
      <h1>{t("in.title")}</h1>
      <Input label={t("in.phone")} type="tel" autoComplete="username" inputMode="numeric" required value={phone} onChange={setPhone} />
      <PasswordInput label={t("in.password")} autoComplete="current-password" required value={password} onChange={setPassword} />
      <ErrorText error={go.error} />
      <Button type="submit" size="big" busy={go.busy}>{t("in.go")}</Button>
      <p className="small muted">{t("in.forgot")}</p>
      <p>{t("in.new")} <Link to="/join">{t("nav.join")}</Link></p>
    </form>
  );
}

const STEPS = {
  shop: [["person", "phone", "password"], ["name", "category", "vpa", "address", "city", "pincode"], ["household_income", "other_emis", "consent"]],
  distributor: [["person", "phone", "password"], ["name", "supplies", "gstin", "vpa", "address", "city", "pincode"]],
};
const TITLES = { shop: ["join.you", "join.shop", "join.money"], distributor: ["join.you", "join.business"] };

function Join({ role }) {
  const { t, lang } = useText();
  const { signIn } = useUser();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [missing, setMissing] = useState({});
  const [f, setF] = useState({ person: "", phone: "", password: "", name: "", category: "kirana", supplies: "", gstin: "", vpa: "", address: "", city: "", pincode: "", household_income: "", other_emis: "0", consent: false });
  const steps = STEPS[role], last = step === steps.length - 1;
  const set = (key) => (value) => { setF((s) => ({ ...s, [key]: value })); setMissing((m) => ({ ...m, [key]: null })); };

  const go = useAction(async () => {
    const body = { ...f, language: lang };
    if (role === "shop") { body.household_income = toPaise(f.household_income); body.other_emis = toPaise(f.other_emis); }
    try {
      const { user } = await api(`register/${role}`, { body });
      navigate("/", { replace: true });
      signIn(user);
    } catch (e) {
      const first = steps.findIndex((keys) => keys.some((k) => e.fields?.[k]));
      if (first >= 0) { setStep(first); setMissing(e.fields); return; }
      throw e;
    }
  });

  const next = (e) => {
    e.preventDefault();
    const gaps = {};
    for (const key of steps[step]) {
      const v = f[key];
      if (key === "consent" ? !v : !String(v).trim()) gaps[key] = key === "consent" ? { code: "consent", message: "Tick this so we can work out a limit." } : { code: "required", message: "Fill this in." };
      else if (["household_income", "other_emis"].includes(key) && toPaise(v) == null) gaps[key] = { code: "invalid", message: "Enter an amount in rupees." };
    }
    if (has(steps[step], "phone") && !gaps.phone && !/^(\+?91|0)?[6-9]\d{9}$/.test(f.phone.replace(/[\s-]/g, ""))) gaps.phone = { code: "phone", message: "Enter a 10-digit Indian mobile number." };
    if (has(steps[step], "password") && !gaps.password && (f.password.length < 8 || /^\d+$/.test(f.password))) gaps.password = { code: "password", message: "Use at least 8 characters, not only numbers." };
    setMissing(gaps);
    if (Object.keys(gaps).length) return;
    if (last) go.run(); else { setStep(step + 1); window.scrollTo(0, 0); }
  };
  const p = (key) => ({ value: f[key], onChange: set(key), error: missing[key] });

  return (
    <form className="panel stack" onSubmit={next} noValidate>
      {step > 0 && <Back onClick={() => setStep(step - 1)} />}
      <div className="stack tight"><h1>{t(role === "shop" ? "join.shop_title" : "join.dist_title")}</h1>
        <p className="muted">{t("join.step", { n: step + 1, all: steps.length })}: {t(TITLES[role][step])}</p></div>
      {step === 0 && <>
        <Input label={t("join.person")} autoComplete="name" maxLength={80} {...p("person")} />
        <Input label={t("in.phone")} type="tel" inputMode="numeric" autoComplete="tel-national" {...p("phone")} />
        <PasswordInput label={t("in.password")} hint={t("join.password_hint")} autoComplete="new-password" {...p("password")} />
      </>}
      {step === 1 && <>
        <Input label={t(role === "shop" ? "join.shop_name" : "join.business_name")} autoComplete="organization" maxLength={100} {...p("name")} />
        {role === "shop" ? <Input as="select" label={t("join.category")} {...p("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{t("cat." + c)}</option>)}</Input> : <>
          <Input label={t("join.supplies")} hint={t("join.supplies_hint")} maxLength={120} {...p("supplies")} />
          <Input label={t("join.gstin")} hint={t("join.gstin_hint")} maxLength={18} autoCapitalize="characters" spellCheck={false} {...p("gstin")} /></>}
        <Input label={t(role === "shop" ? "join.vpa_shop" : "join.vpa_dist")} hint={t(role === "shop" ? "join.vpa_shop_hint" : "join.vpa_dist_hint")} autoCapitalize="none" spellCheck={false} inputMode="email" {...p("vpa")} />
        <Input label={t("join.address")} autoComplete="street-address" maxLength={200} {...p("address")} />
        <div className="pair"><Input label={t("join.city")} autoComplete="address-level2" maxLength={60} {...p("city")} /><Input label={t("join.pincode")} inputMode="numeric" autoComplete="postal-code" maxLength={6} {...p("pincode")} /></div>
      </>}
      {step === 2 && <>
        <Input label={t("join.income")} hint={t("join.income_hint")} money {...p("household_income")} />
        <Input label={t("join.emis")} hint={t("join.emis_hint")} money {...p("other_emis")} />
        <div className="stack tight"><p className="legend">{t("join.consent_title")}</p>
          <label className="check"><input type="checkbox" checked={f.consent} onChange={(e) => set("consent")(e.target.checked)} aria-invalid={missing.consent ? true : undefined} /><span>{t("join.consent")}</span></label>
          <ErrorText error={missing.consent} /></div>
      </>}
      <ErrorText error={go.error} />
      <Button type="submit" size="big" busy={go.busy}>{t(last ? "join.finish" : "go.continue")}</Button>
      {step === 0 && <p>{t("in.have")} <Link to="/signin">{t("in.go")}</Link></p>}
    </form>
  );
}
const has = (keys, name) => keys.includes(name);

export default function Auth({ mode }) {
  return (
    <div className="authpage">
      <header className="topbar" style={{ "--copy": mode === "distributor" ? "var(--pink)" : "var(--yellow)" }}><div className="in"><Brand /><span className="grow" /><LanguageButton /></div></header>
      <main className="page narrow" style={{ maxWidth: 520 }}>{mode === "signin" ? <SignIn /> : <Join role={mode} />}</main>
    </div>
  );
}
