import type { Forecast } from "../api/types";
import { inr, shortDate } from "../lib/format";
import { useT, type TKey } from "../lib/i18n";

/** Where Saathi learned about each payment. Order = how certain the source is. */
const SOURCES: Record<string, { icon: string; cls: string }> = {
  upi_autopay: { icon: "⟳", cls: "src-autopay" },
  paytm_payouts: { icon: "₹", cls: "src-paytm" },
  paytm_bills: { icon: "🧾", cls: "src-paytm" },
  aa_bank: { icon: "🏦", cls: "src-bank" },
  voice: { icon: "🎙", cls: "src-voice" },
};

/** Upcoming payments in the gap window, each tagged with how Saathi knows about it. */
export function Outflows({ forecast, asOf, days = 14 }: { forecast: Forecast | null; asOf: string | null; days?: number }) {
  const { t } = useT();
  const start = asOf ?? forecast?.as_of ?? null;
  const end = start ? new Date(new Date(start + "T00:00:00Z").getTime() + days * 864e5).toISOString().slice(0, 10) : null;
  const rows = (forecast?.outflows ?? []).filter((o) => !start || !end || (o.day > start && o.day <= end));
  if (!rows.length) return null;
  const total = rows.reduce((a, o) => a + o.amount_paise, 0);
  const label = (prefix: string, k: string, fallback: string) => {
    const key = `${prefix}.${k}` as TKey;
    const v = t(key);
    return v === key ? fallback : v;
  };

  return (
    <div className="card outflows">
      <div className="out-head">
        <span className="cap">{t("out.title", { d: days })}</span>
        <span className="out-total">
          {t("out.total")} <b>{inr(total)}</b>
        </span>
      </div>
      <ul>
        {rows.map((o, i) => {
          const src = o.source ?? "voice";
          const s = SOURCES[src] ?? SOURCES.voice;
          return (
            <li key={`${o.day}-${o.kind}-${i}`}>
              <span className="out-date">{shortDate(o.day)}</span>
              <span className="out-what">
                <span className="out-kind">{label("kind", o.kind, o.kind)}</span>
                <span className={`out-src ${s.cls}`}>
                  <span aria-hidden>{s.icon}</span> {label("src", src, src)}
                </span>
              </span>
              <b className="out-amt">{inr(o.amount_paise)}</b>
            </li>
          );
        })}
      </ul>
      <div className="out-note">{t("out.note")}</div>
    </div>
  );
}
