import { AnimatePresence, motion } from "framer-motion";
import { DEMO_STEPS, skipWait, startDemo, stopDemo, useDemo, type Actor } from "../store/demo";

const ACTOR: Record<Actor, { icon: string; label: string }> = {
  system: { icon: "⚙", label: "System" },
  "merchant-voice": { icon: "🗣", label: "Merchant says" },
  "merchant-tap": { icon: "👆", label: "Merchant taps" },
  saathi: { icon: "✦", label: "Saathi" },
};

/** Floating "director" bar for the end-to-end demo run. */
export function DemoDirector() {
  const { status, step, line, error, waiting } = useDemo();
  if (status === "idle") return null;
  const cur = DEMO_STEPS[step];
  const done = status === "done";
  const who = line ? ACTOR[line.actor] : ACTOR[cur.actor];

  return (
    <div className="demo-dock">
    <motion.div className={`demo-dir ${status}`} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} role="region" aria-label="Demo run">
      <div className="demo-top">
        <span className="demo-badge">{done ? "✓ Demo complete" : status === "error" ? "⚠ Demo stopped" : "● Demo run"}</span>
        <span className="demo-count">
          Step {step + 1}/{DEMO_STEPS.length}
        </span>
        <span className="spacer" />
        {waiting && (
          <button className="demo-btn" onClick={skipWait} title="Skip the rest of this spoken reply">
            Skip ⏭
          </button>
        )}
        {(done || status === "error") && (
          <button className="demo-btn" onClick={() => void startDemo()}>
            ↻ Run again
          </button>
        )}
        <button className="demo-btn ghost" onClick={stopDemo}>
          {done || status === "error" ? "Close" : "■ Stop"}
        </button>
      </div>

      <ol className="demo-steps">
        {DEMO_STEPS.map((s, i) => (
          <li key={s.id} className={i < step || done ? "past" : i === step ? (status === "error" ? "err" : "now") : ""} title={s.title}>
            <span />
          </li>
        ))}
      </ol>

      <div className="demo-body">
        <div className="demo-title">
          <span className={`demo-actor a-${line?.actor ?? cur.actor}`}>{who.icon}</span>
          <div>
            <div className="demo-who">{who.label}</div>
            <div className="demo-h">{cur.title}</div>
          </div>
        </div>
        <AnimatePresence mode="wait">
          {line && (
            <motion.div key={line.text} className={`demo-line a-${line.actor}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {line.text}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="demo-note">{status === "error" ? error : cur.note}</div>
      </div>
    </motion.div>
    </div>
  );
}
