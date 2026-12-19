import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useStore, type CentreScreen } from "../store/useStore";
import { loanScreen, saathiScreen } from "../store/controller";
import { shortDate } from "../lib/format";
import { useT, type TKey } from "../lib/i18n";
import { S2Gap } from "../screens/S2Gap";
import { S3Offers } from "../screens/S3Offers";
import { S4Kfs } from "../screens/S4Kfs";
import { S5Confirm } from "../screens/S5Confirm";
import { S6Success } from "../screens/S6Success";
import { S7Dashboard } from "../screens/S7Dashboard";
import { RiskGuard } from "../screens/RiskGuard";
import { S8Application } from "../screens/S8Application";
import { AppSheets } from "./AppSheets";
import { VoiceDock, useGuideSpot } from "./VoiceDock";
import p4bLogo from "../assets/paytm-for-business.svg";
import { IconBack, IconBank, IconBell, IconChevronDown, IconHelp, IconHome, IconQr, IconRupee, IconSparkle } from "./Icons";

const SCREENS: Record<CentreScreen, { el: () => JSX.Element; title: TKey; back: CentreScreen }> = {
  S2: { el: S2Gap, title: "ph.t.S2", back: "S7" },
  S3: { el: S3Offers, title: "ph.t.S3", back: "S2" },
  S4: { el: S4Kfs, title: "ph.t.S4", back: "S3" },
  S5: { el: S5Confirm, title: "ph.t.S5", back: "S4" },
  S6: { el: S6Success, title: "ph.t.S6", back: "S7" },
  S7: { el: S7Dashboard, title: "ph.t.S7", back: "S7" },
  RISK: { el: RiskGuard, title: "ph.t.RISK", back: "S7" },
  S8: { el: S8Application, title: "ph.t.S8", back: "S3" },
};

function StatusBar() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const hhmm = now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: false });
  return (
    <div className="sbar" aria-hidden>
      <span>{hhmm}</span>
      <span className="sbar-r">
        <svg viewBox="0 0 18 12"><path d="M1 11h2V8H1zM5 11h2V6H5zM9 11h2V3.5H9zM13 11h2V1h-2z" fill="currentColor" /></svg>
        <svg viewBox="0 0 16 12"><path d="M8 11 1 4a10 10 0 0 1 14 0z" fill="currentColor" /></svg>
        <svg viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3" fill="none" stroke="currentColor" /><rect x="2" y="2" width="16" height="8" rx="1.5" fill="currentColor" /><rect x="23.5" y="4" width="1.8" height="4" rx=".9" fill="currentColor" /></svg>
      </span>
    </div>
  );
}

/** Centre column: the merchant's Paytm for Business app, with Dukaan Saathi inside it. */
export function PhoneApp() {
  const screen = useStore((s) => s.screen);
  const dashboard = useStore((s) => s.dashboard);
  const merchants = useStore((s) => s.merchants);
  const merchantId = useStore((s) => s.merchantId);
  const asOf = useStore((s) => s.asOf);
  const alert = useStore((s) => s.alert);
  const set = useStore((s) => s.set);
  const toast = useStore((s) => s.toast);
  const { t } = useT();
  const m = dashboard?.merchant ?? merchants.find((x) => x.id === merchantId);
  const Cur = SCREENS[screen] ?? SCREENS.S7;
  const El = Cur.el;
  const isHome = screen === "S7";
  const gap = dashboard?.gap;
  const hasAlert = !!alert || (!!gap && gap.final_class !== "NONE" && gap.gap_paise > 0);
  const demoOnly = () => toast("info", t("p4b.demoOnly"));
  const device = useStore((s) => s.device);
  useGuideSpot();

  const saathiOn = screen === "S2" || screen === "RISK";
  const loanOn = ["S3", "S4", "S5", "S6", "S8"].includes(screen);

  return (
    <div className={`phone ${device === "phone" ? "with-dock" : ""}`}>
      <StatusBar />

      {isHome ? (
        <div className="p4b-head">
          <div className="p4b-brandrow">
            <img className="p4b-logo" src={p4bLogo} alt="Paytm for Business" />
            <span className="spacer" />
            {asOf && <span className="p4b-demo-date">{t("p4b.demoDate", { d: shortDate(asOf) })}</span>}
          </div>
          <div className="p4b-userrow">
            <div className="avatar">{(m?.display_name ?? "?").charAt(0)}</div>
            <div className="p4b-who">
              <div className="p4b-name">
                {m?.display_name ?? "—"} <IconChevronDown width={14} height={14} />
              </div>
              <div className="cap">{[m?.category, m?.city].filter(Boolean).join(" · ")}</div>
            </div>
            <span className="spacer" />
            <button className="p4b-icon" onClick={demoOnly} aria-label={t("p4b.scan")}><IconQr /></button>
            <button className="p4b-icon" onClick={() => set({ screen: saathiScreen() })} aria-label={t("p4b.alerts")}>
              <IconBell />
              {hasAlert && <span className="dot" />}
            </button>
            <button className="p4b-icon" onClick={demoOnly} aria-label={t("p4b.help")}><IconHelp /></button>
          </div>
        </div>
      ) : (
        <div className="p4b-subbar">
          <button className="p4b-icon" onClick={() => set({ screen: Cur.back })} aria-label={t("nav.back")}>
            <IconBack />
          </button>
          <div className="p4b-subtitle">
            <div className="t">{t(Cur.title)}</div>
            <div className="cap">{t("saathi.title")} · {m?.display_name ?? ""}</div>
          </div>
          <span className="spacer" />
          <span className="saathi-chip"><IconSparkle width={13} height={13} /> AI</span>
        </div>
      )}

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

      {device === "phone" && <VoiceDock />}
      <AppSheets />

      <nav className="p4b-nav">
        <button className={isHome ? "on" : ""} onClick={() => set({ screen: "S7" })}>
          <IconHome /> {t("nav.home")}
        </button>
        <button onClick={demoOnly}>
          <IconRupee /> {t("nav.payments")}
        </button>
        <button className={`saathi ${saathiOn ? "on" : ""}`} onClick={() => set({ screen: saathiScreen() })}>
          <span className="saathi-orb">
            <IconSparkle />
            {hasAlert && <span className="dot" />}
          </span>
          {t("nav.saathi")}
        </button>
        <button className={loanOn ? "on" : ""} onClick={() => set({ screen: loanScreen() })}>
          <IconBank /> {t("nav.loan")}
        </button>
      </nav>
    </div>
  );
}
