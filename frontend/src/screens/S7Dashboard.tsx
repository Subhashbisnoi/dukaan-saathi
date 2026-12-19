import { ForecastChart } from "../components/ForecastChart";
import { loanScreen, openGapCard, saathiScreen, startLoanRequest } from "../store/controller";
import { useStore } from "../store/useStore";
import type { Loan } from "../api/types";
import { inr, pctFrac, shortDate } from "../lib/format";
import { clsLabel, useT, type TKey } from "../lib/i18n";
import { IconBank, IconGrid, IconLink, IconQr, IconRupee, IconSettle, IconSparkle, IconSpeaker } from "../components/Icons";
import type { SVGProps } from "react";

function LoanCard({ loan }: { loan: Loan }) {
  const { t } = useT();
  const paid = loan.paid_days ?? 0;
  const pct = loan.tenor_days ? Math.min(100, (paid / loan.tenor_days) * 100) : 0;
  const statusChip =
    loan.status === "ACTIVE" || loan.status === "BOOKED" ? "chip-ok" : loan.status === "CANCELLED_COOLING_OFF" ? "chip-bad" : "chip-grey";
  return (
    <div className="card col">
      <div className="row">
        <div>
          <div className="card-title">{t("loan.title")}</div>
          <div className="en">{t("loan.sub", { lender: loan.lender_name })}</div>
        </div>
        <span className="spacer" />
        <span className={`chip ${statusChip}`}>{loan.status}</span>
      </div>
      <div className="stat-grid">
        <div className="kv"><div className="k">{t("loan.outstanding")}</div><div className="v hl" style={{ fontSize: 18 }}>{inr(loan.outstanding_paise)}</div></div>
        <div className="kv"><div className="k">{t("c.daily")}</div><div className="v">{inr(loan.daily_paise)}</div></div>
        <div className="kv"><div className="k">{t("loan.amount")}</div><div className="v">{inr(loan.amount_paise)}</div></div>
        <div className="kv"><div className="k">{t("loan.instalments")}</div><div className="v">{paid}/{loan.tenor_days ?? "—"}</div></div>
      </div>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>
      <div className="cap">{t("loan.ref", { ref: loan.booking_ref || "—", date: shortDate(loan.cooling_off_until) })}</div>
    </div>
  );
}

/** S7: merchant dashboard (app view). */
export function S7Dashboard() {
  const d = useStore((s) => s.dashboard);
  const storeLoan = useStore((s) => s.loan);
  const set = useStore((s) => s.set);
  const toast = useStore((s) => s.toast);
  const { t, lang } = useT();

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

  const demoOnly = () => toast("info", t("p4b.demoOnly"));
  const tiles: { key: TKey; Icon: (p: SVGProps<SVGSVGElement>) => JSX.Element; go?: () => void; isNew?: boolean }[] = [
    { key: "tile.payments", Icon: IconRupee },
    { key: "tile.settle", Icon: IconSettle },
    { key: "tile.soundbox", Icon: IconSpeaker },
    { key: "tile.qr", Icon: IconQr },
    { key: "tile.apply", Icon: IconBank, go: () => (loan ? set({ screen: loanScreen() }) : startLoanRequest()), isNew: true },
    { key: "tile.saathi", Icon: IconSparkle, go: () => set({ screen: saathiScreen() }) },
    { key: "tile.links", Icon: IconLink },
    { key: "tile.more", Icon: IconGrid },
  ];

  return (
    <div className="screen">
      {/* Today's collection: the P4B home hero */}
      <div className="p4b-hero move-up">
        <div className="cap">{t("p4b.collection")}</div>
        <div className="p4b-hero-amt">{inr(s?.today_paise)}</div>
        <div className="cap">
          {t("s7.payments", { n: s?.txn_today ?? "—" })}
          {s?.peak_hour != null ? ` · ${t("s7.peak", { h: s.peak_hour })}` : ""}
        </div>
        <div className="p4b-hero-foot">
          <span>
            {t("s7.week")} <b>{inr(s?.week_paise)}</b>{" "}
            {weekDelta != null && (
              <span className={weekDelta >= 0 ? "delta-up" : "delta-down"}>
                {weekDelta >= 0 ? "▲" : "▼"} {pctFrac(Math.abs(weekDelta), 0)}
              </span>
            )}
          </span>
          <button className="p4b-link" onClick={demoOnly}>{t("p4b.viewPayments")}</button>
        </div>
      </div>

      {/* Business tools: the signature Paytm icon-tile grid */}
      <div className="card move-up" style={{ animationDelay: "40ms" }}>
        <div className="p4b-section-t">{t("p4b.tools")}</div>
        <div className="p4b-tiles">
          {tiles.map(({ key, Icon, go, isNew }) => (
            <button key={key} className={`p4b-tile ${isNew ? "hl" : ""}`} onClick={go ?? demoOnly}>
              <span className="ic">
                <Icon />
                {isNew && <span className="p4b-new">{t("tag.new")}</span>}
              </span>
              <span className="lb">{t(key)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Dukaan Saathi: the AI feature inside P4B */}
      <div className="saathi-head move-up" style={{ animationDelay: "80ms" }}>
        <span className="saathi-orb sm"><IconSparkle /></span>
        <div>
          <div className="t">{t("saathi.title")} <span className="saathi-chip">AI</span></div>
          <div className="cap">{t("saathi.sub")}</div>
        </div>
      </div>

      {gap && gap.final_class === "STRUCTURAL" ? (
        <div className="card risk-card move-up" style={{ animationDelay: "60ms" }}>
          <div className="row">
            <span className="tag" style={{ background: "#fdecec", color: "#b42e2e" }}>Risk guard</span>
            <span className="spacer" />
            <button className="btn btn-ghost btn-sm" onClick={() => set({ screen: "RISK" })}>{t("s7.details")}</button>
          </div>
          <div style={{ fontWeight: 700, marginTop: 6 }}>{t("s7.riskTitle")}</div>
          <div className="en">{t("s7.riskSub")}</div>
        </div>
      ) : gap && gap.gap_paise > 0 && gap.final_class !== "NONE" ? (
        <div className="card move-up" style={{ animationDelay: "60ms", borderLeft: "4px solid var(--cyan)" }}>
          <div className="row">
            <div>
              <div style={{ fontWeight: 700, color: "var(--navy)" }}>{t("s7.gapTitle", { amt: inr(gap.gap_paise), date: shortDate(gap.gap_date) })}</div>
              <div className="en">{t("s7.gapSub", { cls: clsLabel(lang, gap.final_class) })}</div>
            </div>
            <span className="spacer" />
            <button className="btn btn-primary btn-sm" onClick={openGapCard}>{t("s7.see")}</button>
          </div>
        </div>
      ) : (
        <div className="card ok-row move-up" style={{ animationDelay: "60ms" }}>
          <span className="ok-icon sm" aria-hidden>✓</span>
          <div>
            <div style={{ fontWeight: 700, color: "var(--navy)" }}>{t("s7.okTitle")}</div>
            <div className="en">{t("s7.okSub")}</div>
          </div>
        </div>
      )}

      <div className="card move-up" style={{ padding: "12px 8px 6px", animationDelay: "120ms" }}>
        <div className="row" style={{ padding: "0 8px 4px" }}>
          <div>
            <div className="card-title" style={{ fontSize: 15 }}>{t("s7.fcTitle")}</div>
            <div className="en">{t("s7.fcSub")}</div>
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
          {t("s7.noLoan")}
        </div>
      )}
      <div className="cap" style={{ textAlign: "center" }}>
        {d.merchant?.display_name} · {d.merchant?.category} · {d.merchant?.city} · {t("s7.asOf", { date: shortDate(d.as_of) })}
      </div>
    </div>
  );
}
