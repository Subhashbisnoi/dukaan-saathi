import { useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/rest";
import type { EvalReport } from "../api/types";
import { inr } from "../lib/format";

const ORDER = ["forecast", "gap", "guard", "latency", "asr", "risk", "backtest"];
const TITLES: Record<string, string> = {
  forecast: "Forecast · MAPE vs baseline",
  gap: "Gap classifier · accuracy",
  guard: "Guardrails · pass rate",
  latency: "Latency",
  asr: "ASR · WER and amount accuracy",
  risk: "Risk backtest",
  backtest: "Risk backtest",
};
const SERIES_COLORS = ["#002970", "#00BAF2", "#EB5757", "#27AE60", "#0085FE", "#FFA27B"];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const label = (k: string) => k.replace(/_/g, " ");

function fmt(key: string, v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "✓ yes" : "✗ no";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return String(v);
    if (/_paise$/.test(key)) return inr(v);
    if (/(_ms|^ms|p50|p90|p95|p99)$/i.test(key)) return `${Math.round(v)} ms`;
    if (/(mape|acc|accuracy|rate|pct|precision|recall|f1|wer|share|frac|ratio|coverage)/i.test(key) && Math.abs(v) <= 1)
      return `${(v * 100).toFixed(1)}%`;
    return Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toFixed(3);
  }
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function SeriesChart({ rows }: { rows: Record<string, unknown>[] }) {
  const keys = Object.keys(rows[0] ?? {});
  const xKey = keys.find((k) => typeof rows[0][k] === "string") ?? null;
  const numKeys = keys.filter((k) => k !== xKey && rows.every((r) => typeof r[k] === "number" || r[k] == null)).slice(0, 6);
  if (!numKeys.length) return null;
  const data = rows.map((r, i) => ({ ...r, __x: xKey ? r[xKey] : i }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#EEF1F5" vertical={false} />
        <XAxis dataKey="__x" tick={{ fontSize: 10, fill: "#707070" }} minTickGap={20} />
        <YAxis tick={{ fontSize: 10, fill: "#707070" }} width={56} />
        <Tooltip contentStyle={{ borderRadius: 10, border: "none", boxShadow: "0 5px 20px rgba(0,41,112,.15)", fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {numKeys.map((k, i) => (
          <Line key={k} dataKey={k} name={label(k)} stroke={SERIES_COLORS[i % SERIES_COLORS.length]} strokeWidth={2} dot={rows.length < 30} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function Table({ rows }: { rows: Record<string, unknown>[] }) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 10);
  return (
    <div style={{ overflowX: "auto", maxHeight: 280, overflowY: "auto" }}>
      <table>
        <thead>
          <tr>{cols.map((c) => <th key={c}>{label(c)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c}>{fmt(c, r[c])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Value({ name, value, depth }: { name: string; value: unknown; depth: number }) {
  if (Array.isArray(value)) {
    if (!value.length) return <div className="cap">{label(name)}: (empty)</div>;
    if (value.every((v) => typeof v === "number")) {
      return (
        <div className="sub-section">
          <h4>{label(name)}</h4>
          <SeriesChart rows={(value as number[]).map((v) => ({ [name]: v }))} />
        </div>
      );
    }
    if (value.every(isObj)) {
      const rows = value as Record<string, unknown>[];
      return (
        <div className="sub-section">
          <h4>{label(name)}</h4>
          {rows.length > 2 && <SeriesChart rows={rows} />}
          <Table rows={rows} />
        </div>
      );
    }
    return <div className="cap">{label(name)}: {value.map((v) => fmt(name, v)).join(", ")}</div>;
  }
  if (isObj(value)) return <Block obj={value} depth={depth + 1} title={label(name)} />;
  return (
    <div className="stat">
      <div className="cap">{label(name)}</div>
      <div className="v" style={{ fontSize: 18 }}>{fmt(name, value)}</div>
    </div>
  );
}

function Block({ obj, depth, title }: { obj: Record<string, unknown>; depth: number; title?: string }) {
  if (depth > 4) return <pre className="json">{JSON.stringify(obj, null, 2)}</pre>;
  const entries = Object.entries(obj);
  const scalars = entries.filter(([, v]) => !Array.isArray(v) && !isObj(v));
  const rest = entries.filter(([, v]) => Array.isArray(v) || isObj(v));
  return (
    <div className={depth > 0 ? "sub-section" : ""}>
      {title && depth > 0 && <h4>{title}</h4>}
      {scalars.length > 0 && (
        <div className="evals-grid">
          {scalars.map(([k, v]) => <Value key={k} name={k} value={v} depth={depth} />)}
        </div>
      )}
      {rest.map(([k, v]) => <Value key={k} name={k} value={v} depth={depth} />)}
    </div>
  );
}

/** S10: evals and backtest. Renders whatever sections the backend returns. */
export function S10Evals() {
  const [report, setReport] = useState<EvalReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setErr(null);
    api
      .evals()
      .then((r) => setReport(isObj(r) ? r : { value: r }))
      .catch((e: Error) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const keys = report ? Object.keys(report) : [];
  const sections = [...ORDER.filter((k) => keys.includes(k)), ...keys.filter((k) => !ORDER.includes(k))];

  return (
    <div className="evals">
      <div className="row">
        <div>
          <h1 className="screen-h" style={{ fontSize: 26 }}>Evals and backtest</h1>
          <div className="en">Latest offline evaluation report · GET /v1/evals/latest</div>
        </div>
        <span className="spacer" />
        <button className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>↻ Refresh</button>
      </div>
      {loading && <div className="skeleton" style={{ height: 200 }} />}
      {err && <div className="card err-msg">Evals load nahi hue: {err}</div>}
      {!loading && report && sections.length === 0 && <div className="card empty">Report khaali hai · empty report</div>}
      {!loading &&
        report &&
        sections.map((k, i) => {
          const v = report[k];
          return (
            <section key={k} className="card card-lg move-up" style={{ animationDelay: `${i * 70}ms` }}>
              <h2 className="card-title" style={{ marginBottom: 10 }}>{TITLES[k] ?? label(k)}</h2>
              {isObj(v) ? <Block obj={v} depth={0} /> : <div className="evals-grid"><Value name={k} value={v} depth={0} /></div>}
            </section>
          );
        })}
    </div>
  );
}
