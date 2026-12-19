# HLD (High-Level Design): Dukaan Saathi

> Read with [PRD.md](PRD.md) (what) and [LLD.md](LLD.md) (how, at class level). Stack details are in [TECH_STACK.md](TECH_STACK.md).

---

## 1. System context

```mermaid
flowchart LR
    M["👤 Merchant<br/>(Soundbox + app view)"]
    J["🧑‍⚖️ Judge / Ops<br/>(AI panel, ledger, evals)"]
    subgraph DS["Dukaan Saathi"]
      FE["Web app<br/>(Amplify)"]
      BE["Backend API<br/>(EC2)"]
    end
    OAI["OpenAI<br/>ASR · LLM · TTS"]
    JEV["TypeSafe Jev<br/>decision model"]
    LND["Lenders A/B/C<br/>(mock NBFC APIs)"]
    SMS["SMS / OTP<br/>(mock)"]
    PI["Paytm Pi agents<br/>(collections; mock handoff)"]

    M <--> FE
    J <--> FE
    FE <-->|HTTPS + WSS| BE
    BE -->|audio / text| OAI
    BE -->|state + typed questions| JEV
    BE --> LND
    BE --> SMS
    BE --> PI
```

---

## 2. Deployment view (AWS ap-south-1)

```mermaid
flowchart TB
    subgraph Browser["Merchant / judge browser"]
      UI["React SPA<br/>mic (MediaRecorder) · audio player"]
    end

    subgraph AMP["AWS Amplify Hosting"]
      CDN["CloudFront CDN<br/>static build (dist/)"]
    end

    subgraph EC2["AWS EC2 t3.medium · Ubuntu 24.04 · Elastic IP"]
      direction TB
      NGX["Nginx :443<br/>TLS (Let's Encrypt)<br/>REST + WebSocket proxy"]
      subgraph DC["docker compose network (internal)"]
        API["saathi-api<br/>FastAPI + Uvicorn ×2<br/>APScheduler (nightly)"]
        PG[("PostgreSQL 16<br/>EBS volume")]
      end
      NGX --> API
      API --> PG
    end

    S3[("S3 bucket<br/>pg_dump backups")]
    OAI["OpenAI API"]
    JEV["api.typesafe.ai"]

    UI -->|"GET app (HTTPS)"| CDN
    UI -->|"REST https://api.../v1"| NGX
    UI <-->|"WSS /ws/session/{id}"| NGX
    API -->|HTTPS| OAI
    API -->|HTTPS| JEV
    PG -.->|nightly cron| S3
```

**Network rules:** only 443/80 are public (and 22 from the admin IP). Postgres 5432 is reachable only inside the Docker network. Secrets live in `/opt/saathi/.env` on the EC2.

---

## 3. Container and component view (backend)

```mermaid
flowchart TB
    subgraph API["FastAPI app"]
      direction TB
      R1["REST routers<br/>merchants · offers · consent · loans · admin · evals"]
      WS["WebSocket session handler<br/>/ws/session/{merchant_id}"]

      subgraph AI["AI layer"]
        ORC["ConversationOrchestrator<br/>(state machine)"]
        SPE["SpeechService<br/>ASR + TTS (OpenAI)"]
        DEC["DecisionEngine<br/>(Jev: intent, consent, policy, mood, gap cross-check)"]
        LLM["ReplyComposer<br/>(OpenAI structured output)"]
        GRD["Guards<br/>NumberGuard + PolicyGuard"]
        TLS["ToolRegistry<br/>(deterministic tools)"]
      end

      subgraph DOM["Domain layer (pure Python)"]
        FC["ForecastService"]
        GD["GapDetector + GapClassifier"]
        SU["SuitabilityService + OfferSizer"]
        LM["LenderMarketplace<br/>(adapters A/B/C)"]
        KF["KfsRenderer + KfsValidator"]
        CL["ConsentLedger (hash chain)"]
        LS["LoanService"]
        IN["InsightsService"]
        AL["AlertService + NightlyPipeline"]
      end

      REPO["Repositories (SQLAlchemy async)"]
    end
    PG[("Postgres")]

    WS --> ORC
    ORC --> SPE & DEC & LLM & GRD & TLS
    TLS --> FC & GD & SU & LM & KF & CL & LS & IN
    R1 --> DOM
    AL --> FC & GD & SU & CL
    DOM --> REPO --> PG
    ORC --> REPO
```

**Layering rules:**
1. The **domain** layer has no AI calls except `GapClassifier → DecisionEngine` (cross-check).
2. The **AI** layer never computes money. It reads numbers only from tool results.
3. Everything that changes the state of a loan or consent goes through `ConsentLedger`.

---

## 4. The "one voice turn" data flow

```mermaid
sequenceDiagram
    autonumber
    participant U as Merchant (browser)
    participant W as WS handler
    participant O as Orchestrator
    participant S as SpeechService (OpenAI)
    participant D as DecisionEngine (Jev)
    participant T as Tools (Python)
    participant L as ReplyComposer (OpenAI)
    participant G as Guards
    participant DB as Postgres

    U->>W: audio chunk(s) + end_of_utterance
    W->>O: handle_turn(session, audio)
    O->>S: transcribe(audio, lang=hi)
    S-->>O: text ("Kyun kami hai?")
    O->>D: classify_intent(text, ctx) [Choice]
    D-->>O: intent=ASK_WHY_GAP, conf=0.93, probs
    O->>T: explain_gap(merchant)
    T-->>O: {gap: 24800, drivers:[...]}
    O->>L: compose(intent, tool_result, faq, state)
    L-->>O: {reply, numbers_used}
    O->>G: number_guard(reply, tool_result)
    O->>D: policy_check(reply) [Noul ×4]
    D-->>O: all < 0.5 ✓
    O->>S: synthesize(reply)
    S-->>O: mp3
    O->>DB: save turn + ai_decisions
    O-->>U: transcript, reply text, audio, panel events
```

---

## 5. Nightly (proactive) pipeline

```mermaid
flowchart LR
    A["⏰ APScheduler 02:00 IST<br/>(or 'Run nightly' button)"] --> B["Load merchants<br/>with credit opt-in"]
    B --> C["ForecastService<br/>30-day forecast"]
    C --> D["GapDetector<br/>14-day net position"]
    D -->|no gap| Z1["done"]
    D -->|gap| E["GapClassifier rules"]
    E --> F["Jev cross-check (Choice)"]
    F -->|agree SEASONAL| G["SuitabilityService<br/>log decision"]
    F -->|"STRUCTURAL / disagree"| Z2["No offer<br/>+ lender risk flag"]
    G -->|fail| Z3["No alert<br/>(reason logged)"]
    G -->|pass| H["OfferSizer<br/>need amount + cap"]
    H --> I["AlertService<br/>queue alert (08:00–19:00,<br/>max 1 per 7 days)"]
    I --> J["Push to device on connect:<br/>chime + 'naya sandesh'"]
```

---

## 6. Key design decisions

| # | Decision | Alternatives | Why |
|---|---|---|---|
| H1 | **Python computes, Jev decides, OpenAI speaks** | LLM does everything with tool calling | Numbers must be exact; Jev gives calibrated probabilities to branch on; the LLM only phrases |
| H2 | Single EC2 running API + Postgres in docker compose | RDS, ECS | Team choice, cheap, fast to set up; enough for a demo |
| H3 | WebSocket for voice turns and live panels | REST polling, WebRTC | Bi-directional events (transcript, decisions, ledger) on one channel; simpler than WebRTC |
| H4 | Push-to-talk, full utterance → ASR (not streaming) | Streaming ASR | Simpler and more reliable; latency is acceptable (under 2.5 s) |
| H5 | Rules plus Jev cross-check for gap class; disagreement → STRUCTURAL | Rules only / model only | Conservative by design; answers the adverse-selection objection |
| H6 | KFS from templates, never LLM-generated | LLM summarises the KFS | Mis-selling risk; RBI requires accurate KFS |
| H7 | Hash-chained, append-only consent ledger in Postgres | Plain log table | Tamper-evident audit trail; a strong compliance demo |
| H8 | Mock lenders behind an adapter interface | Hard-coded offers | Shows a real integration seam; multi-lender neutrality |

---

## 7. Cross-cutting concerns

| Concern | Approach |
|---|---|
| **Resilience** | Per-call timeouts (ASR 6 s, Jev 3 s, LLM 6 s, TTS 6 s); 1 retry with jitter; circuit breaker per provider; degraded modes (LLD §8) |
| **Security** | TLS everywhere; CORS allow-list = Amplify domain; keys only on the server; admin routes need a demo admin token; Postgres private |
| **Privacy (DPDP)** | Separate credit opt-in; PII pseudonymised before AI calls; data minimisation; transcripts kept for the demo only |
| **Observability** | structlog JSON with `session_id` and `turn_id`; `ai_decisions` table (model, latency, probs); `/healthz` and `/readyz`; latency per stage sent to the UI panel |
| **Auditability** | Every AI decision and every consent event is persisted and can be replayed |
| **Performance** | Jev questions fanned out in one request; LLM `max_tokens` small; TTS cached for templated lines |
| **Config** | Thresholds and models in env (TECH_STACK §6) |

---

## 8. External interface summary

| Interface | Direction | Protocol | Key payload |
|---|---|---|---|
| Frontend ↔ API | both | HTTPS REST `/v1/*` | JSON (OpenAPI) |
| Frontend ↔ API | both | WSS `/ws/session/{merchant_id}` | events (LLD §4.2) |
| API → OpenAI | out | HTTPS | audio (ASR), messages (LLM), text (TTS) |
| API → Jev | out | HTTPS `POST /v1/systemone` | `{model, state, questions{}}` → `{answers{}}` |
| API → Lender adapters | out | in-process (mock) | `OfferRequest` → `Offer[]` |
| API → SMS/OTP | out | in-process (mock) | message, otp |
| API → Pi | out | in-process (mock) | handoff record |
