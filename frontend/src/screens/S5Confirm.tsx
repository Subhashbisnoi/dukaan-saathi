import { useEffect, useRef, useState } from "react";
import { acceptOffer, confirmTap, kfsAck, newIdempotencyKey, sendText } from "../store/controller";
import { useStore } from "../store/useStore";
import { inr, pctBps, rupeeWords } from "../lib/format";

const STEP_COPY: Record<string, { hi: string; en: string }> = {
  KFS_ACK: { hi: "KFS sunkar “Samajh gaya” dabayein", en: "Acknowledge the KFS" },
  CONSENT_GIVEN: { hi: "Bolkar sehmati dein: “Haan, le lo”", en: "Give spoken consent (or the text fallback)" },
  CONFIRM_TAP: { hi: "“Confirm” button dabayein", en: "Tap Confirm" },
  OTP: { hi: "Sahi OTP daalein", en: "Enter the correct OTP" },
};

/** S5: confirm (digits + words) then mock OTP, then accept. */
export function S5Confirm() {
  const confirm = useStore((s) => s.confirm);
  const [stage, setStage] = useState<"confirm" | "otp">("confirm");
  const [busy, setBusy] = useState(false);
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [missing, setMissing] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const keyRef = useRef<string>(newIdempotencyKey());
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const offer = confirm?.offer ?? null;
  const offerId = offer?.id;

  useEffect(() => {
    setStage("confirm");
    setDigits(Array(6).fill(""));
    setMissing(null);
    setErr(null);
    keyRef.current = newIdempotencyKey();
  }, [offerId]);

  useEffect(() => {
    if (stage === "otp") boxes.current[0]?.focus();
  }, [stage]);

  if (!offer) return <div className="skeleton" style={{ height: 300 }} />;

  const words = rupeeWords(offer.amount_paise);
  const otp = digits.join("");

  const onConfirm = async () => {
    setBusy(true);
    setErr(null);
    const ok = await confirmTap(offer);
    setBusy(false);
    if (ok) setStage("otp");
  };

  const onAccept = async () => {
    setBusy(true);
    setErr(null);
    setMissing(null);
    const r = await acceptOffer(offer, otp, keyRef.current);
    setBusy(false);
    if (!r.ok) {
      // Keep the key only for transport failures, so a true retry is idempotent.
      if (!/network/i.test(r.message)) keyRef.current = newIdempotencyKey();
      if (r.missing.length) setMissing(r.missing);
      else setErr(r.message || "Accept nahi hua");
    }
  };

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      // paste
      const next = Array(6).fill("");
      clean.slice(0, 6).split("").forEach((c, j) => (next[j] = c));
      setDigits(next);
      boxes.current[Math.min(clean.length, 5)]?.focus();
      return;
    }
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    if (clean && i < 5) boxes.current[i + 1]?.focus();
  };

  return (
    <div className="screen">
      <div className="move-up">
        <h2 className="screen-h">Pakka karein</h2>
        <div className="en">Confirm your loan</div>
      </div>

      <div className="card card-lg move-up" style={{ animationDelay: "60ms", textAlign: "center" }}>
        <div className="cap">{offer.lender?.name ?? "Lender"} se loan</div>
        <div className="big-money">{inr(offer.amount_paise)}</div>
        <div className="hi" style={{ fontWeight: 600, color: "var(--navy-2)" }}>{words.hi}</div>
        <div className="en">{words.en}</div>
        <div className="offer-grid" style={{ textAlign: "left", marginTop: 14 }}>
          <div className="kv"><div className="k">Roz · daily</div><div className="v hl">{inr(offer.daily_paise)}</div></div>
          <div className="kv"><div className="k">Avadhi · tenor</div><div className="v">{offer.tenor_days ?? "—"} din</div></div>
          <div className="kv"><div className="k">APR</div><div className="v">{pctBps(offer.apr_bps)}</div></div>
          <div className="kv"><div className="k">Fees</div><div className="v">{inr(offer.fee_paise)}</div></div>
          <div className="kv" style={{ gridColumn: "span 2" }}><div className="k">Kul chukana · total repay</div><div className="v">{inr(offer.total_repay_paise)}</div></div>
        </div>
        <div className="hi" style={{ marginTop: 12, fontSize: 14 }}>
          “{inr(offer.amount_paise)}, roz {inr(offer.daily_paise)}, {offer.tenor_days} din. Sahi hai?”
        </div>
      </div>

      <div className="rule move-up" style={{ animationDelay: "100ms" }}>
        Aap {offer.lender?.cooling_off_days ?? "—"} din ke andar bina kisi kharche ke loan cancel kar sakte hain.
        <div className="en">Cooling-off: cancel within {offer.lender?.cooling_off_days ?? "—"} days at no cost.</div>
      </div>

      {stage === "confirm" ? (
        <button className="btn btn-primary btn-block move-up" onClick={onConfirm} disabled={busy}>
          {busy ? "OTP bhej rahe hain…" : "Confirm"} <span className="sub">Haan, sahi hai</span>
        </button>
      ) : (
        <div className="card move-up col" style={{ alignItems: "stretch" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: 700, color: "var(--navy)" }}>OTP daalein</div>
            <div className="en">Enter the 6-digit OTP sent to your phone (mock)</div>
            {confirm?.demo_otp && (
              <div className="chip chip-warn" style={{ marginTop: 6 }}>
                Demo OTP: <span className="mono" style={{ fontSize: 13 }}>{confirm.demo_otp}</span>
              </div>
            )}
          </div>
          <div className={`otp-boxes ${err ? "err" : ""}`}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => (boxes.current[i] = el)}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={d}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
                  if (e.key === "Enter" && otp.length === 6) void onAccept();
                }}
                aria-label={`OTP digit ${i + 1}`}
              />
            ))}
          </div>
          {err && <div className="err-msg" style={{ textAlign: "center" }}>{err}</div>}
          {missing && (
            <div className="missing">
              <b>Kuch kadam baaki hain · steps still missing:</b>
              <ul>
                {missing.map((m) => (
                  <li key={m}>
                    {STEP_COPY[m]?.hi ?? m} <span className="en">({STEP_COPY[m]?.en ?? m})</span>
                    {m === "CONSENT_GIVEN" && (
                      <button className="chip" style={{ marginLeft: 6 }} onClick={() => sendText("Haan, le lo")}>
                        “Haan, le lo” bhejein
                      </button>
                    )}
                    {m === "KFS_ACK" && (
                      <button className="chip" style={{ marginLeft: 6 }} onClick={kfsAck}>
                        Samajh gaya
                      </button>
                    )}
                    {m === "CONFIRM_TAP" && (
                      <button className="chip" style={{ marginLeft: 6 }} onClick={() => void onConfirm()}>
                        Confirm
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button className="btn btn-primary btn-block" onClick={onAccept} disabled={busy || otp.length !== 6}>
            {busy ? "Ho raha hai…" : "Loan lein"} <span className="sub">Accept</span>
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => void onConfirm()} disabled={busy}>
            OTP dobara bhejein · resend
          </button>
        </div>
      )}
    </div>
  );
}
