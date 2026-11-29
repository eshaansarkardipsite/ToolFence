# ToolFence API Reference

All endpoints run under `/api` on port `3000` (Express runtime) and mirror the schema in `/backend/app/api/routes.py` (FastAPI).

## Authentication

The Express runtime uses **secure cookie-based sessions** with CSRF protection:

- `POST /api/auth/login` — Authenticate with username + password; issues an `HttpOnly` session cookie and a CSRF token.
- `POST /api/auth/bootstrap-commander` — First-run Commander account creation (with login rate limiting).
- `POST /api/auth/logout` — Revoke the session and close active SSE streams.
- `GET /api/auth/me` — Check the current operator identity.
- CSRF tokens are sent as `X-CSRF-Token` headers on all state-changing requests.
- Unauthenticated mutating requests return `401`; authorized requests without the required permission return `403`.

The experimental FastAPI backend uses **signed bearer tokens**:

- `POST /api/auth/login` — Demo/login endpoint (token-based, for local/experimental use). Issues a short-lived signed bearer token.
- The token is an HMAC-signed payload: `base64(json).hex_signature`. The secret is server-side (`TOOLFENCE_SESSION_SECRET`).
- Operator roles: `Commander`, `Administrator`, `Security Analyst`, `Agent Operator`, `Read-only Viewer`.
- Forged `x-operator-role` headers or body-supplied identities are never accepted; the role is derived from the signed token only.

## Enforced Invariants (both runtimes)

- Default-deny: unknown agent, unregistered tool, invalid schema, and missing RBAC permission are always blocked at `TF-GATE-001` / `TF-RBAC-002`.
- Audit mode records advisory policy violations but **never** turns a mandatory denial into an executable request.
- Mandatory policies (`TF-GATE-001`, `TF-RBAC-002`) cannot be disabled by toggling policy rows.
- DLP redacts secrets across persisted audit logs, API responses, exports, and SSE streams.
- Approvals are bound to workspace, agent, tool, policy revision, and canonical request hash; approved requests are revalidated before execution.
- Idempotency keys are bound to authenticated principal, workspace, agent, tool, and canonical request payload hash.

## Endpoints

- `GET /api/health` — Gateway health check.
- `GET /api/docs` — OpenAPI 3.0 summary metadata.
- `GET /api/stream` — Server-Sent Events (`gateway_decision`, `approval_updated`).
- `GET /api/dashboard/summary` — Live metrics (`inspectedCalls`, `blockedActions`, `pendingApprovals`, `safeExecutions`) and defensive structure counts.
- `GET /api/threats` & `GET /api/threats/:eventId` — Threat detection events (`search`, `decision`, `classification`).
- `GET /api/incidents` & `PATCH /api/incidents/:id` — Incident investigation queue & status updates.
- `GET /api/policies`, `POST /api/policies`, `PATCH /api/policies/:id` — Guard policy rules and revision history.
- `GET /api/tools`, `POST /api/tools`, `PATCH /api/tools/:id` — Royal Armory governed tool registry.
- `GET /api/agents`, `PATCH /api/agents/:id` — Allied Agents roster and status.
- `GET /api/integrations`, `POST /api/integrations`, `POST /api/integrations/:id/test` — Connected protocol outposts.
- `GET /api/approvals`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/reject` — Human-in-the-loop Royal Approval Hall with SHA-256 request hash integrity checks.
- `GET /api/audit` & `GET /api/audit/export?format=csv|json` — Royal War Log chronicles and exports.
- `GET /api/simulator/scenarios` & `POST /api/simulator/run` — Execute Training Grounds drills (`prompt-injection`, `unauthorized-email`, `file-deletion`, `legit-search`, `db-modification`).
- `POST /api/gateway/intercept` — Core interception pipeline endpoint.
- `GET /api/settings` & `PATCH /api/settings` — Kingdom configuration and enforcement mode (`strict` | `audit`).
