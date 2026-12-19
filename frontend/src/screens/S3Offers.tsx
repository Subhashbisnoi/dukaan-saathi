import { selectOffer } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr, pctBps, timeOf } from "../lib/format";
import { RiskGuard } from "./RiskGuard";

/** S3: neutral multi-lender comparison. Nothing pre-selected. */
export function S3Offers() {
  const offerSet = useStore((s) => s.offerSet);
  const selected = useStore((s) => s.selectedOffer);
  const set = useStore((s) => s.set);

  if (!offerSet) return <div className="skeleton" style={{ height: 300 }} />;
  const offers = [...(offerSet.offers ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  if (!offers.length) return <RiskGuard />;

  return (
    <div className="screen">
      <div className="move-up">
        <h2 className="screen-h">{offers.length === 3 ? "Teen" : offers.length} lenders ke offers</h2>
        <div className="en">Offers from {offers.length} lenders · choose one to hear its full terms</div>
      </div>
      <div className="rule move-up" style={{ animationDelay: "40ms" }}>
        <b>Ranking ka niyam · ranking rule:</b> {offerSet.ranking_rule || "—"}
        <div style={{ marginTop: 4, opacity: 0.8 }}>
          Koi offer pehle se chuna nahi gaya · nothing is pre-selected
          {offerSet.expires_at && <> · valid till {timeOf(offerSet.expires_at)}</>}
        </div>
      </div>

      {offers.map((o, i) => (
        <div
          key={o.id}
          className={`card offer move-up ${selected?.id === o.id ? "sel" : ""}`}
          style={{ animationDelay: `${80 + i * 70}ms` }}
          role="button"
          tabIndex={0}
          onClick={() => selectOffer(o)}
          onKeyDown={(e) => {
            if (e.key === "Enter") selectOffer(o);
          }}
        >
          <div className="row">
            <span className="rank">{o.rank ?? i + 1}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: "var(--navy)" }}>{o.lender?.name ?? "Lender"}</div>
              <div className="cap">Cooling-off {o.lender?.cooling_off_days ?? "—"} din</div>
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
            <div className="kv"><div className="k">Rakam · amount</div><div className="v hl">{inr(o.amount_paise)}</div></div>
            <div className="kv"><div className="k">Byaaj · APR</div><div className="v">{pctBps(o.apr_bps)}</div></div>
            <div className="kv"><div className="k">Avadhi · tenor</div><div className="v">{o.tenor_days ?? "—"} din</div></div>
            <div className="kv"><div className="k">Roz · daily</div><div className="v hl">{inr(o.daily_paise)}</div></div>
            <div className="kv"><div className="k">Fees</div><div className="v">{inr(o.fee_paise)}</div></div>
            <div className="kv"><div className="k">Kul kharcha · cost</div><div className="v">{inr(o.total_cost_paise)}</div></div>
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: "space-between" }}>
            <span className="cap">Kul chukana · total repay <b style={{ color: "var(--text)" }}>{inr(o.total_repay_paise)}</b></span>
            <span className="btn btn-secondary btn-sm">Ye chunein</span>
          </div>
        </div>
      ))}
      <button className="btn btn-ghost" onClick={() => set({ screen: "S2" })}>
        ‹ Wapas · back
      </button>
    </div>
  );
}
