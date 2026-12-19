import { useEffect, useRef, useState } from "react";
import { useStore, type FeedItem } from "../store/useStore";

const STAGES = ["asr", "intent", "tools", "llm", "guard", "tts"];

function ProbBars({ probs, choice }: { probs: Record<string, number>; choice: string }) {
  const entries = Object.entries(probs)
    .filter(([, v]) => typeof v === "number" && Number.isFinite(v))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  if (!entries.length) return null;
  return (
    <div className="col" style={{ gap: 3 }}>
      {entries.map(([k, v]) => (
        <div className="bar-row" key={k}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: k === choice ? 700 : 500 }} title={k}>{k}</span>
          <div className={`bar ${k === choice ? "top" : ""}`}><div style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></div>
          <span className="mono" style={{ textAlign: "right" }}>{v.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

export function LatencyBars({ stages }: { stages: Record<string, number> | null }) {
  if (!stages) return <div className="cap">Abhi koi turn nahi · no turn yet</div>;
  const keys = [...STAGES.filter((k) => k in stages), ...Object.keys(stages).filter((k) => !STAGES.includes(k) && k !== "total")];
  const total = typeof stages.total === "number" ? stages.total : keys.reduce((a, k) => a + (stages[k] || 0), 0);
  const max = Math.max(1, ...keys.map((k) => stages[k] || 0));
  return (
    <div className="col" style={{ gap: 3 }}>
      {keys.map((k) => (
        <div className="bar-row" key={k}>
          <span>{k}</span>
          <div className="bar"><div style={{ width: `${((stages[k] || 0) / max) * 100}%` }} /></div>
          <span className="mono" style={{ textAlign: "right" }}>{Math.round(stages[k] || 0)}ms</span>
        </div>
      ))}
      <div className="bar-row" style={{ fontWeight: 700 }}>
        <span>total</span>
        <span />
        <span className="mono" style={{ textAlign: "right" }}>{Math.round(total)}ms</span>
      </div>
    </div>
  );
}

function ToolItem({ item }: { item: Extract<FeedItem, { kind: "tool" }> }) {
  const [open, setOpen] = useState(false);
  let json = "";
  try {
    json = JSON.stringify(item.data, null, 2) ?? "null";
  } catch {
    json = String(item.data);
  }
  return (
    <div className="feed-item">
      <div className="fh" style={{ cursor: "pointer" }} onClick={() => setOpen(!open)}>
        <span className="tag" style={{ background: "#efe9ff", color: "#5b3cc4" }}>tool</span>
        <b className="mono">{item.name}()</b>
        <span className="cap">{open ? "▾" : "▸"} JSON</span>
        {item.ms != null && <span className="ms">{item.ms}ms</span>}
      </div>
      {open && <pre className="json">{json}</pre>}
    </div>
  );
}

function Item({ item }: { item: FeedItem }) {
  switch (item.kind) {
    case "transcript":
      return (
        <div className="feed-item user">
          <div className="fh"><span className="tag" style={{ background: "#f0f0f0", color: "#505050" }}>ASR</span><span className="cap">merchant</span></div>
          <div className="hi">“{item.text}”</div>
        </div>
      );
    case "reply":
      return (
        <div className="feed-item agent">
          <div className="fh"><span className="tag" style={{ background: "#fff", color: "var(--navy)" }}>reply</span><span className="cap">agent</span></div>
          <div className="hi">{item.text}</div>
          {item.digits.length > 0 && (
            <div className="row" style={{ marginTop: 4, flexWrap: "wrap" }}>
              {item.digits.map((d, i) => <span key={i} className="chip" style={{ background: "#fff" }}>{d}</span>)}
            </div>
          )}
        </div>
      );
    case "system":
      return <div className="cap" style={{ textAlign: "center", padding: "2px 0" }}>{item.text}</div>;
    case "decision":
      return (
        <div className="feed-item">
          <div className="fh">
            <span className="tag" style={{ background: item.source === "jev" ? "var(--tint)" : "#f0f0f0", color: item.source === "jev" ? "var(--navy)" : "#505050" }}>
              {item.source}
            </span>
            <span className="cap">{item.dkind}</span>
            <b>{item.choice}</b>
            {item.score != null && <span className="mono">{item.score.toFixed(2)}</span>}
            {item.ms != null && <span className="ms">{item.ms}ms</span>}
          </div>
          <ProbBars probs={item.probs} choice={item.choice} />
        </div>
      );
    case "tool":
      return <ToolItem item={item} />;
    case "guard": {
      const numOk = item.number === "pass";
      return (
        <div className="feed-item">
          <div className="fh">
            <span className="tag" style={{ background: "#e6f6ed", color: "#1d7f47" }}>guard</span>
            <span className={`chip ${numOk ? "chip-ok" : "chip-bad"}`}>{numOk ? "✓" : "✗"} numbers</span>
            {item.action && <span className={`chip ${item.action === "pass" ? "chip-grey" : "chip-warn"}`}>{item.action}</span>}
          </div>
          <div className="col" style={{ gap: 3 }}>
            {Object.entries(item.policy).map(([k, v]) => {
              const bad = typeof v === "number" && v >= 0.5;
              return (
                <div className="bar-row" key={k}>
                  <span title={k} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{bad ? "✗" : "✓"} {k}</span>
                  <div className={`bar ${bad ? "bad" : ""}`}><div style={{ width: `${Math.max(0, Math.min(1, Number(v) || 0)) * 100}%` }} /></div>
                  <span className="mono" style={{ textAlign: "right" }}>{(Number(v) || 0).toFixed(2)}</span>
                </div>
              );
            })}
          </div>
          {item.violations.length > 0 && (
            <div className="err-msg" style={{ marginTop: 4 }}>
              Violations: {item.violations.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ")}
            </div>
          )}
        </div>
      );
    }
    case "pii":
      return (
        <div className="feed-item">
          <div className="fh">
            <span className="tag" style={{ background: "#fff4e5", color: "#8a4b00" }}>PII shield</span>
            <span className="cap">{item.where}</span>
          </div>
          <div className="row" style={{ flexWrap: "wrap", gap: 4 }}>
            {item.items.map((x, i) => (
              <span key={i} className="chip mono" style={{ background: "#fff" }}>{x.kind} {x.masked}</span>
            ))}
          </div>
        </div>
      );
    case "latency":
      return null; // shown in the header block
    default:
      return null;
  }
}

/** S8: "Behind the AI" live panel. */
export function BehindAI() {
  const feed = useStore((s) => s.feed);
  const latency = useStore((s) => s.latency);
  const gap = useStore((s) => s.dashboard?.gap ?? null);
  const drivers = useStore((s) => s.dashboard?.forecast?.drivers ?? []);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [feed.length]);

  return (
    <div className="panel ai">
      <div className="panel-h">
        <h3>Behind the AI</h3>
        <span className="cap">live</span>
        <span className="spacer" />
        {gap && (
          <span className="chip chip-grey" title="rules / Jev / final">
            gap: {gap.rule_class}/{gap.jev_class ?? "—"} → <b>{gap.final_class}</b>
          </span>
        )}
      </div>
      <div className="latency-head">
        <div className="cap" style={{ fontWeight: 700 }}>Latency per stage (last turn)</div>
        <LatencyBars stages={latency} />
        {drivers.length > 0 && (
          <div className="cap" style={{ marginTop: 4 }}>
            Forecast drivers: {drivers.map((d) => d.label_en).join(" · ")}
          </div>
        )}
      </div>
      <div className="panel-body" ref={body}>
        {feed.filter((f) => f.kind !== "latency").length === 0 && (
          <div className="empty">Button dabaakar kuch poochiye; yahan AI ke faisle dikhenge.<div className="en">Talk to the device to see transcripts, decisions, tool calls and guards.</div></div>
        )}
        {feed.map((f) => <Item key={f.id} item={f} />)}
      </div>
    </div>
  );
}
