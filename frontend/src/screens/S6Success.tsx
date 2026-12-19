import { motion } from "framer-motion";
import { useState } from "react";
import { cancelLoan } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr, shortDate } from "../lib/format";
import { useT } from "../lib/i18n";

function Tick() {
  return (
    <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden>
      <motion.circle
        cx="48" cy="48" r="44" fill="#27AE60"
        initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}
        style={{ originX: "48px", originY: "48px" }}
      />
      <path
        d="M28 50 L42 63 L69 34" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"
        className="tick-path"
      />
    </svg>
  );
}

/** S6: success, SMS note, Pi handoff, cooling-off cancel. */
export function S6Success() {
  const loan = useStore((s) => s.loan);
  const asOf = useStore((s) => s.asOf);
  const set = useStore((s) => s.set);
  const { t } = useT();
  const [busy, setBusy] = useState(false);

  if (!loan) return <div className="skeleton" style={{ height: 300 }} />;
  const cancelled = loan.status === "CANCELLED_COOLING_OFF";
  const inCooling = !cancelled && !!loan.cooling_off_until && (!asOf || asOf <= loan.cooling_off_until.slice(0, 10));

  return (
    <div className="screen" style={{ alignItems: "stretch" }}>
      <div className="success-tick">{cancelled ? null : <Tick />}</div>
      <div style={{ textAlign: "center" }} className="move-up">
        <h2 className="screen-h">{cancelled ? t("s6.cancelled") : t("s6.booked")}</h2>
        <div className="en">{cancelled ? t("s6.cancelledSub") : t("s6.bookedSub")}</div>
        <div className="big-money" style={{ marginTop: 8 }}>{inr(loan.amount_paise)}</div>
        <div className="cap">
          {loan.lender_name} · Ref <span className="mono">{loan.booking_ref || "—"}</span>
        </div>
      </div>

      <div className="card col move-up" style={{ animationDelay: "80ms" }}>
        <div className="row">
          <span className="chip chip-ok">✓</span>
          <div>
            <div style={{ fontWeight: 600 }}>{t("s6.sms")}</div>
            <div className="en">{t("s6.smsSub")}</div>
          </div>
        </div>
        <div className="row">
          <span className="chip">Pi</span>
          <div>
            <div style={{ fontWeight: 600 }}>{t("s6.pi")}</div>
            <div className="en">{t("s6.piSub")}</div>
          </div>
        </div>
        <div className="row">
          <span className="chip chip-grey">₹</span>
          <div>
            <div style={{ fontWeight: 600 }}>{t("s6.daily", { amt: inr(loan.daily_paise), n: loan.tenor_days ?? "—" })}</div>
            <div className="en">{t("s6.dailySub")}</div>
          </div>
        </div>
      </div>

      <div className="rule move-up" style={{ animationDelay: "140ms" }}>
        {cancelled ? (
          <>Status: <b>{loan.status}</b>. {t("s6.noCharge")}</>
        ) : (
          <>
            {t("s6.coolingTill", { date: shortDate(loan.cooling_off_until) })}
          </>
        )}
      </div>

      {inCooling && (
        <button
          className="btn btn-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await cancelLoan(loan.id);
            setBusy(false);
          }}
        >
          {busy ? t("s6.cancelling") : t("s6.cancel")}
        </button>
      )}
      <button className="btn btn-secondary" onClick={() => set({ screen: "S7" })}>
        {t("s6.dash")}
      </button>
    </div>
  );
}
