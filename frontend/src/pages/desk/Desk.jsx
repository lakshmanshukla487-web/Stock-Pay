import { Suspense } from "react";
import { Link, Navigate, NavLink, Route, Routes } from "react-router-dom";
import { BookOpen, FileText, History, IndianRupee, LayoutDashboard, LogOut, SlidersHorizontal, Store, Truck } from "lucide-react";
import { useApi } from "../../api.js";
import { Brand, Button, Empty, Load } from "../../ui.jsx";
import { UpdatesButton, useUser } from "../../App.jsx";
import Updates from "../Updates.jsx";
import { ChangePassword } from "../Account.jsx";
import Overview from "./Overview.jsx";
import { LoanList, LoanReview } from "./Loans.jsx";
import Repayments from "./Repayments.jsx";
import { PeopleList, Person } from "./People.jsx";
import Policy from "./Policy.jsx";
import { AuditLog, Ledger } from "./Records.jsx";

export default function Desk() {
  const { user, signOut } = useUser();
  const overview = useApi("desk/overview", { every: 12000 });
  const todo = overview.data?.todo || {};
  const links = [
    ["/desk", "Overview", LayoutDashboard], ["/desk/loans", "Loans", FileText, (todo.review || 0) + (todo.payout || 0)], ["/desk/repayments", "Repayments", IndianRupee, todo.repayments],
    ["/desk/shops", "Shops", Store, todo.shops], ["/desk/distributors", "Distributors", Truck, todo.distributors],
    ["/desk/rules", "Lending rules", SlidersHorizontal], ["/desk/ledger", "Ledger", BookOpen], ["/desk/log", "Activity log", History],
  ];
  return (
    <div className="desk" lang="en">
      <aside className="side">
        <div className="top"><Brand to="/desk" /><span className="grow" /><UpdatesButton /></div>
        <nav aria-label="Lender">{links.map(([to, label, Icon, n]) => <NavLink key={to} to={to} end={to === "/desk"}><Icon size={20} aria-hidden="true" />{label}{n > 0 && <span className="count">{n}</span>}</NavLink>)}
          <NavLink to="/account"><LogOut size={20} aria-hidden="true" />Account</NavLink></nav>
      </aside>
      <main><Suspense fallback={null}><Routes>
        <Route path="/desk" element={<Load state={overview} height={360}>{(d) => <Overview d={d} reload={overview.reload} />}</Load>} />
        <Route path="/desk/loans" element={<LoanList />} /><Route path="/desk/loans/:id" element={<LoanReview onChange={overview.reload} />} />
        <Route path="/desk/repayments" element={<Repayments onChange={overview.reload} />} />
        <Route path="/desk/shops" element={<PeopleList key="s" kind="shops" />} /><Route path="/desk/shops/:id" element={<Person key="s" kind="shops" onChange={overview.reload} />} />
        <Route path="/desk/distributors" element={<PeopleList key="d" kind="distributors" />} /><Route path="/desk/distributors/:id" element={<Person key="d" kind="distributors" onChange={overview.reload} />} />
        <Route path="/desk/rules" element={<Policy onChange={overview.reload} />} /><Route path="/desk/ledger" element={<Ledger />} /><Route path="/desk/log" element={<AuditLog />} />
        {["/", "/signin", "/join", "/join/distributor"].map((path) => <Route key={path} path={path} element={<Navigate to="/desk" replace />} />)}
        <Route path="/updates" element={<Updates />} />
        <Route path="/account" element={<div className="page narrow"><h1>{user.person}</h1><ChangePassword /><Button kind="second" onClick={signOut}>Sign out</Button></div>} />
        <Route path="*" element={<div className="page narrow"><div className="panel"><Empty title="This page doesn't exist" action={<Link className="btn" to="/desk">Go to overview</Link>} /></div></div>} />
      </Routes></Suspense></main>
    </div>
  );
}
