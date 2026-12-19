import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { recorder, sendText } from "../store/controller";
import { useStore } from "../store/useStore";
import { stopReply, unlockAudio } from "../lib/audio";
import { inr } from "../lib/format";

const QUICK = [
  "Aaj kitna aaya?",
  "Kyun?",
  "Offers dikhao",
  "Total kitna dena hoga?",
  "Haan, le lo",
  "Byaaj kam kar do",
  "Mera loan kitna baaki hai?",
];

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </svg>
  );
}

/** S1: generic, unbranded soundbox with a push-to-talk button. */
export function Soundbox() {
  const dashboard = useStore((s) => s.dashboard);
  const wsStatus = useStore((s) => s.wsStatus);
  const caption = useStore((s) => s.caption);
  const alertTick = useStore((s) => s.alertTick);
  const alert = useStore((s) => s.alert);
  const speaking = useStore((s) => s.speaking);
  const aiDisclosed = useStore((s) => s.aiDisclosed);
  const toast = useStore((s) => s.toast);

  const [listening, setListening] = useState(false);
  const [glow, setGlow] = useState(false);
  const [text, setText] = useState("");
  const holding = useRef(false);

  useEffect(() => {
    if (!alertTick) return;
    setGlow(true);
    const t = window.setTimeout(() => setGlow(false), 4500);
    return () => window.clearTimeout(t);
  }, [alertTick]);

  const online = wsStatus === "open";

  const startTalk = async () => {
    if (holding.current || !online) return;
    holding.current = true;
    unlockAudio();
    stopReply();
    setListening(true);
    try {
      await recorder.start();
    } catch (e) {
      holding.current = false;
      setListening(false);
      toast("error", `Mic shuru nahi hua: ${(e as Error).message}. Neeche text se poochiye.`);
    }
  };
  const endTalk = () => {
    if (!holding.current) return;
    holding.current = false;
    setListening(false);
    recorder.stop();
  };

  const submit = (t: string) => {
    unlockAudio();
    stopReply();
    sendText(t);
  };

  const today = dashboard?.sales?.today_paise;
  const role = caption?.role === "user" ? "Aap · You" : caption?.role === "agent" ? "Saathi · Assistant" : "System";

  return (
    <div className="device-wrap">
      <div className={`device ${glow ? "glow" : ""}`}>
        <div className="device-display">
          <div className="status">
            <span className={`led ${online ? "on" : wsStatus === "connecting" ? "warn" : ""}`} />
            {online ? "Online" : wsStatus === "connecting" ? "Jud raha hai…" : "Offline"}
            {listening && <span style={{ color: "#00baf2", marginLeft: "auto" }}>● Sun raha hoon</span>}
            {!listening && speaking && <span style={{ color: "#00baf2", marginLeft: "auto" }}>♪ Bol raha hoon</span>}
          </div>
          <AnimatePresence mode="wait">
            {glow && alert ? (
              <motion.div key="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="amt" style={{ fontSize: 20, lineHeight: "26px" }}>Naya sandesh</div>
                <div className="lbl">Screen dekhiye · new message</div>
              </motion.div>
            ) : (
              <motion.div key="sales" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="amt">{today != null ? `${inr(today)} aaj` : "₹— aaj"}</div>
                <div className="lbl">
                  Aaj ki bikri · today{dashboard?.sales?.txn_today != null ? ` · ${dashboard.sales.txn_today} txns` : ""}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="device-grille" />

        <div className="ptt-zone">
          <AnimatePresence>
            {listening &&
              [0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="ptt-ring"
                  initial={{ scale: 1, opacity: 0.7 }}
                  animate={{ scale: 1.9, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.5, ease: "easeOut" }}
                />
              ))}
          </AnimatePresence>
          <motion.button
            className="ptt"
            disabled={!online}
            animate={listening ? { scale: [1, 1.06, 1] } : { scale: 1 }}
            transition={listening ? { duration: 0.9, repeat: Infinity } : { duration: 0.2 }}
            onPointerDown={(e) => {
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
              void startTalk();
            }}
            onPointerUp={endTalk}
            onPointerCancel={endTalk}
            onLostPointerCapture={endTalk}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                void startTalk();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") endTalk();
            }}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Hold to talk"
          >
            <MicIcon />
            <span>{listening ? "Boliye…" : "Dabakar boliye"}</span>
            <span style={{ fontSize: 9, opacity: 0.8, fontWeight: 500 }}>Hold to talk</span>
          </motion.button>
        </div>
      </div>

      {aiDisclosed && <span className="ai-badge">AI · Main ek AI sahayak hoon · I am an AI assistant</span>}

      <div className="caption-box" aria-live="polite">
        {caption ? (
          <motion.div key={caption.text} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            <div className="who">{role}</div>
            <div className="hi">{caption.text || "…"}</div>
            {caption.digits && caption.digits.length > 0 && (
              <div className="digits">
                {caption.digits.map((d, i) => (
                  <span key={i} className="chip">{d}</span>
                ))}
              </div>
            )}
          </motion.div>
        ) : (
          <div className="muted" style={{ fontSize: 13 }}>
            Button dabaakar Hindi mein poochiye.
            <div className="en">Hold the button and ask in Hindi, or tap a phrase below.</div>
          </div>
        )}
      </div>

      <div className="quick">
        {QUICK.map((q) => (
          <button key={q} className="chip" disabled={!online} onClick={() => submit(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="text-in"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
          setText("");
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ya yahan likhiye · or type here" />
        <button className="btn btn-primary btn-sm" type="submit" disabled={!online || !text.trim()}>
          Bhejein
        </button>
      </form>
    </div>
  );
}
