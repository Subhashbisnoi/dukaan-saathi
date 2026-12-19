import { ForecastChart } from "../components/ForecastChart";
import { useStore } from "../store/useStore";
import { pctFrac } from "../lib/format";

/** J4 / F4: structural decline → no offer, risk flag to lender. */
export function RiskGuard() {
  const dashboard = useStore((s) => s.dashboard);
  const gapView = useStore((s) => s.gapView);
  const set = useStore((s) => s.set);
  const gap = gapView?.gap ?? dashboard?.gap ?? null;
  const forecast = gapView?.forecast ?? dashboard?.forecast ?? null;
  const slope = gap?.features?.slope_pct_per_week;
  const reasons = gap?.suitability?.reasons ?? [];

  return (
    <div className="screen">
      <div className="card card-lg risk-card move-up">
        <span className="tag" style={{ background: "#fdecec", color: "#b42e2e" }}>Risk guard</span>
        <h2 className="screen-h" style={{ marginTop: 8 }}>Abhi koi offer nahi</h2>
        <div className="en">No offer: business trend declining; risk flag sent to lender</div>
        <p className="hi" style={{ fontSize: 14, lineHeight: "21px", margin: "12px 0 0" }}>
          Abhi aapke liye naya loan sahi nahi lagta: bikri kuch hafton se ghat rahi hai. Kya main bikri badhane ke sujhav doon?
        </p>
        <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
          <span className="chip chip-bad">Class: {gap?.final_class ?? "STRUCTURAL"}</span>
          {slope != null && <span className="chip chip-bad">Trend {slope > 0 ? "+" : ""}{slope.toFixed(1)}%/week</span>}
          {gap?.features && <span className="chip chip-grey">Rebound: {gap.features.rebound ? "haan" : "nahi"}</span>}
          {gap?.jev_class && <span className="chip chip-grey">Jev: {gap.jev_class}</span>}
          {gap?.jev_probs?.STRUCTURAL != null && <span className="chip chip-grey">p={pctFrac(gap.jev_probs.STRUCTURAL, 0)}</span>}
        </div>
        {gap?.risk_flag && (
          <div className="rule" style={{ marginTop: 12, background: "#fff1ea", color: "#7a3a1d" }}>
            <b>Lender early-warning flag:</b> {gap.risk_flag}
          </div>
        )}
        {reasons.length > 0 && (
          <ul className="cap" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
            {reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="card move-up" style={{ padding: 8, animationDelay: "60ms" }}>
        <ForecastChart forecast={forecast} historyDays={60} forecastDays={30} height={180} compact />
      </div>
      <button className="btn btn-secondary" onClick={() => set({ screen: "S7" })}>
        Dashboard par wapas <span className="sub">Back</span>
      </button>
    </div>
  );
}
