// Live orchestration trace for the judge-facing Workflow view.
// Fed by the same socket events the app already receives (see controller.ts) plus the mic / text / tap entry
// points. Nothing here talks to the backend; it only records what the orchestrator reports, with timings.
import { create } from "zustand";
import { useStore } from "./useStore";

export type NodeId = "mic" | "asr" | "intent" | "orch" | "tools" | "compose" | "guard" | "tts" | "ledger";
export type NodeStatus = "idle" | "running" | "done" | "skipped" | "error";
export type NodeState = { status: NodeStatus; ms?: number; detail?: string; at?: number };
export type TurnSource = "voice" | "text" | "tap" | "alert";

export type Turn = {
  id: number;
  source: TurnSource;
  label: string;
  startedAt: number;
  endedAt?: number;
  nodes: Record<NodeId, NodeState>;
  tools: { name: string; ms: number | null; at: number }[];
  intent?: string;
  total?: number;
};

export type JourneyState =
  | "IDLE" | "ALERTED" | "ASKED" | "OFFERS" | "APPLYING" | "KYC" | "APPROVED" | "KFS" | "KFS_ACKED" | "CONSENTED" | "CONFIRMED" | "OTP" | "BOOKED"
  | "RISK" | "HANDOFF" | "DECLINED" | "CANCELLED";
export const JOURNEY: JourneyState[] = ["IDLE", "ASKED", "OFFERS", "APPLYING", "KYC", "APPROVED", "KFS", "KFS_ACKED", "CONSENTED", "CONFIRMED", "OTP", "BOOKED"];

export type WfEvent = { id: number; at: number; node: NodeId | "journey" | "nightly"; text: string; tone?: "ok" | "warn" | "bad" };

export type NightlyStep = "data" | "forecast" | "gap" | "suitability" | "alert" | "deliver";
export const NIGHTLY: NightlyStep[] = ["data", "forecast", "gap", "suitability", "alert", "deliver"];
export type Nightly = {
  status: "idle" | "running" | "done" | "error";
  step: number; // index into NIGHTLY of the step in progress
  startedAt?: number;
  ms?: number;
  alerts?: number;
  flags?: number;
  delivered?: boolean;
};

type WfState = {
  turn: Turn | null;
  history: Turn[];
  events: WfEvent[];
  journey: JourneyState;
  journeyAt: Partial<Record<JourneyState, number>>;
  nightly: Nightly;
};

export const NODES: NodeId[] = ["mic", "asr", "intent", "orch", "tools", "compose", "guard", "tts", "ledger"];
const idle = (): Record<NodeId, NodeState> => Object.fromEntries(NODES.map((n) => [n, { status: "idle" }])) as Record<NodeId, NodeState>;

export const useWorkflow = create<WfState>(() => ({
  turn: null,
  history: [],
  events: [],
  journey: "IDLE",
  journeyAt: {},
  nightly: { status: "idle", step: 0 },
}));

let seq = 1;
let turnSeq = 1;
const W = () => useWorkflow.getState();
const setW = useWorkflow.setState;
const EVENTS_MAX = 60;

function log(node: WfEvent["node"], text: string, tone?: WfEvent["tone"]) {
  setW((s) => ({ events: [...s.events, { id: seq++, at: Date.now(), node, text, tone }].slice(-EVENTS_MAX) }));
}

function patch(node: NodeId, st: Partial<NodeState>) {
  setW((s) => {
    if (!s.turn) return {};
    const prev = s.turn.nodes[node];
    return { turn: { ...s.turn, nodes: { ...s.turn.nodes, [node]: { ...prev, ...st, at: st.status ? Date.now() : prev.at } } } };
  });
}

function begin(source: TurnSource, label: string) {
  finish();
  const nodes = idle();
  if (source !== "voice") {
    nodes.mic = { status: "skipped" };
    nodes.asr = { status: "skipped" };
  }
  if (source === "tap" || source === "alert") nodes.intent = { status: "skipped" };
  setW({ turn: { id: turnSeq++, source, label, startedAt: Date.now(), nodes, tools: [] } });
}

/** Move the live turn into history once it has finished speaking. */
function finish() {
  const t = W().turn;
  if (!t || t.endedAt) return;
  const ended = { ...t, endedAt: Date.now() };
  setW((s) => ({ turn: null, history: [ended, ...s.history].slice(0, 8) }));
}

const short = (s: string, n = 64) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------- entry points ----------
export const wf = {
  micStart() {
    begin("voice", "Voice question");
    patch("mic", { status: "running", detail: "push-to-talk held" });
    log("mic", "Mic open on Soundbox (push-to-talk)");
  },
  micStop() {
    if (!W().turn) return;
    patch("mic", { status: "done", detail: "audio sent" });
    patch("asr", { status: "running", detail: "transcribing…" });
    log("asr", "Audio streamed → speech-to-text");
  },
  text(text: string) {
    begin("text", short(`“${text}”`, 48));
    patch("intent", { status: "running" });
    log("intent", `Typed: “${short(text, 48)}”`);
  },
  tap(action: string) {
    begin("tap", `Screen tap: ${action}`);
    patch("orch", { status: "running", detail: `ui action ${action}` });
    log("orch", `App tap → ${action}`);
  },

  // ---------- socket events ----------
  alert() {
    begin("alert", "Proactive alert (nightly job)");
    patch("orch", { status: "running", detail: "push alert to Soundbox" });
    log("orch", "Nightly alert pushed to the live session", "warn");
    setW((s) => (s.nightly.status === "done" || s.nightly.status === "running" ? { nightly: { ...s.nightly, delivered: true } } : {}));
  },
  transcript(text: string) {
    if (/loan chahiye|paise chahiye/i.test(text) && W().journey === "IDLE") journey("ASKED");
    if (!W().turn) begin("voice", "Voice question");
    const t = W().turn!;
    if (t.source === "voice") {
      patch("mic", { status: "done" });
      patch("asr", { status: "done", detail: `“${short(text, 56)}”` });
      log("asr", `Transcript: “${short(text, 56)}”`, "ok");
    }
    patch("intent", { status: "running", detail: "classifying…" });
  },
  decision(kind: string, source: string, choice: string, score: number | null, ms: number | null) {
    if (!W().turn) begin("text", "Turn");
    const conf = score != null ? ` · ${score.toFixed(2)}` : "";
    if (kind === "intent") {
      patch("intent", { status: "done", ms: ms ?? undefined, detail: `${choice} (${source}${conf})` });
      setW((s) => (s.turn ? { turn: { ...s.turn, intent: choice } } : {}));
      patch("orch", { status: "running", detail: `route ${choice}` });
      log("intent", `${source === "jev" ? "Jev" : "Rules"} → ${choice}${conf}${ms != null ? ` in ${ms}ms` : ""}`, source === "jev" ? "ok" : "warn");
    } else {
      patch("orch", { status: "running", detail: `${kind} check → ${choice}` });
      log("orch", `${kind} check (${source}) → ${choice}${conf}`, "ok");
    }
  },
  tool(name: string, ms: number | null) {
    if (!W().turn) begin("tap", "Turn");
    patch("orch", { status: "running" });
    setW((s) => (s.turn ? { turn: { ...s.turn, tools: [...s.turn.tools, { name, ms, at: Date.now() }] } } : {}));
    patch("tools", { status: "running", detail: `${name}()` });
    log("tools", `${name}()${ms != null ? ` · ${ms}ms` : ""}`, "ok");
  },
  guard(ok: boolean, action: string | null, violations: number) {
    if (!W().turn) return;
    patch("compose", { status: "done", detail: action === "template" ? "template reply" : "LLM reply" });
    patch("guard", {
      status: ok ? "done" : "error",
      detail: ok ? `numbers ✓ · ${action ?? "pass"}` : `${violations} violation(s) · ${action ?? "blocked"}`,
    });
    log("guard", ok ? `Guardrails passed (${action ?? "pass"})` : `Guardrail caught ${violations} issue(s) → ${action ?? "blocked"}`, ok ? "ok" : "bad");
  },
  reply(text: string, hasAudio = true) {
    if (!W().turn) begin("alert", "Agent message");
    const t = W().turn!;
    patch("orch", { status: "done" });
    patch("tools", t.tools.length ? { status: "done", detail: t.tools.map((x) => x.name).join(", ") } : { status: "skipped", detail: "no tool needed" });
    if (t.nodes.compose.status !== "done") patch("compose", { status: "done", detail: "reply ready" });
    if (t.nodes.guard.status === "idle") patch("guard", { status: "skipped", detail: "fixed system text" });
    patch("tts", { status: "running", detail: `“${short(text, 56)}”` });
    log("tts", `Speaking on Soundbox: “${short(text, 56)}”`);
    const id = W().turn?.id;
    // No audio (TTS degraded) or autoplay blocked: don't leave the turn hanging.
    window.setTimeout(() => {
      if (W().turn?.id === id && W().turn?.nodes.tts.status === "running") wf.speakingDone();
    }, hasAudio ? 15000 : 600);
  },
  latency(stages: Record<string, number>) {
    if (!W().turn) return;
    if (stages.asr != null) patch("asr", { ms: stages.asr });
    if (stages.intent != null) patch("intent", { ms: stages.intent });
    if (stages["tools+llm"] != null) patch("orch", { ms: stages["tools+llm"] });
    if (stages.total != null) setW((s) => (s.turn ? { turn: { ...s.turn, total: stages.total } } : {}));
  },
  speakingDone() {
    const t = W().turn;
    if (!t || t.nodes.tts.status !== "running") return;
    patch("tts", { status: "done" });
    window.setTimeout(() => {
      if (W().turn?.id === t.id) finish();
    }, 1800);
  },
  ledger(type: string, seqNo: number) {
    if (W().turn) patch("ledger", { status: "done", detail: `#${seqNo} ${type}` });
    log("ledger", `Ledger #${seqNo} ${type} (hash-chained)`, "ok");
    const j = JOURNEY_FROM_LEDGER[type];
    if (j) journey(j);
  },
  pii(items: string, where: string) {
    log("guard", `PII shield: ${items} masked${where ? ` (${short(where, 50)})` : ""}`, "ok");
  },
  screen(screen: string) {
    if (screen === "S3") journey("OFFERS");
    else if (screen === "S2" && W().journey === "IDLE") journey("ASKED");
  },
  error(code: string, message: string) {
    if (W().turn) {
      const running = NODES.find((n) => W().turn!.nodes[n].status === "running") ?? "orch";
      patch(running, { status: "error", detail: code || message });
    }
    log("orch", `Error ${code}: ${short(message, 60)}`, "bad");
    if (code === "NOT_SUITABLE") journey("RISK");
  },

  // ---------- nightly batch ----------
  nightlyStart() {
    setW({ nightly: { status: "running", step: 0, startedAt: Date.now() } });
    log("nightly", "Nightly batch started");
    const tick = () => {
      const n = W().nightly;
      if (n.status !== "running") return;
      if (n.step < NIGHTLY.indexOf("alert")) {
        setW({ nightly: { ...n, step: n.step + 1 } });
        window.setTimeout(tick, 500);
      }
    };
    window.setTimeout(tick, 500);
  },
  nightlyDone(alerts: number, flags: number) {
    const n = W().nightly;
    setW({ nightly: { ...n, status: "done", step: NIGHTLY.length - 1, alerts, flags, ms: n.startedAt ? Date.now() - n.startedAt : undefined } });
    log("nightly", `Nightly done: ${alerts} alert(s), ${flags} risk flag(s)`, alerts ? "warn" : "ok");
  },
  nightlyFail(msg: string) {
    setW((s) => ({ nightly: { ...s.nightly, status: "error" } }));
    log("nightly", `Nightly failed: ${short(msg, 60)}`, "bad");
  },

  reset() {
    setW({ turn: null, history: [], events: [], journey: "IDLE", journeyAt: {}, nightly: { status: "idle", step: 0 } });
  },
};

const JOURNEY_FROM_LEDGER: Record<string, JourneyState> = {
  ALERT_SHOWN: "ASKED",
  OFFER_SELECTED: "OFFERS",
  APP_STARTED: "APPLYING",
  DIGILOCKER_CONSENT: "APPLYING",
  KYC_VERIFIED: "KYC",
  LENDER_APPROVED: "APPROVED",
  KFS_PLAYED: "KFS",
  KFS_COMPREHENSION: "KFS_ACKED",
  CONSENT_GIVEN: "CONSENTED",
  CONFIRM_TAP: "CONFIRMED",
  OTP_VERIFIED: "OTP",
  LOAN_BOOKED: "BOOKED",
  LOAN_CANCELLED: "CANCELLED",
  NO_OFFER_RISK_GUARD: "RISK",
  HANDOFF: "HANDOFF",
  DECLINED: "DECLINED",
};

function journey(j: JourneyState) {
  if (W().journey === j) return;
  setW((s) => ({ journey: j, journeyAt: { ...s.journeyAt, [j]: Date.now() } }));
  log("journey", `Loan journey → ${j}`, j === "RISK" || j === "HANDOFF" || j === "CANCELLED" ? "warn" : "ok");
}

// TTS finishes when the reply audio stops playing.
useStore.subscribe((s, prev) => {
  if (prev.speaking && !s.speaking) wf.speakingDone();
  if (prev.merchantId !== s.merchantId) wf.reset();
});
