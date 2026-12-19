import { useEffect, useState } from "react";
import { defaultMerchantId, loadMerchants, login } from "../store/controller";
import { startDemo } from "../store/demo";
import { useStore } from "../store/useStore";
import { useT } from "../lib/i18n";
import { LangSwitch } from "../components/Chrome";

/** "tea_stall" -> "Tea stall" */
function humanize(v: string | null | undefined): string {
  if (!v) return "";
  const s = v.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Mock login for the hackathon demo: no password, the user just picks a merchant. */
export function Login() {
  const merchants = useStore((s) => s.merchants);
  const { t } = useT();
  const [picked, setPicked] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // preselect the demo's hero merchant once the list arrives
  useEffect(() => {
    if (!picked && merchants.length) setPicked(defaultMerchantId());
  }, [merchants, picked]);

  const retry = async () => {
    setRetrying(true);
    await loadMerchants();
    setRetrying(false);
  };

  return (
    <main className="login">
      <section className="login-hero move-up">
        <div className="login-kicker">{t("login.kicker")}</div>
        <h1>
          Dukaan<span>Saathi</span>
        </h1>
        <p className="login-lead">{t("login.lead")}</p>
        <p className="login-lead-en">{t("login.desc")}</p>
        <ul className="login-points">
          <li><b>{t("login.p1.b")}</b> · {t("login.p1")}</li>
          <li><b>{t("login.p2.b")}</b> · {t("login.p2")}</li>
          <li><b>{t("login.p3.b")}</b> · {t("login.p3")}</li>
        </ul>
      </section>

      <section className="card card-lg login-card move-up" aria-labelledby="login-title">
        <h2 id="login-title" className="card-title">{t("login.title")}</h2>
        <LangSwitch />
        <div className="cap">{t("login.sub")}</div>

        {merchants.length === 0 ? (
          <div className="login-empty">
            <div className="muted">{t("login.loading")}</div>
            <button className="btn btn-secondary btn-sm" onClick={() => void retry()} disabled={retrying}>
              {retrying ? t("login.retrying") : t("login.retry")}
            </button>
          </div>
        ) : (
          <div className="login-list" role="radiogroup" aria-label="Choose a merchant">
            {merchants.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={picked === m.id}
                className={`login-row ${picked === m.id ? "on" : ""}`}
                onClick={() => setPicked(m.id)}
                onDoubleClick={() => login(m.id)}
              >
                <span className="avatar">{m.display_name.trim().charAt(0).toUpperCase()}</span>
                <span className="login-who">
                  <span className="login-name">
                    <b>{m.display_name}</b>
                    {m.has_loan && <span className="tag chip-ok">{t("tag.loan")}</span>}
                  </span>
                  <small>{[humanize(m.category), m.city].filter(Boolean).join(" · ")}</small>
                  {m.demo_role && <span className="login-scenario">{m.demo_role}</span>}
                </span>
                <span className="login-radio" aria-hidden />
              </button>
            ))}
          </div>
        )}

        <button className="btn btn-primary btn-block" disabled={!picked} onClick={() => picked && login(picked)}>
          {t("login.continue")}
        </button>
        <button className="btn btn-secondary btn-block login-demo" onClick={() => void startDemo()}>
          ▶ {t("login.demo")}
        </button>
        <div className="cap login-foot">{t("login.foot")}</div>
      </section>
    </main>
  );
}
