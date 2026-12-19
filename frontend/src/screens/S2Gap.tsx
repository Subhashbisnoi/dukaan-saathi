import { ForecastChart } from "../components/ForecastChart";
import { dismissGap, showOffers, whyGap } from "../store/controller";
import { useStore } from "../store/useStore";
import { daysBetween, inr, shortDate } from "../lib/format";
import { RiskGuard } from "./RiskGuard";

/** S2: proactive gap alert card. */
export function S2Gap() {
  const gapView = useStore((s) => s.gapView);
  const alert = useStore((s) => s.alert);
  const dashboard = useStore((s) => s.dashboard);
  const asOf = useStore((s) => s.asOf);

  const gap = gapView?.gap ?? dashboard?.gap ?? null;
  const forecast = gapView?.forecast ?? dashboard?.forecast ?? null;

  if (gap?.final_class === "STRUCTURAL") return <RiskGuard />;

  const gapPaise = alert?.gap_paise ?? gap?.gap_paise ?? null;
  const gapDate = alert?.gap_date ?? gap?.gap_date ?? null;
  const days = daysBetween(asOf ?? forecast?.as_of ?? null, gapDate);
  const headlineHi =
    alert?.headline_hi ||
    (gapPaise ? `Agle ${days != null && days > 0 ? days : 10} din mein ~${inr(gapPaise)} ki kami dikh rahi hai` : "Abhi koi kami nahi dikh rahi");
  const headlineEn =
    alert?.headline_en ||
    (gapPaise ? `You look about ${inr(gapPaise)} short in the next ${days != null && days > 0 ? days : 10} days` : "No cash gap detected right now");
  const drivers = forecast?.drivers ?? [];
  const need = alert?.need_paise ?? gap?.suitability?.need_paise ?? null;
  const noGap = !gapPaise || gap?.final_class === "NONE";

  return (
    <div className="screen">
      <div className="alert-card move-up">
        <div className="headline hi">{headlineHi}</div>
        <div className="headline-en">{headlineEn}</div>
        <div className="amt">{gapPaise != null ? inr(gapPaise) : "—"}</div>
        <div className="sub">
          Kami ki tareekh · gap date: <b style={{ color: "#fff" }}>{shortDate(gapDate)}</b>
          {gap?.final_class && gap.final_class !== "NONE" && <> · {gap.final_class === "SEASONAL" ? "Mausami (seasonal)" : gap.final_class}</>}
          {need != null && <> · zaroorat ~{inr(need)}</>}
        </div>
      </div>

      <div className="card move-up" style={{ padding: 8, animationDelay: "60ms" }}>
        <ForecastChart forecast={forecast} gap={gap} historyDays={14} forecastDays={14} height={170} compact />
      </div>

      {drivers.length > 0 && (
        <div className="card move-up" style={{ animationDelay: "120ms" }}>
          <div className="cap" style={{ marginBottom: 6 }}>Mukhya kaaran · top drivers</div>
          <div className="drivers">
            {drivers.slice(0, 3).map((d) => (
              <div className="driver" key={d.key}>
                <span>
                  <span className="hi">{d.label_hi}</span>
                  <div className="en">{d.label_en}</div>
                </span>
                <b style={{ color: "var(--navy)" }}>{inr(d.impact_paise)}</b>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="btn-row move-up" style={{ animationDelay: "180ms" }}>
        <button className="btn btn-secondary" onClick={whyGap}>
          Kyun? <span className="sub">Why</span>
        </button>
        <button className="btn btn-primary" onClick={showOffers} disabled={noGap}>
          Offers dekhein <span className="sub">See offers</span>
        </button>
      </div>
      <button className="btn btn-ghost" onClick={dismissGap}>
        Abhi nahi <span className="sub">Not now</span>
      </button>
    </div>
  );
}
