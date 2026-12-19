import { motion } from "framer-motion";
import { useState } from "react";
import { cancelLoan } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr, shortDate } from "../lib/format";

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
  const [busy, setBusy] = useState(false);

  if (!loan) return <div className="skeleton" style={{ height: 300 }} />;
  const cancelled = loan.status === "CANCELLED_COOLING_OFF";
  const inCooling = !cancelled && !!loan.cooling_off_until && (!asOf || asOf <= loan.cooling_off_until.slice(0, 10));

  return (
    <div className="screen" style={{ alignItems: "stretch" }}>
      <div className="success-tick">{cancelled ? null : <Tick />}</div>
      <div style={{ textAlign: "center" }} className="move-up">
        <h2 className="screen-h">{cancelled ? "Loan cancel ho gaya" : "Loan mil gaya!"}</h2>
        <div className="en">{cancelled ? "Loan cancelled within cooling-off" : "Loan booked successfully"}</div>
        <div className="big-money" style={{ marginTop: 8 }}>{inr(loan.amount_paise)}</div>
        <div className="cap">
          {loan.lender_name} · Ref <span className="mono">{loan.booking_ref || "—"}</span>
        </div>
      </div>

      <div className="card col move-up" style={{ animationDelay: "80ms" }}>
        <div className="row">
          <span className="chip chip-ok">✓</span>
          <div>
            <div style={{ fontWeight: 600 }}>SMS bheja</div>
            <div className="en">KFS and a record of this conversation sent by SMS</div>
          </div>
        </div>
        <div className="row">
          <span className="chip">Pi</span>
          <div>
            <div style={{ fontWeight: 600 }}>Reminders: Pi</div>
            <div className="en">Repayment reminders handed off to Pi</div>
          </div>
        </div>
        <div className="row">
          <span className="chip chip-grey">₹</span>
          <div>
            <div style={{ fontWeight: 600 }}>Roz {inr(loan.daily_paise)} · {loan.tenor_days} din</div>
            <div className="en">Daily deduction from soundbox settlements</div>
          </div>
        </div>
      </div>

      <div className="rule move-up" style={{ animationDelay: "140ms" }}>
        {cancelled ? (
          <>Status: <b>{loan.status}</b>. Koi kharcha nahi laga · no charges applied.</>
        ) : (
          <>
            {shortDate(loan.cooling_off_until)} tak bina kharche ke cancel kar sakte hain.
            <div className="en">Cooling-off: cancel free until {shortDate(loan.cooling_off_until)}.</div>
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
          {busy ? "Cancel ho raha hai…" : "Cancel karein"} <span className="sub">Cancel loan</span>
        </button>
      )}
      <button className="btn btn-secondary" onClick={() => set({ screen: "S7" })}>
        Dashboard dekhein <span className="sub">Go to dashboard</span>
      </button>
    </div>
  );
}
