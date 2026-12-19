import { useEffect, useRef } from "react";
import { kfsAck } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr } from "../lib/format";

/** S4: templated KFS readout, highlight synced to `kfs.segment`. */
export function S4Kfs() {
  const kfs = useStore((s) => s.kfs);
  const active = useStore((s) => s.kfsActive);
  const offer = useStore((s) => s.selectedOffer);
  const set = useStore((s) => s.set);
  const listRef = useRef<HTMLDivElement>(null);

  const segments = kfs?.segments ?? [];
  const activeIdx = active
    ? (() => {
        const byField = segments.findIndex((s) => s.field === active.field);
        return byField >= 0 ? byField : active.idx;
      })()
    : -1;

  useEffect(() => {
    if (activeIdx < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeIdx]);

  if (!kfs) return <div className="skeleton" style={{ height: 300 }} />;

  return (
    <div className="screen">
      <div className="move-up">
        <span className="tag" style={{ background: "var(--tint)", color: "var(--navy)" }}>Key Fact Statement</span>
        <h2 className="screen-h" style={{ marginTop: 6 }}>Loan ki mukhya shartein</h2>
        <div className="en">
          {offer?.lender?.name ? `${offer.lender.name} · ` : ""}
          {offer ? `${inr(offer.amount_paise)} · ` : ""}
          read aloud in {kfs.lang === "en" ? "English" : "Hindi"} · template {kfs.template_version || "—"}
        </div>
        {!kfs.valid && (
          <div className="chip chip-bad" style={{ marginTop: 6 }}>
            KFS validation failed: please don't proceed
          </div>
        )}
      </div>

      <div className="kfs-list" ref={listRef}>
        {segments.map((s, i) => (
          <div
            key={`${s.field}-${i}`}
            data-idx={i}
            className={`kfs-seg move-up ${i === activeIdx ? "on" : ""} ${activeIdx >= 0 && i < activeIdx ? "done" : ""}`}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className="lab">
              <span className="hi" style={{ fontWeight: 600, fontSize: 13 }}>{s.label_hi}</span>
              <span className="en">{s.label_en}</span>
            </div>
            <div className="val">{s.value_text}</div>
            {i === activeIdx && s.speech_hi && <div className="speech hi">“{s.speech_hi}”</div>}
          </div>
        ))}
        {!segments.length && <div className="empty">KFS segments nahi mile</div>}
      </div>

      <div className="cap" style={{ textAlign: "center" }}>
        Sawaal hai? Button dabaakar poochiye: “Total kitna dena hoga?”
      </div>
      <button className="btn btn-primary btn-block" onClick={kfsAck} disabled={!kfs.valid}>
        Samajh gaya <span className="sub">I understand</span>
      </button>
      <button className="btn btn-ghost" onClick={() => set({ screen: "S3" })}>
        ‹ Doosra lender dekhein · other lender
      </button>
    </div>
  );
}
