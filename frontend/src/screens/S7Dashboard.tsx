import { ForecastChart } from "../components/ForecastChart";
import { openGapCard } from "../store/controller";
import { useStore } from "../store/useStore";
import type { Loan } from "../api/types";
import { inr, pctFrac, shortDate } from "../lib/format";

function LoanCard({ loan }: { loan: Loan }) {
  const paid = loan.paid_days ?? 0;
  const pct = loan.tenor_days ? Math.min(100, (paid / loan.tenor_days) * 100) : 0;
  const statusChip =
    loan.status === "ACTIVE" || loan.status === "BOOKED" ? "chip-ok" : loan.status === "CANCELLED_COOLING_OFF" ? "chip-bad" : "chip-grey";
  return (
    <div className="card col">
      <div className="row">
        <div>
          <div className="card-title">Aapka loan</div>
          <div className="en">Loan status · {loan.lender_name}</div>
        </div>
        <span className="spacer" />
        <span className={`chip ${statusChip}`}>{loan.status}</span>
      </div>
      <div className="stat-grid">
        <div className="kv"><div className="k">Baaki · outstanding</div><div className="v hl" style={{ fontSize: 18 }}>{inr(loan.outstanding_paise)}</div></div>
        <div className="kv"><div className="k">Roz ki kisht · daily</div><div className="v">{inr(loan.daily_paise)}</div></div>
        <div className="kv"><div className="k">Loan rakam · amount</div><div className="v">{inr(loan.amount_paise)}</div></div>
        <div className="kv"><div className="k">Kishtein · instalments</div><div className="v">{paid}/{loan.tenor_days ?? "—"}</div></div>
      </div>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>
      <div className="cap">Ref {loan.booking_ref || "—"} · cooling-off till {shortDate(loan.cooling_off_until)}</div>
    </div>
  );
}

/** S7: merchant dashboard (app view). */
export function S7Dashboard() {
  const d = useStore((s) => s.dashboard);
  const storeLoan = useStore((s) => s.loan);
  const set = useStore((s) => s.set);

  if (!d) {
    return (
      <div className="screen">
        <div className="skeleton" style={{ height: 90 }} />
        <div className="skeleton" style={{ height: 220 }} />
        <div className="skeleton" style={{ height: 120 }} />
      </div>
    );
  }

  const s = d.sales;
  const weekDelta = s && s.last_week_paise ? (s.week_paise - s.last_week_paise) / s.last_week_paise : null;
  const gap = d.gap;
  const loan = storeLoan ?? d.loan;
  const f = d.forecast;

  return (
    <div className="screen">
      <div className="stat-grid move-up">
        <div className="stat">
          <div className="cap">Aaj · today</div>
          <div className="v">{inr(s?.today_paise)}</div>
          <div className="cap">{s?.txn_today ?? "—"} payments{s?.peak_hour != null ? ` · peak ${s.peak_hour}:00` : ""}</div>
        </div>
        <div className="stat">
          <div className="cap">Is hafte · this week</div>
          <div className="v">{inr(s?.week_paise)}</div>
          <div className="cap">
            {weekDelta != null ? (
              <span className={weekDelta >= 0 ? "delta-up" : "delta-down"}>
                {weekDelta >= 0 ? "▲" : "▼"} {pctFrac(Math.abs(weekDelta), 0)}
              </span>
            ) : (
              "—"
            )}{" "}
            vs last week
          </div>
        </div>
      </div>

      {gap && gap.final_class === "STRUCTURAL" ? (
        <div className="card risk-card move-up" style={{ animationDelay: "60ms" }}>
          <div className="row">
            <span className="tag" style={{ background: "#fdecec", color: "#b42e2e" }}>Risk guard</span>
            <span className="spacer" />
            <button className="btn btn-ghost btn-sm" onClick={() => set({ screen: "RISK" })}>Details ›</button>
          </div>
          <div style={{ fontWeight: 700, marginTop: 6 }} className="hi">Bikri kuch hafton se ghat rahi hai</div>
          <div className="en">No offer: business trend declining; risk flag sent to lender</div>
        </div>
      ) : gap && gap.gap_paise > 0 && gap.final_class !== "NONE" ? (
        <div className="card move-up" style={{ animationDelay: "60ms", borderLeft: "4px solid var(--cyan)" }}>
          <div className="row">
            <div>
              <div style={{ fontWeight: 700, color: "var(--navy)" }}>~{inr(gap.gap_paise)} ki kami, {shortDate(gap.gap_date)}</div>
              <div className="en">Cash gap ahead · {gap.final_class.toLowerCase()}</div>
            </div>
            <span className="spacer" />
            <button className="btn btn-primary btn-sm" onClick={openGapCard}>Dekhein</button>
          </div>
        </div>
      ) : null}

      <div className="card move-up" style={{ padding: "12px 8px 6px", animationDelay: "120ms" }}>
        <div className="row" style={{ padding: "0 8px 4px" }}>
          <div>
            <div className="card-title" style={{ fontSize: 15 }}>Agle 30 din ka anumaan</div>
            <div className="en">30-day inflow forecast with history</div>
          </div>
          <span className="spacer" />
          {f?.mape != null && (
            <span className="chip chip-grey" title="Backtest error vs seasonal-naive baseline">
              MAPE {pctFrac(f.mape)}{f.baseline_mape != null ? ` vs ${pctFrac(f.baseline_mape)}` : ""}
            </span>
          )}
        </div>
        <ForecastChart forecast={f} gap={gap} historyDays={60} forecastDays={30} height={210} />
      </div>

      {loan ? (
        <div className="move-up" style={{ animationDelay: "180ms" }}>
          <LoanCard loan={loan} />
        </div>
      ) : (
        <div className="card move-up cap" style={{ animationDelay: "180ms" }}>
          Koi chalu loan nahi · no active loan
        </div>
      )}
      <div className="cap" style={{ textAlign: "center" }}>
        {d.merchant?.display_name} · {d.merchant?.category} · {d.merchant?.city} · as of {shortDate(d.as_of)}
      </div>
    </div>
  );
}
