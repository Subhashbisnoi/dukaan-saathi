import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { appAction, uploadDoc } from "../store/controller";
import { useStore } from "../store/useStore";
import type { DocKind } from "../api/types";
import { canvasBlob, drawSample } from "../lib/sampleDoc";
import { useT, type TKey } from "../lib/i18n";

/** DigiLocker consent (simulated). The Aadhaar number is never asked for: DigiLocker returns it masked. */
function DigiLockerSheet() {
  const app = useStore((s) => s.application);
  const set = useStore((s) => s.set);
  const { t } = useT();
  const lname = app?.lender.name.split(" (")[0] ?? "";
  return (
    <>
      <div className="sheet-h dl">
        <span className="dl-logo">DL</span>
        <b>{t("sheet.dl.title")}</b>
      </div>
      <div className="sheet-b">
        <div className="cap">{t("sheet.dl.ask", { lender: lname })}</div>
        <div className="dl-docs">
          <div>🪪 {t("sheet.dl.aad")}</div>
          <div>💳 {t("sheet.dl.pan")}</div>
        </div>
        <div className="cap">{t("sheet.dl.purpose")}</div>
        <button className="btn btn-primary btn-block" data-guide="dl-allow" data-demo="dl-allow" onClick={() => appAction("app_digilocker")}>
          {t("sheet.dl.allow")}
        </button>
        <button className="btn btn-ghost btn-block" onClick={() => set({ appSheet: null })}>{t("sheet.cancel")}</button>
      </div>
    </>
  );
}

/** OTP: auto-read from the SMS into the boxes (Android SMS Retriever style). Typed if needed, never spoken. */
function OtpSheet() {
  const otp = useStore((s) => s.application?.otp ?? null);
  const set = useStore((s) => s.set);
  const { t } = useT();
  const [code, setCode] = useState("");
  const [auto, setAuto] = useState(false);

  useEffect(() => {
    setCode("");
    setAuto(false);
    if (!otp?.demo_otp) return;
    const digits = otp.demo_otp;
    let i = 0;
    let tick = 0;
    const start = window.setTimeout(() => {
      tick = window.setInterval(() => {
        i++;
        setCode(digits.slice(0, i));
        if (i >= digits.length) {
          window.clearInterval(tick);
          setAuto(true);
        }
      }, 110);
    }, 1100);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(tick);
    };
  }, [otp?.demo_otp]);

  if (!otp) return null;
  return (
    <>
      <div className="sheet-h">
        <b>{t("sheet.otp.title")}</b>
        <span className="cap">{otp.purpose === "AA" ? "Account Aggregator" : "DigiLocker"}</span>
      </div>
      <div className="sheet-b">
        <div className="cap">{t("sheet.otp.sent", { to: otp.to })}</div>
        <label className="otp-boxes">
          {Array.from({ length: 6 }).map((_, i) => (
            <span key={i} className={code[i] ? "on" : ""}>{code[i] ?? ""}</span>
          ))}
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            aria-label="OTP"
          />
        </label>
        <div className={`cap otp-auto ${auto ? "ok" : ""}`}>{auto ? `✓ ${t("sheet.otp.auto")}` : t("sheet.otp.wait")}</div>
        <button className="btn btn-primary btn-block" data-guide="otp-verify" data-demo="otp-verify" disabled={code.length !== 6} onClick={() => appAction("app_otp", code)}>
          {t("sheet.otp.verify")}
        </button>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <button className="btn btn-ghost btn-sm" onClick={() => appAction(otp.purpose === "AA" ? "app_aa" : "app_digilocker")}>{t("sheet.otp.resend")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => set({ appSheet: null })}>{t("sheet.cancel")}</button>
        </div>
        <div className="otp-never">🔒 {t("sheet.otp.never")}</div>
      </div>
    </>
  );
}

/** Camera: a sample image in the viewfinder for the demo; "Gallery / real camera" opens the phone camera. */
function CameraSheet({ kind }: { kind: DocKind }) {
  const set = useStore((s) => s.set);
  const shopName = useStore((s) => s.dashboard?.merchant.display_name ?? "Dukaan");
  const { t } = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(false);
  const isCard = kind === "AADHAAR" || kind === "PAN";

  useEffect(() => {
    if (canvas.current) drawSample(canvas.current, kind, shopName);
  }, [kind, shopName]);

  const send = async (blob: Blob | null) => {
    if (!blob || busy) return;
    setBusy(true);
    const started = Date.now();
    const r = await uploadDoc(kind, blob);
    const wait = Math.max(0, 900 - (Date.now() - started)); // let the "reading" scan be seen
    window.setTimeout(() => {
      setBusy(false);
      if (r) set({ appSheet: null });
    }, wait);
  };

  return (
    <>
      <div className="sheet-h">
        <b>{t(`app.doc.${kind}` as TKey)}</b>
        <span className="cap">{t(`sheet.cam.hint.${kind}` as TKey)}</span>
      </div>
      <div className="sheet-b">
        <div className={`viewfinder ${kind === "SELFIE" ? "round" : ""} ${busy ? "busy" : ""}`}>
          <canvas ref={canvas} />
          <span className="vf-corner tl" /><span className="vf-corner tr" /><span className="vf-corner bl" /><span className="vf-corner br" />
          {busy && <div className="vf-scan"><span />{t(isCard ? "sheet.cam.reading" : "sheet.cam.checking")}</div>}
          <span className="vf-tag">{t(isCard ? "sheet.cam.sample" : "sheet.cam.samplePhoto")}</span>
        </div>
        <button
          className="shutter"
          data-guide="cam-shutter"
          data-demo="cam-shutter"
          disabled={busy}
          aria-label={t("sheet.cam.shoot")}
          onClick={async () => canvas.current && void send(await canvasBlob(canvas.current))}
        >
          <span />
        </button>
        <label className="btn btn-ghost btn-block btn-sm">
          {t("sheet.cam.gallery")}
          <input
            type="file"
            accept="image/*"
            capture={kind === "SELFIE" ? "user" : "environment"}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void send(f);
            }}
          />
        </label>
        <button className="btn btn-ghost btn-block btn-sm" disabled={busy} onClick={() => set({ appSheet: null })}>{t("sheet.cancel")}</button>
      </div>
    </>
  );
}

/** Bottom sheets of the application screen, drawn over the phone. */
export function AppSheets() {
  const sheet = useStore((s) => s.appSheet);
  const screen = useStore((s) => s.screen);
  const set = useStore((s) => s.set);
  const open = screen === "S8" && !!sheet;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => sheet !== "otp" && set({ appSheet: null })}>
          <motion.div
            className="sheet"
            initial={{ y: 60 }}
            animate={{ y: 0 }}
            exit={{ y: 60 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            {sheet === "digilocker" ? <DigiLockerSheet /> : sheet === "otp" ? <OtpSheet /> : sheet?.startsWith("doc-") ? <CameraSheet kind={sheet.slice(4) as DocKind} /> : null}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
