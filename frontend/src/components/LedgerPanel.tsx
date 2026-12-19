import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useStore } from "../store/useStore";
import { timeOf } from "../lib/format";

/** S9: hash-chained consent ledger. */
export function LedgerPanel() {
  const ledger = useStore((s) => s.ledger);
  const chainValid = useStore((s) => s.chainValid);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ledger.length]);

  return (
    <div className="panel ledger">
      <div className="panel-h">
        <h3>Consent ledger</h3>
        <span className="cap">{ledger.length} events</span>
        <span className="spacer" />
        {chainValid === null ? (
          <span className="chip chip-grey">chain …</span>
        ) : chainValid ? (
          <span className="chip chip-ok">chain valid ✓</span>
        ) : (
          <span className="chip chip-bad">chain broken ✗</span>
        )}
      </div>
      <div className="panel-body" ref={body} style={{ gap: 4 }}>
        {ledger.length === 0 && <div className="empty">Abhi koi event nahi · no events yet</div>}
        <AnimatePresence initial={false}>
          {ledger.map((e) => (
            <motion.div
              key={e.seq}
              className="ledger-row"
              initial={{ opacity: 0, y: 12, backgroundColor: "#D3F5FF" }}
              animate={{ opacity: 1, y: 0, backgroundColor: "#FAFAFA" }}
              transition={{ duration: 0.6 }}
              title={e.hash}
            >
              <span className="seq">#{e.seq}</span>
              <span>
                <span className="type">{e.type}</span>
                <span className="cap" style={{ marginLeft: 6 }}>{timeOf(e.ts)}</span>
              </span>
              <span className="hash">{(e.hash || "").slice(0, 8) || "—"}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
