import { useEffect, useState } from "react";
import { useStore } from "../store/useStore";
import { useTalk } from "../lib/useTalk";
import { translate, useT, type TKey } from "../lib/i18n";

function Mic() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </svg>
  );
}

/** Phone-only mode: Saathi lives in the app. Hold the mic, hear the reply from the phone, read it as a caption. */
export function VoiceDock() {
  const caption = useStore((s) => s.caption);
  const speaking = useStore((s) => s.speaking);
  const screen = useStore((s) => s.screen);
  const step = useStore((s) => s.application?.step);
  const { listening, online, start, end, say } = useTalk();
  const { t } = useT();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [caption?.text]);

  const chips: TKey[] =
    screen === "S8"
      ? ["q.next", step === "INCOME" ? "q.aa" : "q.dl", "q.safe"]
      : screen === "S7" || screen === "S2"
        ? ["q.need"]
        : [];
  const extra: string[] = screen === "S7" ? ["Aaj kitna aaya?"] : screen === "S3" ? ["Total kitna dena hoga?"] : screen === "S4" ? ["Total kitna dena hoga?"] : [];

  return (
    <div className={`vdock ${listening ? "listening" : ""} ${speaking ? "speaking" : ""}`}>
      {caption && caption.role !== "system" && (
        <button className={`vd-cap ${caption.role} ${open ? "open" : ""}`} onClick={() => setOpen((v) => !v)} aria-live="polite">
          <span className="vd-who">{caption.role === "user" ? "🗣" : "✦"}</span>
          <span className="vd-text">{caption.text}</span>
        </button>
      )}
      {typing && (
        <form
          className="vd-type"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) say(text);
            setText("");
            setTyping(false);
          }}
        >
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t("sb.placeholder")} />
          <button className="btn btn-primary btn-sm" disabled={!text.trim()}>{t("sb.send")}</button>
        </form>
      )}
      <div className="vd-row">
        <div className="vd-chips">
          {chips.map((k) => (
            <button key={k} className="chip" disabled={!online} data-demo={k} onClick={() => say(translate("hinglish", k))}>
              {t(k)}
            </button>
          ))}
          {extra.map((s) => (
            <button key={s} className="chip" disabled={!online} onClick={() => say(s)}>{s}</button>
          ))}
          <button className="chip ghost" onClick={() => setTyping((v) => !v)} aria-label={t("vd.type")}>⌨</button>
        </div>
        <button
          className={`vd-mic ${listening ? "down" : ""}`}
          disabled={!online}
          aria-label={t("vd.hold")}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
            void start();
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
              e.preventDefault();
              void start();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") end();
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Mic />
          {listening && <span className="vd-ring" />}
        </button>
      </div>
      <div className="vd-hint">{listening ? t("vd.listening") : speaking ? t("vd.speaking") : t("vd.hold")}</div>
    </div>
  );
}

/** Lights up the element Saathi is talking about (ui.guide), and scrolls it into view. */
export function useGuideSpot() {
  const guide = useStore((s) => s.guide);
  useEffect(() => {
    if (!guide) return;
    let el: HTMLElement | null = null;
    const find = window.setTimeout(() => {
      el = document.querySelector<HTMLElement>(`.phone [data-guide="${CSS.escape(guide.target)}"]`);
      if (!el) return;
      el.classList.add("guide-on");
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 350);
    const off = window.setTimeout(() => el?.classList.remove("guide-on"), 7000);
    return () => {
      window.clearTimeout(find);
      window.clearTimeout(off);
      el?.classList.remove("guide-on");
    };
  }, [guide]);
}
