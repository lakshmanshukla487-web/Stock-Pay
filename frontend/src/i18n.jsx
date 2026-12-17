import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { ERRORS_HI, STRINGS } from "./strings.js";

const Ctx = createContext(null);
const KEY = "stockpay.language";

function stored() {
  try { return localStorage.getItem(KEY) === "hi" ? "hi" : "en"; } catch { return "en"; }
}

export function rupees(paise, { exact = false } = {}) {
  const value = (paise || 0) / 100;
  const whole = Number.isInteger(value);
  return "₹" + value.toLocaleString("en-IN", exact || !whole
    ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
}

// "8,000.50" -> 800050 paise, or null when it isn't an amount
export function toPaise(text) {
  const clean = String(text ?? "").replace(/[₹,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const [r, p = ""] = clean.split(".");
  return Number(r) * 100 + Number(p.padEnd(2, "0"));
}

export function localISO(offset = 0) {
  const d = new Date(Date.now() + offset * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(stored);
  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem(KEY, lang); } catch { /* private window: the choice lasts until the tab closes */ }
  }, [lang]);

  const value = useMemo(() => {
    const index = lang === "hi" ? 1 : 0;
    const locale = lang === "hi" ? "hi-IN-u-nu-latn" : "en-IN";
    const t = (key, params) => {
      const entry = STRINGS[key];
      if (!entry) return key;
      return entry[index].replace(/\{(\w+)\}/g, (_, k) => (params && params[k] != null ? params[k] : ""));
    };
    // Amounts inside server params arrive as paise.
    const withMoney = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) =>
      [k, ["amount", "left", "min", "limit"].includes(k) && typeof v === "number" ? rupees(v) : v]));
    const date = (value, opts = { day: "numeric", month: "short" }) => {
      if (!value) return "";
      const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + "T12:00:00+05:30") : new Date(value);
      return d.toLocaleDateString(locale, { timeZone: "Asia/Kolkata", ...opts });
    };
    const moment = (value) => value ? new Date(value).toLocaleString(locale,
      { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
    const days = (n) => t(n === 1 ? "days.one" : "days.many", { n });
    const error = (e) => (!e ? "" : lang === "hi" && ERRORS_HI[e.code] ? ERRORS_HI[e.code] : e.message);
    return { lang, setLang, t, tp: (key, params) => t(key, withMoney(params)), date, moment, days, error };
  }, [lang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useText = () => useContext(Ctx);
