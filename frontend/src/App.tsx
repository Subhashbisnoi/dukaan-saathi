import { useEffect, useState } from "react";
import { Workflow } from "./components/Workflow";
import { BehindAI } from "./components/BehindAI";
import { AdminBar, Header, Toasts } from "./components/Chrome";
import { LedgerPanel } from "./components/LedgerPanel";
import { PhoneApp } from "./components/PhoneApp";
import { Soundbox } from "./components/Soundbox";
import { DemoDirector } from "./components/DemoDirector";
import { Login } from "./screens/Login";
import { S10Evals } from "./screens/S10Evals";
import { loadMerchants } from "./store/controller";
import { useStore } from "./store/useStore";
import { saveLang } from "./lib/i18n";

export default function App() {
  const page = useStore((s) => s.page);
  const panelOpen = useStore((s) => s.panelOpen);
  const set = useStore((s) => s.set);
  const merchantId = useStore((s) => s.merchantId);
  const lang = useStore((s) => s.lang);
  const device = useStore((s) => s.device);
  const [judgeTab, setJudgeTab] = useState<"workflow" | "ai" | "ledger">("workflow");

  useEffect(() => saveLang(lang), [lang]);

  useEffect(() => {
    void loadMerchants();
    const onHash = () => set({ page: location.hash.startsWith("#/evals") ? "evals" : "demo" });
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [set]);

  return (
    <div className="app">
      <Header />
      <AdminBar />
      {page === "evals" ? (
        <S10Evals />
      ) : !merchantId ? (
        <Login />
      ) : (
        <main className={`stage ${panelOpen ? "" : "no-panel"} ${device === "phone" ? "phone-only" : ""}`}>
          {device === "soundbox" && (
            <section className="col-left">
              <Soundbox />
            </section>
          )}
          <section className="col-centre">
            <PhoneApp />
          </section>
          {panelOpen && (
            <section className="col-right">
              <div className="judge-tabs" role="tablist" aria-label="Judge view">
                {([
                  ["workflow", "Workflow"],
                  ["ai", "Behind the AI"],
                  ["ledger", "Consent ledger"],
                ] as const).map(([id, label]) => (
                  <button key={id} role="tab" aria-selected={judgeTab === id} className={judgeTab === id ? "on" : ""} onClick={() => setJudgeTab(id)}>
                    {label}
                  </button>
                ))}
              </div>
              {judgeTab === "workflow" ? <Workflow /> : judgeTab === "ai" ? <BehindAI /> : <LedgerPanel />}
            </section>
          )}
        </main>
      )}
      <DemoDirector />
      <Toasts />
    </div>
  );
}
