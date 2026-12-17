import { useEffect, useState } from "react";
import { api, useAction, useApi } from "../../api.js";
import { toPaise } from "../../i18n.jsx";
import { Button, ErrorText, Input, Load, Note, useToast } from "../../ui.jsx";
import { LendingSwitch } from "./Overview.jsx";

const DETAILS = [["lender_name", "Lender's legal name"], ["registration_no", "RBI registration number", "Leave empty if this is not a registered NBFC or bank"], ["lender_vpa", "UPI ID that receives repayments"], ["grievance_name", "Complaints officer"], ["grievance_phone", "Complaints phone"], ["grievance_email", "Complaints email"]];
const RULES = [
  ["rate_bps", "Interest a year, %", 100], ["share_bps", "Share of daily sales, %", 100], ["distributor_fee_bps", "Distributor fee, %", 100], ["tenor_days", "Days to repay", 1], ["cooling_off_days", "Days to change their mind", 1],
  ["min_loan", "Smallest loan, ₹", 100], ["max_loan", "Largest loan, ₹", 100], ["min_history_days", "Days of sales needed", 1], ["min_selling_days", "Selling days needed a month", 1], ["max_sales_age_days", "Sales may be this many days old", 1],
];

function Form({ policy, onSaved }) {
  const toast = useToast();
  const read = () => Object.fromEntries([...DETAILS.map(([k]) => [k, policy[k]]), ...RULES.map(([k, , by]) => [k, String(policy[k] / by)])]);
  const [f, setF] = useState(read);
  useEffect(() => setF(read()), [policy.updated_at]);   // eslint-disable-line
  const save = useAction(async () => {
    const body = { ...f };
    for (const [k, , by] of RULES) body[k] = by === 100 ? toPaise(f[k]) : /^\d+$/.test(f[k].trim()) ? Number(f[k]) : null;
    await api("desk/policy", { method: "PUT", body });
    toast("Lending rules saved");
    onSaved();
  });
  const p = (k) => ({ value: f[k], onChange: (v) => setF((s) => ({ ...s, [k]: v })), error: save.error?.fields?.[k] });
  return (
    <form className="stack loose" onSubmit={(e) => { e.preventDefault(); save.run(); }} noValidate>
      <div className="cols">
        <section className="panel stack"><h2>Lender details</h2><p className="muted">Shops see these in the key facts before every loan.</p>{DETAILS.map(([k, label, hint]) => <Input key={k} label={label} hint={hint} {...p(k)} />)}</section>
        <section className="panel stack"><h2>Rules for new loans</h2><p className="muted">Loans already given keep the terms they were given on.</p><div className="pair">{RULES.map(([k, label]) => <Input key={k} label={label} inputMode="decimal" {...p(k)} />)}</div></section>
      </div>
      {save.error && <ErrorText error={Object.keys(save.error.fields).length ? { code: "fix", message: "Some values need fixing. Check the fields marked in red." } : save.error} />}
      <div><Button type="submit" size="big" busy={save.busy}>Save rules</Button></div>
    </form>
  );
}

export default function Policy({ onChange }) {
  const state = useApi("desk/policy", { every: 0 });
  const refresh = () => { state.reload(); onChange(); };
  return (
    <div className="page">
      <Load state={state} height={420}>{(policy) => <>
        <div className="row between"><h1>Lending rules</h1><LendingSwitch policy={policy} onChange={refresh} /></div>
        {!policy.registration_no && <Note tone="warn">Lending to the public as a business in India needs an RBI-registered lender. Without one, use this only among your own team.</Note>}
        <Form policy={policy} onSaved={refresh} />
      </>}</Load>
    </div>
  );
}
