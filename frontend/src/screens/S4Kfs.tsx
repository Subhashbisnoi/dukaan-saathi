import { useEffect, useRef } from "react";
import { kfsAck } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr } from "../lib/format";
import { pickBe, useT, type TKey } from "../lib/i18n";

const KFS_KEYS = Object.fromEntries(
  ["lender", "amount", "apr", "fee", "daily", "tenor", "total_repay", "cooling_off", "grievance"].map((f) => [`kfs.${f}`, true]),
);

/** S4: templated KFS readout, highlight synced to `kfs.segment`. */
export function S4Kfs() {
  const kfs = useStore((s) => s.kfs);
  const active = useStore((s) => s.kfsActive);
  const offer = useStore((s) => s.selectedOffer);
  const set = useStore((s) => s.set);
  const { t, lang } = useT();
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
        <span className="tag" style={{ background: "var(--tint)", color: "var(--navy)" }}>{t("s4.tag")}</span>
        <h2 className="screen-h" style={{ marginTop: 6 }}>{t("s4.title")}</h2>
        <div className="en">
          {offer?.lender?.name ? `${offer.lender.name} · ` : ""}
          {offer ? `${inr(offer.amount_paise)} · ` : ""}
          {t("s4.readIn", { lang: t(kfs.lang === "en" ? "lang.name.en" : "lang.name.hi") })} · template {kfs.template_version || "—"}
        </div>
        {!kfs.valid && (
          <div className="chip chip-bad" style={{ marginTop: 6 }}>
            {t("s4.invalid")}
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
              <span style={{ fontWeight: 600, fontSize: 13 }}>
                {`kfs.${s.field}` in KFS_KEYS ? t(`kfs.${s.field}` as TKey) : pickBe(lang, s.label_hi, s.label_en)}
              </span>
            </div>
            <div className="val">{s.value_text}</div>
            {i === activeIdx && s.speech_hi && <div className="speech hi" title={t("kfs.spoken")}>“{s.speech_hi}”</div>}
          </div>
        ))}
        {!segments.length && <div className="empty">{t("s4.none")}</div>}
      </div>

      <div className="cap" style={{ textAlign: "center" }}>
        {t("s4.ask")}
      </div>
      <button className="btn btn-primary btn-block" data-demo="kfs-ack" onClick={kfsAck} disabled={!kfs.valid}>
        {t("s4.ack")}
      </button>
      <button className="btn btn-ghost" onClick={() => set({ screen: "S3" })}>
        {t("s4.other")}
      </button>
    </div>
  );
}
