# Dukaan Saathi: frontend

Concept prototype for the Paytm Build for India AI Hackathon. Vite + React + TypeScript, Recharts, Framer Motion, Zustand. Implements `docs/API.md` (REST + WebSocket).

One-page demo (best at 1440px+, works at 1280px):
- **Left:** S1 soundbox device (hold-to-talk mic streaming over WS, quick phrases, text fallback, captions, chime on `alert.new`).
- **Centre:** merchant switcher + phone frame for S2 gap alert, S3 offers, S4 KFS, S5 confirm/OTP, S6 success, S7 dashboard, risk-guard state.
- **Right:** S8 "Behind the AI" (toggle in the header) and S9 consent ledger.
- **Evals tab** (`#/evals`): S10, renders whatever `GET /v1/evals/latest` returns.
- **Admin** (header ⚙): Run nightly, Reset demo.

## Env

Copy `.env.example` to `.env`:

| Var | Default | Meaning |
|---|---|---|
| `VITE_API_BASE` | `http://localhost:8000` | Backend REST base; also prefixes `turn.reply.audio_url` |
| `VITE_WS_BASE` | `ws://localhost:8000` | WebSocket base (`/ws/session/{merchant_id}`) |
| `VITE_ADMIN_TOKEN` | `dev-admin` | Sent as `X-Admin-Token` to `/v1/admin/*` (demo only, it ships in the bundle) |

## Dev

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
```

The mic needs a secure context (localhost or HTTPS). If the backend is on HTTP and the site on HTTPS, use a `wss://` / `https://` backend or the browser will block mixed content.

## Build

```bash
npm run build      # tsc + vite build -> dist/
npm run preview
```

## AWS Amplify

`amplify.yml` is set up for a monorepo with `appRoot: frontend` (npm ci, npm run build, artifacts `dist`). Set the three `VITE_*` variables in the Amplify console environment settings; they are baked in at build time.
