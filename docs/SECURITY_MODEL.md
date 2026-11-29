# ToolFence Security Model

## Core Guarantees

1. **Default-Deny Gateway**: Unknown agents, unregistered tools, disabled tools, invalid argument schemas, or unprivileged RBAC requests are rejected at `TF-GATE-001` / `TF-RBAC-002` before any tool adapter runs.
2. **Backend Enforcement Authority**: UI state never controls whether a tool executes. `BLOCKED` and `REVIEW_REQUIRED` requests never invoke `executeSandboxedTool`.
3. **Deterministic Precedence**: Explicit `DENY` overrides `REQUIRE_APPROVAL` and `ALLOW`. Heuristic watchtower signals (`TF-WATCH-005`) inform evaluation and are paired with deterministic policy enforcement.
4. **DLP Redaction**: Secret patterns (API keys, JWT/Bearer tokens, private keys, password assignments, SSNs, confidential fields) are detected prior to execution and replaced with `[REDACTED]` in persisted audit logs and browser responses.
5. **Cryptographic Request Binding for Approvals**: Pending approvals store a SHA-256 canonical hash (`agentId`, `toolName`, `arguments`) and UTC expiry. Duplicate approvals (`409`), expired approvals (`410`), tampered hashes (`409`), and unauthorized operator roles (`403`) are rejected server-side.
6. **Sandboxed Tool Execution**: All registered tools (`search_knowledge`, `read_file`, `write_file`, `send_email`, `query_database`, `delete_file`, `create_ticket`, `update_record`) run against synthetic local fixtures with zero arbitrary shell execution or live external credentials.

## Trust Boundaries

- **Operator authentication**: Express runtime uses server-side session cookies (HttpOnly, SameSite=Lax, Secure when applicable) with CSRF tokens and scrypt password hashing. The experimental FastAPI backend uses HMAC-signed bearer tokens. Neither trusts caller-supplied identity or role claims.
- **Agent authentication**: Per-agent credentials (`x-agent-key` header). The authenticated agent ID is derived from the credential, never accepted from the request body.
- **Workspace isolation**: Workspace identity is derived from the authenticated operator/agent. Workspace mismatches are rejected.

## Enforcement Modes

- **ENFORCE** (default): All rules apply. Mandatory denials block execution. Advisory policy violations create audit events.
- **AUDIT**: Advisory policy violations are recorded. Mandatory security invariants (identity, agent status, workspace, tool registration, tool enablement, schema, RBAC, secret exfiltration restrictions, execution allowlisting) are always enforced and never overridden. Changing enforcement mode requires authenticated administrator privileges and is recorded with previous mode, new mode, actor, timestamp, reason, and workspace.

## Mandatory Security Controls

The following are always mandatory and cannot be disabled via configurable policy rows:
- `TF-GATE-001`: Identity & schema validation
- `TF-RBAC-002`: Permission enforcement
- `TF-DLP-003`: Secret/PII redaction

## Approval Binding

Approvals are bound to workspace, agent, tool, tool version, canonical argument hash, policy revision snapshot, request ID, and approval ID. Any relevant change invalidates or requires re-evaluation of the approval.

## Metrics And Idempotency

- `safe_executions` counts only confirmed successful executions.
- Idempotency keys are bound to principal, workspace, agent, tool, request ID, and canonical request payload hash.
