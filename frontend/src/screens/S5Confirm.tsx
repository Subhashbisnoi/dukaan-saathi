import { useEffect, useRef, useState } from "react";
import { acceptOffer, confirmTap, kfsAck, newIdempotencyKey, sendText } from "../store/controller";
import { useStore } from "../store/useStore";
import { useDemo } from "../store/demo";
import { inr, pctBps, rupeeWords } from "../lib/format";
import { useT, type TKey } from "../lib/i18n";

const STEPS = ["KFS_ACK", "CONSENT_GIVEN", "CONFIRM_TAP", "OTP"];

/** S5: confirm (digits + words) then mock OTP, then accept. */
export function S5Confirm() {
  const confirm = useStore((s) => s.confirm);
  const otpFill = useDemo((s) => s.otpFill);
  const { t, lang } = useT();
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

  // Demo run: the OTP was requested outside this screen's button, so show the OTP step.
  useEffect(() => {
    if (confirm?.otp_ref) setStage("otp");
  }, [confirm?.otp_ref]);

  // Demo run: type the OTP into the boxes one digit at a time.
  useEffect(() => {
    if (!otpFill) return;
    setStage("otp");
    const ds = otpFill.slice(0, 6).split("");
    const timers = ds.map((_, i) =>
      window.setTimeout(() => setDigits(ds.slice(0, i + 1).concat(Array(6 - i - 1).fill(""))), 160 * (i + 1)),
    );
    return () => timers.forEach((x) => window.clearTimeout(x));
  }, [otpFill]);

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
      else setErr(r.message || t("s5.failed"));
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
        <h2 className="screen-h">{t("s5.title")}</h2>
      </div>

      <div className="card card-lg move-up" style={{ animationDelay: "60ms", textAlign: "center" }}>
        <div className="cap">{t("s5.from", { lender: offer.lender?.name ?? t("c.lender") })}</div>
        <div className="big-money">{inr(offer.amount_paise)}</div>
        {lang !== "en" && <div className="hi" style={{ fontWeight: 600, color: "var(--navy-2)" }}>{words.hi}</div>}
        {lang !== "hi" && <div className="en">{words.en}</div>}
        <div className="offer-grid" style={{ textAlign: "left", marginTop: 14 }}>
          <div className="kv"><div className="k">{t("c.daily")}</div><div className="v hl">{inr(offer.daily_paise)}</div></div>
          <div className="kv"><div className="k">{t("c.tenor")}</div><div className="v">{t("c.days", { n: offer.tenor_days ?? "—" })}</div></div>
          <div className="kv"><div className="k">APR</div><div className="v">{pctBps(offer.apr_bps)}</div></div>
          <div className="kv"><div className="k">{t("c.fees")}</div><div className="v">{inr(offer.fee_paise)}</div></div>
          <div className="kv" style={{ gridColumn: "span 2" }}><div className="k">{t("c.repay")}</div><div className="v">{inr(offer.total_repay_paise)}</div></div>
        </div>
        <div style={{ marginTop: 12, fontSize: 14 }}>
          {t("s5.readback", { amt: inr(offer.amount_paise), daily: inr(offer.daily_paise), n: offer.tenor_days ?? "—" })}
        </div>
      </div>

      <div className="rule move-up" style={{ animationDelay: "100ms" }}>
        {t("s5.cooling", { n: offer.lender?.cooling_off_days ?? "—" })}
      </div>

      {stage === "confirm" ? (
        <button className="btn btn-primary btn-block move-up" data-demo="confirm" onClick={onConfirm} disabled={busy}>
          {busy ? t("s5.sendingOtp") : t("s5.confirm")}
        </button>
      ) : (
        <div className="card move-up col" style={{ alignItems: "stretch" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: 700, color: "var(--navy)" }}>{t("s5.otpTitle")}</div>
            <div className="en">{t("s5.otpSub")}</div>
            {confirm?.demo_otp && (
              <div className="chip chip-warn" style={{ marginTop: 6 }}>
                {t("s5.demoOtp")} <span className="mono" style={{ fontSize: 13 }}>{confirm.demo_otp}</span>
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
              <b>{t("s5.missing")}</b>
              <ul>
                {missing.map((m) => (
                  <li key={m}>
                    {STEPS.includes(m) ? t(`step.${m}` as TKey) : m}
                    {m === "CONSENT_GIVEN" && (
                      <button className="chip" style={{ marginLeft: 6 }} onClick={() => sendText("Haan, le lo")}>
                        {t("s5.sendConsent")}
                      </button>
                    )}
                    {m === "KFS_ACK" && (
                      <button className="chip" style={{ marginLeft: 6 }} onClick={kfsAck}>
                        {t("s4.ack")}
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
          <button className="btn btn-primary btn-block" data-demo="accept" onClick={onAccept} disabled={busy || otp.length !== 6}>
            {busy ? t("s5.busy") : t("s5.accept")}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => void onConfirm()} disabled={busy}>
            {t("s5.resend")}
          </button>
        </div>
      )}
    </div>
  );
}
