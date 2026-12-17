import { Component, createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Bell, FileText, Home, IndianRupee, QrCode, Store, UserRound } from "lucide-react";
import { api, ApiError, useApi } from "./api.js";
import { LanguageProvider, useText } from "./i18n.jsx";
import { Brand, Button, Empty, LanguageButton, Toasts } from "./ui.jsx";

const Landing = lazy(() => import("./pages/Landing.jsx"));
const Auth = lazy(() => import("./pages/Auth.jsx"));
const Account = lazy(() => import("./pages/Account.jsx"));
const Updates = lazy(() => import("./pages/Updates.jsx"));
const ShopHome = lazy(() => import("./pages/shop/Home.jsx"));
const Sales = lazy(() => import("./pages/shop/Sales.jsx"));
const Pay = lazy(() => import("./pages/shop/Pay.jsx"));
const Loans = lazy(() => import("./pages/shop/Loans.jsx"));
const Loan = lazy(() => import("./pages/shop/Loan.jsx"));
const Orders = lazy(() => import("./pages/distributor/Orders.jsx"));
const Order = lazy(() => import("./pages/distributor/Order.jsx"));
const MyQr = lazy(() => import("./pages/distributor/MyQr.jsx"));
const Desk = lazy(() => import("./pages/desk/Desk.jsx"));

const UserCtx = createContext(null);
export const useUser = () => useContext(UserCtx);

function Waiting() {
  const { t } = useText();
  return <div className="page" role="status" aria-label={t("state.loading")}><div className="skeleton" style={{ height: 240 }} /></div>;
}

function Missing() {
  const { t } = useText();
  return <div className="page narrow"><div className="panel"><Empty title={t("state.missing_title")} action={<Link className="btn" to="/">{t("state.home")}</Link>}>{t("state.missing_body")}</Empty></div></div>;
}

const MENUS = {
  shop: [["/", "nav.home", Home], ["/sales", "nav.sales", IndianRupee], ["/loans", "nav.loans", FileText], ["/account", "nav.account", Store]],
  distributor: [["/", "nav.orders", FileText], ["/qr", "nav.qr", QrCode], ["/account", "nav.account", UserRound]],
};

export function UpdatesButton() {
  const { t } = useText();
  const { data } = useApi("notifications", { every: 20000 });
  const { pathname } = useLocation();
  const n = pathname === "/updates" ? 0 : data?.unread || 0;
  return <Link className="iconbtn" to="/updates" aria-label={`${t("nav.updates")}${n ? ` (${n})` : ""}`}><Bell size={23} />{n > 0 && <span className="dot">{n > 9 ? "9+" : n}</span>}</Link>;
}

function Frame() {
  const { t } = useText();
  const { user, remember } = useUser();
  return (
    <div className={`app role-${user.role}`}>
      <header className="topbar"><div className="in">
        <Brand />
        <nav className="tabs" aria-label="Stock Pay">
          {MENUS[user.role].map(([to, key, Icon]) => <NavLink key={to} to={to} end={to === "/"}><Icon size={24} aria-hidden="true" />{t(key)}</NavLink>)}
        </nav>
        <span className="grow" />
        <LanguageButton onPick={remember} />
        <UpdatesButton />
      </div></header>
      <main><Suspense fallback={<Waiting />}><Outlet /></Suspense></main>
    </div>
  );
}

// If a page breaks, or an old tab asks for files from before an update, offer a fresh start.
class Safety extends Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() { return this.state.broken ? <Broken /> : this.props.children; }
}
function Broken() {
  const { t } = useText();
  return <div className="page narrow"><div className="panel"><Empty title={t("state.broken")} action={<Button onClick={() => window.location.reload()}>{t("state.reload")}</Button>}>{t("state.broken_body")}</Empty></div></div>;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function Site() {
  const { t, setLang } = useText();
  const [user, setUser] = useState(undefined);
  const [down, setDown] = useState(false);

  const load = useCallback(async () => {
    setDown(false);
    try { setUser((await api("me")).user); } catch { setDown(true); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener("stockpay:signed-out", out);
    return () => window.removeEventListener("stockpay:signed-out", out);
  }, []);

  const value = useMemo(() => ({
    user, setUser,
    signIn: (u) => { setUser(u); setLang(u.language); },
    signOut: async () => { try { await api("logout", { method: "POST" }); } catch (e) { if (!(e instanceof ApiError)) throw e; } setUser(null); },
    remember: (language) => { if (user) api("me", { method: "PATCH", body: { language } }).catch(() => {}); },
  }), [user, setLang]);

  if (down) return <div className="page narrow"><div className="panel"><Empty title={t("state.offline")} action={<Button onClick={load}>{t("go.retry")}</Button>} /></div></div>;
  if (user === undefined) return <Waiting />;
  return (
    <UserCtx.Provider value={value}>
      <ScrollTop />
      <Suspense fallback={<Waiting />}>
        <Routes>
          {!user && <>
            <Route path="/" element={<Landing />} />
            <Route path="/signin" element={<Auth mode="signin" />} />
            <Route path="/join" element={<Auth mode="shop" key="shop" />} />
            <Route path="/join/distributor" element={<Auth mode="distributor" key="distributor" />} />
            <Route path="*" element={<Navigate to="/signin" replace />} />
          </>}
          {user?.role === "shop" && <Route element={<Frame />}>
            <Route path="/" element={<ShopHome />} /><Route path="/sales" element={<Sales />} /><Route path="/pay" element={<Pay />} />
            <Route path="/loans" element={<Loans />} /><Route path="/loans/:id" element={<Loan />} />
            <Route path="/account" element={<Account />} /><Route path="/updates" element={<Updates />} />
            <Route path="/signin" element={<Navigate to="/" replace />} /><Route path="/join/*" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Missing />} />
          </Route>}
          {user?.role === "distributor" && <Route element={<Frame />}>
            <Route path="/" element={<Orders />} /><Route path="/orders/:id" element={<Order />} /><Route path="/qr" element={<MyQr />} />
            <Route path="/account" element={<Account />} /><Route path="/updates" element={<Updates />} />
            <Route path="/signin" element={<Navigate to="/" replace />} /><Route path="/join/*" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Missing />} />
          </Route>}
          {user?.role === "lender" && <Route path="*" element={<Desk />} />}
        </Routes>
      </Suspense>
    </UserCtx.Provider>
  );
}

export default function App() {
  return <LanguageProvider><Toasts><BrowserRouter><Safety><Site /></Safety></BrowserRouter></Toasts></LanguageProvider>;
}
