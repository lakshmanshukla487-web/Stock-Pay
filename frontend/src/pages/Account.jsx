import { useState } from "react";
import { LogOut } from "lucide-react";
import { api, useAction, useApi } from "../api.js";
import { toPaise, useText } from "../i18n.jsx";
import { Button, CHECK_TONE, Confirm, ErrorText, Input, Load, Note, PasswordInput, Tag, useToast } from "../ui.jsx";
import { useUser } from "../App.jsx";

function Details({ user, onSaved }) {
  const { t } = useText();
  const toast = useToast();
  const shop = user.role === "shop";
  const b = user[user.role];
  const [f, setF] = useState({ name: b.name, vpa: b.vpa, address: b.address, city: b.city, pincode: b.pincode, household_income: String((b.household_income ?? 0) / 100), other_emis: String((b.other_emis ?? 0) / 100) });
  const save = useAction(async () => {
    const body = { ...f, household_income: toPaise(f.household_income), other_emis: toPaise(f.other_emis) };
    const out = await api("profile", { method: "PUT", body });
    toast(t("go.saved"));
    onSaved(out.user);
  });
  const p = (key) => ({ value: f[key], onChange: (v) => setF((s) => ({ ...s, [key]: v })), error: save.error?.fields?.[key] });
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <h2>{t("acc.details")}</h2>
      <Input label={t(shop ? "join.shop_name" : "join.business_name")} maxLength={100} {...p("name")} />
      <Input label={t(shop ? "join.vpa_shop" : "join.vpa_dist")} autoCapitalize="none" spellCheck={false} {...p("vpa")} />
      <Input label={t("join.address")} maxLength={200} {...p("address")} />
      <div className="pair"><Input label={t("join.city")} maxLength={60} {...p("city")} /><Input label={t("join.pincode")} inputMode="numeric" maxLength={6} {...p("pincode")} /></div>
      {shop && <div className="pair"><Input label={t("join.income")} money {...p("household_income")} /><Input label={t("join.emis")} money {...p("other_emis")} /></div>}
      <p className="small muted">{t("acc.recheck")}</p>
      {!Object.keys(save.error?.fields || {}).length && <ErrorText error={save.error} />}
      <div><Button type="submit" busy={save.busy}>{t("go.save")}</Button></div>
    </form>
  );
}

export function ChangePassword() {
  const { t } = useText();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const save = useAction(async () => {
    await api("password", { body: { current, new: next } });
    setCurrent(""); setNext("");
    toast(t("acc.password_done"));
  });
  return (
    <form className="panel stack" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <h2>{t("acc.password")}</h2>
      <PasswordInput label={t("acc.current")} autoComplete="current-password" value={current} onChange={setCurrent} />
      <PasswordInput label={t("acc.new")} hint={t("join.password_hint")} autoComplete="new-password" value={next} onChange={setNext} />
      <ErrorText error={save.error} />
      <div><Button type="submit" kind="second" busy={save.busy} disabled={!current || !next}>{t("acc.password")}</Button></div>
    </form>
  );
}

function Consent({ shop, onChange }) {
  const { t, date } = useText();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const give = useAction(async () => { await api("shop/consent", { method: "POST" }); toast(t("acc.given")); onChange(); });
  const drop = useAction(async () => { await api("shop/consent", { method: "DELETE" }); setAsking(false); toast(t("acc.withdrawn")); onChange(); });
  return (
    <div className="panel stack">
      <h2>{t("acc.consent")}</h2>
      <p>{shop.consent_at ? t("acc.consent_on", { date: date(shop.consent_at, { day: "numeric", month: "long", year: "numeric" }) }) : t("acc.consent_off")}</p>
      <p className="small muted">{t("join.consent")}</p>
      <ErrorText error={give.error} />
      <div>{shop.consent_at ? <Button kind="second" onClick={() => setAsking(true)}>{t("acc.withdraw")}</Button> : <Button busy={give.busy} onClick={() => give.run()}>{t("acc.give")}</Button>}</div>
      {asking && <Confirm title={t("acc.consent")} body={t("acc.withdraw_ask")} yes={t("acc.withdraw")} no={t("loan.keep")} danger busy={drop.busy} error={drop.error} onYes={() => drop.run()} onNo={() => { setAsking(false); drop.setError(null); }} />}
    </div>
  );
}

export default function Account() {
  const { t } = useText();
  const { signOut, setUser } = useUser();
  const state = useApi("me", { every: 0 });
  return (
    <div className="page">
      <h1>{t("acc.title")}</h1>
      <Load state={state}>
        {({ user }) => {
          if (!user) return null;
          const b = user[user.role];
          return (
            <div className="cols">
              <div className="stack loose">
                <div className="slip stack"><div className="row between"><h2>{b.name}</h2><Tag tone={CHECK_TONE[b.status]}>{t("acc.status." + b.status)}</Tag></div><p>{user.person}, {user.phone}{b.gstin && <><br />GSTIN {b.gstin}</>}</p></div>
                {b.status === "rejected" && b.status_note && <Note tone="bad">{b.status_note}</Note>}
                <Details user={user} onSaved={(u) => { state.setData({ user: u }); setUser(u); }} />
              </div>
              <div className="stack loose">
                {user.role === "shop" && <Consent shop={b} onChange={state.reload} />}
                <ChangePassword />
                <Button kind="second" onClick={signOut}><LogOut size={20} aria-hidden="true" />{t("nav.signout")}</Button>
              </div>
            </div>
          );
        }}
      </Load>
    </div>
  );
}
