import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { resetDemo, runNightly } from "../store/controller";
import { useStore } from "../store/useStore";

export function Header() {
  const page = useStore((s) => s.page);
  const panelOpen = useStore((s) => s.panelOpen);
  const adminOpen = useStore((s) => s.adminOpen);
  const degraded = useStore((s) => s.degraded);
  const wsStatus = useStore((s) => s.wsStatus);
  const set = useStore((s) => s.set);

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
      {wsStatus !== "open" && page === "demo" && (
        <span className="chip chip-grey">{wsStatus === "connecting" ? "connecting…" : "offline · retrying"}</span>
      )}
      <div className="tabs">
        <button className={page === "demo" ? "on" : ""} onClick={() => go("demo")}>Demo</button>
        <button className={page === "evals" ? "on" : ""} onClick={() => go("evals")}>Evals (S10)</button>
      </div>
      {page === "demo" && (
        <button className="btn btn-secondary btn-sm" onClick={() => set({ panelOpen: !panelOpen })}>
          {panelOpen ? "Hide" : "Show"} Behind the AI
        </button>
      )}
      <button className="btn btn-ghost btn-sm" onClick={() => set({ adminOpen: !adminOpen })} title="Demo operator controls">
        ⚙ Admin
      </button>
    </header>
  );
}

export function AdminBar() {
  const open = useStore((s) => s.adminOpen);
  const sessionId = useStore((s) => s.sessionId);
  if (!open) return null;
  return (
    <div className="admin-bar">
      <b>Demo operator</b>
      <button className="btn btn-secondary btn-sm" onClick={() => void runNightly()}>▶ Run nightly</button>
      <button className="btn btn-secondary btn-sm" onClick={() => void resetDemo()}>↺ Reset demo</button>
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
