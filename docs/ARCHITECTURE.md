# ToolFence Architecture

## Overview

ToolFence is a zero-trust AI runtime security gateway that intercepts every AI agent tool call prior to execution, runs deterministic identity, schema, RBAC, DLP, prompt-injection, and policy checks, enforces `ALLOWED`, `BLOCKED`, or `REVIEW_REQUIRED`, executes approved operations strictly through sandboxed adapters, and records redacted audit traces.

```
AI Agent Tool Call
  -> POST /api/gateway/intercept
     1. Idempotency Lookup (requestId cache)
     2. Agent Identity Validation
     3. Registered Tool & Schema Validation (TF-GATE-001)
     4. RBAC & Least-Privilege Scope Check (TF-RBAC-002)
     5. DLP Secret & PII Scan + Redaction (TF-DLP-003)
     6. Prompt Injection Signal Detection (TF-WATCH-005)
     7. Policy Engine Priority Evaluation (TF-APPROVAL-004, custom rules)
     8. Controlled Sandbox Executor (ONLY when ALLOWED or approved)
     9. Persistent Audit Event, Threat Feed, Incident Record, & SSE Broadcast
```

## Runtime Split (AI Studio Runtime vs Standalone Python Backend)

1. **AI Studio Live Runtime (`server.ts` + Vite on Port 3000)**:
   - Runs Express + `node:sqlite` (`server/db/database.ts`) + Vite dev/prod middleware inside the Node.js container.
   - Powers all 10 React/TypeScript screens (`src/pages/*`), live Server-Sent Events (`/api/stream`), and the interactive Training Grounds simulator (`POST /api/simulator/run`).
2. **Standalone Python FastAPI Service (`/backend/`)**:
   - **EXPERIMENTAL — incomplete API parity, not authoritative**. Independently deployable FastAPI + SQLAlchemy + Pydantic + pytest implementation (`backend/app/main.py`) mirroring the Express gateway pipeline for demo/sandbox purposes.
   - Configured for SQLite in local dev and PostgreSQL-compatible SQLAlchemy URLs (`TOOLFENCE_DATABASE_URL`) in production deployments.
   - **Cannot be started in production mode without deliberate configuration** (`ENV=production` or `TOOLFENCE_ENV=production` plus `TOOLFENCE_ENCRYPTION_KEY`).
   - The Python operator authentication is minimal and demo-only (`POST /api/auth/login` issues a signed bearer token). The authoritative Express operator authentication lives in `server/routes/api.ts` (cookie + CSRF + scrypt hashing + rate limiting).
   - All ten React screens use the Express API; the Python backend is not presented as a fully equivalent alternative.

## Experimental FastAPI Runtime — Known Limitations

| Area | Status |
|---|---|
| Operator authentication | Minimal: `POST /api/auth/login` (demo password only). No scrypt hashing, no session management, no rate limiting, no CSRF. |
| Dashboard metrics | Partial: `inspectedCalls`, `blockedActions`, `pendingApprovals`, `safeExecutions` only. No `failedExecutions`, `rejectedApprovals`, or `expiredApprovals` in the same granularity as Express. |
| SSE | Not implemented. The Python backend has no server-sent events endpoint. |
| Approval list/detail | Not implemented. Only `approve` and `reject` are available. |
| Operator management | Not implemented. No `GET /api/operators`, `POST /api/operators`, or `manage:operators` permission. |
| Agent credential rotation | Not implemented in Python. |
| Audit export | Not implemented in Python (JSON only). |
| Settings/Preferences | Partial. Only workspace-level settings are supported. |
| Policy revisions | Not implemented in Python. |

Do not report full Python API parity. The authoritative security engine is the Express runtime.
