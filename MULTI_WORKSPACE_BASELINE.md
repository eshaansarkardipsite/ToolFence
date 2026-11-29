# TOOLFENCE MULTI-WORKSPACE BASELINE

## 1. Current Repository State

| Property | Value |
|---|---|
| Repository root | `C:\Eshaan\VIT\Clash of Commits\toolfence-—-guard-your-ai-village` |
| Git | **Not a git repository** (`fatal: not a git repository`) |
| Version control | None — no baseline commits |
| Package manager | npm (package-lock.json present, npm ci reproducible) |
| Runtime | Node.js (Express server) + Vite dev server |
| Python alternative backend | `backend/` directory (FastAPI + SQLAlchemy), marked experimental |
| SQLite | node:sqlite (built-in, via `node:sqlite` in database.ts) |

## 2. Directory Structure

```
toolfence-—-guard-your-ai-village/
├── server.ts                    # Express entry point (authoritative runtime)
├── vite.config.ts
├── package.json
├── package-lock.json
├── server/
│   ├── types.ts                 # TypeScript interfaces (all domain records)
│   ├── db/
│   │   ├── database.ts          # SQLite schema + migrations (sqlite3)
│   │   ├── repository.ts        # Repository pattern: all DB access
│   │   └── seed.ts              # Seed data + DEFAULT_WORKSPACE_ID
│   ├── routes/
│   │   └── api.ts               # Express API router (all endpoints)
│   ├── security/
│   │   ├── auth.ts              # AuthService, SlidingWindowRateLimiter, session cookies
│   │   ├── crypto.ts            # Scrypt password hashing, HMAC, timing-safe comparisons
│   │   ├── dlp.ts               # Data Loss Prevention redaction
│   │   ├── gateway.ts           # SecurityGatewayService (interception engine)
│   │   ├── policyEngine.ts      # Policy evaluation engine
│   │   ├── promptInjection.ts   # Prompt injection detection
│   │   └── rbac.ts              # RBAC evaluation
│   └── tools/
│       └── executor.ts          # Sandboxed tool execution
├── tests/
│   ├── test_gateway.py          # Python pytest suite (experimental backend)
│   └── ... (other test files)
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── components/
    │   ├── AuthGate.tsx
    │   ├── Layout.tsx
    │   ├── StatusBadges.tsx
    │   └── (no WorkspaceSelector component currently; workspace is a single string)
    ├── context/
    │   └── ToolFenceContext.tsx (global app state, workspace is single `user.workspaceId`)
    ├── services/
    │   └── api.ts (fetch wrapper; all calls are workspace-scoped by default)
    └── types/
        └── toolfence.ts (React-side types, mirror of server types)
```

## 3. Existing Database Schema (SQLite, from `server/db/database.ts`)

The authoritative (Express) runtime uses SQLite with `node:sqlite`. The schema is defined in the `ToolFenceDatabase` class constructor via `CREATE TABLE IF NOT EXISTS` statements, followed by schema-upgrade `ensureColumn` calls.

### 3.1 Core schema

| Table | Primary Key | Key Columns |
|---|---|---|
| `users` | `id (TEXT)` | `username`, `email`, `role (OperatorRole)`, `workspace_id (TEXT)`, `password_hash`, `active`, `last_login_at` |
| `sessions` | `id (TEXT)` | `token_hash`, `user_id`, `workspace_id`, `csrf_token`, `expires_at`, `last_seen_at`, `revoked_at` |
| `agents` | `id (TEXT)` | `workspace_id`, `name`, `framework`, `role_scope`, `assigned_tools_json`, `allowed_scopes_json`, `health`, `blocked_count`, `last_activity` |
| `agent_credentials` | `id (TEXT)` | `agent_id`, `workspace_id`, `key_prefix`, `key_hash`, `status`, `revoked_at` |
| `tools` | `id (TEXT)` | `workspace_id`, `name`, `protocol`, `permission`, `risk`, `governed`, `adapter_mode`, `version`, `status` |
| `policies` | `id (TEXT)` | `workspace_id`, `name`, `scope`, `enforcement`, `severity`, `priority`, `enabled`, `mandatory`, `status`, `revisions_json` |
| `approval_requests` | `id (TEXT)` | `workspace_id`, `event_id`, `request_id`, `request_hash`, `agent_id`, `agent_name`, `tool_name`, `tool_version`, `policy_id`, `policy_revision_hash`, `encrypted_arguments_json`, `redacted_arguments_json`, `dangerous_param_highlight`, `reason`, `requested_permissions`, `risk_level`, `policy_explanation`, `status`, `created_at`, `expires_at`, `reviewed_by`, `reviewed_at`, `review_note`, `execution_output_json` |
| `threat_events` | `event_id (TEXT)` | `workspace_id`, `timestamp`, `agent`, `source`, `attempted_tool`, `threat_type`, `risk_level`, `decision`, `summary`, `instruction`, `payload`, `policy_violations`, `explanation`, `hash`, `is_simulated` |
| `incidents` | `id (TEXT)` | `workspace_id`, `event_id`, `title`, `status`, `risk_level`, `decision_label`, `source_agent`, `blocked_calls_label`, `data_exposed_label`, `summary`, `requested_operation`, `permission_scope`, `policy_ids_json`, `detection_signals_json`, `arguments_payload_json`, `decision_explanation`, `timeline_json` |
| `audit_events` | `event_id (TEXT)` | `workspace_id`, `timestamp`, `epoch`, `workspace`, `event_type`, `agent`, `tool`, `operation`, `policy`, `decision`, `execution_status`, `origin`, `redacted_args`, `permission_checks`, `dlp_results`, `detection_signals`, `outcome`, `is_demo` |
| `mode_change_audit` | `id (TEXT)` | `workspace_id`, `previous_mode`, `new_mode`, `actor`, `actor_role`, `reason`, `timestamp` |
| `integrations` | `id (TEXT)` | `workspace_id`, `name`, `category`, `protocol`, `governed_tools_count`, `status`, `endpoint`, `last_handshake`, `icon`, `color_class` |
| `workspace_settings` | `workspace_id (TEXT) PRIMARY KEY` | `settings_json` |
| `metric_counters` | `workspace_id (TEXT)` | `inspected_calls`, `allowed_decisions`, `blocked_actions`, `pending_approvals`, `safe_executions`, `failed_executions`, `rejected_approvals`, `expired_approvals`, `updated_at` |
| `idempotency_cache` | `composite_key (TEXT) PRIMARY KEY` | `principal_id`, `workspace_id`, `agent_id`, `tool_name`, `request_id`, `payload_hash`, `status`, `response_json`, `created_at`, `updated_at` |
| `workspaces` | `id (TEXT) PRIMARY KEY` | `name`, `project_id`, `environment`, `created_at` |

### 3.2 DB Migration Notes

- `schema-upgrade` block uses `ensureColumn()` to add columns to existing tables when new columns are added.
- Legacy pre-hardening SQLite databases (which lack `workspace_id`, `ids`, `mandatory`, etc.) are migrated via `ensureColumn` + table rebuild (for `approval_requests`).
- Idempotency cache was upgraded from a legacy table to a composite-key-scoped table.
- FKR is checked manually via `PRAGMA foreign_keys = ON` per connection (explicit, not PRAGMA defaults).
- No migration system or timestamped migration files exist; all changes are applied inline in the `ToolFenceDatabase` constructor.

## 4. Current Authentication & Role Architecture

### 4.1 Current `users` model (single workspace)

```typescript
export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: OperatorRole;       // single global role (Commander, Administrator, Security Analyst, Agent Operator, Read-only Viewer)
  workspaceId: string;      // ONE workspace per user — flat single-tenant assumption
  passwordHash: string;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}
```

This means **every current operator belongs to exactly one workspace**. The `workspace_id` column on `users` is the *only* membership model currently.

### 4.2 Current session model

```typescript
export interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  workspaceId: string;       // single workspace per session
  csrfToken: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  revokedAt?: string;
}
```

Sessions carry a single `workspaceId`, which is the bootstrap workspace for a user.

### 4.3 Current operator roles

`OperatorRole` (single, global, not workspace-scoped):

- `Commander`
- `Administrator`
- `Security Analyst`
- `Agent Operator`
- `Read-only Viewer`

**No workspace-specific role is currently implemented.**

### 4.4 Current authorization flow

1. User sends credentials → `AuthService.login()` validates against `users` table.
2. Session is created with the user's `workspaceId` (the single workspace for that user).
3. All subsequent requests carry `tf_session` cookie; `requireOperator()` middleware calls `auth.authenticateOperator()`.
4. `authenticateOperator()` resolves the `UserRecord`, checks `user.active`, and verifies `user.workspaceId === session.workspaceId`.
5. All routes read/write data scoped by `workspaceId = req.operatorAuth.user.workspaceId`.

**Implication:** The entire current V1.1 implementation assumes a single workspace per deployment. The `workspaces` table exists but is populated with a single demo row (Iron Keep) and is not used to partition data or to drive membership.

## 5. Current API Routes

All routes are in `server/routes/api.ts`. They share the `requireOperator()` middleware and the `AuthService`/`Repository`.

| Method | Path | Handler | Workspace-scoped? |
|---|---|---|---|
| GET | `/auth/status` | Bootstrap / session state | N/A |
| POST | `/auth/bootstrap-commander` | First-run Commander | N/A (only when no users exist) |
| POST | `/auth/login` | Authenticate operator | N/A |
| POST | `/auth/logout` | Revoke session | N/A |
| GET | `/auth/me` | Current operator | N/A |
| GET | `/operators` | List operators | Yes (user's workspace) |
| POST | `/operators` | Create operator | Yes (user's workspace) |
| GET | `/stream` | SSE stream | Yes (`op.user.workspaceId`) |
| GET | `/dashboard/summary` | Dashboard metrics | Yes |
| GET | `/activity` | Threat activity | Yes |
| GET | `/threats` | List threats | Yes (with query filters) |
| GET | `/threats/:eventId` | Get one threat | Yes |
| GET | `/incidents` | List incidents | Yes |
| GET | `/incidents/:id` | Get one incident | Yes |
| PATCH | `/incidents/:id` | Update incident status | Yes |
| GET | `/policies` | List policies | Yes |
| POST | `/policies` | Create policy | Yes |
| PATCH | `/policies/:id` | Update policy | Yes |
| GET | `/tools` | List tools | Yes |
| POST | `/tools` | Create tool | Yes |
| PATCH | `/tools/:id` | Update tool | Yes |
| GET | `/agents` | List agents | Yes |
| PATCH | `/agents/:id` | Update agent | Yes |
| GET | `/agents/:id/credentials` | List credentials | Yes |
| POST | `/agents/:id/credentials/rotate` | Rotate key | Yes |
| POST | `/agents/:id/credentials/revoke` | Revoke key | Yes |
| GET | `/integrations` | List integrations | Yes |
| POST | `/integrations` | Create integration | Yes |
| POST | `/integrations/:id/test` | Test integration | Yes |
| GET | `/approvals` | List approvals | Yes |
| POST | `/approvals/:id/approve` | Approve | Yes |
| POST | `/approvals/:id/reject` | Reject | Yes |
| GET | `/audit` | List audit events | Yes (with filters) |
| GET | `/audit/export` | Export audit (csv/json) | Yes |
| GET | `/simulator/scenarios` | List training scenarios | Yes |
| POST | `/simulator/run` | Run scenario | Yes |
| POST | `/gateway/intercept` | Agent tool-call interception | Yes (via x-agent-key, workspace derived from credential) |
| GET | `/settings` | Get settings | Yes |
| PATCH | `/settings` | Update settings | Yes |

**Notable:** No `/api/workspaces` endpoints exist. The `workspaces` table is only used as a label; data is not organized by workspace.

## 6. Current Repository Access Patterns

`server/db/repository.ts` implements the repository pattern. All methods accept a `workspaceId` parameter and filter queries by it.

### 6.1 Key patterns

- **Default parameter:** Most methods default to `DEFAULT_WORKSPACE_ID = 'tf_ws_iron_keep_841'`.
- **Scoped queries:** Almost all read methods take `WHERE workspace_id = ?` with the `workspaceId` parameter.
- **Scoped writes:** All inserts/updates include `workspace_id = ?`.
- **None-level scoping:** There are no "unscoped" queries — every method has a `workspaceId` parameter.
- **Idempotency repository:** The `reserveIdempotency` method builds a composite key including `workspaceId`.
- **Approvals:** `listApprovals`, `getApproval`, `getInternalApproval`, `claimPendingApprovalForExecution`, `finalizeClaimedApproval`, etc. ALL accept `workspaceId` and scope by it.
- **Threats, Incidents, Audit:** Same pattern — all scoped by `workspaceId`.
- **Extensions:** `GatewayRequest` contains `workspaceId` and it is threaded through the gateway pipeline (see `SecurityGatewayService.interceptToolCall` in `server/security/gateway.ts`).

## 7. Current Workspace Assumptions (V1.1)

1. **One workspace per user.** `UserRecord.workspaceId` is the authoritative membership.
2. **Sessions carry one workspace.** `SessionRecord.workspaceId` is fixed at login.
3. **Data is partitioned by `workspace_id`.** All queries filter by `workspace_id` column.
4. **Single demo workspace is hardcoded.** `DEFAULT_WORKSPACE_ID = 'tf_ws_iron_keep_841'`.
5. **Bootstrap is single-operator.** `bootstrapCommander()` creates exactly one user, one workspace.
6. **Role is global, not per-workspace.** `UserRecord.role` is a single value.
7. **No workspace switching.** No UI path exists to change a logged-in user's workspace.
8. **`workspaces` table is informational only.** It contains one demo row and is not used for isolation.
9. **No cross-workspace data sharing.** Because of single-workspace-per-user, cross-workspace attacks are not possible today — but the architecture is not multi-tenant by design.

## 8. Missing Tenant Boundaries (V1.1 → V1.2)

| Area | V1.1 (current) | V1.2 (required) |
|---|---|---|
| User membership | Single `workspace_id` on `users` | `workspace_memberships` table; many-to-many |
| Role scope | Global `User.role` | Per-workspace `role` in `workspace_memberships` |
| Session workspace | Fixed at login | Swappable; validated per request |
| Data isolation | Effective (single workspace only) | Enforced at query layer for every tenant |
| API routes | No workspace endpoints | `/api/workspaces`, `/api/workspaces/:id/members`, etc. |
| Gateway | Workspace from credential/body | Workspace from authenticated session or agent credential |
| SSE | One stream per session | Workspace-scoped subscription |
| Dashboard | Global for one workspace | Per-workspace on switch |
| Seeding | Single demo data set | Two independent demo workspaces |
| Migration | Inline `ensureColumn` | Transactional, repeatable, verifiable migration |
| Auditor boundary | Single `workspace_id` filter | Composite constraints, membership validation |

## 9. Security Regressions Identified in V1.1 (for V1.2 baseline)

1. **No true workspace membership model** — a single `workspace_id` on `users` means a user cannot belong to multiple workspaces.
2. **No role scoping** — `UserRecord.role` is a global role, not per-workspace.
3. **No workspace switching** — the single workspace is immutable after login.
4. **No cross-workspace attack surface** exists today (because there is only one workspace), but the architecture would allow one if a second workspace were created and data were not properly bounded.
5. **Workspaces are not enforced by foreign keys** — `agents.workspace_id`, `tools.workspace_id`, etc. are not constrained by composite foreign keys; they rely on application-level enforcement only.
6. **No audit trail of membership changes** — `workspace_memberships` does not exist, so we cannot audit who was added/removed/modified in which workspace.
7. **No workspace-level singleton records** — `workspaces.id` exists as a row, but is not wired to any foreign key relationships.

## 10. Migration Requirements

The V1.2 migration must:

1. **Add `workspace_memberships` table** with `workspace_id`, `user_id`, `role`, `status`, `created_at`, `updated_at`, `joined_at`.
2. **Change `users.workspace_id`** from a single-column address to a legacy/legacy default: keep the column but deprecate it for membership-driven access (the membership table owns multi-workspace access).
3. **Keep `workspaces` table** — it already has one row (Iron Keep).
4. **Preserve existing Iron Keep data** — all existing records carry `workspace_id = tf_ws_iron_keep_841` and must remain accessible under the new workspace.
5. **Migrate existing users into the new membership model** — create `workspace_memberships` rows for each existing user with their existing `users.role` role, status `ACTIVE`.
6. **Ensure idempotent migration** — running twice must not duplicate memberships, workspaces, or data.
7. **Enable SQLite foreign key enforcement** — `PRAGMA foreign_keys = ON` is already set in the `ToolFenceDatabase` constructor.
8. **Add composite indexes** for multi-workspace lookups: `workspace_memberships(workspace_id, user_id)`, `workspace_memberships(user_id, workspace_id)`, `workspaces(slug)`.

## 11. Relevant Existing Tests

| File | Language | Purpose |
|---|---|---|
| `server/security/hardening.test.ts` | TypeScript (tsx --test) | Express V1.1 security regression: 9 test groups (65 tests total) |
| `server/security/gateway.test.ts` | TypeScript (tsx --test) | Gateway-focused tests |
| `backend/tests/test_gateway.py` | Python (pytest) | Experimental FastAPI tests |

The harding test suite covers: operator authentication, audit-mode enforcement, default-deny, approval redaction, PEM redaction, DLP, approval revalidation, agent authentication, resource path restrictions, read-only DB, mock adapter classification, accurate metrics, idempotency, and CSRF/rate limits/security headers/etc.

**No multi-workspace tests exist yet.** The V1.2 milestone must add `server/security/multiWorkspace.test.ts` (or equivalent) covering all 80+ acceptance scenarios.

## 12. Essential Next Steps

1. **Add `workspace_memberships` table** and change `users` to membership-driven model.
2. **Implement `resolveActiveWorkspace` / workspace context** in auth module.
3. **Add workspace-switching middleware** and refetch memberships per request.
4. **Add `/api/workspaces` endpoints** (list, create, switch, members).
5. **Scope all existing API routes** to the active workspace context.
6. **Scope the security gateway** to derive workspace from session or agent credential.
7. **Scope SSE**, dashboard, and all real-time streams.
8. **Update seed data** for two workspaces with independent demo data.
9. **Write multi-workspace acceptance tests** (all 80+ scenarios).
10. **Run full regression** (V1.1 suite + new suite) + production build.
11. **Write documentation** (ARCHITECTURE, SECURITY_MODEL, MIGRATION).
