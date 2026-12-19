// Demo run: drives one complete journey end to end against the real backend, the same way a merchant would:
// spoken phrases are sent as text; taps click the real on-screen buttons (DigiLocker, OTP verify, camera, submit).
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
  selectOffer,
  sendText,
} from "./controller";
import type { AppStepKey } from "../api/types";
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
  { id: "reset", title: "Fresh start", actor: "system", note: "The merchant opens Paytm for Business. Saathi discloses it is an AI. Everything below runs on the phone: mic in, speaker out." },
  { id: "ask", title: "“Mujhe 25 hazaar ka loan chahiye”", actor: "merchant-voice", note: "The merchant asks in their own words. The forecast caps the amount at what daily sales can safely repay, then offers from 3 lender types are ranked by total cost." },
  { id: "select", title: "Picks the cheapest", actor: "merchant-tap", note: "The bank/Mudra loan is cheapest but needs the most paperwork: the part rural merchants get stuck on. Saathi starts the application and points at what to tap." },
  { id: "pii", title: "Tries to say the Aadhaar number", actor: "merchant-voice", note: "PII shield: the number is masked before the AI, the database or the screen sees it, and Saathi tells them not to say IDs aloud." },
  { id: "kyc", title: "KYC with DigiLocker", actor: "merchant-tap", note: "One consent tap. The OTP is auto-read from SMS into the box; never spoken. DigiLocker returns Aadhaar masked, so the full number never reaches us." },
  { id: "business", title: "Checks shop details", actor: "merchant-tap", note: "Kind of shop, monthly sales and Udyam are pre-filled from Paytm. The merchant only taps how old the shop is, then confirms." },
  { id: "income", title: "Account Aggregator consent", actor: "merchant-tap", note: "Proof of income without a passbook photo: a one-time, purpose-bound AA consent, approved with a tap and an auto-read OTP." },
  { id: "photos", title: "Shop photo + selfie", actor: "merchant-tap", note: "Camera only for what the lender must see. Images are hashed and thrown away after the check; only the result is kept." },
  { id: "submit", title: "Sends the application", actor: "merchant-tap", note: "22 fields: Saathi filled most of them, the merchant typed nothing. The (simulated) lender approves; the Key Fact Statement is read aloud." },
  { id: "ack", title: "“Samajh gaya”", actor: "merchant-tap", note: "KFS acknowledged. Saathi checks understanding with one question." },
  { id: "understood", title: "Answers the check", actor: "merchant-voice", note: "Comprehension is scored, not assumed, and written to the consent ledger." },
  { id: "consent", title: "“Haan, mujhe ye loan chahiye”", actor: "merchant-voice", note: "Explicit consent only. Saathi reads the terms back before anything is booked." },
  { id: "confirm", title: "Taps Confirm", actor: "merchant-tap", note: "A separate confirm tap, then an OTP: consent is never inferred from one sentence." },
  { id: "otp", title: "OTP · booked", actor: "merchant-tap", note: "The server checks every ledger step (lender approval, KFS, consent, confirm) before booking. Cooling-off is stated." },
];

/** UIDAI test-range number with a valid checksum, so the PII shield recognises it. Synthetic. */
const DEMO_SPOKEN_AADHAAR = "9999 0000 3159";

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

/** Tap a real on-screen control (it must be enabled), like the merchant would. */
async function press(sel: string, id: number, ms = 12_000) {
  await until(() => {
    const el = document.querySelector<HTMLButtonElement>(`[data-demo="${sel}"]`);
    return !!el && !el.disabled;
  }, ms, `the “${sel}” button`, id);
  await tap(sel, id);
  document.querySelector<HTMLElement>(`[data-demo="${sel}"]`)?.click();
}

const onStep = (k: AppStepKey) => () => S().application?.step === k && S().application?.status === "DRAFT";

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

    const ask = async (text: string, ms = 1400) => {
      await say("merchant-voice", text, id, ms);
      const b = lastFeedId();
      sendText(text);
      await awaitReply(b, id);
    };

    // 2. The merchant asks for a loan; the forecast sets a safe amount; offers are ranked by total cost.
    go(1);
    await ask("Mujhe 25 hazaar ka loan chahiye, Diwali ke maal ke liye", 1800);
    await until(() => S().screen === "S3" && !!S().offerSet?.offers.length, 10_000, "the offers", id);

    // 3. Pick the top-ranked (cheapest total cost) offer; the application starts.
    go(2);
    const offers = [...(S().offerSet?.offers ?? [])].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    const offer = offers[0];
    await say("merchant-tap", `${offer.lender?.name ?? "Lender"} · ${inr(offer.amount_paise)} chuna`, id, 900);
    await tap(`offer-${offer.id}`, id);
    let b = lastFeedId();
    selectOffer(offer);
    await until(() => S().screen === "S8" && !!S().application, 10_000, "the application", id);
    await awaitReply(b, id);

    // 4. The merchant starts reading out the Aadhaar number: masked, discarded, gently stopped.
    go(3);
    await ask(`Mera aadhaar ${DEMO_SPOKEN_AADHAAR} hai`, 1600);

    // 5. KYC via DigiLocker: consent tap → OTP auto-read → Verify.
    go(4);
    await say("merchant-tap", "DigiLocker dabaya", id, 700);
    await press("kyc-digilocker", id);
    await press("dl-allow", id);
    b = lastFeedId();
    await until(() => S().appSheet === "otp", 10_000, "the OTP sheet", id);
    await press("otp-verify", id);
    await until(onStep("BUSINESS"), 10_000, "KYC", id);
    await awaitReply(b, id);

    // 6. Business details: one tap for the shop's age, one to confirm.
    go(5);
    await say("merchant-tap", "“5+ saal” chuna", id, 700);
    b = lastFeedId();
    await press("biz-year-5", id);
    await awaitReply(b, id);
    b = lastFeedId();
    await press("biz-confirm", id);
    await until(onStep("INCOME"), 10_000, "the income step", id);
    await awaitReply(b, id);

    // 7. Account Aggregator consent.
    go(6);
    await say("merchant-tap", "“Sahmati dein” dabaya", id, 700);
    await press("aa-approve", id);
    b = lastFeedId();
    await until(() => S().appSheet === "otp", 10_000, "the OTP sheet", id);
    await press("otp-verify", id);
    await until(onStep("PHOTO"), 10_000, "the photo step", id);
    await awaitReply(b, id);

    // 8. Shop photo and selfie.
    go(7);
    for (const kind of ["SHOP", "SELFIE"] as const) {
      await say("merchant-tap", kind === "SHOP" ? "Dukaan ki photo" : "Selfie", id, 600);
      await press(`doc-${kind}`, id);
      b = lastFeedId();
      await press("cam-shutter", id);
      await until(() => !!S().application?.docs?.[kind], 12_000, `the ${kind.toLowerCase()} check`, id);
      await awaitReply(b, id);
    }

    // 9. Review and submit → lender decision → KFS read aloud.
    go(8);
    await until(onStep("REVIEW"), 10_000, "the review", id);
    await say("merchant-tap", "Bhej diya", id, 700);
    b = lastFeedId();
    await press("app-submit", id);
    await until(() => S().screen === "S4", 15_000, "the lender's decision", id);
    D().set({ line: { actor: "saathi", text: "Manzoor! Loan ki zaroori baatein padh raha hoon…" } });
    await awaitReply(b, id);

    // 10. Acknowledge the KFS; Saathi asks a comprehension question.
    go(9);
    await say("merchant-tap", "“Samajh gaya” dabaya", id, 700);
    await tap("kfs-ack", id);
    b = lastFeedId();
    kfsAck();
    await awaitReply(b, id);

    // 11. Answer it correctly.
    go(10);
    await ask(`Roz ${inr(offer.daily_paise)} katenge`);

    // 12. Explicit consent → read-back → S5.
    go(11);
    await ask("Haan, mujhe ye loan chahiye", 1600);
    await until(() => S().screen === "S5", 10_000, "the confirm screen", id);

    // 13. Confirm tap → OTP.
    go(12);
    await say("merchant-tap", "Confirm dabaya", id, 700);
    await tap("confirm", id);
    b = lastFeedId();
    const ok = await confirmTap(offer);
    if (!ok) throw new Error("Could not request the OTP");
    check(id);
    await awaitReply(b, id, 8000);

    // 14. OTP (auto-filled) and accept.
    go(13);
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
