import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { logout, resetDemo, runNightly, setDevice } from "../store/controller";
import { useStore } from "../store/useStore";
import { startDemo, useDemo } from "../store/demo";
import { LANGS, setLang, useT } from "../lib/i18n";

/** Hinglish / हिन्दी / English. */
export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const { t, lang } = useT();
  return (
    <div className={`lang-switch ${compact ? "compact" : ""}`} role="radiogroup" aria-label={t("lang.label")}>
      {!compact && <span className="lang-label">{t("lang.label")}</span>}
      {LANGS.map((l) => (
        <button key={l.id} role="radio" aria-checked={lang === l.id} lang={l.htmlLang} className={lang === l.id ? "on" : ""} onClick={() => setLang(l.id)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

export function Header() {
  const { t } = useT();
  const page = useStore((s) => s.page);
  const panelOpen = useStore((s) => s.panelOpen);
  const adminOpen = useStore((s) => s.adminOpen);
  const degraded = useStore((s) => s.degraded);
  const wsStatus = useStore((s) => s.wsStatus);
  const set = useStore((s) => s.set);
  const merchantId = useStore((s) => s.merchantId);
  const merchant = useStore((s) => s.merchants.find((m) => m.id === s.merchantId));
  const loggedIn = !!merchantId;

  const go = (p: "demo" | "evals") => {
    set({ page: p });
    history.replaceState(null, "", p === "evals" ? "#/evals" : "#/");
  };

  return (
    <header className="header">
      <div>
        <div className="wordmark">Dukaan<span>Saathi</span></div>
      </div>
      <div className="tagline">Dukaan Saathi · Concept prototype · Paytm Build for India Hackathon</div>
      <span className="spacer" />
      {degraded.length > 0 && (
        <span className="chip chip-warn" title={degraded.join(", ")}>degraded: {degraded.join(", ")}</span>
      )}
      {wsStatus !== "open" && page === "demo" && loggedIn && (
        <span className="chip chip-grey">{wsStatus === "connecting" ? t("hdr.connecting") : t("hdr.offline")}</span>
      )}
      <div className="tabs">
        <button className={page === "demo" ? "on" : ""} onClick={() => go("demo")}>Demo</button>
        <button className={page === "evals" ? "on" : ""} onClick={() => go("evals")}>Evals (S10)</button>
      </div>
      {panelOpen && page === "demo" && loggedIn && <span className="chip chip-warn">Judge view</span>}
      <LangSwitch compact />
      <button className="btn btn-ghost btn-sm" onClick={() => set({ adminOpen: !adminOpen })} title="Demo operator controls">
        ⚙ Admin
      </button>
      {loggedIn && (
        <div className="me">
          <span className="avatar">{merchant?.display_name.trim().charAt(0).toUpperCase() ?? "?"}</span>
          <span className="me-name">{merchant?.display_name ?? "Merchant"}</span>
          <button className="btn btn-ghost btn-sm" onClick={logout} title="Log out and pick another merchant">
            {t("hdr.logout")}
          </button>
        </div>
      )}
    </header>
  );
}

export function AdminBar() {
  const open = useStore((s) => s.adminOpen);
  const sessionId = useStore((s) => s.sessionId);
  const panelOpen = useStore((s) => s.panelOpen);
  const set = useStore((s) => s.set);
  const demo = useDemo((s) => s.status);
  const device = useStore((s) => s.device);
  if (!open) return null;
  return (
    <div className="admin-bar">
      <b>Demo operator</b>
      <button className="btn btn-primary btn-sm" onClick={() => void startDemo()} disabled={demo === "running"} title="Runs one full journey end to end on the live backend: alert, questions, offers, KFS, consent, OTP, booked">
        🎬 Demo run
      </button>
      <div className="devseg" role="tablist" aria-label="Device">
        {(["phone", "soundbox"] as const).map((d) => (
          <button key={d} role="tab" aria-selected={device === d} className={device === d ? "on" : ""} onClick={() => setDevice(d)}>
            {d === "phone" ? "📱 Phone only" : "📱+🔊 With Soundbox"}
          </button>
        ))}
      </div>
      <button className="btn btn-secondary btn-sm" onClick={() => void runNightly()}>▶ Run nightly</button>
      <button className="btn btn-secondary btn-sm" onClick={() => void resetDemo()}>↺ Reset demo</button>
      <button
        className="btn btn-secondary btn-sm"
        onClick={() => set({ panelOpen: !panelOpen })}
        title="For judges: live workflow orchestration, Behind the AI and the consent ledger. Merchants don't see this."
      >
        {panelOpen ? "◉ Judge view on" : "○ Judge view off"} · Workflow, AI, ledger
      </button>
      <span className="spacer" />
      <span className="mono" style={{ opacity: 0.7 }}>session {sessionId ? sessionId.slice(0, 8) : "—"}</span>
    </div>
  );
}

function ToastItem({ id, kind, text }: { id: number; kind: string; text: string }) {
  const drop = useStore((s) => s.dropToast);
  useEffect(() => {
    const t = window.setTimeout(() => drop(id), kind === "error" ? 6000 : 3500);
    return () => window.clearTimeout(t);
  }, [id, kind, drop]);
  return (
    <motion.div className={`toast ${kind}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} layout>
      <span>{text}</span>
      <button onClick={() => drop(id)} aria-label="Dismiss">✕</button>
    </motion.div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts">
      <AnimatePresence>
        {toasts.map((t) => (
          <ToastItem key={t.id} {...t} />
        ))}
      </AnimatePresence>
    </div>
  );
}
