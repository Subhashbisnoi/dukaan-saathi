import { useEffect } from "react";
import { BehindAI } from "./components/BehindAI";
import { AdminBar, Header, Toasts } from "./components/Chrome";
import { LedgerPanel } from "./components/LedgerPanel";
import { MerchantSwitcher, PhoneApp } from "./components/PhoneApp";
import { Soundbox } from "./components/Soundbox";
import { S10Evals } from "./screens/S10Evals";
import { loadMerchants } from "./store/controller";
import { useStore } from "./store/useStore";

export default function App() {
  const page = useStore((s) => s.page);
  const panelOpen = useStore((s) => s.panelOpen);
  const set = useStore((s) => s.set);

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
      ) : (
        <main className={`stage ${panelOpen ? "" : "no-panel"}`}>
          <section className="col-left">
            <Soundbox />
          </section>
          <section className="col-centre">
            <MerchantSwitcher />
            <PhoneApp />
          </section>
          <section className="col-right">
            {panelOpen && <BehindAI />}
            <LedgerPanel />
          </section>
        </main>
      )}
      <Toasts />
    </div>
  );
}
