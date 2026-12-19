import { ForecastChart } from "../components/ForecastChart";
import { Outflows } from "../components/Outflows";
import { dismissGap, showOffers, whyGap } from "../store/controller";
import { useStore } from "../store/useStore";
import { daysBetween, inr, shortDate } from "../lib/format";
import { clsLabel, pickBe, useT } from "../lib/i18n";
import { RiskGuard } from "./RiskGuard";

/** S2: proactive gap alert card. */
export function S2Gap() {
  const gapView = useStore((s) => s.gapView);
  const alert = useStore((s) => s.alert);
  const dashboard = useStore((s) => s.dashboard);
  const asOf = useStore((s) => s.asOf);
  const set = useStore((s) => s.set);
  const { t, lang } = useT();

  const gap = gapView?.gap ?? dashboard?.gap ?? null;
  const forecast = gapView?.forecast ?? dashboard?.forecast ?? null;

  if (gap?.final_class === "STRUCTURAL") return <RiskGuard />;

  const gapPaise = alert?.gap_paise ?? gap?.gap_paise ?? null;
  const gapDate = alert?.gap_date ?? gap?.gap_date ?? null;
  const days = daysBetween(asOf ?? forecast?.as_of ?? null, gapDate);
  // The backend headline is Hinglish/English only; for Hindi build it locally so the card stays in Devanagari.
  const localHeadline = gapPaise ? t("s2.headline", { d: days != null && days > 0 ? days : 10, amt: inr(gapPaise) }) : t("s2.none");
  const headline = lang === "hi" ? localHeadline : pickBe(lang, alert?.headline_hi, alert?.headline_en) || localHeadline;
  const drivers = forecast?.drivers ?? [];
  const need = alert?.need_paise ?? gap?.suitability?.need_paise ?? null;
  const noGap = !gapPaise || gap?.final_class === "NONE";

  if (noGap) {
    const horizon = 14;
    const pts = (forecast?.points ?? []).slice(0, horizon);
    const expected = pts.length ? pts.reduce((a, p) => a + (p.yhat_paise ?? 0), 0) : null;
    return (
      <div className="screen">
        <div className="ok-card move-up">
          <span className="ok-icon" aria-hidden>✓</span>
          <div>
            <div className="headline">{t("s2.okTitle")}</div>
            <div className="sub">{t("s2.okSub", { d: horizon })}</div>
          </div>
          {expected != null && (
            <div className="ok-stat">
              <span>{t("s2.expected", { d: pts.length })}</span>
              <b>{inr(expected)}</b>
            </div>
          )}
        </div>

        <div className="card move-up" style={{ padding: 8, animationDelay: "60ms" }}>
          <ForecastChart forecast={forecast} historyDays={14} forecastDays={horizon} height={170} compact />
        </div>

        <div className="move-up" style={{ animationDelay: "90ms" }}>
          <Outflows forecast={forecast} asOf={asOf} days={horizon} />
        </div>

        {drivers.length > 0 && (
          <div className="card move-up" style={{ animationDelay: "120ms" }}>
            <div className="cap" style={{ marginBottom: 6 }}>{t("s2.drivers")}</div>
            <div className="drivers">
              {drivers.slice(0, 3).map((d) => (
                <div className="driver" key={d.key}>
                  <span>{pickBe(lang, d.label_hi, d.label_en)}</span>
                  <b style={{ color: "var(--navy)" }}>{inr(d.impact_paise)}</b>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="cap move-up" style={{ textAlign: "center", animationDelay: "160ms" }}>{t("s2.watching")}</div>
        <button className="btn btn-primary" onClick={() => set({ screen: "S7" })}>
          {t("s2.home")}
        </button>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="alert-card move-up">
        <div className="headline">{headline}</div>
        <div className="amt">{gapPaise != null ? inr(gapPaise) : "—"}</div>
        <div className="sub">
          {t("s2.gapDate")}: <b style={{ color: "#fff" }}>{shortDate(gapDate)}</b>
          {gap?.final_class && gap.final_class !== "NONE" && <> · {clsLabel(lang, gap.final_class)}</>}
          {need != null && <> · {t("s2.need", { amt: inr(need) })}</>}
        </div>
      </div>

      <div className="card move-up" style={{ padding: 8, animationDelay: "60ms" }}>
        <ForecastChart forecast={forecast} gap={gap} historyDays={14} forecastDays={14} height={170} compact />
      </div>

      <div className="move-up" style={{ animationDelay: "90ms" }}>
        <Outflows forecast={forecast} asOf={asOf} days={14} />
      </div>

      {drivers.length > 0 && (
        <div className="card move-up" style={{ animationDelay: "120ms" }}>
          <div className="cap" style={{ marginBottom: 6 }}>{t("s2.drivers")}</div>
          <div className="drivers">
            {drivers.slice(0, 3).map((d) => (
              <div className="driver" key={d.key}>
                <span>{pickBe(lang, d.label_hi, d.label_en)}</span>
                <b style={{ color: "var(--navy)" }}>{inr(d.impact_paise)}</b>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="btn-row move-up" style={{ animationDelay: "180ms" }}>
        <button className="btn btn-secondary" onClick={whyGap}>
          {t("s2.why")}
        </button>
        <button className="btn btn-primary" onClick={showOffers}>
          {t("s2.offers")}
        </button>
      </div>
      <button className="btn btn-ghost" onClick={dismissGap}>
        {t("s2.notNow")}
      </button>
    </div>
  );
}
