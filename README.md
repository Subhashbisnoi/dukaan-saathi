# Dukaan Saathi

**A Hindi voice agent on the shop's payment soundbox that sees a merchant's cash gap coming, opens fair multi-lender offers, and explains the loan by voice before anything is signed.**

> Concept prototype built for the Paytm Build for India AI Hackathon (Gurugram, Dec 2026). Not affiliated with or endorsed by Paytm. All merchants, lenders and numbers are synthetic; lenders are mock NBFCs.

**Principle:** Python computes · Jev decides · OpenAI speaks.

## What it does
1. **Forecast:** 30-day cash-inflow forecast per merchant (festival-aware log-linear regression with weekday and recent-trend terms; Holt-Winters fallback). On the seed data it beats a seasonal-naive baseline by about 35% MAPE.
2. **Gap check:** 14-day net shortfall, classified SEASONAL or STRUCTURAL by rules *and* Jev. Only when both say SEASONAL is a loan offered; a declining business gets a risk flag, not a loan.
3. **Sizing:** loan = gap × 1.1 rounded up to ₹5k; daily deduction capped at 18% of post-gap daily inflow.
4. **Fair offers:** mock lenders quoted and ranked by total cost (interest + fees), nothing pre-selected, all-in APR shown.
5. **Hindi KFS by voice:** the Key Fact Statement is read from a fixed template; a validator recomputes every number.
6. **Consent:** KFS acknowledged → comprehension check → spoken "haan" scored by Jev (≥ 0.90) → confirm tap → OTP. Every step goes into a hash-chained, append-only ledger (a DB trigger blocks UPDATE/DELETE).
7. **Guardrails:** every number the LLM speaks must come from tool facts (number guard), and Jev scores each draft for approval promises, rate changes, single-lender push and off-script advice. Violations fall back to pre-approved templates.

## Repo layout
```
backend/   FastAPI + asyncpg; saathi/domain (forecast, gap, lending, ledger, service), saathi/ai (Jev + OpenAI clients,
           decisions, compose/guards, orchestrator), db/ (schema, deterministic seed generator), tests/
frontend/  React + Vite + TypeScript demo: soundbox device, merchant app (S2–S7), Behind-the-AI panel, consent ledger, evals
deploy/    systemd unit, nginx site, deploy.sh (backend EC2), enable_tls.sh (Let's Encrypt on <ip>.sslip.io)
docs/      PRD, HLD, LLD, user flows, workflow, tech stack, API contract (docs/API.md is the source of truth)
*.md       idea, product spec, validation (red/blue team), design system notes
```

## Run locally
```bash
# backend (Python 3.12)
cd backend && python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp ../.env.example ../.env   # fill OPENAI_API_KEY, JEV_API_KEY, DATABASE_URL (postgresql+asyncpg://…?ssl=require)
.venv/bin/uvicorn saathi.main:app --port 8010
.venv/bin/pytest -q

# frontend
cd frontend && npm install
echo "VITE_API_BASE=http://localhost:8010
VITE_WS_BASE=ws://localhost:8010
VITE_ADMIN_TOKEN=dev-admin" > .env.local
npm run dev
```

## Database
Postgres 16, self-hosted on its own EC2. Create the schema and seed:
```bash
psql "$PG_URL" -f backend/db/migrations/0001_init.sql -f backend/db/migrations/0002_applications.sql
python3 backend/db/seed.py && psql "$PG_URL" -f backend/db/seed.sql
```
The demo clock is 29 Oct 2026, 10 days before Diwali. The seed is deterministic: 5 merchants, 365 days each.

## Deploy
- **Backend:** `./deploy/deploy.sh ec2-user@<backend-host> [key.pem]` (uvicorn behind nginx; secrets are copied from the local `.env`, never committed). Then `deploy/enable_tls.sh you@example.com` on the box once ports 80/443 are open.
- **Frontend:** AWS Amplify, using `frontend/amplify.yml` with `VITE_API_BASE` / `VITE_WS_BASE` set to the backend's https/wss URL.
