# TOOLFENCE — MULTI-WORKSPACE ARCHITECTURE

## 1. Decision Summary

**Chosen architecture:** A shared relational database (SQLite, later PostgreSQL-compatible) with **strict workspace-scoped tenant isolation**. No per-workspace database engines. No database-routing complexity beyond a workspace-scoped query layer.

**Why this model:**
- Single-database deployment is the hackathon contract; per-workspace SQLite engines would break connection pooling, seed data, and audit log continuity.
- Existing `workspace_id` columns already exist on every tenant record; adding an explicit membership model is a small, surgical schema change.
- PostgreSQL migration remains feasible because all relations use standard `workspace_id` patterns and no SQLite-only features are required.

## 2. Diagram: Core Architecture

```
USER (login)
  |
  v
[Authentication Service]
  validates password hash (scrypt)
  |
  v
[SESSION] — tokenHash + userId + workspaceId (joined from memberships)
  |
  v
[WORKSPACE CONTEXT RESOLUTION]
  - validates active workspace membership
  - derives effective role from membership
  - sets server-side active workspace per request
  |
  +------------------------------------------+
  |                                          |
  v                                          v
[AGENT-CREDIT KEY]                    [OPERATOR WORKSPACE]
  workspaceId derived                  workspaceId = session.workspaceId
  from credential record               from verified membership
```

## 3. Key Data Model Changes

### 3.1 New: `workspace_memberships`

```sql
CREATE TABLE IF NOT EXISTS workspace_memberships (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,          -- OperatorRole (Commander, Administrator, Security Analyst, Agent Operator, Read-only Viewer)
  status TEXT NOT NULL,        -- ACTIVE | INVITED | SUSPENDED | REVOKED
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  joined_at TEXT,
  invited_by TEXT,

  CONSTRAINT uq_workspace_memberships UNIQUE (workspace_id, user_id, status),
  CONSTRAINT fk_membership_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_membership_workspace ON workspace_memberships(workspace_id, user_id);
CREATE INDEX idx_membership_user ON workspace_memberships(user_id, workspace_id);
```

### 3.2 Bounded `users` table (multi-workspace)

Keep `users.workspace_id` as a **delegated/default** fallback for backward compatibility, but it is no longer authoritative for multi-workspace authorization. All authorization must use `workspace_memberships`.

Key columns remain:
- `id`, `username`, `displayName`, `email`, `password_hash`, `active`, `created_at`, `last_login_at`

A new `workspace_memberships` record now owns the user's workspace membership and role.

### 3.3 Relationship diagram

```
USER 1 ──── N WORKSPACE_MEMBERSHIPS N
WORKSPACE_MEMBERSHIPS 1 ──── N WORKSPACE N

AGENTS (workspace_id FK → WORKSPACES)
TOOLS (workspace_id FK → WORKSPACES)
POLICIES (workspace_id FK → WORKSPACES)
APPROVALS (workspace_id FK → WORKSPACES)
THREAT_EVENTS (workspace_id FK → WORKSPACES)
INCIDENTS (workspace_id FK → WORKSPACES)
AUDIT_EVENTS (workspace_id FK → WORKSPACES)
INTEGRATIONS (workspace_id FK → WORKSPACES)
METRIC_COUNTERS (workspace_id FK → WORKSPACES)
```

## 4. Trusted Workspace Context Lifecycle

The `WorkspaceContext` is created at the earliest trustworthy server boundary and is **never** built from a request body or a client-supplied ID.

```
Request arrives
  |
  v
[requireOperator() middleware]
  |
  |-- authenticateOperator() (cookie or bearer token)
  |     |
  |     |-- Parse signed session token
  |     |-- Resolve session by token_hash
  |     |-- Check not revoked, not expired
  |     |-- Resolve user by session.userId
  |     |-- Fetch ACTIVE membership for (user.id, session.workspace_id) from workspace_memberships
  |     |-- If membership missing/REVOKED/INVITED/SUSPENDED → 403
  |     |-- Derive effective role from membership.role
  |     |-- Update session.last_seen_at (idle slide)
  |     |
  +-----> req.operatorAuth = { user, session, effectiveRole, workspaceId }
  |
  |-- For write/methods: check requireOperator(action) against effectiveRole
  |
  v
[Route handler]
  - All repo calls use req.operatorAuth.workspaceId
  - Session carries the validated workspace context
  - No route ever queries an unvalidated workspace
```

### 4.1 Workspace switching (authenticated)

```
POST /api/workspaces/switch  (requireOperator('view:dashboard'))
 1. Parse body { workspaceId }
 2. Authenticate current session
 3. Fetch user's memberships
 4. Confirm membership with workspaceId is ACTIVE and workspace status ACTIVE
 5. Update session.workspace_id (server-side) OR create a new session token scope
 6. Return safe workspace summary { workspaceId, name, role, settings }
```

For authenticated operators, the switch is done **server-side**: the session's `workspace_id` is updated in the `sessions` table, and the repository reads from it. The client only stores the session cookie; the workspace context is never stored in the browser.

### 4.2 Agent-originated operations

```
POST /api/gateway/intercept
 1. Authenticate agent via x-agent-key
 2. Resolve agent credential by key hash
 3. Verify agent.status = Active
 4. Derive workspace from credential.workspace_id
 5. Use workspaceId = credential.workspace_id for all subsequent checks
 6. Reject all body-supplied workspace_id if it does not match
```

## 5. Database Isolation Strategy

### 5.1 Core principle

**Every repository method accepts a `workspaceId` parameter.** Queries always include `WHERE workspace_id = ?`.

### 5.2 New helper methods

Add to `ToolFenceRepository`:

| Method | Purpose |
|---|---|
| `getMembershipForUser(user_id, workspace_id)` | Fetch a single membership record |
| `listMembershipsForUser(user_id)` | Return all memberships for a user |
| `listMembershipsForWorkspace(workspace_id)` | Return all memberships for a workspace |
| `createMembership(membership)` | Create a membership with constraints |
| `updateMembershipStatus(id, status, updated_by)` | Change status (ACTIVE/INVITED/SUSPENDED/REVOKED) |
| `getActiveMembership(user_id, workspace_id)` | Membership with status = 'ACTIVE' |
| `listWorkspaceMembers(workspace_id)` | Return public operator view for a workspace |
| `isUserMember(user_id, workspace_id, status = 'ACTIVE')` | Boolean check |
| `listWorkspacesForUser(user_id)` | Return workspaces the user is a member of |
| `getUserRoleInWorkspace(user_id, workspace_id)` | Return role, or null |
| `listAllWorkspacesForUser(user_id)` | Return workspace summaries |

### 5.3 Session workspace update

`AuthService` code:
```typescript
public switchWorkspace(sessionId: string, newWorkspaceId: string): boolean {
  // 1. Fetch session, check valid
  // 2. Fetch membership for (session.userId, newWorkspaceId), status ACTIVE
  // 3. Update sessions.workspace_id = newWorkspaceId
  // 4. Return true
}
```

The session store must be updated so that subsequent `requireOperator()` calls use the new workspace.

### 5.4 Repository helper for membership lookup

All repositories that hold `workspace_id` (agents, tools, policies, approvals, etc.) take a `workspaceId` parameter and filter with `WHERE workspace_id = ?`. No data is ever returned without a workspace predicate.

## 6. API Boundary Table

| Method | Path | Workspace-scoped? | Description |
|---|---|---|---|
| GET | `/api/workspaces` | Yes | List workspaces where authenticated user has ACTIVE membership |
| POST | `/api/workspaces` | Yes | Create a new workspace (requires permission) |
| GET | `/api/workspaces/active` | Yes | Return active workspace summary |
| POST | `/api/workspaces/switch` | Yes | Switch active workspace (requires membership) |
| GET | `/api/workspaces/:id` | Yes | Get workspace details |
| PATCH | `/api/workspaces/:id` | Yes | Update settings |
| GET | `/api/workspaces/:id/members` | Yes | List members |
| POST | `/api/workspaces/:id/members` | Yes | Add/invite member |
| PATCH | `/api/workspaces/:id/members/:membershipId` | Yes | Change role / status |
| DELETE | `/api/workspaces/:id/members/:membershipId` | Yes | Revoke membership |
| GET | `/api/dashboard/summary` | Yes | Workspace-scoped metrics |
| GET | `/api/activity` | Yes | Threat activity |
| GET | `/api/threats` | Yes | Threat events |
| GET | `/api/incidents` | Yes | Incident list |
| GET | `/api/policies` | Yes | Policies |
| POST | `/api/policies` | Yes | Create policy |
| PATCH | `/api/policies/:id` | Yes | Update policy |
| GET | `/api/tools` | Yes | Tools |
| POST | `/api/tools` | Yes | Create tool |
| PATCH | `/api/tools/:id` | Yes | Update tool |
| GET | `/api/agents` | Yes | Agents |
| PATCH | `/api/agents/:id` | Yes | Update agent |
| GET | `/api/agents/:id/credentials` | Yes | Credentials |
| POST | `/api/agents/:id/credentials/rotate` | Yes | Rotate key |
| POST | `/api/agents/:id/credentials/revoke` | Yes | Revoke key |
| GET | `/api/integrations` | Yes | Integrations |
| POST | `/api/integrations` | Yes | Create integration |
| GET | `/api/approvals` | Yes | Approvals |
| POST | `/api/approvals/:id/approve` | Yes | Approve |
| POST | `/api/approvals/:id/reject` | Yes | Reject |
| GET | `/api/audit` | Yes | Audit events |
| GET | `/api/audit/export` | Yes | Export audit |
| POST | `/api/simulator/run` | Yes | Run training scenario |
| POST | `/api/gateway/intercept` | Yes (agent) | Agent tool-call interception |
| GET | `/api/settings` | Yes | Settings |
| PATCH | `/api/settings` | Yes | Update settings |

## 7. Gateway Boundary Enforcement

The security gateway (`server/security/gateway.ts`) receives the request with a workspace context derived from the incoming principal:

### 7.1 Operator-originated operations

```
Workspace = session.workspace_id (validated membership)
```

### 7.2 Agent-originated operations

```
Workspace = agent credential.workspace_id (validated credential)
```

### 7.3 Mandatory validation order

1. Authenticate principal (operator or agent).
2. Derive principal identity.
3. Derive workspace identity (session workspace or agent credential workspace).
4. Verify workspace exists and is ACTIVE.
5. Verify membership for operator, or agent-workspace binding for agent.
6. Verify agent is Active in that workspace.
7. Verify tool belongs to that workspace.
8. Verify agent-tool assignment within that workspace.
9. Validate arguments.
10. Evaluate RBAC.
11. Evaluate mandatory gateway controls.
12. Evaluate workspace security policies.
13. Run DLP.
14. Evaluate approval requirements.
15. Enforce final decision.
16. Execute only if permitted.
17. Persist the event within the same workspace.

Any workspace mismatch → deny before execution.

## 8. Approval Isolation

Every approval record includes `workspace_id`. After an approval is created:

1. The approval ID alone cannot be used to approve across workspaces — the workspace is bound.
2. To approve, the reviewer must be authenticated in the same workspace as the approval.
3. The approval can only be executed if revalidation confirms the agent, tool, and policies all belong to the same workspace.
4. The audit event is recorded with the correct workspace.

### 8.1 Approval claim/revalidation

`approveRequest()` (gateway.ts) must:
- Check `getInternalApproval(approvalId, workspaceId)` — fails if approval does not exist in the reviewer's workspace.
- After revalidation, claim the approval atomically.
- Execute only after the claim succeeds.
- Record audit with `workspaceId`.

## 9. Event & Metadata Isolation

### 9.1 Threat events
Every event includes `workspace_id`. All queries filter by it. Export only contains active workspace.

### 9.2 Audit events
Every audit record includes `workspace_id`. The `/api/audit` endpoint and `/api/audit/export` filter by workspace.

### 9.3 Metrics
`metric_counters` is keyed by `workspace_id`. The dashboard shows per-workspace metrics.

## 10. Sandbox & Resource Isolation

### 10.1 Filesystem

Physical sandbox files live in `data/workspaces/<workspaceId>/sandbox/`. The workspace is derived from the authenticated principal (session or agent credential), never from client input.

### 10.2 Database sandbox

The database sandbox is the workspace-scoped query layer: no raw ID exposes another workspace's record; all queries include `workspace_id = ?`.

### 10.3 Synthetic demo data

For the demo workspaces, seed data is generated independently, with its own IDs, agents, tools, policies, approvals, threats, incidents, audits, and sandbox files.

## 11. Idempotency & Caching

The `reserveIdempotency()` method already builds a composite key including `workspaceId`. No cross-workspace idempotency reuse is possible.

In-memory caches (if introduced later) must include `workspaceId` in every key. SSE subscription maps are keyed by `workspaceId`.

## 12. SSE & Real-Time Isolation

`closeSessionStreams()` removes subscriptions for the session. `emit(workspaceId, ...)` filters subscribers by `sub.workspaceId !== workspaceId`.

The `/api/stream` endpoint subscribes with `workspaceId: op.user.workspaceId`. When the workspace is switched, the old subscription is removed and a new one is created under the new workspace.

## 13. Migration Strategy (brief)

The migration:

1. Inspect existing `users`, `workspaces`, and tenant tables.
2. Create `workspace_memberships` table.
3. For each existing user with `users.workspace_id = tf_ws_iron_keep_841`:
   - Insert a membership row with role = existing `users.role`, status = 'ACTIVE'.
4. Wrap the migration in a transaction.
5. Run idempotent checks (no duplicates).
6. Verify all records still accessible under Iron Keep.
7. Keep original database until validation passes.

## 14. Known Limitations (V1.2)

- Multi-workspace admin portal / global workspace management UI is out of scope (modify existing settings sections only).
- Full external email-based invitations require an email adapter (out of scope).
- PostgreSQL Row-Level Security is not implemented (SQLite used for hackathon; future milestone).
- No workspace-level SSO.
- Demo data seeding is synthetic and not production workload-ready.
- Real external tool adapters are not implemented; only deterministic sandbox/mock adapters.

## 15. Change Control

All changes go through:
1. `MULTI_WORKSPACE_BASELINE.md` (done)
2. `MULTI_WORKSPACE_ARCHITECTURE.md` (this file)
3. `MULTI_WORKSPACE_SECURITY_MODEL.md` (created later)
4. `MULTI_WORKSPACE_MIGRATION.md` (created later)
5. Database schema + repository changes
6. Auth + API changes
7. Multi-workspace acceptance tests
8. V1.2 report + regression verification
