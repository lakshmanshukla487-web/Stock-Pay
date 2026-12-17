import { useLayoutEffect, useRef, useState } from "react";
import { useText, rupees } from "./i18n.jsx";

const compact = (paise) => {
  const r = paise / 100;
  return r >= 1e7 ? `₹${+(r / 1e7).toFixed(1)}Cr` : r >= 1e5 ? `₹${+(r / 1e5).toFixed(1)}L` : `₹${Math.round(r).toLocaleString("en-IN")}`;
};
function niceTop(max) {
  if (max <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 1.5, 2, 3, 4, 5, 8, 10].map((m) => m * p).find((v) => v >= max);
}
// Draw at the real width, so labels stay readable on a phone and don't balloon on a desktop.
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const watch = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    watch.observe(ref.current);
    setWidth(ref.current.clientWidth);
    return () => watch.disconnect();
  }, []);
  return [ref, Math.max(width, 240)];
}
const topBar = (x, y, w, h) => {
  const r = Math.min(4, w / 2, h);
  return h <= 0 ? "" : `M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y + h}z`;
};

// Past sales as bars, then the forecast as a line with the weak month under it.
export function SalesChart({ days, forecast, show = 60 }) {
  const { t, date } = useText();
  const [at, setAt] = useState(null);
  const [table, setTable] = useState(false);
  const [box, W] = useWidth();
  const past = days.slice(-show);
  const start = forecast ? new Date(forecast.start + "T12:00:00+05:30").getTime() : 0;
  const ahead = forecast ? forecast.daily.map((v, i) => ({ date: new Date(start + i * 864e5).toISOString().slice(0, 10), amount: v, weak: Math.round(v * forecast.weak_factor), ahead: true })) : [];
  const all = [...past, ...ahead];
  if (!all.length) return null;
  const H = 230, L = 52, B = 26, T = 22;
  const top = niceTop(Math.max(...all.map((d) => d.amount)));
  const step = (W - L) / all.length;
  const x = (i) => L + step * i;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const mid = (i) => x(i) + step / 2;
  const line = (key) => ahead.map((d, i) => `${i ? "L" : "M"}${mid(past.length + i).toFixed(1)} ${y(d[key]).toFixed(1)}`).join("");
  const hit = at == null ? null : all[at];
  const pick = (e) => {
    const area = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((((e.clientX - area.left) / area.width) * W - L) / step);
    setAt(i >= 0 && i < all.length ? i : null);
  };
  const keys = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (move) { e.preventDefault(); setAt((i) => Math.min(all.length - 1, Math.max(0, (i ?? past.length) + move))); }
  };
  const typed = past.some((d) => d.source === "manual");
  return (
    <div className="stack tight" ref={box}>
        <div className="legend-row">
          <span><i className="key" style={{ background: "var(--action)" }} />{t("sales.uploaded")}</span>
          {typed && <span><i className="key" style={{ background: "#9aa6e4" }} />{t("sales.typed")}</span>}
          {forecast && <span><i className="key line" style={{ color: "var(--ink)" }} />{t("sales.next")}</span>}
          {forecast && <span><i className="key" style={{ background: "rgb(27 37 89 / .13)" }} />{t("sales.weak_line")}</span>}
        </div>
      {table ? (
        <div className="tablewrap" style={{ maxHeight: 320, overflowY: "auto" }} tabIndex={0}>
          <table><thead><tr><th>{t("sales.day_date")}</th><th className="r">{t("loan.day_sales")}</th>{forecast && <th className="r">{t("sales.weak_line")}</th>}</tr></thead>
            <tbody>{[...all].reverse().map((d) => <tr key={d.date}><td>{date(d.date)}{d.ahead ? ` (${t("sales.next")})` : ""}</td><td className="r">{rupees(Math.round(d.amount / 100) * 100)}</td>{forecast && <td className="r">{d.ahead ? rupees(Math.round(d.weak / 100) * 100) : ""}</td>}</tr>)}</tbody></table>
        </div>
      ) : (
        <div className="chart" tabIndex={0} role="img" onKeyDown={keys} onBlur={() => setAt(null)}
          aria-label={`${t("sales.last", { n: past.length })}${forecast ? `, ${t("sales.next")}: ${rupees(Math.round(forecast.expected_total / 100) * 100)}` : ""}`}>
          <svg viewBox={`0 0 ${W} ${H}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} style={{ touchAction: "pan-y" }}>
            {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={y(top * f)} y2={y(top * f)} stroke={f ? "var(--line)" : "var(--line-strong)"} /><text x={L - 8} y={y(top * f) + 4} textAnchor="end">{compact(top * f)}</text></g>)}
            {past.map((d, i) => <path key={d.date} d={topBar(x(i) + 1, y(d.amount), Math.min(step - 2, 24), y(0) - y(d.amount))} fill={d.source === "manual" ? "#9aa6e4" : "var(--action)"} opacity={at == null || at === i ? 1 : 0.55} />)}
            {forecast && <>
              <path d={`${line("weak")}L${mid(all.length - 1)} ${y(0)}L${mid(past.length)} ${y(0)}z`} fill="var(--ink)" opacity="0.13" />
              <path d={line("amount")} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <text x={mid(past.length)} y={T - 8}>{t("sales.next")}</text>
            </>}
            {past.length > 0 && <text x={x(0)} y={H - 7}>{date(past[0].date)}</text>}
            {forecast && <text x={mid(past.length)} y={H - 7} textAnchor="middle">{date(ahead[0].date)}</text>}
            <text x={W} y={H - 7} textAnchor="end">{date(all.at(-1).date)}</text>
            {hit && <line x1={mid(at)} x2={mid(at)} y1={T} y2={y(0)} stroke="var(--ink)" opacity="0.4" />}
            {hit?.ahead && <circle cx={mid(at)} cy={y(hit.amount)} r="5" fill="var(--ink)" stroke="#fff" strokeWidth="2" />}
          </svg>
          {hit && <div className="tip" style={{ left: `clamp(84px, ${(mid(at) / W) * 100}%, calc(100% - 84px))` }}><b>{rupees(Math.round(hit.amount / 100) * 100)}</b><br />{date(hit.date)}{hit.ahead && <><br />{t("sales.weak_line")}: {rupees(Math.round(hit.weak / 100) * 100)}</>}</div>}
        </div>
      )}
      <button type="button" className="textbtn" onClick={() => setTable(!table)}>{t(table ? "sales.chart" : "sales.table")}</button>
    </div>
  );
}

// Money out and back over 30 days, one pair of bars per day.
export function FlowChart({ rows }) {
  const { date } = useText();
  const [at, setAt] = useState(null);
  const [table, setTable] = useState(false);
  const [box, W] = useWidth();
  const H = 220, L = 52, B = 26, T = 10;
  const top = niceTop(Math.max(...rows.map((r) => Math.max(r.lent, r.repaid)), 100));
  const step = (W - L) / rows.length;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const w = Math.min((step - 5) / 2, 12);
  const hit = at == null ? null : rows[at];
  return (
    <div className="stack tight" ref={box}>
      <div className="legend-row"><span><i className="key" style={{ background: "#2b3fbf" }} />Lent</span><span><i className="key" style={{ background: "#d9527f" }} />Repaid</span></div>
      {table ? <div className="tablewrap" style={{ maxHeight: 280, overflowY: "auto" }} tabIndex={0}><table><thead><tr><th>Date</th><th className="r">Lent</th><th className="r">Repaid</th></tr></thead><tbody>{[...rows].reverse().map((r) => <tr key={r.date}><td>{date(r.date)}</td><td className="r">{rupees(r.lent)}</td><td className="r">{rupees(r.repaid)}</td></tr>)}</tbody></table></div> : (
        <div className="chart">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money lent and repaid in the last 30 days" onPointerLeave={() => setAt(null)}>
            {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={y(top * f)} y2={y(top * f)} stroke={f ? "var(--line)" : "var(--line-strong)"} /><text x={L - 8} y={y(top * f) + 4} textAnchor="end">{compact(top * f)}</text></g>)}
            {rows.map((r, i) => {
              const x = L + step * i + (step - 2 * w - 2) / 2;
              return <g key={r.date} opacity={at == null || at === i ? 1 : 0.5}>
                <path d={topBar(x, y(r.lent), w, y(0) - y(r.lent))} fill="#2b3fbf" /><path d={topBar(x + w + 2, y(r.repaid), w, y(0) - y(r.repaid))} fill="#d9527f" />
                <rect x={L + step * i} y={T} width={step} height={H - T - B} fill="transparent" onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} />
              </g>;
            })}
            <text x={L} y={H - 7}>{date(rows[0].date)}</text><text x={W} y={H - 7} textAnchor="end">{date(rows.at(-1).date)}</text>
          </svg>
          {hit && <div className="tip" style={{ left: `clamp(84px, ${((L + step * (at + 0.5)) / W) * 100}%, calc(100% - 84px))` }}>{date(hit.date)}<br /><b>{rupees(hit.lent)}</b> lent<br /><b>{rupees(hit.repaid)}</b> repaid</div>}
        </div>
      )}
      <button type="button" className="textbtn" onClick={() => setTable(!table)}>{table ? "Show as chart" : "Show as table"}</button>
    </div>
  );
}
