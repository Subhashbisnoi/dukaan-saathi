import { AnimatePresence, motion } from "framer-motion";
import { selectMerchant } from "../store/controller";
import { useStore, type CentreScreen } from "../store/useStore";
import { shortDate } from "../lib/format";
import { S2Gap } from "../screens/S2Gap";
import { S3Offers } from "../screens/S3Offers";
import { S4Kfs } from "../screens/S4Kfs";
import { S5Confirm } from "../screens/S5Confirm";
import { S6Success } from "../screens/S6Success";
import { S7Dashboard } from "../screens/S7Dashboard";
import { RiskGuard } from "../screens/RiskGuard";

const SCREENS: Record<CentreScreen, { el: () => JSX.Element; title: string }> = {
  S2: { el: S2Gap, title: "Sandesh · Alert" },
  S3: { el: S3Offers, title: "Offers" },
  S4: { el: S4Kfs, title: "KFS" },
  S5: { el: S5Confirm, title: "Confirm" },
  S6: { el: S6Success, title: "Ho gaya · Done" },
  S7: { el: S7Dashboard, title: "Dukaan · Dashboard" },
  RISK: { el: RiskGuard, title: "Risk guard" },
};

export function MerchantSwitcher() {
  const merchants = useStore((s) => s.merchants);
  const merchantId = useStore((s) => s.merchantId);
  if (!merchants.length) return <div className="cap">Merchants load ho rahe hain…</div>;
  return (
    <div className="switcher">
      {merchants.map((m) => (
        <button key={m.id} className={m.id === merchantId ? "on" : ""} onClick={() => m.id !== merchantId && selectMerchant(m.id)}>
          {m.display_name}
          <small>
            {m.demo_role || m.category}
            {m.has_loan ? " · loan" : ""}
          </small>
        </button>
      ))}
    </div>
  );
}

/** Centre column: phone-ish app frame hosting S2–S7. */
export function PhoneApp() {
  const screen = useStore((s) => s.screen);
  const dashboard = useStore((s) => s.dashboard);
  const merchants = useStore((s) => s.merchants);
  const merchantId = useStore((s) => s.merchantId);
  const asOf = useStore((s) => s.asOf);
  const set = useStore((s) => s.set);
  const m = dashboard?.merchant ?? merchants.find((x) => x.id === merchantId);
  const Cur = SCREENS[screen] ?? SCREENS.S7;
  const El = Cur.el;

  return (
    <div className="phone">
      <div className="phone-top">
        <span>{asOf ? shortDate(asOf) : "—"} · demo clock</span>
        <span>{Cur.title}</span>
      </div>
      <div className="phone-appbar">
        <div className="avatar">{(m?.display_name ?? "?").charAt(0)}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: "var(--navy)", fontSize: 15, lineHeight: "19px" }}>{m?.display_name ?? "—"}</div>
          <div className="cap">{[m?.category, m?.city].filter(Boolean).join(" · ")}</div>
        </div>
        <span className="spacer" />
        <span className="wordmark" style={{ fontSize: 14 }}>Dukaan<span>Saathi</span></span>
      </div>
      <div className="phone-body">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${merchantId}-${screen}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
          >
            <El />
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="phone-nav">
        <button className={screen === "S7" ? "on" : ""} onClick={() => set({ screen: "S7" })}>Ghar · Home</button>
        <button className={screen === "S2" || screen === "RISK" ? "on" : ""} onClick={() => set({ screen: dashboard?.gap?.final_class === "STRUCTURAL" ? "RISK" : "S2" })}>
          Sandesh · Alerts
        </button>
        <button className={["S3", "S4", "S5", "S6"].includes(screen) ? "on" : ""} onClick={() => set({ screen: useStore.getState().loan ? "S6" : useStore.getState().offerSet ? "S3" : "S7" })}>
          Loan
        </button>
      </div>
    </div>
  );
}
