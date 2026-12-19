# Tech Stack and Services: Dukaan Saathi

> Principle: **Python computes · Jev decides · OpenAI speaks.**
> Every number comes from deterministic Python code, every judgement call from TypeSafe Jev (typed answers plus probabilities), and every heard or spoken word from OpenAI.

---

## 1. Overview

| Layer | Choice | Where it runs |
|---|---|---|
| Frontend | React 18 + Vite + TypeScript, CSS tokens from DESIGN_SYSTEM.md | **AWS Amplify Hosting** |
| Backend API | Python 3.12, FastAPI, Uvicorn (REST + WebSocket) | **AWS EC2** (Docker) |
| Database | **PostgreSQL 16, self-hosted** on the same EC2 (Docker volume on EBS) | EC2 |
| Reverse proxy and TLS | Nginx + Let's Encrypt (certbot) | EC2 |
| LLM (phrasing) | **OpenAI** Chat Completions / Responses with structured JSON output | OpenAI API |
| ASR (speech to text) | **OpenAI** transcription (Hindi) | OpenAI API |
| TTS (text to speech) | **OpenAI** speech; browser `speechSynthesis` as fallback | OpenAI API |
| Decision model | **TypeSafe Jev** (`POST https://api.typesafe.ai/v1/systemone`) | TypeSafe API |
| Forecasting | statsmodels (Holt-Winters / SARIMAX), pandas, numpy | EC2 |
| Scheduler | APScheduler (in-process) for the nightly pipeline | EC2 |
| Templates | Jinja2 (KFS hi/en, FAQ) | EC2 |
| Region | **ap-south-1 (Mumbai)** | AWS |

---

## 2. Frontend (Amplify)

| Concern | Library | Why |
|---|---|---|
| Framework | React 18 + Vite + TypeScript | Fast build; Amplify supports it natively |
| Styling | Plain CSS with CSS variables (DESIGN_SYSTEM.md §9) + CSS modules | Exact Paytm tokens, no framework fight |
| Fonts | Inter + Noto Sans Devanagari (Google Fonts / self-host) | Latin + Hindi |
| Charts | Recharts | Forecast line, shortfall band, eval charts |
| Animation | Framer Motion + CSS keyframes (`moveUp`, `pulse`, ripple) | Matches Paytm motion spec |
| Audio capture | `MediaRecorder` (webm/opus) → WebSocket binary | Push-to-talk |
| Audio playback | `HTMLAudioElement` for OpenAI TTS mp3; `speechSynthesis` fallback | |
| State | Zustand | Small, simple |
| Realtime | Native `WebSocket` (`wss://api…/ws/session/{id}`) | Turns, panel events, ledger stream |
| HTTP | `fetch` with a typed client generated from OpenAPI (`openapi-typescript`) | Type-safe API |

**Amplify config:**
- Connect the GitHub repo and set the app root to `frontend/`.
- Build: `npm ci && npm run build`; output dir `dist`.
- Environment variables (build time, **public only**): `VITE_API_BASE=https://<api-host>`, `VITE_WS_BASE=wss://<api-host>`.
- Add an SPA rewrite: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|mp3)$)([^.]+$)/>` → `/index.html` (200).
- **No secrets in the frontend.** OpenAI and Jev keys stay on EC2.

---

## 3. Backend (EC2)

| Concern | Library |
|---|---|
| Web | FastAPI, Uvicorn (`--workers 2`), `websockets` |
| Settings | pydantic-settings (reads `.env`) |
| Validation and DTOs | Pydantic v2 |
| ORM and migrations | SQLAlchemy 2.0 (async) + asyncpg + Alembic |
| HTTP client | httpx (async, timeouts, retries via tenacity) |
| OpenAI | `openai` Python SDK |
| Jev | TypeSafe Python SDK if available, else a thin httpx client (the contract is documented in LLD §5) |
| Forecasting | statsmodels, pandas, numpy |
| Templates | Jinja2 |
| Scheduling | APScheduler |
| Logging | structlog (JSON), request IDs |
| Testing | pytest, pytest-asyncio, respx (HTTP mocks) |
| Lint and format | ruff, mypy |

### EC2 setup
| Item | Value |
|---|---|
| Instance | `t3.medium` (2 vCPU, 4 GB); upgrade to `t3.large` if forecasting is slow |
| OS | Ubuntu 24.04 LTS |
| Storage | 30 GB gp3 EBS (Postgres volume at `/var/lib/postgresql/data` via Docker volume) |
| Elastic IP | Yes (stable DNS) |
| Security group | 22 (your IP only) · 80/443 (0.0.0.0/0) · **5432 closed to the internet** |
| Runtime | Docker + docker compose: `api`, `postgres`, `nginx` |
| TLS | certbot with Let's Encrypt. Domain: your own subdomain (`api.<domain>`), or `<elastic-ip>.sslip.io` if you have no domain |
| WebSocket | Nginx `proxy_set_header Upgrade $http_upgrade; Connection "upgrade"; proxy_read_timeout 3600s` |
| Secrets | `/opt/saathi/.env` (chmod 600, owned by the deploy user); upgrade to AWS SSM Parameter Store later |
| Backups | cron `pg_dump` nightly → S3 bucket (ap-south-1) |
| Logs | Docker json logs plus optional CloudWatch agent |

> **Why TLS on EC2 is mandatory:** Amplify serves over HTTPS. Browsers block `ws://` and `http://` calls from an HTTPS page (mixed content), and the microphone needs a secure context.

---

## 4. Database (self-hosted Postgres 16)
- Runs in a Docker container on the same EC2, bound to the internal Docker network only.
- Extensions: `pgcrypto` (UUIDs and hashing).
- Schema managed by Alembic (LLD §6 has the ER diagram).
- Connection: `DATABASE_URL=postgresql+asyncpg://saathi:<pw>@postgres:5432/saathi`.
- Pool: size 10, overflow 5.
- Seed: `python -m saathi.data.seed` (demo plus synthetic merchants).

---

## 5. AI services: who does what

| Job | Service | Primitive / API | Output we use |
|---|---|---|---|
| Speech → text (Hindi or Hinglish) | OpenAI transcription | audio file → text | `text` (+ language) |
| Intent of a merchant utterance | **Jev** | **Choice** over 12 intents | `choice`, `probabilities`, `confidence` |
| Did the merchant clearly agree to *this* amount? | **Jev** | **Noul** | `noul` 0–1 (accept if ≥ 0.90) |
| Does the draft reply break policy? (approval promise, rate change, single-lender push, off-FAQ advice) | **Jev** | **Noul** × 4 (one request, fan-out) | block if any ≥ 0.5 |
| Merchant frustration / confusion | **Jev** | **Score** (0–2) | handoff if ≥ 1.5 |
| Gap classification cross-check | **Jev** | **Choice** {SEASONAL, STRUCTURAL, NONE} over the feature summary | disagree with rules → STRUCTURAL |
| Did the merchant understand the KFS? (comprehension check answer) | **Jev** | **Noul** | ≥ 0.8 → mark understood |
| Phrase the reply in Hindi | OpenAI LLM | structured output `{reply, numbers_used[]}` | `reply` |
| Text → speech | OpenAI TTS | mp3 | audio |
| Forecast, gap, sizing, KFS numbers, ranking | **Python** (deterministic) | n/a | numbers |

**Models (set through env vars so they can be changed without a code change):**
| Env var | Default | Notes |
|---|---|---|
| `OPENAI_CHAT_MODEL` | `gpt-4o-mini` | Cheap and fast; check the current OpenAI model list at build time and upgrade if a better small model exists |
| `OPENAI_ASR_MODEL` | `gpt-4o-transcribe` | Fallback `whisper-1` |
| `OPENAI_TTS_MODEL` | `gpt-4o-mini-tts` | Voice set by `OPENAI_TTS_VOICE` |
| `JEV_MODEL` | `jev-latest` | Pin to `jev-1.16.0` (LTS) before the demo for stability |

**Cost (demo scale):** Jev is $0.021 per million input tokens until 31 Dec 2026 (output tokens free), so effectively zero. OpenAI comes to a few dollars for the whole hackathon.

---

## 6. Environment variables (backend `.env` on EC2)

```
# secrets (already in local .env; copy to EC2, never commit)
OPENAI_API_KEY=
JEV_API_KEY=

# models
OPENAI_CHAT_MODEL=gpt-4o-mini
OPENAI_ASR_MODEL=gpt-4o-transcribe
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=alloy
JEV_MODEL=jev-latest
JEV_BASE_URL=https://api.typesafe.ai

# infra
DATABASE_URL=postgresql+asyncpg://saathi:CHANGE_ME@postgres:5432/saathi
POSTGRES_PASSWORD=CHANGE_ME
CORS_ORIGINS=https://main.<amplify-app-id>.amplifyapp.com
APP_ENV=prod
LOG_LEVEL=INFO

# thresholds (tunable without code change)
JEV_INTENT_MIN_CONF=0.60
JEV_ACCEPT_MIN_NOUL=0.90
JEV_POLICY_BLOCK_NOUL=0.50
JEV_FRUSTRATION_HANDOFF=1.5
REPAY_CAP_PCT=0.18
ALERT_WINDOW=08:00-19:00
TIMEOUT_ASR_S=6
TIMEOUT_JEV_S=3
TIMEOUT_LLM_S=6
TIMEOUT_TTS_S=6
```

Frontend (Amplify, public): `VITE_API_BASE`, `VITE_WS_BASE`.

---

## 7. Repo layout

```
paytm_build/
├─ docs/                      PRD, WORKFLOW, TECH_STACK, HLD, USERFLOW, LLD
├─ backend/
│  ├─ saathi/
│  │  ├─ main.py              FastAPI app factory
│  │  ├─ config.py            Settings
│  │  ├─ api/                 routes_*.py, ws_session.py, schemas.py
│  │  ├─ domain/              forecast.py gap.py suitability.py sizing.py lenders.py kfs.py consent.py loans.py alerts.py insights.py
│  │  ├─ ai/                  jev_client.py decision_engine.py openai_llm.py speech.py guards.py orchestrator.py tools.py state_machine.py prompts/
│  │  ├─ db/                  models.py session.py repositories.py migrations/
│  │  ├─ data/                seed.py generator.py festivals.json
│  │  ├─ templates/           kfs_hi.j2 kfs_en.j2 faq_hi.yaml fallbacks_hi.yaml
│  │  └─ evals/               forecast_backtest.py gap_eval.py guard_redteam.py amount_capture.py risk_backtest.py
│  ├─ tests/
│  ├─ Dockerfile  pyproject.toml
├─ frontend/
│  ├─ src/ components/ screens/ store/ api/ styles/tokens.css
│  ├─ public/ chime.mp3 shop_noise.mp3
│  └─ package.json vite.config.ts
├─ deploy/ docker-compose.yml nginx.conf deploy.sh backup.sh
├─ .env (local, gitignored)  .env.example  .gitignore
```

---

## 8. CI/CD
| Part | Flow |
|---|---|
| Frontend | Push to `main` → Amplify auto-build → deploy (about 2 min) |
| Backend | Push to `main` → GitHub Action: run tests → SSH to EC2 → `git pull && docker compose up -d --build api` → run `alembic upgrade head` → health check `/healthz`. Manual fallback: `deploy/deploy.sh` |
| DB | Alembic migrations run on deploy; seed only on first boot or `POST /admin/reset` |

---

## 9. Local development
```
# backend
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
docker run -d --name pg -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:16
alembic upgrade head && python -m saathi.data.seed
uvicorn saathi.main:app --reload            # reads ../.env

# frontend
cd frontend && npm i && VITE_API_BASE=http://localhost:8000 VITE_WS_BASE=ws://localhost:8000 npm run dev
```
