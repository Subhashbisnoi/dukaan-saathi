import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { recorder, sendText } from "../store/controller";
import { useStore } from "../store/useStore";
import { stopReply, unlockAudio } from "../lib/audio";
import { groupIndian } from "../lib/format";
import { QUICK, quickLabel, useT } from "../lib/i18n";
import { wf } from "../store/workflow";


function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </svg>
  );
}


/* Seven-segment digit geometry (10×18 cell). */
const SEG: Record<string, [number, number, number, number]> = {
  a: [2, 0.4, 6, 1.6],
  b: [8, 2.2, 1.6, 5.8],
  c: [8, 10, 1.6, 5.8],
  d: [2, 16, 6, 1.6],
  e: [0.4, 10, 1.6, 5.8],
  f: [0.4, 2.2, 1.6, 5.8],
  g: [2, 8.2, 6, 1.6],
};
const DIGIT: Record<string, string> = {
  "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg",
  "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", " ": "",
};
const SLOTS = 7; // up to 99,99,999

/** Rupee amount on a segment LCD, with unlit "8" ghosts like real hardware. */
function SevenSeg({ value }: { value: number | null | undefined }) {
  const rupees = value != null ? groupIndian(Math.round(value / 100)) : "";
  const digits = value != null ? rupees.replace(/,/g, "") : "-".repeat(4);
  const pad = Math.max(0, SLOTS - digits.length);
  const chars = (" ".repeat(pad) + digits).split("");
  // comma positions (Indian grouping) counted from the right
  const commaAfter = new Set<number>();
  if (value != null) {
    let seen = 0;
    for (let i = rupees.length - 1; i >= 0; i--) {
      if (rupees[i] === ",") commaAfter.add(chars.length - seen - 1);
      else seen++;
    }
  }
  const cellW = 13;
  const w = 12 + chars.length * cellW;
  return (
    <svg className="seg" viewBox={`0 0 ${w} 20`} role="img" aria-label={value != null ? `₹${rupees}` : "no data"}>
      <text x="0" y="15" className="seg-rupee">₹</text>
      {chars.map((ch, i) => {
        const lit = DIGIT[ch] ?? "";
        const x = 12 + i * cellW;
        return (
          <g key={i} transform={`translate(${x} 1) skewX(-6)`}>
            {Object.entries(SEG).map(([k, [sx, sy, sw, sh]]) => (
              <rect key={k} x={sx} y={sy} width={sw} height={sh} rx={0.8} className={lit.includes(k) ? "on" : "off"} />
            ))}
            {i < chars.length - 1 && (
              <rect x={10.6} y={16.4} width={1.4} height={1.4} rx={0.7} className={commaAfter.has(i) ? "on" : "off"} />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/* 3D cube geometry (px) */
const WIDTH = 250;
const HEIGHT = 262;
const DEPTH = 150;
const BACK_ANGLE = 152; // 3/4 view of the merchant side
const FRONT_ANGLE = -28; // 3/4 view of the customer side
const SLICES = Array.from({ length: Math.floor(DEPTH / 2) + 1 }, (_, i) => -DEPTH / 2 + i * 2);
const PTT_SLICES = Array.from({ length: 7 }, (_, i) => i * 1.5);

/** Decorative QR-like pattern. Not a valid or scannable QR code. */
function FakeQr() {
  const n = 25;
  const cells: JSX.Element[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const inFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = rnd();
      if (!inFinder(x, y) && r > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} />);
    }
  const finder = (x: number, y: number) => (
    <g key={`f${x}${y}`}>
      <rect x={x} y={y} width={7} height={7} />
      <rect x={x + 1} y={y + 1} width={5} height={5} fill="#fff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} />
    </g>
  );
  return (
    <svg className="fake-qr" viewBox={`-1 -1 ${n + 2} ${n + 2}`} aria-hidden shapeRendering="crispEdges">
      <rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" />
      <g fill="#111">
        {cells}
        {finder(0, 0)}
        {finder(n - 7, 0)}
        {finder(0, n - 7)}
      </g>
    </svg>
  );
}

function SignalIcon({ on }: { on: boolean }) {
  return (
    <svg className="lcd-sig" viewBox="0 0 14 10" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 3.5} y={8 - i * 2.4} width={2.4} height={2 + i * 2.4} className={on ? "on" : "off"} />
      ))}
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg className="lcd-bat" viewBox="0 0 20 10" aria-hidden>
      <rect x={0.5} y={0.5} width={17} height={9} rx={1.5} fill="none" stroke="currentColor" />
      <rect x={18} y={3} width={1.6} height={4} fill="currentColor" />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={2 + i * 5.2} y={2.2} width={4.2} height={5.6} fill="currentColor" />
      ))}
    </svg>
  );
}

/** S1: Paytm-style QR cube soundbox (white QR face, blue body, top keys) with a segment LCD and a push-to-talk top key. */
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
  const { t, lang } = useT();
  // 3D view: "back" = merchant side (sales display), "front" = customer side (QR)
  const [side, setSide] = useState<"back" | "front">("back");
  const [spin, setSpin] = useState(BACK_ANGLE);
  const drag = useRef<{ x: number; a: number } | null>(null);
  const turnTo = (v: "back" | "front") => {
    setSide(v);
    setSpin((cur) => {
      const target = v === "back" ? BACK_ANGLE : FRONT_ANGLE;
      return target + 360 * Math.round((cur - target) / 360);
    });
  };

  useEffect(() => {
    if (!alertTick) return;
    setGlow(true);
    turnTo("back"); // alerts show on the merchant-side display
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
    wf.micStart();
    try {
      await recorder.start();
    } catch (e) {
      holding.current = false;
      setListening(false);
      toast("error", t("sb.micErr", { msg: (e as Error).message }));
      wf.error("MIC", (e as Error).message);
    }
  };
  const endTalk = () => {
    if (!holding.current) return;
    holding.current = false;
    setListening(false);
    recorder.stop();
    wf.micStop();
  };

  const submit = (t: string) => {
    unlockAudio();
    stopReply();
    sendText(t);
  };

  const today = dashboard?.sales?.today_paise;
  const role = caption?.role === "user" ? t("role.user") : caption?.role === "agent" ? t("role.agent") : t("role.system");

  return (
    <div className="device-wrap">
      <div
        className={`scene ${glow ? "glow" : ""} ${listening ? "listening" : ""} ${drag.current ? "dragging" : ""}`}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest(".ptt")) return;
          drag.current = { x: e.clientX, a: spin };
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          setSpin(drag.current.a + (e.clientX - drag.current.x) * 0.6);
        }}
        onPointerUp={() => {
          if (!drag.current) return;
          drag.current = null;
          // snap to whichever side is nearer to the current angle
          const near = (target: number) => target + 360 * Math.round((spin - target) / 360);
          const b = near(BACK_ANGLE);
          const f = near(FRONT_ANGLE);
          const toBack = Math.abs(spin - b) <= Math.abs(spin - f);
          setSide(toBack ? "back" : "front");
          setSpin(toBack ? b : f);
        }}
      >
        <div className="floor-shadow" aria-hidden />
        <div className="cube3d" style={{
            transform: `rotateX(-24deg) rotateY(${spin}deg)`,
            ["--w" as string]: `${WIDTH}px`,
            ["--h" as string]: `${HEIGHT}px`,
            ["--d" as string]: `${DEPTH}px`,
          }}>
          {/* rounded body: stacked slices, blue front half, navy back half */}
          {SLICES.map((z) => (
            <div
              key={z}
              className={`slice ${z > -DEPTH * 0.1 ? "s-blue" : "s-navy"}`}
              style={{ transform: `translateZ(${z}px)` }}
              aria-hidden
            />
          ))}

          {/* FRONT: customer side, QR plate */}
          <div className="plate plate-front" style={{ transform: `translateZ(${DEPTH / 2 + 1}px)` }} aria-hidden={side !== "front"}>
            <div className="grille grille-l" />
            <div className="grille grille-r" />
            <div className="face-brand">
              <div className="face-wordmark"><span className="b-pay">Pay</span><span className="b-tm">tm</span></div>
              <div className="accepted">Accepted Here</div>
            </div>
            <div className="face-scan">Scan &amp; Pay using any UPI App</div>
            <FakeQr />
            <div className="face-upi">UPI ID: demo.merchant@upi</div>
            <div className="face-rails"><span>BHIM</span><i /><span>UPI</span></div>
          </div>

          {/* BACK: merchant side, sales display */}
          <div className="plate plate-back" style={{ transform: `rotateY(180deg) translateZ(${DEPTH / 2 + 1}px)` }}>
            <div className="back-label">{t("sb.backLabel")}</div>
            <div className="device-lcd">
              <div className="lcd-top">
                <SignalIcon on={online} />
                <span className={`lcd-ico ${online ? "on" : ""}`}>4G</span>
                <span className={`lcd-ico ${listening ? "on blink" : ""}`}>MIC</span>
                <span className={`lcd-ico ${speaking && !listening ? "on" : ""}`}>♪</span>
                <span className={`lcd-ico ${glow && alert ? "on blink" : ""}`}>✉</span>
                <BatteryIcon />
              </div>
              <SevenSeg value={glow && alert ? null : today} />
              <div className="lcd-sub">
                {listening
                  ? t("lcd.listening")
                  : speaking
                    ? t("lcd.speaking")
                    : glow && alert
                      ? t("lcd.alert")
                      : online
                        ? `${t("lcd.sales")}${dashboard?.sales?.txn_today != null ? ` · ${t("lcd.txn", { n: dashboard.sales.txn_today })}` : ""}`
                        : wsStatus === "connecting"
                          ? t("lcd.connecting")
                          : t("lcd.offline")}
              </div>
            </div>
            <div className="back-vents" />
            <div className="back-brand"><span className="b-pay">Pay</span><span className="b-tm">tm</span> Soundbox</div>
          </div>

          {/* TOP deck: keys, with a raised talk key */}
          <div className="top-deck" style={{ transform: `translateY(${-HEIGHT / 2 - 0.5}px) rotateX(90deg)` }}>
            <span className="key k1">−</span>
            <span className="key k2">+</span>
            <span className="key k3">↺</span>
            <span className={`deck-led ${online ? "on" : wsStatus === "connecting" ? "warn" : ""}`} />
            <div
              className={`ptt ${listening ? "down" : ""} ${!online ? "disabled" : ""}`}
              role="button"
              tabIndex={0}
              aria-disabled={!online}
              aria-label={t("sb.talk")}
              onPointerDown={(e) => {
                e.stopPropagation();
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
            >
              {PTT_SLICES.map((i) => (
                <span key={i} className="ptt-slice" style={{ transform: `translateZ(${i}px)` }} />
              ))}
              <span className="ptt-cap">
                <MicIcon />
              </span>
              {listening && <span className="ptt-ring" />}
            </div>
          </div>
        </div>
      </div>

      <div className="side-toggle" role="tablist" aria-label="Soundbox side">
        <button role="tab" aria-selected={side === "back"} className={side === "back" ? "on" : ""} onClick={() => turnTo("back")}>
          {t("side.back")}<span>{t("side.back.sub")}</span>
        </button>
        <button role="tab" aria-selected={side === "front"} className={side === "front" ? "on" : ""} onClick={() => turnTo("front")}>
          {t("side.front")}<span>{t("side.front.sub")}</span>
        </button>
      </div>

      <div className="ptt-hint">
        <span className="arrow">▲</span> {listening ? t("hint.listening") : t("hint.idle")}
        <span className="en">{t("hint.drag")}</span>
      </div>

      {aiDisclosed && <span className="ai-badge">{t("sb.ai")}</span>}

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
          <div className="muted" style={{ fontSize: 13 }}>{t("sb.empty")}</div>
        )}
      </div>

      <div className="quick">
        {QUICK.map((q) => (
          <button key={q.send} className="chip" disabled={!online} onClick={() => submit(q.send)} title={q.send}>
            {quickLabel(lang, q)}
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
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("sb.placeholder")} />
        <button className="btn btn-primary btn-sm" type="submit" disabled={!online || !text.trim()}>
          {t("sb.send")}
        </button>
      </form>
    </div>
  );
}
