import { selectOffer } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr, pctBps, timeOf } from "../lib/format";
import { useT, type TKey } from "../lib/i18n";
import { RiskGuard } from "./RiskGuard";

/** S3: neutral multi-lender comparison. Nothing pre-selected. */
export function S3Offers() {
  const offerSet = useStore((s) => s.offerSet);
  const selected = useStore((s) => s.selectedOffer);
  const set = useStore((s) => s.set);
  const { t } = useT();

  if (!offerSet) return <div className="skeleton" style={{ height: 300 }} />;
  const offers = [...(offerSet.offers ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  if (!offers.length) return <RiskGuard />;

  return (
    <div className="screen">
      <div className="move-up">
        <h2 className="screen-h">{t("s3.title", { n: offers.length })}</h2>
        <div className="en">{t("s3.sub")}</div>
      </div>
      <div className="rule move-up" style={{ animationDelay: "40ms" }}>
        <b>{t("s3.rule")}</b> {offerSet.ranking_rule || "—"}
        <div style={{ marginTop: 4, opacity: 0.8 }}>
          {t("s3.noPre")}
          {offerSet.expires_at && <> · {t("s3.validTill", { t: timeOf(offerSet.expires_at) })}</>}
        </div>
      </div>

      {offers.map((o, i) => (
        <div
          key={o.id}
          className={`card offer move-up ${selected?.id === o.id ? "sel" : ""}`}
          style={{ animationDelay: `${80 + i * 70}ms` }}
          role="button"
          tabIndex={0}
          data-demo={`offer-${o.id}`}
          onClick={() => selectOffer(o)}
          onKeyDown={(e) => {
            if (e.key === "Enter") selectOffer(o);
          }}
        >
          <div className="row">
            <span className="rank">{o.rank ?? i + 1}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: "var(--navy)" }}>{o.lender?.name ?? t("c.lender")}</div>
              <div className="cap">{t("s3.cooling", { n: o.lender?.cooling_off_days ?? "—" })}</div>
            </div>
            <span className="spacer" />
            <button
              className="chip"
              onClick={(e) => {
                e.stopPropagation();
                selectOffer(o);
              }}
              title="Key Fact Statement"
            >
              KFS ›
            </button>
          </div>
          <div className="offer-grid">
            <div className="kv"><div className="k">{t("c.amount")}</div><div className="v hl">{inr(o.amount_paise)}</div></div>
            <div className="kv"><div className="k">{t("c.apr")}</div><div className="v">{pctBps(o.apr_bps)}</div></div>
            <div className="kv"><div className="k">{t("c.tenor")}</div><div className="v">{t("c.days", { n: o.tenor_days ?? "—" })}</div></div>
            <div className="kv"><div className="k">{t("c.daily")}</div><div className="v hl">{inr(o.daily_paise)}</div></div>
            <div className="kv"><div className="k">{t("c.fees")}</div><div className="v">{inr(o.fee_paise)}</div></div>
            <div className="kv"><div className="k">{t("c.cost")}</div><div className="v">{inr(o.total_cost_paise)}</div></div>
          </div>
          {o.lender?.docs && o.lender.docs.length > 0 && (
            <div className="offer-docs">
              <span className="cap">{t("s3.docs")}:</span>
              {o.lender.docs.map((d) => (
                <span key={d} className="doc-chip">{t(`doc.${d}` as TKey)}</span>
              ))}
              {o.lender.tat_days != null && (
                <span className="cap tat">· {o.lender.tat_days <= 1 ? t("s3.tat1") : t("s3.tat", { n: o.lender.tat_days })}</span>
              )}
            </div>
          )}
          <div className="row" style={{ marginTop: 10, justifyContent: "space-between" }}>
            <span className="cap">{t("c.repay")} <b style={{ color: "var(--text)" }}>{inr(o.total_repay_paise)}</b></span>
            <span className="btn btn-secondary btn-sm">{t("s3.pick")}</span>
          </div>
        </div>
      ))}
      <button className="btn btn-ghost" onClick={() => set({ screen: "S2" })}>
        {t("c.back")}
      </button>
    </div>
  );
}
