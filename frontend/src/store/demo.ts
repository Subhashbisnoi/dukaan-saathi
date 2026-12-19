// Demo run: drives one complete journey end to end against the real backend,
// the same way a merchant would (spoken phrases are sent as text, taps as UI actions).
import { create } from "zustand";
import { useStore } from "./useStore";
import {
  acceptOffer,
  confirmTap,
  defaultMerchantId,
  kfsAck,
  login,
  newIdempotencyKey,
  resetDemo,
  runNightly,
  selectOffer,
  sendText,
} from "./controller";
import { stopReply, unlockAudio } from "../lib/audio";
import { inr } from "../lib/format";

export type Actor = "system" | "merchant-voice" | "merchant-tap" | "saathi";

export type DemoStep = {
  id: string;
  title: string;
  actor: Actor;
  /** What judges should notice while this step runs. */
  note: string;
};

export const DEMO_STEPS: DemoStep[] = [
  { id: "reset", title: "Fresh start", actor: "system", note: "Clean slate: the merchant logs in, Saathi discloses it is an AI." },
  { id: "nightly", title: "Nightly AI scan", actor: "system", note: "Forecast → gap classifier → suitability. A cash gap is found and pushed to the Soundbox." },
  { id: "why", title: "“Kyun kam hogi?”", actor: "merchant-voice", note: "The merchant asks why. Intent router → forecast drivers → grounded reply." },
  { id: "offers", title: "“Offers dikhao”", actor: "merchant-voice", note: "Suitability check, then offers from several lenders, ranked by total cost (no lender favoured)." },
  { id: "select", title: "Picks an offer", actor: "merchant-tap", note: "The merchant chooses. Saathi reads the Key Fact Statement aloud, line by line." },
  { id: "ack", title: "“Samajh gaya”", actor: "merchant-tap", note: "KFS acknowledged. Saathi checks understanding with one question." },
  { id: "understood", title: "Answers the check", actor: "merchant-voice", note: "Comprehension is scored, not assumed, and written to the consent ledger." },
  { id: "consent", title: "“Haan, mujhe ye loan chahiye”", actor: "merchant-voice", note: "Explicit consent only. Saathi reads the terms back before anything is booked." },
  { id: "confirm", title: "Taps Confirm", actor: "merchant-tap", note: "A separate confirm tap, then an OTP: consent is never inferred from one sentence." },
  { id: "otp", title: "Enters OTP · booked", actor: "merchant-tap", note: "The server checks every ledger step before booking. Cooling-off period is stated." },
];

type Status = "idle" | "running" | "done" | "error";

type DemoState = {
  status: Status;
  step: number; // index into DEMO_STEPS
  /** The line currently being said or done, shown as a speech bubble. */
  line: { actor: Actor; text: string } | null;
  error: string | null;
  waiting: boolean; // waiting for Saathi to finish speaking (Skip is offered)
  otpFill: string | null;
  set: (p: Partial<DemoState>) => void;
};

export const useDemo = create<DemoState>((set) => ({
  status: "idle",
  step: 0,
  line: null,
  error: null,
  waiting: false,
  otpFill: null,
  set: (p) => set(p),
}));

const D = () => useDemo.getState();
const S = () => useStore.getState();

class Aborted extends Error {}
let runId = 0;
let skipFn: (() => void) | null = null;

function check(id: number) {
  if (id !== runId) throw new Aborted();
}

function sleep(ms: number, id: number) {
  return new Promise<void>((res) => window.setTimeout(res, ms)).then(() => check(id));
}

/** Resolve when cond() holds (checked on every store change), or fail after ms. */
function until(cond: () => boolean, ms: number, what: string, id: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      unsub();
      window.clearTimeout(timer);
      window.clearInterval(poll);
      if (err) reject(err);
      else resolve();
    };
    const test = () => {
      if (id !== runId) return finish(new Aborted());
      if (cond()) finish();
    };
    const unsub = useStore.subscribe(test);
    const poll = window.setInterval(test, 250); // also catches abort while the store is quiet
    const timer = window.setTimeout(() => finish(new Error(`Timed out waiting for ${what}`)), ms);
    test();
  });
}

/**
 * After an action, wait for Saathi's next spoken reply and let it finish.
 * If audio never starts (autoplay blocked, TTS down) wait a reading-time instead.
 * The operator can skip a long reply (the KFS reading).
 */
async function awaitReply(before: number, id: number, maxSpeak = 90_000) {
  await until(() => S().feed.some((f) => f.kind === "reply" && f.id > before), 25_000, "Saathi's reply", id);
  const reply = [...S().feed].reverse().find((f) => f.kind === "reply");
  const text = reply && reply.kind === "reply" ? reply.text : "";
  D().set({ waiting: true });
  try {
    await new Promise<void>((resolve, reject) => {
      let started = false;
      const t0 = Date.now();
      const readMs = Math.min(12_000, Math.max(2200, text.length * 55));
      const iv = window.setInterval(() => {
        if (id !== runId) return end(new Aborted());
        const sp = S().speaking;
        if (sp) started = true;
        const el = Date.now() - t0;
        if (started && !sp) return end();
        if (!started && el > 4000 && el > readMs) return end(); // audio never started
        if (el > maxSpeak) return end();
      }, 150);
      const end = (err?: Error) => {
        window.clearInterval(iv);
        skipFn = null;
        if (err) reject(err);
        else resolve();
      };
      skipFn = () => {
        stopReply();
        S().set({ speaking: false });
        end();
      };
    });
  } finally {
    D().set({ waiting: false });
  }
  await sleep(500, id);
}

const lastFeedId = () => S().feed.reduce((m, f) => Math.max(m, f.id), 0);

/** Flash a ripple on the element the merchant "taps". */
async function tap(sel: string, id: number) {
  const el = document.querySelector<HTMLElement>(`[data-demo="${sel}"]`);
  if (el) {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    await sleep(450, id);
    el.classList.add("demo-tap");
    window.setTimeout(() => el.classList.remove("demo-tap"), 900);
  }
  await sleep(650, id);
}

async function say(actor: Actor, text: string, id: number, ms = 1300) {
  D().set({ line: { actor, text } });
  await sleep(ms, id);
}

function go(i: number) {
  D().set({ step: i, line: null });
}

export function skipWait() {
  skipFn?.();
}

export function stopDemo() {
  runId++;
  skipFn = null;
  D().set({ status: "idle", line: null, waiting: false, otpFill: null, error: null });
}

export async function startDemo() {
  const id = ++runId;
  unlockAudio();
  D().set({ status: "running", step: 0, line: null, error: null, waiting: false, otpFill: null });
  S().set({ panelOpen: true }); // judges watch the workflow alongside
  try {
    // 1. Fresh start as the hero merchant.
    go(0);
    const mid = defaultMerchantId();
    if (!mid) throw new Error("No merchants loaded");
    if (S().merchantId !== mid) login(mid);
    await resetDemo();
    await until(() => !!S().sessionId && S().wsStatus === "open" && !!S().dashboard, 20_000, "the session", id);
    await sleep(900, id);

    // 2. Nightly batch finds the gap and pushes the alert.
    go(1);
    await say("system", "Raat ka AI scan chal raha hai…", id, 600);
    const tick = S().alertTick;
    const before = lastFeedId();
    await runNightly();
    await until(() => S().alertTick > tick, 20_000, "the alert", id);
    D().set({ line: { actor: "saathi", text: "Naya sandesh: cash ki kami ka alert" } });
    await awaitReply(before, id);

    // 3–4. The merchant asks why, then for offers.
    const ask = async (text: string, ms = 1400) => {
      await say("merchant-voice", text, id, ms);
      const b = lastFeedId();
      sendText(text);
      await awaitReply(b, id);
    };
    go(2);
    await ask("Kyun kam hogi?");
    go(3);
    await ask("Offers dikhao");
    await until(() => S().screen === "S3" && !!S().offerSet?.offers.length, 10_000, "the offers", id);

    // 5. Pick the top-ranked (cheapest total cost) offer; KFS is read aloud.
    go(4);
    const offers = [...(S().offerSet?.offers ?? [])].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    const offer = offers[0];
    await say("merchant-tap", `${offer.lender?.name ?? "Lender"} · ${inr(offer.amount_paise)} chuna`, id, 900);
    await tap(`offer-${offer.id}`, id);
    let b = lastFeedId();
    selectOffer(offer);
    await until(() => S().screen === "S4", 10_000, "the Key Fact Statement", id);
    D().set({ line: { actor: "saathi", text: "Loan ki zaroori baatein padh raha hoon…" } });
    await awaitReply(b, id);

    // 6. Acknowledge the KFS; Saathi asks a comprehension question.
    go(5);
    await say("merchant-tap", "“Samajh gaya” dabaya", id, 700);
    await tap("kfs-ack", id);
    b = lastFeedId();
    kfsAck();
    await awaitReply(b, id);

    // 7. Answer it correctly.
    go(6);
    await ask(`Roz ${inr(offer.daily_paise)} katenge`);

    // 8. Explicit consent → read-back → S5.
    go(7);
    await ask("Haan, mujhe ye loan chahiye", 1600);
    await until(() => S().screen === "S5", 10_000, "the confirm screen", id);

    // 9. Confirm tap → OTP.
    go(8);
    await say("merchant-tap", "Confirm dabaya", id, 700);
    await tap("confirm", id);
    b = lastFeedId();
    const ok = await confirmTap(offer);
    if (!ok) throw new Error("Could not request the OTP");
    check(id);
    await awaitReply(b, id, 8000);

    // 10. Type the OTP and accept.
    go(9);
    const otp = S().confirm?.demo_otp ?? "";
    if (!/^\d{6}$/.test(otp)) throw new Error("No demo OTP returned");
    D().set({ otpFill: otp, line: { actor: "merchant-tap", text: `OTP ${otp}` } });
    await sleep(160 * 6 + 700, id);
    await tap("accept", id);
    b = lastFeedId();
    const r = await acceptOffer(offer, otp, newIdempotencyKey());
    check(id);
    if (!r.ok) throw new Error(r.missing.length ? `Missing steps: ${r.missing.join(", ")}` : r.message);
    await until(() => S().screen === "S6", 10_000, "the booked loan", id);
    await awaitReply(b, id);

    D().set({ status: "done", line: { actor: "saathi", text: "Loan book ho gaya · har kadam consent ledger mein darj" }, otpFill: null });
  } catch (e) {
    if (e instanceof Aborted) return;
    skipFn = null;
    D().set({ status: "error", error: (e as Error).message, waiting: false });
  }
}
