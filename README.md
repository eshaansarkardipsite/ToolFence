# ToolFence — Guard Your AI Village

AI Runtime Security Platform protecting autonomous AI agents and their tool calls using the **Fortified Hearth** design system (`Iron Keep — Demo Village`, `DEMO MODE`).

## Architecture & Platform Note

- **Live Preview Runtime (`server.ts` + React SPA)**: Runs Express + `node:sqlite` + Vite on port `3000` so all 10 screens, live SSE telemetry, Royal Approval Hall workflows, and the Training Grounds security simulator operate end-to-end inside AI Studio.
- **Standalone Python FastAPI Service (`/backend/`)**: Provides the experimental/independently deployable Python FastAPI + SQLAlchemy + Pydantic + pytest security gateway service. It mirrors the Express gateway pipeline for demo purposes but has **incomplete API parity** and must not be presented as a fully equivalent alternative. The Python entry point is explicitly marked experimental: it cannot be started in production mode without a deliberate and documented configuration change (`ENV=production` with `TOOLFENCE_ENCRYPTION_KEY` set). Use the authoritative Express runtime for all production traffic.

## Running Locally

### 1. Full-Stack Node.js + React Runtime (Port 3000) — Authoritative

```bash
npm install
npm run dev
```

Run backend security gateway unit & integration tests:

```bash
npx tsx --test server/security/gateway.test.ts
```

### 2. Standalone Python FastAPI Backend (`/backend`) — Experimental (Incomplete API Parity)

This backend is experimental and lacks full API parity with the Express runtime. It is intended for local development and sandboxing only.

```bash
cd backend
python -m venv .venv
# Windows:
backend\\.venv\\Scripts\\activate
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
# Copy and customize the environment file:
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
pytest
```

**Experimental status and documentation:**

- The FastAPI service is configured for SQLite in local dev (`TOOLFENCE_DATABASE_URL`) and PostgreSQL-compatible SQLAlchemy URLs in production deployments (`TOOLFENCE_DATABASE_URL`).
- It is **explicitly marked experimental** in its `/api/health` response (`authoritative: false`, `environment: "EXPERIMENTAL DEMO MODE"`).
- **Cannot be started in production mode** without a deliberate configuration change: if `ENV=production` (or `TOOLFENCE_ENV=production`), the backend fails to start unless `TOOLFENCE_EXPERIMENTAL_FASTAPI_ALLOW=true` is set, or `TOOLFENCE_ENCRYPTION_KEY` is provided.
- The Python operator authentication is minimal and demo-only: `POST /api/auth/login` accepts username + password and issues a short-lived signed bearer token. The authoritative operator authentication for the Express runtime lives in `server/routes/api.ts` (cookie + CSRF, scrypt password hashing, rate limiting).
- API endpoints that exist in Express and are not yet implemented in Python (or are partial) are documented in `docs/API_REFERENCE.md` under "Coverage".
- The Express + SQLite runtime remains the authoritative security truth; all ten React screens use the Express API.

## Documentation

- [`docs/ASSET_MANIFEST.md`](docs/ASSET_MANIFEST.md) — Complete inventory of all 33 preserved Stitch assets.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Gateway interception pipeline and data architecture.
- [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) — REST & SSE endpoints and RBAC headers.
- [`docs/SECURITY_MODEL.md`](docs/SECURITY_MODEL.md) — Default-deny, DLP redaction, and approval binding invariants.
