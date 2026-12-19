import { create } from "zustand";
import type { Lang } from "../lib/i18n";
import type {
  AlertCard,
  Application,
  ConfirmPayload,
  ConsentEvent,
  Dashboard,
  Forecast,
  Gap,
  KfsDocument,
  Loan,
  MerchantSummary,
  Offer,
  OfferSet,
  ScreenId,
} from "../api/types";

export type WsStatus = "idle" | "connecting" | "open" | "closed";

export type FeedItem =
  | { id: number; ts: number; kind: "transcript"; text: string }
  | { id: number; ts: number; kind: "reply"; text: string; digits: string[] }
  | { id: number; ts: number; kind: "system"; text: string }
  | {
      id: number;
      ts: number;
      kind: "decision";
      source: string;
      dkind: string;
      choice: string;
      probs: Record<string, number>;
      score: number | null;
      ms: number | null;
    }
  | { id: number; ts: number; kind: "tool"; name: string; data: unknown; ms: number | null }
  | {
      id: number;
      ts: number;
      kind: "guard";
      number: string;
      violations: unknown[];
      policy: Record<string, number>;
      action: string | null;
    }
  | { id: number; ts: number; kind: "latency"; stages: Record<string, number> }
  | { id: number; ts: number; kind: "pii"; items: { kind: string; masked: string }[]; where: string };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewFeedItem = DistributiveOmit<FeedItem, "id" | "ts">;

export type Toast = { id: number; kind: "error" | "info" | "success"; text: string };

/** "risk" is the local risk-guard state for STRUCTURAL gaps (no offers). */
export type CentreScreen = ScreenId | "RISK";

/** "phone": the pitch flow, all voice through the phone. "soundbox": the same app plus the Soundbox device. */
export type Device = "phone" | "soundbox";
/** Bottom sheets inside the application screen. */
export type AppSheet = null | "digilocker" | "otp" | `doc-${"AADHAAR" | "PAN" | "SHOP" | "SELFIE"}`;

export type Caption = { role: "user" | "agent" | "system"; text: string; digits?: string[] };

type State = {
  merchants: MerchantSummary[];
  merchantId: string | null;

  sessionId: string | null;
  asOf: string | null;
  wsStatus: WsStatus;
  aiDisclosed: boolean;
  degraded: string[];

  screen: CentreScreen;
  dashboard: Dashboard | null;
  gapView: { gap: Gap | null; forecast: Forecast | null } | null;
  alert: AlertCard | null;
  alertTick: number; // increments on every alert.new (drives glow)
  offerSet: OfferSet | null;
  selectedOffer: Offer | null;
  kfs: KfsDocument | null;
  kfsActive: { field: string; idx: number } | null;
  confirm: ConfirmPayload | null;
  loan: Loan | null;
  application: Application | null;
  appSheet: AppSheet;
  guide: { target: string; tick: number } | null;
  device: Device;

  caption: Caption | null;
  speaking: boolean;
  feed: FeedItem[];
  latency: Record<string, number> | null;

  ledger: ConsentEvent[];
  chainValid: boolean | null;

  toasts: Toast[];
  panelOpen: boolean;
  lang: Lang;
  adminOpen: boolean;
  page: "demo" | "evals";
};

type Actions = {
  set: (p: Partial<State>) => void;
  setMerchant: (id: string | null) => void;
  pushFeed: (item: NewFeedItem) => void;
  toast: (kind: Toast["kind"], text: string) => void;
  dropToast: (id: number) => void;
  appendLedger: (e: ConsentEvent) => void;
  resetFlow: () => void;
};

let seq = 1;
const FEED_MAX = 300;

const flowReset: Partial<State> = {
  gapView: null,
  alert: null,
  offerSet: null,
  selectedOffer: null,
  kfs: null,
  kfsActive: null,
  confirm: null,
  loan: null,
  caption: null,
  application: null,
  appSheet: null,
  guide: null,
};

export const useStore = create<State & Actions>((set) => ({
  merchants: [],
  merchantId: null,
  sessionId: null,
  asOf: null,
  wsStatus: "idle",
  aiDisclosed: false,
  degraded: [],
  screen: "S7",
  dashboard: null,
  gapView: null,
  alert: null,
  alertTick: 0,
  offerSet: null,
  selectedOffer: null,
  kfs: null,
  kfsActive: null,
  confirm: null,
  loan: null,
  application: null,
  appSheet: null,
  guide: null,
  device: ((): Device => {
    try {
      return localStorage.getItem("saathi.device") === "soundbox" ? "soundbox" : "phone";
    } catch {
      return "phone";
    }
  })(),
  caption: null,
  speaking: false,
  feed: [],
  latency: null,
  ledger: [],
  chainValid: null,
  toasts: [],
  lang: ((): Lang => {
    try {
      const v = localStorage.getItem("saathi.lang");
      if (v === "hinglish" || v === "hi" || v === "en") return v;
    } catch {
      /* storage unavailable */
    }
    return "hinglish";
  })(),
  panelOpen: false, // judge view (Behind the AI + consent ledger); merchants never need it
  adminOpen: false,
  page: typeof location !== "undefined" && location.hash.startsWith("#/evals") ? "evals" : "demo",

  set: (p) => set(p),
  setMerchant: (id) =>
    set({
      merchantId: id,
      ...flowReset,
      screen: "S7",
      dashboard: null,
      sessionId: null,
      aiDisclosed: false,
      degraded: [],
      feed: [],
      latency: null,
      ledger: [],
      chainValid: null,
    }),
  pushFeed: (item) =>
    set((s) => {
      const next = [...s.feed, { ...item, id: seq++, ts: Date.now() } as FeedItem];
      return { feed: next.length > FEED_MAX ? next.slice(-FEED_MAX) : next };
    }),
  toast: (kind, text) => set((s) => ({ toasts: [...s.toasts, { id: seq++, kind, text }].slice(-5) })),
  dropToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  appendLedger: (e) =>
    set((s) => {
      if (s.ledger.some((x) => x.seq === e.seq)) return {};
      return { ledger: [...s.ledger, e].sort((a, b) => a.seq - b.seq) };
    }),
  resetFlow: () => set({ ...flowReset, screen: "S7" }),
}));
