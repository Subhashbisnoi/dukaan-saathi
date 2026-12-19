import { useEffect, useRef, useState } from "react";
import { runNightly } from "../store/controller";
import { useStore } from "../store/useStore";
import {
  JOURNEY,
  NIGHTLY,
  NODES,
  useWorkflow,
  type JourneyState,
  type NightlyStep,
  type NodeId,
  type NodeState,
  type Turn,
  type WfEvent,
} from "../store/workflow";
import { pctFrac, inr } from "../lib/format";

const META: Record<NodeId, { title: string; tech: string; icon: string }> = {
  mic: { title: "Soundbox mic", tech: "Push-to-talk on the merchant side", icon: "🎙" },
  asr: { title: "Speech → text", tech: "OpenAI ASR, fallback model on failure", icon: "≋" },
  intent: { title: "Intent router", tech: "Jev classifier · regex rules as fallback", icon: "⑂" },
  orch: { title: "Orchestrator", tech: "Conversation state machine", icon: "◎" },
  tools: { title: "Tools", tech: "Sales · forecast · offers · KFS · loan", icon: "⚙" },
  compose: { title: "Reply composer", tech: "OpenAI chat · fixed templates for money facts", icon: "✎" },
  guard: { title: "Guardrails", tech: "₹ figures checked against tool facts · IDs/OTPs masked before AI", icon: "⛨" },
  tts: { title: "Text → speech", tech: "OpenAI TTS → Soundbox speaker", icon: "🔊" },
  ledger: { title: "Consent ledger", tech: "Append-only, hash-chained audit log", icon: "⛓" },
};

const JOURNEY_LABEL: Record<JourneyState, string> = {
  IDLE: "Idle",
  ALERTED: "Alert",
  ASKED: "Asked / alert",
  OFFERS: "Offers",
  APPLYING: "Applying",
  KYC: "KYC done",
  APPROVED: "Approved",
  KFS: "KFS read",
  KFS_ACKED: "Understood",
  CONSENTED: "Consent",
  CONFIRMED: "Confirm",
  OTP: "OTP",
  BOOKED: "Booked",
  RISK: "Risk guard",
  HANDOFF: "Human handoff",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
};
const EXITS: JourneyState[] = ["RISK", "HANDOFF", "DECLINED", "CANCELLED"];

const SOURCE_LABEL: Record<Turn["source"], string> = { voice: "voice", text: "typed", tap: "app tap", alert: "proactive" };

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function StatusDot({ st, icon }: { st: NodeState; icon: string }) {
  return (
    <span className={`wf-dot ${st.status}`}>
      {st.status === "done" ? "✓" : st.status === "error" ? "!" : icon}
    </span>
  );
}

function Pipeline({ turn }: { turn: Turn | null }) {
  const device = useStore((s) => s.device);
  const journey = useWorkflow((s) => s.journey);
  const nodes = turn?.nodes;
  return (
    <div className="wf-pipe">
      {NODES.map((id, i) => {
        const st: NodeState = nodes?.[id] ?? { status: "idle" };
        const next = i < NODES.length - 1 ? (nodes?.[NODES[i + 1]] ?? { status: "idle" }) : null;
        const flowing = !!next && (next.status === "running" || (st.status === "done" && next.status === "done"));
        const m = id === "mic" && device === "phone" ? { ...META.mic, title: "Phone mic", tech: "Push-to-talk inside the Paytm for Business app" }
          : id === "tts" && device === "phone" ? { ...META.tts, tech: "OpenAI TTS → phone speaker" } : META[id];
        return (
          <div key={id} className={`wf-node ${st.status}`}>
            <div className="wf-rail">
              <StatusDot st={st} icon={m.icon} />
              {next && <span className={`wf-line ${flowing ? "flow" : ""} ${next.status === "running" ? "live" : ""}`} />}
            </div>
            <div className="wf-card">
              <div className="wf-card-h">
                <b>{m.title}</b>
                {id === "orch" && <span className="wf-chip">state: {journey}</span>}
                <span className="spacer" />
                {st.status === "running" && <span className="wf-run">running</span>}
                {st.status === "skipped" && <span className="wf-skip">skipped</span>}
                {st.ms != null && <span className="wf-ms">{st.ms}ms</span>}
              </div>
              <div className="wf-tech">{m.tech}</div>
              {id === "tools" && turn && turn.tools.length > 0 ? (
                <div className="wf-tools">
                  {turn.tools.map((t, k) => (
                    <span key={k} className="wf-tool">
                      {t.name}()<i>{t.ms != null ? `${t.ms}ms` : ""}</i>
                    </span>
                  ))}
                </div>
              ) : (
                st.detail && <div className={`wf-detail ${st.status === "error" ? "bad" : ""}`}>{st.detail}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Journey() {
  const journey = useWorkflow((s) => s.journey);
  const at = useWorkflow((s) => s.journeyAt);
  const exited = EXITS.includes(journey);
  return (
    <div className="wf-journey">
      <div className="wf-steps">
        {JOURNEY.map((j, i) => {
          // Only tick states this session actually passed through (some paths skip steps, e.g. no alert).
          const cls = journey === j ? "on" : at[j] || (j === "IDLE" && journey !== "IDLE") ? "past" : "";
          return (
            <span key={j} className="wf-step-wrap">
              <span className={`wf-step ${cls}`} title={at[j] ? new Date(at[j]!).toLocaleTimeString() : undefined}>
                {cls === "past" && "✓ "}
                {JOURNEY_LABEL[j]}
              </span>
              {i < JOURNEY.length - 1 && <span className="wf-arrow">→</span>}
            </span>
          );
        })}
      </div>
      <div className="wf-exits">
        <span className="cap">Safe exits:</span>
        {EXITS.map((j) => (
          <span key={j} className={`wf-exit ${journey === j ? "on" : ""}`}>{JOURNEY_LABEL[j]}</span>
        ))}
      </div>
      {exited && <div className="wf-detail warn">Journey stopped safely at {JOURNEY_LABEL[journey]}: no loan is pushed.</div>}
    </div>
  );
}

const NIGHTLY_META: Record<NightlyStep, string> = {
  data: "Sales data",
  forecast: "Forecast",
  gap: "Gap classifier",
  suitability: "Suitability",
  alert: "Alert queue",
  deliver: "Soundbox",
};

function NightlyFlow() {
  const n = useWorkflow((s) => s.nightly);
  const d = useStore((s) => s.dashboard);
  const g = d?.gap;
  const f = d?.forecast;
  const detail: Record<NightlyStep, string> = {
    data: f?.history?.length ? `${f.history.length} days of UPI inflows` : "UPI inflows",
    forecast: f ? `${f.model_version}${f.mape != null ? ` · MAPE ${pctFrac(f.mape)}` : ""}` : "—",
    gap: g ? `rules ${g.rule_class} · Jev ${g.jev_class ?? "—"} → ${g.final_class}` : "—",
    suitability: g?.suitability
      ? g.suitability.passed
        ? `passed${g.suitability.need_paise ? ` · need ${inr(g.suitability.need_paise)}` : ""}`
        : "blocked (no offer)"
      : g?.final_class === "NONE"
        ? "no gap, nothing to check"
        : "—",
    alert: n.status === "done" ? `${n.alerts ?? 0} alert(s) · ${n.flags ?? 0} flag(s)` : "queued if suitable",
    deliver: n.delivered ? "pushed to live Soundbox" : "on next session / live push",
  };
  return (
    <div className="wf-nightly">
      <div className="wf-nsteps">
        {NIGHTLY.map((s, i) => {
          const state =
            n.status === "idle"
              ? ""
              : n.status === "error" && i === n.step
                ? "error"
                : n.status === "running"
                  ? i < n.step ? "done" : i === n.step ? "running" : ""
                  : s === "deliver" && !n.delivered ? "" : "done";
          return (
            <div key={s} className={`wf-nstep ${state}`}>
              <span className="n">{state === "done" ? "✓" : i + 1}</span>
              <b>{NIGHTLY_META[s]}</b>
              <small>{detail[s]}</small>
            </div>
          );
        })}
      </div>
      <div className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
        <span className="cap">
          {n.status === "running" ? "Running…" : n.status === "done" ? `Finished${n.ms != null ? ` in ${n.ms}ms` : ""}` : n.status === "error" ? "Failed" : "Runs every night; trigger it for the demo."}
        </span>
        <button className="btn btn-secondary btn-sm" onClick={() => void runNightly()} disabled={n.status === "running"}>
          ▶ Run nightly
        </button>
      </div>
    </div>
  );
}

const NODE_TAG: Record<WfEvent["node"], string> = {
  mic: "MIC", asr: "ASR", intent: "INTENT", orch: "ORCH", tools: "TOOL", compose: "LLM", guard: "GUARD", tts: "TTS",
  ledger: "LEDGER", journey: "STATE", nightly: "BATCH",
};

function Trace() {
  const events = useWorkflow((s) => s.events);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length]);
  const t0 = events[0]?.at ?? 0;
  return (
    <div className="wf-trace" ref={box}>
      {events.length === 0 && <div className="cap">Events appear here as the agent works.</div>}
      {events.map((e) => (
        <div key={e.id} className={`wf-ev ${e.tone ?? ""}`}>
          <span className="t">+{((e.at - t0) / 1000).toFixed(2)}s</span>
          <span className={`k k-${e.node}`}>{NODE_TAG[e.node]}</span>
          <span className="x">{e.text}</span>
        </div>
      ))}
    </div>
  );
}

/** Judge-facing live view of how one turn is orchestrated, the loan journey and the nightly batch. */
export function Workflow() {
  const turn = useWorkflow((s) => s.turn);
  const history = useWorkflow((s) => s.history);
  const shown = turn ?? history[0] ?? null;
  const live = !!turn && !turn.endedAt;
  const now = useNow(live);
  const elapsed = shown ? (shown.total ?? ((shown.endedAt ?? now) - shown.startedAt)) : null;

  return (
    <div className="panel wf">
      <div className="panel-h">
        <h3>Live orchestration</h3>
        <span className={`wf-live ${live ? "on" : ""}`}>{live ? "● running" : "○ idle"}</span>
        <span className="spacer" />
        {shown && (
          <span className="cap">
            turn #{shown.id} · {SOURCE_LABEL[shown.source]}
            {shown.intent ? ` · ${shown.intent}` : ""}
            {elapsed != null ? ` · ${elapsed}ms` : ""}
          </span>
        )}
      </div>
      <div className="panel-body wf-body">
        <section>
          <div className="wf-sec">
            One turn, end to end{shown && <span className="cap"> · {shown.label}</span>}
          </div>
          {!shown && <div className="cap" style={{ marginBottom: 6 }}>Hold the Soundbox key, tap a quick question, or run the nightly job to see the agent work.</div>}
          <Pipeline turn={shown} />
        </section>

        <section>
          <div className="wf-sec">Loan journey (state machine)</div>
          <Journey />
        </section>

        <section>
          <div className="wf-sec">Nightly batch: forecast → alert</div>
          <NightlyFlow />
        </section>

        {history.length > 0 && (
          <section>
            <div className="wf-sec">Recent turns</div>
            <div className="wf-hist">
              {history.slice(0, 5).map((h) => (
                <div key={h.id} className="wf-hrow">
                  <span className="mono">#{h.id}</span>
                  <span className="lb">{h.label}</span>
                  <span className="cap">{h.intent ?? SOURCE_LABEL[h.source]}</span>
                  <span className="cap">{h.tools.length} tool{h.tools.length === 1 ? "" : "s"}</span>
                  <span className="mono">{h.total ?? (h.endedAt ? h.endedAt - h.startedAt : "—")}ms</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="wf-sec">Event trace</div>
          <Trace />
        </section>
      </div>
    </div>
  );
}
