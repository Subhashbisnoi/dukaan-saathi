// Formatting helpers. All money input is integer paise.

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Indian digit grouping: 194500 -> "1,94,500". */
export function groupIndian(n: number): string {
  const neg = n < 0;
  const s = Math.trunc(Math.abs(n)).toString();
  if (s.length <= 3) return (neg ? "-" : "") + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + rest + "," + last3;
}

/** paise -> "₹1,94,500" (rounded to rupees). Null-safe. */
export function inr(paise: number | null | undefined, fallback = "—"): string {
  if (!isNum(paise)) return fallback;
  return "₹" + groupIndian(Math.round(paise / 100));
}

/** paise -> compact "₹1.9L", "₹25k" for chart axes. */
export function inrShort(paise: number | null | undefined): string {
  if (!isNum(paise)) return "";
  const r = paise / 100;
  const a = Math.abs(r);
  if (a >= 1e7) return `₹${(r / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `₹${(r / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `₹${Math.round(r / 1e3)}k`;
  return `₹${Math.round(r)}`;
}

/** basis points -> "24.0%" */
export function pctBps(bps: number | null | undefined): string {
  if (!isNum(bps)) return "—";
  return `${(bps / 100).toFixed(1)}%`;
}

/** fraction -> "8.2%" */
export function pctFrac(f: number | null | undefined, digits = 1): string {
  if (!isNum(f)) return "—";
  return `${(f * 100).toFixed(digits)}%`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-02" -> "2 Nov" */
export function shortDate(d: string | null | undefined): string {
  if (!d) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return d;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]}`;
}

export function daysBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b) return null;
  const da = Date.parse(a.slice(0, 10) + "T00:00:00Z");
  const db = Date.parse(b.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.round((db - da) / 86400000);
}

export function timeOf(ts: string | null | undefined): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// ---------- Number to words ----------

const HI_0_99 = (
  "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस " +
  "बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस " +
  "चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ " +
  "साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी " +
  "अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानबे बानबे तिरानबे चौरानबे पचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे"
).split(" ");

/** Integer rupees -> Hindi words in Devanagari, Indian scale (करोड़/लाख/हज़ार/सौ). */
export function hindiWords(n: number): string {
  n = Math.trunc(Math.abs(n));
  if (n < 100) return HI_0_99[n];
  const parts: string[] = [];
  const push = (v: number, unit: string) => {
    if (v > 0) parts.push(`${v < 100 ? HI_0_99[v] : hindiWords(v)} ${unit}`);
  };
  push(Math.floor(n / 1e7), "करोड़");
  n %= 1e7;
  push(Math.floor(n / 1e5), "लाख");
  n %= 1e5;
  push(Math.floor(n / 1e3), "हज़ार");
  n %= 1e3;
  push(Math.floor(n / 100), "सौ");
  n %= 100;
  if (n > 0) parts.push(HI_0_99[n]);
  return parts.join(" ");
}

const EN_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN_TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function en99(n: number): string {
  if (n < 20) return EN_ONES[n];
  const t = EN_TENS[Math.floor(n / 10)];
  return n % 10 ? `${t}-${EN_ONES[n % 10]}` : t;
}

/** Integer rupees -> English words, Indian scale (crore/lakh/thousand). */
export function englishWords(n: number): string {
  n = Math.trunc(Math.abs(n));
  if (n < 100) return en99(n);
  const parts: string[] = [];
  const push = (v: number, unit: string) => {
    if (v > 0) parts.push(`${v < 100 ? en99(v) : englishWords(v)} ${unit}`);
  };
  push(Math.floor(n / 1e7), "crore");
  n %= 1e7;
  push(Math.floor(n / 1e5), "lakh");
  n %= 1e5;
  push(Math.floor(n / 1e3), "thousand");
  n %= 1e3;
  push(Math.floor(n / 100), "hundred");
  n %= 100;
  if (n > 0) parts.push(en99(n));
  return parts.join(" ");
}

export function rupeeWords(paise: number | null | undefined): { hi: string; en: string } {
  if (!isNum(paise)) return { hi: "—", en: "—" };
  const r = Math.round(paise / 100);
  const en = englishWords(r);
  return { hi: `${hindiWords(r)} रुपये`, en: `${en.charAt(0).toUpperCase()}${en.slice(1)} rupees` };
}
