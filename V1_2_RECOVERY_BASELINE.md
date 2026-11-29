# TOOLFENCE V1.2 — RECOVERY BASELINE

## 1. Project State

**Project root:** `/c/Eshaan/VIT/Clash of Commits/toolfence-—-guard-your-ai-village`

**Git:** NOT initialized (no `.git` directory). No version control baseline.

**Applicable runtime:** Express + SQLite using `node:sqlite`.

**Database file:** `data/toolfence.db` (SQLite, WAL mode).

**Test runner:** `npx tsx --test server/security/hardening.test.ts` → 9 passing tests.

---

## 2. Existing Schema (V1.1)

### Tables (from `server/db/database.ts`, ~420 lines)

| Table | Key Fields | Workspace-Aware |
|---|---|---|
| `workspaces` | `id`, `name`, `project_id`, `environment`, `created_at` | ❌ No workspace_id |
| `users` | `id`, `username`, `display_name`, `email`, `role`, `workspace_id`, `password_hash`, `active`, `created_at`, `last_login_at` | ⚠️ `workspace_id` but single global role |
| `sessions` | `id`, `token_hash`, `user_id`, `workspace_id`, `csrf_token`, `created_at`, `expires_at`, `last_seen_at`, `revoked_at` | ⚠️ `workspace_id` |
| `agent_credentials` | `id`, `agent_id`, `workspace_id`, `label`, `key_prefix`, `key_hash`, `status`, `created_at`, `rotated_at`, `revoked_at`, `last_used_at` | Yes (but no separate agents table) |
| `metric_counters` | `workspace_id` (PK), `inspected_calls`, `allowed_decisions`, `blocked_actions`, `pending_approvals`, `safe_executions`, `failed_executions`, `rejected_approvals`, `expired_approvals`, `updated_at` | Yes |
| `agents` | `id`, `workspace_id`, `name`, `framework`, `role_scope`, `status`, `assigned_tools_json`, `allowed_scopes_json`, `last_activity`, `health`, `blocked_count`, `avatar_url`, `icon` | Yes |
| `tools` | `id`, `workspace_id`, `name`, `description`, `protocol`, `connected_agent`, `permission`, `allowed_args`, `risk`, `last_exec`, `status`, `governed`, `adapter_mode`, `version`, `input_schema_json`, `permission_scope`, `associated_policies_json`, `calls_24h`, `allowed_24h`, `pending_24h`, `blocked_24h`, `allow_unvetted_external` | Yes |
| `policies` | `id`, `workspace_id`, `name`, `description`, `scope`, `applicable_agents_json`, `applicable_tools_json`, `enforcement`, `severity`, `priority`, `enabled`, `mandatory`, `status`, `updated_at`, `advisory_note`, `revisions_json` | Yes |
| `approval_requests` | `id`, `workspace_id`, `event_id`, `request_id`, `request_hash`, `agent_id`, `agent_name`, `policy_id`, `policy_revision_hash`, `tool_name`, `tool_version`, `operation`, `encrypted_arguments_json`, `redacted_arguments_json`, `dangerous_param_highlight`, `reason`, `requested_permissions`, `risk_level`, `policy_explanation`, `status`, `created_at`, `expires_at`, `reviewed_by`, `reviewed_at`, `review_note`, `execution_output_json` | Yes |
| `threat_events` | `event_id`, `workspace_id`, `timestamp`, `agent`, `source`, `attempted_tool`, `threat_type`, `risk_level`, `decision`, `summary`, `instruction`, `payload`, `policy_violations`, `explanation`, `hash`, `is_simulated`, `created_epoch` | Yes |
| `incidents` | `id`, `workspace_id`, `event_id`, `title`, `status`, `risk_level`, `decision_label`, `timestamp`, `source_agent`, `blocked_calls_label`, `data_exposed_label`, `summary`, `requested_operation`, `permission_scope`, `policy_ids_json`, `detection_signals_json`, `arguments_payload_json`, `decision_explanation`, `timeline_json` | Yes |
| `audit_events` | `event_id`, `workspace_id`, `timestamp`, `epoch`, `workspace`, `event_type`, `agent`, `tool`, `operation`, `policy`, `decision`, `execution_status`, `origin`, `redacted_args`, `permission_checks`, `dlp_results`, `detection_signals`, `outcome`, `is_demo` | Yes |
| `mode_change_audit` | `id`, `workspace_id`, `previous_mode`, `new_mode`, `actor`, `actor_role`, `reason`, `timestamp` | Yes |
| `integrations` | `id`, `workspace_id`, `name`, `category`, `protocol`, `governed_tools_count`, `status`, `endpoint`, `last_handshake`, `icon`, `color_class` | Yes |
| `workspace_settings` | `workspace_id` (PK), `settings_json`, `updated_at` | Yes |
| `idempotency_cache` | `composite_key`, `principal_id`, `workspace_id`, `agent_id`, `tool_name`, `request_id`, `payload_hash`, `status`, `response_json`, `created_at`, `updated_at` | Yes |

All existing `V1.1` tables carry a `workspace_id` column. However, the `users` table carries a single global `role` and `workspace_id`, not a membership-scoped role.

---

## 3. Existing Memberships

**None.** The `users` table has a single `role` and `workspace_id`, not a membership-scoped role. There is no `workspace_memberships` table in the V1.1 schema.

---

## 4. Authentication Architecture

- **Operator authentication:** Session-based (`sessions` table, `token_hash`, `csrf_token`, `revoked_at`). Server-side session verification in `server/security/auth.ts`.
- **Agent authentication:** Agent credentials stored in `agent_credentials` table (`key_hash`, `key_prefix`). Agent credential validation in `server/security/gateway.ts`.
- **No global roles:** The `users.role` column is legacy/global and will be replaced by membership-scoped roles.

---

## 5. Repository Methods

`server/db/repository.ts` (~1552 lines) contains all database access methods. Key methods:

- `getDashboardMetrics(workspaceId, ...)` — metrics
- `getAgent(id)` — agent by ID
- `getTool(id)` — tool by ID
- `getPolicy(id)` — policy by ID
- `getApproval(id)` — approval by ID
- `getIncident(id)` — incident by ID
- `getAuditEvent(id)` — audit event by ID
- `getThreats(...)` — threat queries
- `getIncidents(...)` — incident queries
- `getApprovals(...)` — approval queries
- `getAudit(...)` — audit queries
- `getMetrics(...)` — dashboard metrics

All methods currently take a `workspaceId` parameter and filter by workspace. They are already workspace-scoped.

---

## 6. Existing API Routes

`server/routes/api.ts` (~49KB) contains all Express routes:

- `/api/dashboard/*`
- `/api/agents/*`
- `/api/tools/*`
- `/api/policies/*`
- `/api/approvals/*`
- `/api/incidents/*`
- `/api/audit/*`
- `/api/threats/*`
- `/api/simulator/*`
- `/api/settings/*`
- `/api/auth/*`
- `/api/gateway/*`

All routes already accept a `workspaceId` from the request body/params and filter by workspace. However, some routes may not enforce workspace scoping correctly on the server side.

---

## 7. Existing Tests

**Test runner:** `npx tsx --test server/security/hardening.test.ts` → **9 tests, 9 passing, 0 failed**.

**Why only 9 tests?** The previous V1.1 report claimed 65 Express tests. The actual current test file contains 9 tests (likely the test file was trimmed or consolidated during prior iterations). The discrepancy must be documented in the report.

---

## 8. V1.2 Implementation Gaps

1. **No workspace table** — existing tables have `workspace_id` but no `workspaces` table.
2. **No workspace_memberships table** — membership role is global on `users.role`, not scoped to workspaces.
3. **No workspace switching** — no API for switching the authenticated user's active workspace.
4. **No second demonstration workspace** — only Iron Keep exists.
5. **No workspace-scoped database migration system** — schema is seeded directly in `initSchema()`.
6. **No workspace context abstraction** — no `WorkspaceContext` class.
7. **No workspace-scoped permission resolution** — the repository methods take `workspaceId` but permissions are not checked against the active workspace context in every route.
8. **No workspace-scoped SSE** — SSE subscribers are keyed by event ID, not workspace.
9. **No workspace-scoped idempotency** — `idempotency_cache` has `workspace_id` but the key is global.
10. **No migration system** — schema is seeded directly in `initSchema()` without versioning.

---

## 9. Safety Snapshot Verification

**Git:** NOT initialized. No version control baseline.

**Hermes safety snapshot:** A previous snapshot was created covering 128 files at `/c/Users/sarka/AppData/Local/hermes/cache/pruned/snapshot-toolfence-v12-20261129T202754Z/`. This snapshot contains:
- Original `server/db/database.ts` (16,388 bytes)
- Original `server/db/repository.ts`
- Original `server/db/seed.ts`
- Previous V1.2 implementation files

The database file `data/toolfence.db` should be preserved until migration validation completes.

---

## 10. Baseline Status

- ✅ V1.1 security controls present (verified by passing test suite)
- ✅ Database schema with `workspace_id` columns on all tenant tables
- ❌ Missing `workspaces` table
- ❌ Missing `workspace_memberships` table
- ❌ Missing workspace-switching API
- ❌ Missing second demonstration workspace
- ❌ No versioned migration system
- ❌ No `WorkspaceContext` abstraction
- ❌ No workspace-scoped repository methods
- ❌ No workspace-scoped SSE
- ❌ No workspace-scoped idempotency
- ✅ 9 existing tests passing
- ❌ 65-test baseline not verifiable (only 9 tests found)

---

*Recovery baseline generated: 2026-11-29. Implementation: Phase-based, safe incremental migration.*
