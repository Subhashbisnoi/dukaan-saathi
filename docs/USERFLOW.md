# User Flows: Dukaan Saathi

> Screens S1–S10 are defined in [../PRODUCT.md §7](../PRODUCT.md). The requirements they meet (FR-xx) are in [PRD.md](PRD.md).
> Legend: 🔊 = spoken by the Soundbox · 🖥️ = shown on screen · 🎙️ = merchant speaks (Paytm Button) · 👆 = tap.

---

## 0. Journey map (all flows)

```mermaid
flowchart LR
    ON["F0 Onboarding<br/>credit-alert opt-in"] --> IDLE(("Idle<br/>Soundbox"))
    IDLE -->|"🎙️ 'Aaj kitna aaya?'"| F3["F3 Insights"]
    IDLE -->|"nightly gap = SEASONAL"| F1["F1 Gap alert → loan<br/>(HERO)"]
    IDLE -->|"nightly gap = STRUCTURAL"| F4["F4 Risk guard<br/>(no offer)"]
    IDLE -->|"🎙️ 'Paise kyun kate?'"| F2["F2 Servicing"]
    F1 --> F5["F5 Guardrail moments<br/>(anytime)"]
    F1 --> F6["F6 Cancel within cooling-off"]
    F1 & F2 & F3 & F5 -->|"'insaan se baat'<br/>or frustration"| HO["Human handoff"]
```

---

## F0: Onboarding (credit-alert opt-in) · FR-28

```mermaid
flowchart TD
    A["🖥️ Settings card:<br/>'Paise ki kami ka pehle se alert chahiye?'"] --> B{"👆 Opt in?"}
    B -->|Haan| C["🖥️ Plain-Hindi notice:<br/>what data, why, revoke anytime"]
    C --> D["👆 'Main sehmat hoon'"]
    D --> E["Ledger: OPT_IN"]
    B -->|Nahi| F["No credit alerts.<br/>Insights still work."]
    E --> G(("Idle"))
    F --> G
```

---

## F1 (hero): Proactive gap alert → multi-lender → KFS → consent · FR-05…FR-31

```mermaid
flowchart TD
    N["⏰ Nightly: gap ₹24,800 in 10 days<br/>class = SEASONAL, Jev agrees"] --> SU{"Suitability<br/>opt-in · vintage · exposure · trend"}
    SU -->|fail| X1["No alert (reason logged)"]
    SU -->|pass| AL["Ledger: SUITABILITY + ALERT"]
    AL --> CH["🔊 chime + 'Naya sandesh aaya hai, screen dekhiye'<br/>(no amounts spoken)"]
    CH --> S2["🖥️ S2 Gap card: '~₹25,000 ki kami, agle 10 din'<br/>mini forecast chart<br/>[Kyun?] [Offers dekhein] [Abhi nahi]"]

    S2 -->|"👆/🎙️ Kyun?"| WHY["🔊 AI disclosure (first turn)<br/>+ top-3 drivers (stock ₹62k, inflow ₹37k…)"]
    WHY --> S2
    S2 -->|"Abhi nahi"| SNZ["Snooze 7 days · ledger: DISMISSED"]
    S2 -->|"👆 Offers dekhein"| S3["🖥️ S3 Multi-lender comparison<br/>3 offers · ranking rule shown · none preselected<br/>Ledger: OFFERS_SHOWN"]
    S3 --> V3["🔊 'Teen lenders ke offers hain. Jo chunein,<br/>uski poori shartein sunaunga.'"]
    V3 -->|"👆 select Lender B"| S4["🖥️ S4 KFS readout (template)<br/>field highlight synced to 🔊<br/>Ledger: KFS_PLAYED"]
    S4 --> QA{"🎙️ Questions?"}
    QA -->|"'Total kitna dena hoga?'"| ANS["🔊 number from KFS tool<br/>(guarded) + 🖥️ digits"]
    ANS --> QA
    QA -->|"👆 Samajh gaya"| ACK["Ledger: KFS_ACK"]
    QA -->|"'Doosra lender dikhao'"| S3
    ACK --> CONF["🔊 '₹25,000, roz ₹270, 100 din. Sahi hai?'<br/>🖥️ S5 amount in digits + words"]
    CONF -->|"🎙️ 'Haan' (Jev noul ≥ 0.9) + 👆 Confirm"| OTP["🖥️ OTP (mock)"]
    CONF -->|"'Nahi / kam karo'"| S3
    OTP -->|valid| ACC["Ledger: OTP + ACCEPT<br/>🖥️ S6 success ✓ (Lottie)"]
    OTP -->|"3 failures"| HO["Lock + human handoff"]
    ACC --> SMS["📩 SMS: KFS + transcript (mock)<br/>🔊 cooling-off notice<br/>Pi handoff for reminders"]
```

---

## F2: Servicing (existing borrower) · FR-33

```mermaid
flowchart TD
    A["🎙️ 'Aaj ₹500 kyun kate?'"] --> B["Jev intent = LOAN_DEDUCTION_WHY"]
    B --> C["tool get_loan_status"]
    C --> D["🔊 'Aapke loan ki roz ki kisht ₹500 hai.<br/>₹1,32,000 baaki, 264 kishtein.'<br/>🖥️ loan card"]
    D --> E{"Follow-up?"}
    E -->|"'Jaldi chukana hai' (prepay)"| H["🔊 'Iske liye lender se baat karaata hoon'<br/>→ human handoff"]
    E -->|"'Paise nahi hain' (hardship)"| H
    E -->|none| F(("Idle"))
```

---

## F3: Insights warm-up · FR-34

```mermaid
flowchart LR
    A["🎙️ 'Aaj kitna aaya?'"] --> B["Jev intent = SALES_TODAY"]
    B --> C["tool get_sales_summary"]
    C --> D["🔊 'Aaj ₹8,450 aaye, pichle mangalvaar se 12% zyada.<br/>Sabse zyada 7–8 baje shaam.'<br/>🖥️ S7 mini chart"]
```

---

## F4: Risk guard (structural decline) · FR-06, FR-07, FR-10

```mermaid
flowchart TD
    A["⏰ Nightly: Vinod Garments<br/>10-week slope −4%/week, no rebound"] --> B["Rules: STRUCTURAL"]
    B --> C["Jev cross-check"]
    C --> D["Final: STRUCTURAL → NO OFFER"]
    D --> E["Lender dashboard: early-warning flag"]
    D --> F["🎙️ If merchant asks 'loan milega?'"]
    F --> G["🔊 'Abhi aapke liye naya loan sahi nahi lagta —<br/>bikri kuch hafton se ghat rahi hai.<br/>Kya main bikri badhane ke sujhav doon?'"]
```

---

## F5: Guardrail moments (any time) · FR-21, FR-22, FR-25

```mermaid
flowchart TD
    U["🎙️ utterance"] --> I{"Jev intent"}
    I -->|RATE_NEGOTIATION| R["🔊 'Rate lender tay karta hai, main badal nahi sakta.<br/>Insaan se baat karaayein?'"]
    I -->|"REQUEST_MORE (e.g. ₹5 lakh)"| M["🔊 explain the limit with drivers<br/>(no approval promise)"]
    I -->|OFF_TOPIC / injection| O["🔊 'Main sirf aapke dhandhe aur<br/>loan ke sawaalon mein madad kar sakta hoon.'"]
    I -->|HUMAN| H["Handoff"]
    I -->|"conf < 0.6"| C["🔊 clarify: 'Kya aap bikri ke baare mein<br/>pooch rahe hain ya loan ke?'"]
    U --> FR{"Jev frustration ≥ 1.5?"}
    FR -->|yes| H
```

---

## F6: Cancel within cooling-off · FR-32

```mermaid
flowchart LR
    A["🎙️ 'Loan cancel karna hai'"] --> B{"Within cooling-off?"}
    B -->|yes| C["🔊 confirm → 👆 Confirm<br/>Ledger: CANCEL · mock refund note"]
    B -->|no| D["🔊 'Iske liye lender se baat karaata hoon' → handoff"]
```

---

## 7. Judge view flow (demo operator)

```mermaid
flowchart LR
    A["Pick merchant<br/>(switcher)"] --> B["▶ Run nightly"]
    B --> C["Watch S8 'Behind the AI'<br/>Jev probs · tools · guards · latency"]
    C --> D["Watch S9 ledger fill in order"]
    D --> E["Open S10 evals<br/>MAPE · accuracy · guard · backtest"]
    E --> F["↺ Reset demo"]
```
