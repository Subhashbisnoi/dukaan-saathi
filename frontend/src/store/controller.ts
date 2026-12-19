// Glue between the WebSocket / REST API and the Zustand store.
import { api, ApiError, uuid } from "../api/rest";
import { SessionSocket } from "../api/ws";
import type {
  Application,
  ConfirmPayload,
  Dashboard,
  Forecast,
  Gap,
  KfsDocument,
  Loan,
  Offer,
  OfferSet,
  ServerMsg,
  UiAction,
} from "../api/types";
import { playChime, playReply, stopReply } from "../lib/audio";
import { PttRecorder } from "../lib/recorder";
import { useStore, type AppSheet, type CentreScreen, type Device } from "./useStore";
import { translate, type TKey } from "../lib/i18n";
import { wf } from "./workflow";

/** Toast text in the merchant's chosen language. Network failures get a translated message. */
function tr(key: TKey, e?: unknown) {
  const lang = useStore.getState().lang;
  const msg = e instanceof ApiError && e.code === "NETWORK" ? translate(lang, "err.network") : (e as Error | undefined)?.message ?? "";
  return translate(lang, key, { msg });
}

const S = () => useStore.getState();

export const socket = new SessionSocket({
  onStatus: (s) => S().set({ wsStatus: s }),
  onMessage: (m) => handle(m),
});
export const recorder = new PttRecorder(socket);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";

function isStructural(gap: Gap | null | undefined) {
  return gap?.final_class === "STRUCTURAL";
}

function handle(m: ServerMsg) {
  const st = S();
  switch (m.t) {
    case "session": {
      const first = !st.aiDisclosed;
      st.set({ sessionId: m.session_id ?? null, asOf: m.as_of ?? st.asOf, aiDisclosed: true });
      if (first) {
        st.pushFeed({ kind: "system", text: "Main ek AI sahayak hoon · I am an AI assistant (AI_DISCLOSED)" });
        st.set({ caption: { role: "system", text: "Main ek AI sahayak hoon · I am an AI assistant" } });
      }
      break;
    }
    case "alert.new": {
      playChime();
      wf.alert();
      const card = m.card ?? null;
      st.set({ alert: card, alertTick: st.alertTick + 1 });
      st.set({ caption: { role: "agent", text: "Naya sandesh aaya hai, screen dekhiye." } });
      st.pushFeed({ kind: "system", text: `alert.new · ${card?.headline_en ?? "gap alert"}` });
      // Show S2 immediately with what we know; refresh full gap+forecast from the dashboard.
      const dash = st.dashboard;
      st.set({ gapView: { gap: dash?.gap ?? null, forecast: dash?.forecast ?? null }, screen: "S2" });
      if (st.merchantId) void refreshDashboard(st.merchantId, false);
      break;
    }
    case "turn.transcript":
      st.set({ caption: { role: "user", text: m.text ?? "" } });
      st.pushFeed({ kind: "transcript", text: m.text ?? "" });
      wf.transcript(m.text ?? "");
      break;
    case "turn.reply": {
      const digits = Array.isArray(m.digits) ? m.digits : [];
      st.set({ caption: { role: "agent", text: m.text ?? "", digits } });
      st.pushFeed({ kind: "reply", text: m.text ?? "", digits });
      wf.reply(m.text ?? "", !!m.audio_url);
      if (m.audio_url) playReply(m.audio_url, (p) => S().set({ speaking: p }));
      break;
    }
    case "ui.show":
      wf.screen(m.screen);
      applyScreen(m.screen, m.payload);
      break;
    case "kfs.segment":
      st.set({ kfsActive: { field: m.field, idx: typeof m.idx === "number" ? m.idx : -1 } });
      break;
    case "panel.decision":
      st.pushFeed({
        kind: "decision",
        source: m.source ?? "?",
        dkind: m.kind ?? "?",
        choice: m.choice ?? "",
        probs: isObj(m.probs) ? (m.probs as Record<string, number>) : {},
        score: typeof m.score === "number" ? m.score : null,
        ms: typeof m.ms === "number" ? m.ms : null,
      });
      wf.decision(m.kind ?? "?", m.source ?? "?", m.choice ?? "", typeof m.score === "number" ? m.score : null, typeof m.ms === "number" ? m.ms : null);
      break;
    case "panel.tool":
      st.pushFeed({ kind: "tool", name: m.name ?? "tool", data: m.data ?? null, ms: typeof m.ms === "number" ? m.ms : null });
      wf.tool(m.name ?? "tool", typeof m.ms === "number" ? m.ms : null);
      break;
    case "panel.guard":
      st.pushFeed({
        kind: "guard",
        number: m.number ?? "?",
        violations: Array.isArray(m.violations) ? m.violations : [],
        policy: isObj(m.policy) ? (m.policy as Record<string, number>) : {},
        action: m.action ?? null,
      });
      wf.guard(m.number === "pass", m.action ?? null, Array.isArray(m.violations) ? m.violations.length : 0);
      break;
    case "panel.latency": {
      const stages = isObj(m.stages) ? (m.stages as Record<string, number>) : {};
      st.set({ latency: stages });
      st.pushFeed({ kind: "latency", stages });
      wf.latency(stages);
      break;
    }
    case "panel.pii": {
      const items = Array.isArray(m.items) ? m.items : [];
      st.pushFeed({ kind: "pii", items, where: m.where ?? "" });
      wf.pii(items.map((i) => `${i.kind} ${i.masked}`).join(", "), m.where ?? "");
      break;
    }
    case "ui.guide": {
      st.set({ guide: { target: m.target, tick: Date.now() } });
      const open = m.open as AppSheet | undefined;
      if (open && st.screen === "S8") st.set({ appSheet: open });
      break;
    }
    case "ledger.event":
      st.appendLedger({ seq: m.seq, type: m.type, hash: m.hash ?? "", ts: m.ts ?? "" });
      wf.ledger(m.type, m.seq);
      scheduleLedgerRefresh();
      break;
    case "degraded":
      st.set({ degraded: Array.isArray(m.services) ? m.services : [] });
      break;
    case "error":
      wf.error(m.code ?? "", m.message ?? "");
      if (m.code === "NOT_SUITABLE") {
        st.set({ screen: "RISK" });
      }
      st.toast("error", `${m.message ?? "Error"}${m.code ? ` (${m.code})` : ""}`);
      break;
    default:
      break;
  }
}

function applyScreen(screen: string, payload: unknown) {
  const st = S();
  const p = isObj(payload) ? payload : {};
  switch (screen) {
    case "S2": {
      const gap = (p.gap as Gap | undefined) ?? st.dashboard?.gap ?? null;
      const forecast = (p.forecast as Forecast | undefined) ?? st.dashboard?.forecast ?? null;
      st.set({ gapView: { gap, forecast }, screen: "S2" });
      break;
    }
    case "S3": {
      const os = p as unknown as OfferSet;
      st.set({ offerSet: { ...os, offers: Array.isArray(os.offers) ? os.offers : [] }, selectedOffer: null, screen: "S3" });
      break;
    }
    case "S4": {
      const kfs = p as unknown as KfsDocument;
      const offer = st.offerSet?.offers.find((o) => o.id === kfs.offer_id) ?? st.selectedOffer;
      st.set({
        kfs: { ...kfs, segments: Array.isArray(kfs.segments) ? kfs.segments : [] },
        kfsActive: null,
        selectedOffer: offer ?? null,
        screen: "S4",
      });
      break;
    }
    case "S5": {
      const c = p as unknown as ConfirmPayload;
      const offer = c.offer ?? st.selectedOffer;
      if (!offer) return;
      st.set({ confirm: { offer, otp_ref: c.otp_ref ?? null, demo_otp: c.demo_otp ?? null }, selectedOffer: offer, screen: "S5" });
      break;
    }
    case "S6":
      st.set({ loan: p as unknown as Loan, screen: "S6" });
      break;
    case "S8": {
      const a = p as unknown as Application;
      const sheet = st.appSheet;
      let next: AppSheet = sheet;
      if (a.otp) next = "otp";
      else if (sheet === "otp" || sheet === "digilocker") next = null;
      st.set({ application: a, appSheet: next, screen: a.status === "DRAFT" || st.screen === "S8" ? "S8" : st.screen });
      break;
    }
    case "S7": {
      const d = p as unknown as Dashboard;
      st.set({ dashboard: d, loan: d.loan ?? st.loan, screen: "S7" });
      break;
    }
    default:
      break;
  }
}

// ---------- ledger ----------
let ledgerTimer: number | null = null;
function scheduleLedgerRefresh() {
  if (ledgerTimer) window.clearTimeout(ledgerTimer);
  ledgerTimer = window.setTimeout(() => {
    const id = S().merchantId;
    if (id) void loadLedger(id);
  }, 1200);
}

export async function loadLedger(id: string) {
  try {
    const r = await api.ledger(id);
    if (S().merchantId !== id) return;
    const events = Array.isArray(r?.events) ? r.events : [];
    // Merge with any streamed events we already have.
    const bySeq = new Map<number, (typeof events)[number]>();
    for (const e of S().ledger) bySeq.set(e.seq, e);
    for (const e of events) bySeq.set(e.seq, e);
    S().set({ ledger: [...bySeq.values()].sort((a, b) => a.seq - b.seq), chainValid: !!r?.chain_valid });
  } catch {
    /* ledger is non-critical */
  }
}

// ---------- merchant lifecycle ----------
const LOGIN_KEY = "saathi.merchantId";

export async function loadMerchants() {
  try {
    const list = await api.merchants();
    const merchants = Array.isArray(list) ? list : [];
    S().set({ merchants });
    // Restore a previous mock login, if that merchant still exists.
    const saved = localStorage.getItem(LOGIN_KEY);
    if (!S().merchantId && saved && merchants.some((m) => m.id === saved)) selectMerchant(saved);
  } catch (e) {
    S().toast("error", tr("err.merchants", e));
  }
}

/** The demo's default pick on the login screen: Ramesh, else the hero merchant, else the first. */
export function defaultMerchantId(): string | null {
  const ms = S().merchants;
  const m =
    ms.find((x) => /ramesh/i.test(x.slug) || /ramesh/i.test(x.display_name)) ??
    ms.find((x) => /hero/i.test(x.demo_role ?? "")) ??
    ms[0];
  return m?.id ?? null;
}

/** Mock login for the hackathon demo: no password, just pick a merchant. */
export function login(id: string) {
  localStorage.setItem(LOGIN_KEY, id);
  selectMerchant(id);
}

export function logout() {
  stopReply();
  socket.disconnect();
  localStorage.removeItem(LOGIN_KEY);
  S().setMerchant(null);
}

export function selectMerchant(id: string) {
  stopReply();
  S().setMerchant(id);
  socket.connect(id);
  void refreshDashboard(id, true);
  void loadLedger(id);
}

export async function refreshDashboard(id: string, setScreen: boolean) {
  try {
    const d = await api.dashboard(id);
    if (S().merchantId !== id) return;
    const st = S();
    st.set({ dashboard: d, asOf: st.asOf ?? d?.as_of ?? null, loan: st.loan ?? d?.loan ?? null });
    if (st.screen === "S2") st.set({ gapView: { gap: d?.gap ?? null, forecast: d?.forecast ?? null } });
    if (setScreen) st.set({ screen: "S7" });
  } catch (e) {
    S().toast("error", tr("err.dashboard", e));
  }
}

// ---------- user actions ----------
function ui(a: UiAction): boolean {
  const ok = socket.sendJson({ t: "ui", ...a });
  if (ok) wf.tap(a.action);
  return ok;
}

export function sendText(text: string) {
  const t = text.trim();
  if (!t) return;
  if (!socket.sendJson({ t: "text", text: t })) {
    S().toast("error", tr("err.ws"));
    return;
  }
  wf.text(t);
}

/** Where the Saathi tab and tile go: the risk guard for structural gaps, else the alert card. */
export function saathiScreen(): CentreScreen {
  return S().dashboard?.gap?.final_class === "STRUCTURAL" ? "RISK" : "S2";
}
/** Where the Loans tab and tile go: the booked loan, else the offers in progress, else home. */
export function loanScreen(): CentreScreen {
  const s = S();
  return s.loan ? "S6" : s.application?.status === "DRAFT" ? "S8" : s.offerSet ? "S3" : "S7";
}

// ---------- loan application (S8): taps, OTP boxes and photos; the voice only guides ----------
export function appAction(action: "app_digilocker" | "app_aa" | "app_biz_ok" | "app_submit" | "app_stuck" | "app_help"): boolean;
export function appAction(action: "app_otp" | "app_business", value: string): boolean;
export function appAction(action: string, value?: string): boolean {
  const ok = value === undefined ? ui({ action } as UiAction) : ui({ action, value } as UiAction);
  if (!ok) S().toast("error", tr("err.ws"));
  return ok;
}

export async function uploadDoc(kind: "AADHAAR" | "PAN" | "SHOP" | "SELFIE", blob: Blob) {
  const sid = S().sessionId;
  if (!sid) {
    S().toast("error", tr("err.ws"));
    return null;
  }
  wf.tap(`upload_${kind.toLowerCase()}`);
  try {
    return await api.uploadDoc(sid, kind, blob);
  } catch (e) {
    S().toast("error", tr("err.upload", e));
    return null;
  }
}

export function startLoanRequest() {
  sendText("Mujhe loan chahiye");
}

export function setDevice(d: Device) {
  try {
    localStorage.setItem("saathi.device", d);
  } catch {
    /* ignore */
  }
  S().set({ device: d });
}

export function openGapCard() {
  const d = S().dashboard;
  S().set({ gapView: { gap: d?.gap ?? null, forecast: d?.forecast ?? null }, screen: "S2" });
}

export function whyGap() {
  if (!ui({ action: "why_gap" })) {
    const drivers = S().gapView?.forecast?.drivers ?? S().dashboard?.forecast?.drivers ?? [];
    S().set({ caption: { role: "agent", text: drivers.map((d) => d.label_hi).join(" · ") || "Kaaran abhi uplabdh nahi" } });
  }
}

export function dismissGap() {
  ui({ action: "dismiss" });
  S().set({ screen: "S7", alert: null });
}

/** Wait briefly for the server to drive the next screen; else fall back to REST. */
function fallbackAfter(ms: number, stillNeeded: () => boolean, run: () => Promise<void>) {
  window.setTimeout(() => {
    if (stillNeeded()) void run();
  }, ms);
}

export function showOffers() {
  const st = S();
  const gap = st.gapView?.gap ?? st.dashboard?.gap;
  if (isStructural(gap)) {
    st.set({ screen: "RISK" });
    return;
  }
  const id = st.merchantId;
  if (!id) return;
  const restLoad = async () => {
    try {
      const os = await api.offers(id, S().sessionId);
      applyScreen("S3", os);
    } catch (e) {
      if (e instanceof ApiError && e.code === "NOT_SUITABLE") S().set({ screen: "RISK" });
      else S().toast("error", tr("err.offers", e));
    }
  };
  if (ui({ action: "show_offers" })) {
    fallbackAfter(2500, () => S().screen !== "S3" && S().screen !== "RISK" && S().merchantId === id, restLoad);
  } else {
    void restLoad();
  }
}

export function selectOffer(offer: Offer) {
  S().set({ selectedOffer: offer });
  const restLoad = async () => {
    try {
      const k = await api.kfs(offer.id, "hi");
      applyScreen("S4", k);
    } catch (e) {
      S().toast("error", tr("err.kfs", e));
    }
  };
  if (ui({ action: "select_offer", offer_id: offer.id })) {
    // The server starts an application (S8) unless one is already approved; only fall back if nothing came.
    fallbackAfter(4000, () => S().kfs?.offer_id !== offer.id && S().screen === "S3", restLoad);
  } else {
    void restLoad();
  }
}

export function kfsAck() {
  const st = S();
  const offer = st.selectedOffer ?? st.offerSet?.offers.find((o) => o.id === st.kfs?.offer_id) ?? null;
  const offerId = offer?.id ?? st.kfs?.offer_id;
  if (!offerId) return;
  ui({ action: "kfs_ack", offer_id: offerId });
  if (offer) {
    const prev = st.confirm?.offer.id === offer.id ? st.confirm : null;
    st.set({ confirm: prev ?? { offer, otp_ref: null, demo_otp: null }, screen: "S5" });
  }
}

/** Confirm tap: tell the agent, then request the (mock) OTP. */
export async function confirmTap(offer: Offer): Promise<boolean> {
  ui({ action: "confirm", offer_id: offer.id });
  try {
    const r = await api.otp(offer.id, S().sessionId);
    S().set({ confirm: { offer, otp_ref: r?.otp_ref ?? null, demo_otp: r?.demo_otp ?? null } });
    return true;
  } catch (e) {
    S().toast("error", tr("err.otp", e));
    return false;
  }
}

export async function acceptOffer(offer: Offer, otp: string, idempotencyKey: string): Promise<{ ok: true } | { ok: false; missing: string[]; message: string }> {
  try {
    const loan = await api.accept(offer.id, S().sessionId, otp, idempotencyKey);
    S().set({ loan, screen: "S6" });
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      return { ok: false, missing: e.missingSteps, message: e.message };
    }
    return { ok: false, missing: [], message: (e as Error).message };
  }
}

export async function cancelLoan(loanId: string) {
  try {
    const loan = await api.cancel(loanId, S().sessionId);
    S().set({ loan });
    S().toast("success", tr("ok.cancelled"));
    const id = S().merchantId;
    if (id) void refreshDashboard(id, false);
  } catch (e) {
    S().toast("error", tr("err.cancel", e));
  }
}

// ---------- admin ----------
export async function runNightly() {
  const id = S().merchantId;
  wf.nightlyStart();
  try {
    const r = await api.nightly(id ? [id] : undefined);
    wf.nightlyDone(r?.alerts ?? 0, r?.flags ?? 0);
    S().toast("info", `Nightly done · alerts ${r?.alerts ?? 0}, flags ${r?.flags ?? 0}`);
    if (id) void refreshDashboard(id, false);
  } catch (e) {
    wf.nightlyFail((e as Error).message);
    S().toast("error", `Nightly failed: ${(e as Error).message}`);
  }
}

export async function resetDemo() {
  try {
    await api.reset();
    S().toast("info", "Demo reset");
    const id = S().merchantId;
    if (id) selectMerchant(id);
  } catch (e) {
    S().toast("error", `Reset failed: ${(e as Error).message}`);
  }
}

export const newIdempotencyKey = uuid;
