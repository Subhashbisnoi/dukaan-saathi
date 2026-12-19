import { useEffect, useRef } from "react";
import { appAction } from "../store/controller";
import { useStore } from "../store/useStore";
import type { AppStepKey, Application, DocKind } from "../api/types";
import { inr } from "../lib/format";
import { useT, type TKey } from "../lib/i18n";

const STEP_ICON: Record<AppStepKey, string> = { KYC: "🪪", BUSINESS: "🏪", INCOME: "🏦", PHOTO: "📷", REVIEW: "📝" };
const STUCK_MS = 25_000;

function SourceChip({ source }: { source: string | null }) {
  const { t } = useT();
  if (!source) return null;
  return <span className={`src-chip src-${source}`}>{t(`app.src.${source}` as TKey)}</span>;
}

function DocTile({ kind, app }: { kind: DocKind; app: Application }) {
  const set = useStore((s) => s.set);
  const { t } = useT();
  const done = !!app.docs?.[kind];
  const masked = app.docs?.[kind]?.pii?.[0]?.masked;
  return (
    <button
      className={`doc-tile ${done ? "done" : ""}`}
      data-guide={`doc-${kind}`}
      data-demo={`doc-${kind}`}
      disabled={done}
      onClick={() => set({ appSheet: `doc-${kind}` })}
    >
      <span className="doc-ico">{done ? "✓" : kind === "SELFIE" ? "🤳" : kind === "SHOP" ? "🏪" : "🪪"}</span>
      <span className="doc-t">{t(`app.doc.${kind}` as TKey)}</span>
      <span className="doc-s">{done ? masked ?? t("app.doc.done") : t("app.doc.take")}</span>
    </button>
  );
}

function KycPanel({ app }: { app: Application }) {
  const set = useStore((s) => s.set);
  const { t } = useT();
  const started = !!app.docs?.AADHAAR || !!app.docs?.PAN;
  return (
    <div className="step-panel">
      {!started && (
        <button className="dl-btn" data-guide="kyc-digilocker" data-demo="kyc-digilocker" onClick={() => set({ appSheet: "digilocker" })}>
          <span className="dl-logo">DL</span>
          <span>
            <b>{t("app.kyc.dl")}</b>
            <small>{t("app.kyc.dl.sub")}</small>
          </span>
          <span className="dl-arrow">›</span>
        </button>
      )}
      {!started && <div className="or-line"><span>{t("app.kyc.or")}</span></div>}
      <div className="doc-row">
        <DocTile kind="AADHAAR" app={app} />
        <DocTile kind="PAN" app={app} />
      </div>
    </div>
  );
}

function BusinessPanel({ app }: { app: Application }) {
  const { t } = useT();
  const b = app.business ?? {};
  const years = b.year_choices ?? [1, 3, 5, 10];
  const onYear = years.filter((n) => b.years != null && n <= b.years).pop();
  return (
    <div className="step-panel">
      <div className="kv-list">
        <div><span>{t("app.biz.kaam")}</span><b>{b.shop_type ?? "—"}</b><SourceChip source="paytm" /></div>
        <div><span>{t("app.biz.sales")}</span><b>{b.monthly_sales_rs ? inr(b.monthly_sales_rs * 100) : "—"}</b><SourceChip source="paytm" /></div>
        <div><span>{t("app.biz.udyam")}</span><b className="mono">{b.udyam ?? "—"}</b><SourceChip source="udyam" /></div>
      </div>
      <div className="q-label">{t("app.biz.years")}</div>
      <div className="year-chips" data-guide="biz-years">
        {years.map((n) => (
          <button
            key={n}
            className={`chip ${onYear === n ? "on" : ""}`}
            data-demo={`biz-year-${n}`}
            onClick={() => appAction("app_business", JSON.stringify({ years: n }))}
          >
            {t("app.biz.yr", { n })}
          </button>
        ))}
      </div>
      <button className="btn btn-primary btn-block" data-guide="biz-confirm" data-demo="biz-confirm" disabled={!b.years} onClick={() => appAction("app_biz_ok")}>
        {t("app.biz.ok")}
      </button>
    </div>
  );
}

function IncomePanel({ app }: { app: Application }) {
  const { t } = useT();
  const c = app.aa_consent;
  const lname = app.lender.name.split(" (")[0];
  return (
    <div className="step-panel">
      <div className="consent-card">
        <div className="consent-h">{c?.aa ?? "Account Aggregator"}</div>
        <div className="kv-list">
          <div><span>{t("app.aa.what")}</span><b>{t("app.aa.whatv", { n: c?.range_months ?? 12 })}</b></div>
          <div><span>{t("app.aa.to")}</span><b>{lname}</b></div>
          <div><span>{t("app.aa.why")}</span><b>{t("app.aa.whyv")}</b></div>
          <div><span>{t("app.aa.how")}</span><b>{t("app.aa.howv", { n: c?.expires_days ?? 1 })}</b></div>
        </div>
      </div>
      <button className="btn btn-primary btn-block" data-guide="aa-approve" data-demo="aa-approve" onClick={() => appAction("app_aa")}>
        {t("app.aa.ok")}
      </button>
    </div>
  );
}

function PhotoPanel({ app }: { app: Application }) {
  const { t } = useT();
  return (
    <div className="step-panel">
      <div className="cap">{t("app.photo.sub")}</div>
      <div className="doc-row">
        <DocTile kind="SHOP" app={app} />
        <DocTile kind="SELFIE" app={app} />
      </div>
    </div>
  );
}

function ReviewPanel({ app }: { app: Application }) {
  const { t } = useT();
  const groups = [...new Set(app.form.map((f) => f.group))];
  const lname = app.lender.name.split(" (")[0];
  return (
    <div className="step-panel">
      <div className="q-label">{t("app.review")}</div>
      <div className="form-review">
        {groups.map((g) => (
          <div key={g} className="fr-group">
            <div className="fr-g">{g}</div>
            {app.form.filter((f) => f.group === g).map((f) => (
              <div key={f.label} className="fr-row">
                <span>{f.label}</span>
                <b>{f.value ?? "—"}</b>
                <SourceChip source={f.source} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <button className="btn btn-primary btn-block" data-guide="app-submit" data-demo="app-submit" onClick={() => appAction("app_submit")}>
        {t("app.submit", { lender: lname })}
      </button>
    </div>
  );
}

const PANELS: Record<AppStepKey, (p: { app: Application }) => JSX.Element> = {
  KYC: KycPanel,
  BUSINESS: BusinessPanel,
  INCOME: IncomePanel,
  PHOTO: PhotoPanel,
  REVIEW: ReviewPanel,
};

/** S8: the loan application. Saathi fills it; the merchant taps, shows documents and approves. Nothing is typed. */
export function S8Application() {
  const app = useStore((s) => s.application);
  const sheet = useStore((s) => s.appSheet);
  const speaking = useStore((s) => s.speaking);
  const caption = useStore((s) => s.caption);
  const { t } = useT();
  const nudged = useRef<string | null>(null);

  // Stuck? If nothing happens on a step for a while, Saathi offers help and points at the next button.
  useEffect(() => {
    if (!app || app.status !== "DRAFT" || speaking || sheet) return;
    const key = `${app.id}:${app.step}:${app.touch.taps}`;
    if (nudged.current === key) return;
    const id = window.setTimeout(() => {
      nudged.current = key;
      appAction("app_stuck");
    }, STUCK_MS);
    return () => window.clearTimeout(id);
  }, [app, speaking, sheet, caption]);

  if (!app) return <div className="skeleton" style={{ height: 300 }} />;
  const lname = app.lender.name.split(" (")[0];
  const idx = app.steps.findIndex((s) => s.key === app.step);
  const Panel = PANELS[app.step];

  return (
    <div className="screen app8">
      <div className="card app-head move-up">
        <div className="row">
          <div style={{ minWidth: 0 }}>
            <div className="card-title">{t("app.title", { lender: lname })}</div>
            <div className="cap">{app.lender.name.match(/\((.*)\)/)?.[1] ?? ""} · {inr(app.amount_paise)}</div>
          </div>
          <span className="spacer" />
          <span className="chip">{t("app.step", { i: Math.min(idx + 1, app.steps.length), n: app.steps.length })}</span>
        </div>
        <div className="app-progress">
          {app.steps.map((s) => (
            <span key={s.key} className={s.status} />
          ))}
        </div>
        <div className="cap">{t("app.sub")}</div>
      </div>

      <div className="touch-strip move-up" style={{ animationDelay: "40ms" }}>
        <div><b>{app.touch.by_saathi}/{app.touch.fields}</b><span>{t("app.touch.fill")}</span></div>
        <div><b>{app.touch.taps}</b><span>{t("app.touch.taps")}</span></div>
        <div className="zero"><b>{app.touch.typed}</b><span>{t("app.touch.typed")}</span></div>
      </div>

      {app.decision && (
        <div className={`card decision ${app.decision.status === "APPROVED" ? "ok" : "warn"}`}>
          {app.decision.status === "APPROVED" ? t("app.decision.ok", { ref: app.decision.sanction_ref }) : t("app.decision.ref")}
        </div>
      )}

      <div className="steps8">
        {app.steps.map((s, i) => (
          <div key={s.key} className={`step8 ${s.status}`}>
            <div className="step8-h">
              <span className="step8-ico">{s.status === "done" ? "✓" : STEP_ICON[s.key]}</span>
              <div style={{ minWidth: 0 }}>
                <div className="step8-t">{i + 1}. {s.label}</div>
                {s.note && <div className="cap">{s.note}</div>}
              </div>
            </div>
            {s.status === "active" && app.status === "DRAFT" && <Panel app={app} />}
          </div>
        ))}
      </div>

      {app.pii.length > 0 && (
        <div className="pii-card">
          <div className="pii-h">🔒 {t("app.pii")}</div>
          <div className="cap">{t("app.pii.sub")}</div>
          <div className="pii-list">
            {app.pii.map((p, i) => (
              <div key={i}>
                <span className="mono">{p.kind} {p.masked}</span>
                {p.where && <small>{p.where}</small>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
