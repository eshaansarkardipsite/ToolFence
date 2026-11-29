# TOOLFENCE — MULTI-WORKSPACE SECURITY MODEL

## 1. Purpose

This document defines the tenant trust boundaries, membership validation rules, role enforcement, agent identity binding, cross-workspace isolation, default-deny behavior, approval binding, idempotency, and resource scope rules for ToolFence multi-workspace (V1.2).

## 2. Tenant Trust Boundaries

### 2.1 Scope of a tenant

A **tenant** = a `workspace`. Each workspace is a logically isolated environment that contains:

- Users (members) with workspace-specific roles.
- Agents (with workspace-bound credentials).
- Tools (registered per workspace).
- Policies (per workspace).
- Approvals, threats, incidents, audit events.
- Integrations.
- Metrics counters.
- Sandbox files (filesystem per workspace).
- SQLite database rows all scoped by `workspace_id`.

### 2.2 Trust boundary rules

1. **Workspace identity is not client authority.** The server derives the active workspace from the authenticated session or agent credential, never from a client-supplied ID.
2. **Membership must be ACTIVE and the workspace must be ACTIVE** for any access.
3. **Data access is scoped by `workspace_id`** at every repository boundary; no unscoped queries exist.
4. **Backend access is mutually exclusive**: no code path can read or write another workspace's tenant records.
5. **Auto-access rules out:**
   - Unknown workspaces
   - Unauthorized memberships
   - Invalid workspace bindings
   - Inactive workspaces
6. **No global Commander privilege** — roles are per-workspace. A Commander in Workspace A is only a Commander in that workspace; they cannot act as a Commander elsewhere.

## 3. Membership Validation

### 3.1 Membership record

`workspace_memberships`:
- `id` – unique PK
- `workspace_id` – FK → `workspaces.id`
- `user_id` – FK → `users.id`
- `role` – the workspace-scoped role (Commander, Administrator, Security Analyst, Agent Operator, Read-only Viewer)
- `status` – ACTIVE | INVITED | SUSPENDED | REVOKED
- `created_at`, `updated_at`, `joined_at`, `invited_by`

### 3.2 Validation rules

| Rule | Behaviour |
|---|---|
| User not member of a workspace | 403, not 404 (no existence disclosure) |
| Membership status = INVITED | Cannot act; approved invitation required |
| Membership status = SUSPENDED | Cannot act; 403 |
| Membership status = REVOKED | Cannot act; 403 |
| Workspace status = SUSPENDED | Cannot access; 403 |
| Workspace status = ARCHIVED | Read-only access may be permitted per policy; default deny for writes |
| Membership status = ACTIVE | Authorized |
| Role change | Effective role updates immediately for subsequent requests (no cached token roles) |

### 3.3 No cross-workspace privilege escalation

- Roles are bound to `workspace_memberships`, not to users globally.
- An Administrator in Workspace A has no rights in Workspace B.
- No implicit role inheritance.

## 4. Role Enforcement

### 4.1 Role capability model (per workspace)

| Role | Approve | Manage members | Manage policies | Manage tools | Manage agents | View dashboard | Manage settings |
|---|---|---|---|---|---|---|---|
| Commander | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Administrator | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Security Analyst | No | No | Yes | No | No | Yes | No |
| Agent Operator | No | No | No | No (run agent tools only) | Yes (manage own agent) | No | No |
| Read-only Viewer | No | No | No | No | No | Yes (read) | No |

### 4.2 Enforcement

`AuthorizationService` evaluates against the **active workspace membership role**, not the user's global `users.role`.

`requireOperator(action)` middleware:
1. Authenticates via session.
2. Resolves the user's membership for the active workspace.
3. Checks membership status = ACTIVE.
4. Checks workspace status = ACTIVE.
5. Evaluates the membership role against the required action.
6. Only then sets `req.operatorAuth` and continues.

### 4.3 Role revocation

- Membership status → REVOKED (or SUSPENDED): session remains valid briefly but all subsequent requests are denied.
- Enforcement: repository methods always check membership status before returning data.
- Database constraints: `workspace_memberships.status` cannot be null; foreign keys enforce integrity.

## 5. Agent Identity Binding

### 5.1 Credential model

`agent_credentials`:
- `id`, `agent_id`, `workspace_id` (FK to agents)
- `key_prefix`, `key_hash`, `status` (ACTIVE | REVOKED)
- `revoked_at`, `rotated_at`, `last_used_at`

Key rule: **a credential's `workspace_id` is its identity anchor**.

### 5.2 Agent authentication flow

```
POST /api/gateway/intercept  with x-agent-key
1. Verify key hash exists in agent_credentials
2. Verify credential.status = ACTIVE, revoked_at IS NULL
3. Derive workspace from credential.workspace_id
4. Reject body-supplied workspace_id if it does not match
5. Verify agent.status = Active
6. Verify tool exists in the same workspace
7. Evaluate RBAC within that workspace
```

No agent can authenticate into a different workspace using a credential from another workspace.

## 6. Cross-Workspace Isolation

### 6.1 Enforcement boundaries

| Boundary | Isolation mechanism |
|---|---|
| Repository reads/writes | `WHERE workspace_id = ?` on every tenant table |
| API authorization | `requireOperator()` validates workspace membership |
| Gateway interception | Workspace derived from session or agent credential |
| SSE | Subscription filtered by `sub.workspaceId` |
| Export | Only active workspace's data serialized |
| Dashboard | Per-workspace metrics |
| Sandbox | Filesystem rooted at `data/workspaces/<workspace-id>/sandbox/` |
| Idempotency | Composite key includes `workspaceId` |
| Approval | Approval ID + workspace bound; no cross-workspace approval |
| Policy | Policy ID bound to workspace; no cross-workspace override |

### 6.2 Cross-workspace rejection behaviour

| Attempt | Expected response |
|---|---|
| User switches to unauthorized workspace | 403 without leaking existence |
| Agent credential from Workspace A used for Workspace B tool call | 403, workspace mismatch |
| Body-supplied `workspace_id` differs from session workspace | Ignored; trust session |
| Header-supplied workspace ID used for authorization | Ignored; trust authenticated context |
| Cross-workspace approval ID used | 404 or 403; no data disclosure |
| Cross-workspace audit export | Only authorized workspace's records returned |

## 7. Default Deny (Mandatory Invariants)

The following controls **cannot** be disabled by any workspace:

1. Operator authentication (scrypt password + session).
2. Agent credential authentication (HMAC-SHA256 + workspace binding).
3. Tool registration lookup in the same workspace.
4. RBAC least-privilege evaluation.
5. DLP redaction.
6. Mandatory policy enforcement (TF-GATE-001, TF-RBAC-002, TF-DLP-003).
7. Idempotency enforcement with workspace scope.
8. Safe tool execution (block any disallowed operation).
9. Audit logging (every event written with workspace_id).

A workspace cannot disable these; configurable policies may add additional per-workspace rules but never weaken the mandatory baseline.

## 8. Approval Binding

Every approval record includes:
- `workspace_id` (FK)
- `agent_id`, `agent_name`
- `tool_name`, `tool_version`
- `request_hash` (canonical hash of workspace + agent + tool + arguments)
- `policy_revision_hash`
- `encrypted_arguments_json` (AAD: `approvalId:workspaceId`)
- `redacted_arguments`, `reason`, `requested_permissions`
- `risk_level`, `policy_explanation`
- `status` (PENDING, EXECUTING, APPROVED, REJECTED, EXPIRED, CANCELLED, EXECUTED, FAILED)
- `created_at`, `expires_at`, `reviewed_by`, `reviewed_at`, `review_note`, `execution_output_json`

### 8.1 Approval authorization

- To approve/reject an approval, the reviewer must be authenticated in the same workspace as the approval.
- `approveRequest()` / `rejectRequest()`:
  1. Validate operator role has `decide:approvals`.
  2. Fetch approval by `(approvalId, workspaceId)`; fails if approval not in reviewer's workspace.
  3. Check status = PENDING (else 409).
  4. Decrypt encrypted args (AAD: `approvalId:workspaceId`).
  5. Revalidate canonical payload hash.
  6. Revalidate policies, agent, tool, schema, RBAC, DLP.
  7. Atomically claim (status PENDING → EXECUTING).
  8. Execute only after claim succeeds.
  9. Finalize + record audit with `workspaceId`.

### 8.2 Cross-workspace approval attack

If a Commander in Workspace A attempts to approve an approval recorded in Workspace B (by ID only), the repository's `getInternalApproval(approvalId, workspaceId)` will return null → 404. No data is disclosed.

## 9. Idempotency

`reserveIdempotency()` composite key includes:
`principalId | workspaceId | agentId | toolName | requestId`

No cross-workspace reuse is possible because `workspaceId` is part of the composite key.

### 9.1 State machine

- `RESERVED` – first submission (or stale/aborted entry).
- `IN_PROGRESS` – request currently being processed.
- `COMPLETED` – success with cached response.
- `CONFLICT` – payload hash mismatch.

The repository explicitly includes `workspace_id` in the idempotency cache table.

## 10. Resource Scope

### 10.1 Tool execution scope

- Agent in Workspace A may only call tools registered in Workspace A.
- Tool must belong to the same workspace as the agent.
- Policy must belong to the same workspace.
- Approval must belong to the same workspace.

Cross-workspace execution is blocked by:
1. Gateway workspace validation (step 3–8).
2. Tool lookup scoped by `workspace_id`.
3. Agent lookup scoped by `workspace_id`.
4. Policy lookup scoped by `workspace_id`.

### 10.2 Database constraints

SQLite foreign keys:
- `agents.workspace_id` → `workspaces.id`
- `tools.workspace_id` → `workspaces.id`
- `policies.workspace_id` → `workspaces.id`
- `approval_requests.workspace_id` → `workspaces.id`
- `threat_events.workspace_id` → `workspaces.id`
- `incidents.workspace_id` → `workspaces.id`
- `audit_events.workspace_id` → `workspaces.id`
- `integrations.workspace_id` → `workspaces.id`
- `metric_counters.workspace_id` → `workspaces.id`

Workspace join constraints: `workspace_memberships` PK is `(workspace_id, user_id)` with composite unique constraint; foreign keys cascade on delete.

## 11. Known Limitations

- No global workspace admin console in this milestone.
- No external email delivery for invitations (synthetic demo invitation labels used).
- No PostgreSQL-specific Row-Level Security (SQLite used for hackathon).
- No workspace-level onboarding flows beyond synthetic seed data.
- Full external adapter integrations not implemented.
- Demo data is synthetic and limited.

## 12. V1.2 Security Design Contracts

1. **No client-supplied workspace authority.**
2. **Membership and role are per workspace.**
3. **All repository access is workspace-scoped.**
4. **All gateway requests derive a validated workspace context.**
5. **Default deny is non-negotiable.**
6. **Migrations are transactional and idempotent.**
7. **Tests cover cross-workspace attack scenarios at every boundary.**
