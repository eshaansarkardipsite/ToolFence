import { ToolFenceDatabase } from './database';
import { DEFAULT_WORKSPACE_ID, INITIAL_SETTINGS } from './seed';
import {
  AdapterMode,
  AgentCredentialRecord,
  AgentRecord,
  ApprovalRecord,
  AuditEventRecord,
  Decision,
  IncidentRecord,
  IntegrationRecord,
  InternalApprovalRecord,
  ModeChangeAuditRecord,
  OperatorRole,
  PolicyRecord,
  PublicAgentCredential,
  PublicOperator,
  RiskLevel,
  SessionRecord,
  ThreatEventRecord,
  ToolRecord,
  UserRecord,
  WorkspaceSettingsRecord,
} from '../types';

export interface MetricSummary {
  workspaceId: string;
  workspaceName: string;
  environment: string;
  inspectedCalls: number;
  allowedDecisions: number;
  blockedActions: number;
  pendingApprovals: number;
  safeExecutions: number;
  failedExecutions: number;
  rejectedApprovals: number;
  expiredApprovals: number;
  updatedAt: string;
}

export interface IdempotencyReserveResult {
  state: 'RESERVED' | 'COMPLETED' | 'IN_PROGRESS' | 'CONFLICT';
  compositeKey: string;
  responseJson?: string;
}

function toPublicOperator(u: UserRecord): PublicOperator {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    role: u.role,
    workspaceId: u.workspaceId,
    active: u.active,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function toPublicCredential(c: AgentCredentialRecord): PublicAgentCredential {
  return {
    id: c.id,
    agentId: c.agentId,
    workspaceId: c.workspaceId,
    label: c.label,
    keyPrefix: c.keyPrefix,
    status: c.status,
    createdAt: c.createdAt,
    rotatedAt: c.rotatedAt,
    revokedAt: c.revokedAt,
    lastUsedAt: c.lastUsedAt,
  };
}

function rowToInternalApproval(r: Record<string, unknown>): InternalApprovalRecord {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id || DEFAULT_WORKSPACE_ID),
    eventId: String(r.event_id),
    requestId: r.request_id ? String(r.request_id) : undefined,
    requestHash: String(r.request_hash),
    agentId: String(r.agent_id),
    agentName: String(r.agent_name),
    policyId: String(r.policy_id),
    policyRevisionHash: String(r.policy_revision_hash || ''),
    toolName: String(r.tool_name),
    toolVersion: Number(r.tool_version || 1),
    operation: String(r.operation),
    encryptedArgumentsJson: String(r.encrypted_arguments_json || ''),
    redactedArguments: JSON.parse(String(r.redacted_arguments_json)),
    dangerousParamHighlight: String(r.dangerous_param_highlight),
    reason: String(r.reason),
    requestedPermissions: String(r.requested_permissions),
    riskLevel: r.risk_level as RiskLevel,
    policyExplanation: String(r.policy_explanation),
    status: r.status as ApprovalRecord['status'],
    createdAt: String(r.created_at),
    expiresAt: String(r.expires_at),
    reviewedBy: r.reviewed_by ? String(r.reviewed_by) : undefined,
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    reviewNote: r.review_note ? String(r.review_note) : undefined,
    executionOutput: r.execution_output_json
      ? JSON.parse(String(r.execution_output_json))
      : undefined,
  };
}

export function toPublicApproval(internal: InternalApprovalRecord): ApprovalRecord {
  const { encryptedArgumentsJson: _omit, ...publicDto } = internal;
  return publicDto;
}

export class ToolFenceRepository {
  constructor(private readonly store: ToolFenceDatabase) {}

  // ==================== USERS & SESSIONS ====================

  public countUsers(): number {
    const row = this.store.db.prepare('SELECT COUNT(*) as cnt FROM users').get() as {
      cnt: number;
    };
    return Number(row?.cnt ?? 0);
  }

  public getUserByUsernameOrEmail(login: string): UserRecord | null {
    const normalized = login.trim().toLowerCase();
    const row = this.store.db
      .prepare(
        'SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1'
      )
      .get(normalized, normalized) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      email: String(row.email),
      role: row.role as OperatorRole,
      workspaceId: String(row.workspace_id),
      passwordHash: String(row.password_hash),
      active: Boolean(row.active),
      createdAt: String(row.created_at),
      lastLoginAt: row.last_login_at ? String(row.last_login_at) : undefined,
    };
  }

  public getUserById(id: string): UserRecord | null {
    const row = this.store.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      email: String(row.email),
      role: row.role as OperatorRole,
      workspaceId: String(row.workspace_id),
      passwordHash: String(row.password_hash),
      active: Boolean(row.active),
      createdAt: String(row.created_at),
      lastLoginAt: row.last_login_at ? String(row.last_login_at) : undefined,
    };
  }

  public listOperators(workspaceId = DEFAULT_WORKSPACE_ID): PublicOperator[] {
    const rows = this.store.db
      .prepare('SELECT * FROM users WHERE workspace_id = ? ORDER BY created_at ASC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((row) =>
      toPublicOperator({
        id: String(row.id),
        username: String(row.username),
        displayName: String(row.display_name),
        email: String(row.email),
        role: row.role as OperatorRole,
        workspaceId: String(row.workspace_id),
        passwordHash: '',
        active: Boolean(row.active),
        createdAt: String(row.created_at),
        lastLoginAt: row.last_login_at ? String(row.last_login_at) : undefined,
      })
    );
  }

  public createUser(user: UserRecord): PublicOperator {
    this.store.db
      .prepare(
        `INSERT INTO users (id, username, display_name, email, role, workspace_id, password_hash, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        user.username.toLowerCase(),
        user.displayName,
        user.email.toLowerCase(),
        user.role,
        user.workspaceId,
        user.passwordHash,
        user.active ? 1 : 0,
        user.createdAt
      );
    return toPublicOperator(user);
  }

  public updateUserLastLogin(id: string, at: string): void {
    this.store.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(at, id);
  }

  public createSession(session: SessionRecord): void {
    this.store.db
      .prepare(
        `INSERT INTO sessions (id, token_hash, user_id, workspace_id, csrf_token, created_at, expires_at, last_seen_at, revoked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(
        session.id,
        session.tokenHash,
        session.userId,
        session.workspaceId,
        session.csrfToken,
        session.createdAt,
        session.expiresAt,
        session.lastSeenAt
      );
  }

  public getSessionByTokenHash(tokenHash: string): SessionRecord | null {
    const row = this.store.db
      .prepare('SELECT * FROM sessions WHERE token_hash = ? LIMIT 1')
      .get(tokenHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      tokenHash: String(row.token_hash),
      userId: String(row.user_id),
      workspaceId: String(row.workspace_id),
      csrfToken: String(row.csrf_token),
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
      lastSeenAt: String(row.last_seen_at),
      revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
    };
  }

  public touchSession(id: string, lastSeenAt: string, newExpiresAt?: string): void {
    if (newExpiresAt) {
      this.store.db
        .prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?')
        .run(lastSeenAt, newExpiresAt, id);
    } else {
      this.store.db
        .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
        .run(lastSeenAt, id);
    }
  }

  public revokeSession(id: string): void {
    this.store.db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .run(new Date().toISOString(), id);
  }

  public getSessionById(id: string): SessionRecord | null {
    const row = this.store.db
      .prepare('SELECT * FROM sessions WHERE id = ? LIMIT 1')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      tokenHash: String(row.token_hash),
      userId: String(row.user_id),
      workspaceId: String(row.workspace_id),
      csrfToken: String(row.csrf_token),
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
      lastSeenAt: String(row.last_seen_at),
      revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
    };
  }

  // ==================== AGENT CREDENTIALS ====================

  public listAgentCredentials(
    workspaceId = DEFAULT_WORKSPACE_ID,
    agentId?: string
  ): PublicAgentCredential[] {
    const rows = (
      agentId
        ? this.store.db
            .prepare(
              'SELECT * FROM agent_credentials WHERE workspace_id = ? AND agent_id = ? ORDER BY created_at DESC'
            )
            .all(workspaceId, agentId)
        : this.store.db
            .prepare(
              'SELECT * FROM agent_credentials WHERE workspace_id = ? ORDER BY created_at DESC'
            )
            .all(workspaceId)
    ) as Array<Record<string, unknown>>;

    return rows.map((r) =>
      toPublicCredential({
        id: String(r.id),
        agentId: String(r.agent_id),
        workspaceId: String(r.workspace_id),
        label: String(r.label),
        keyPrefix: String(r.key_prefix),
        keyHash: '',
        status: r.status as 'ACTIVE' | 'REVOKED',
        createdAt: String(r.created_at),
        rotatedAt: r.rotated_at ? String(r.rotated_at) : undefined,
        revokedAt: r.revoked_at ? String(r.revoked_at) : undefined,
        lastUsedAt: r.last_used_at ? String(r.last_used_at) : undefined,
      })
    );
  }

  public createAgentCredential(cred: AgentCredentialRecord): PublicAgentCredential {
    this.store.db
      .prepare(
        `INSERT INTO agent_credentials (id, agent_id, workspace_id, label, key_prefix, key_hash, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cred.id,
        cred.agentId,
        cred.workspaceId,
        cred.label,
        cred.keyPrefix,
        cred.keyHash,
        cred.status,
        cred.createdAt
      );
    return toPublicCredential(cred);
  }

  public getAgentCredentialByHash(keyHash: string): AgentCredentialRecord | null {
    const row = this.store.db
      .prepare('SELECT * FROM agent_credentials WHERE key_hash = ? LIMIT 1')
      .get(keyHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      agentId: String(row.agent_id),
      workspaceId: String(row.workspace_id),
      label: String(row.label),
      keyPrefix: String(row.key_prefix),
      keyHash: String(row.key_hash),
      status: row.status as 'ACTIVE' | 'REVOKED',
      createdAt: String(row.created_at),
      rotatedAt: row.rotated_at ? String(row.rotated_at) : undefined,
      revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
      lastUsedAt: row.last_used_at ? String(row.last_used_at) : undefined,
    };
  }

  public revokeAgentCredentials(
    workspaceId: string,
    agentId: string,
    credentialId?: string
  ): number {
    const now = new Date().toISOString();
    const res = credentialId
      ? this.store.db
          .prepare(
            "UPDATE agent_credentials SET status = 'REVOKED', revoked_at = ? WHERE id = ? AND agent_id = ? AND workspace_id = ? AND status = 'ACTIVE'"
          )
          .run(now, credentialId, agentId, workspaceId)
      : this.store.db
          .prepare(
            "UPDATE agent_credentials SET status = 'REVOKED', revoked_at = ? WHERE agent_id = ? AND workspace_id = ? AND status = 'ACTIVE'"
          )
          .run(now, agentId, workspaceId);
    return Number(res.changes ?? 0);
  }

  public touchAgentCredentialUsed(id: string): void {
    this.store.db
      .prepare('UPDATE agent_credentials SET last_used_at = ? WHERE id = ?')
      .run(new Date().toISOString(), id);
  }

  // ==================== WORKSPACE & METRICS ====================

  public workspaceExists(workspaceId: string): boolean {
    const row = this.store.db
      .prepare('SELECT id FROM workspaces WHERE id = ?')
      .get(workspaceId);
    return Boolean(row);
  }

  public getMetrics(workspaceId = DEFAULT_WORKSPACE_ID): MetricSummary {
    const row = this.store.db
      .prepare(
        `SELECT m.workspace_id, w.name as workspace_name, w.environment,
                m.inspected_calls, m.allowed_decisions, m.blocked_actions, m.pending_approvals,
                m.safe_executions, m.failed_executions, m.rejected_approvals, m.expired_approvals, m.updated_at
         FROM metric_counters m
         JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.workspace_id = ?`
      )
      .get(workspaceId) as Record<string, unknown> | undefined;

    if (!row) {
      return {
        workspaceId,
        workspaceName: 'Iron Keep — Demo Village',
        environment: 'DEMO MODE',
        inspectedCalls: 12486,
        allowedDecisions: 12221,
        blockedActions: 247,
        pendingApprovals: 18,
        safeExecutions: 12221,
        failedExecutions: 0,
        rejectedApprovals: 0,
        expiredApprovals: 0,
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      workspaceId: String(row.workspace_id),
      workspaceName: String(row.workspace_name),
      environment: String(row.environment),
      inspectedCalls: Number(row.inspected_calls),
      allowedDecisions: Number(row.allowed_decisions),
      blockedActions: Number(row.blocked_actions),
      pendingApprovals: Number(row.pending_approvals),
      safeExecutions: Number(row.safe_executions),
      failedExecutions: Number(row.failed_executions),
      rejectedApprovals: Number(row.rejected_approvals),
      expiredApprovals: Number(row.expired_approvals),
      updatedAt: String(row.updated_at),
    };
  }

  public recordGatewayOutcomeMetric(
    workspaceId: string,
    decision: Decision,
    executedOk: boolean
  ): void {
    const now = new Date().toISOString();
    if (decision === 'ALLOWED') {
      if (executedOk) {
        this.store.db
          .prepare(
            `UPDATE metric_counters
             SET inspected_calls = inspected_calls + 1,
                 allowed_decisions = allowed_decisions + 1,
                 safe_executions = safe_executions + 1,
                 updated_at = ?
             WHERE workspace_id = ?`
          )
          .run(now, workspaceId);
      } else {
        this.store.db
          .prepare(
            `UPDATE metric_counters
             SET inspected_calls = inspected_calls + 1,
                 allowed_decisions = allowed_decisions + 1,
                 failed_executions = failed_executions + 1,
                 updated_at = ?
             WHERE workspace_id = ?`
          )
          .run(now, workspaceId);
      }
    } else if (decision === 'BLOCKED') {
      this.store.db
        .prepare(
          `UPDATE metric_counters
           SET inspected_calls = inspected_calls + 1,
               blocked_actions = blocked_actions + 1,
               updated_at = ?
           WHERE workspace_id = ?`
        )
        .run(now, workspaceId);
    } else {
      this.store.db
        .prepare(
          `UPDATE metric_counters
           SET inspected_calls = inspected_calls + 1,
               pending_approvals = pending_approvals + 1,
               updated_at = ?
           WHERE workspace_id = ?`
        )
        .run(now, workspaceId);
    }
  }

  public resolvePendingOutcomeMetric(
    workspaceId: string,
    outcome: 'EXECUTED' | 'FAILED' | 'REJECTED' | 'EXPIRED'
  ): void {
    const now = new Date().toISOString();
    if (outcome === 'EXECUTED') {
      this.store.db
        .prepare(
          `UPDATE metric_counters
           SET pending_approvals = MAX(0, pending_approvals - 1),
               allowed_decisions = allowed_decisions + 1,
               safe_executions = safe_executions + 1,
               updated_at = ?
           WHERE workspace_id = ?`
        )
        .run(now, workspaceId);
    } else if (outcome === 'FAILED') {
      this.store.db
        .prepare(
          `UPDATE metric_counters
           SET pending_approvals = MAX(0, pending_approvals - 1),
               allowed_decisions = allowed_decisions + 1,
               failed_executions = failed_executions + 1,
               updated_at = ?
           WHERE workspace_id = ?`
        )
        .run(now, workspaceId);
    } else if (outcome === 'REJECTED') {
      this.store.db
        .prepare(
          `UPDATE metric_counters
           SET pending_approvals = MAX(0, pending_approvals - 1),
               blocked_actions = blocked_actions + 1,
               rejected_approvals = rejected_approvals + 1,
               updated_at = ?
           WHERE workspace_id = ?`
        )
        .run(now, workspaceId);
    } else {
      this.store.db
        .prepare(
          `UPDATE metric_counters
           SET pending_approvals = MAX(0, pending_approvals - 1),
               blocked_actions = blocked_actions + 1,
               expired_approvals = expired_approvals + 1,
               updated_at = ?
           WHERE workspace_id = ?`
        )
        .run(now, workspaceId);
    }
  }

  // ==================== AGENTS ====================

  public listAgents(workspaceId = DEFAULT_WORKSPACE_ID): AgentRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM agents WHERE workspace_id = ? ORDER BY id')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id || workspaceId),
      name: String(r.name),
      framework: String(r.framework),
      roleScope: String(r.role_scope),
      status: r.status as AgentRecord['status'],
      assignedTools: JSON.parse(String(r.assigned_tools_json)),
      allowedScopes: JSON.parse(String(r.allowed_scopes_json)),
      lastActivity: String(r.last_activity),
      health: r.health as AgentRecord['health'],
      blockedCount: Number(r.blocked_count),
      avatarUrl: String(r.avatar_url),
      icon: String(r.icon),
    }));
  }

  public getAgent(idOrName: string, workspaceId = DEFAULT_WORKSPACE_ID): AgentRecord | null {
    const agents = this.listAgents(workspaceId);
    return (
      agents.find(
        (a) =>
          a.id.toLowerCase() === idOrName.toLowerCase() ||
          a.name.toLowerCase() === idOrName.toLowerCase()
      ) ?? null
    );
  }

  public updateAgent(
    id: string,
    patch: Partial<
      Pick<
        AgentRecord,
        'status' | 'assignedTools' | 'allowedScopes' | 'health' | 'blockedCount' | 'lastActivity'
      >
    >,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): AgentRecord | null {
    const existing = this.getAgent(id, workspaceId);
    if (!existing) return null;
    const next: AgentRecord = {
      ...existing,
      status: patch.status ?? existing.status,
      assignedTools: patch.assignedTools ?? existing.assignedTools,
      allowedScopes: patch.allowedScopes ?? existing.allowedScopes,
      health: patch.health ?? existing.health,
      blockedCount: patch.blockedCount ?? existing.blockedCount,
      lastActivity: patch.lastActivity ?? existing.lastActivity,
    };
    this.store.db
      .prepare(
        'UPDATE agents SET status = ?, assigned_tools_json = ?, allowed_scopes_json = ?, health = ?, blocked_count = ?, last_activity = ? WHERE id = ? AND workspace_id = ?'
      )
      .run(
        next.status,
        JSON.stringify(next.assignedTools),
        JSON.stringify(next.allowedScopes),
        next.health,
        next.blockedCount,
        next.lastActivity,
        next.id,
        workspaceId
      );
    return next;
  }

  // ==================== TOOLS ====================

  public listTools(workspaceId = DEFAULT_WORKSPACE_ID): ToolRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM tools WHERE workspace_id = ? ORDER BY name')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id || workspaceId),
      name: String(r.name),
      description: String(r.description),
      protocol: String(r.protocol),
      connectedAgent: String(r.connected_agent),
      permission: r.permission as ToolRecord['permission'],
      allowedArgs: String(r.allowed_args),
      risk: r.risk as ToolRecord['risk'],
      lastExec: String(r.last_exec),
      status: r.status as ToolRecord['status'],
      governed: Boolean(r.governed),
      adapterMode: (r.adapter_mode || 'SANDBOX') as AdapterMode,
      version: Number(r.version || 1),
      inputSchema: JSON.parse(String(r.input_schema_json)),
      permissionScope: String(r.permission_scope),
      associatedPolicies: JSON.parse(String(r.associated_policies_json)),
      calls24h: Number(r.calls_24h),
      allowed24h: Number(r.allowed_24h),
      pending24h: Number(r.pending_24h),
      blocked24h: Number(r.blocked_24h),
      allowUnvettedExternal: Boolean(r.allow_unvetted_external),
    }));
  }

  public getTool(idOrName: string, workspaceId = DEFAULT_WORKSPACE_ID): ToolRecord | null {
    const tools = this.listTools(workspaceId);
    return (
      tools.find(
        (t) =>
          t.id.toLowerCase() === idOrName.toLowerCase() ||
          t.name.toLowerCase() === idOrName.toLowerCase()
      ) ?? null
    );
  }

  public createTool(tool: ToolRecord): ToolRecord {
    this.store.db
      .prepare(`
        INSERT INTO tools (id, workspace_id, name, description, protocol, connected_agent, permission, allowed_args, risk, last_exec, status, governed, adapter_mode, version, input_schema_json, permission_scope, associated_policies_json, calls_24h, allowed_24h, pending_24h, blocked_24h, allow_unvetted_external)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        tool.id,
        tool.workspaceId,
        tool.name,
        tool.description,
        tool.protocol,
        tool.connectedAgent,
        tool.permission,
        tool.allowedArgs,
        tool.risk,
        tool.lastExec,
        tool.status,
        tool.governed ? 1 : 0,
        tool.adapterMode,
        tool.version,
        JSON.stringify(tool.inputSchema),
        tool.permissionScope,
        JSON.stringify(tool.associatedPolicies),
        tool.calls24h,
        tool.allowed24h,
        tool.pending24h,
        tool.blocked24h,
        tool.allowUnvettedExternal ? 1 : 0
      );
    return tool;
  }

  public updateTool(
    idOrName: string,
    patch: Partial<
      Pick<
        ToolRecord,
        | 'permission'
        | 'permissionScope'
        | 'status'
        | 'risk'
        | 'allowUnvettedExternal'
        | 'calls24h'
        | 'allowed24h'
        | 'pending24h'
        | 'blocked24h'
        | 'lastExec'
        | 'version'
      >
    >,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): ToolRecord | null {
    const existing = this.getTool(idOrName, workspaceId);
    if (!existing) return null;
    const next: ToolRecord = { ...existing, ...patch };
    this.store.db
      .prepare(
        'UPDATE tools SET permission = ?, permission_scope = ?, status = ?, risk = ?, allow_unvetted_external = ?, version = ?, calls_24h = ?, allowed_24h = ?, pending_24h = ?, blocked_24h = ?, last_exec = ? WHERE id = ? AND workspace_id = ?'
      )
      .run(
        next.permission,
        next.permissionScope,
        next.status,
        next.risk,
        next.allowUnvettedExternal ? 1 : 0,
        next.version,
        next.calls24h,
        next.allowed24h,
        next.pending24h,
        next.blocked24h,
        next.lastExec,
        next.id,
        workspaceId
      );
    return next;
  }

  // ==================== POLICIES ====================

  public listPolicies(workspaceId = DEFAULT_WORKSPACE_ID): PolicyRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM policies WHERE workspace_id = ? ORDER BY priority ASC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id || workspaceId),
      name: String(r.name),
      description: String(r.description),
      scope: String(r.scope),
      applicableAgents: JSON.parse(String(r.applicable_agents_json)),
      applicableTools: JSON.parse(String(r.applicable_tools_json)),
      enforcement: r.enforcement as PolicyRecord['enforcement'],
      severity: r.severity as RiskLevel,
      priority: Number(r.priority),
      enabled: Boolean(r.enabled),
      mandatory: Boolean(r.mandatory),
      status: r.status as PolicyRecord['status'],
      updatedAt: String(r.updated_at),
      advisoryNote: r.advisory_note ? String(r.advisory_note) : undefined,
      revisions: JSON.parse(String(r.revisions_json)),
    }));
  }

  public getPolicy(id: string, workspaceId = DEFAULT_WORKSPACE_ID): PolicyRecord | null {
    return this.listPolicies(workspaceId).find((p) => p.id === id) ?? null;
  }

  public createPolicy(policy: PolicyRecord): PolicyRecord {
    this.store.db
      .prepare(`
        INSERT INTO policies (id, workspace_id, name, description, scope, applicable_agents_json, applicable_tools_json, enforcement, severity, priority, enabled, mandatory, status, updated_at, advisory_note, revisions_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        policy.id,
        policy.workspaceId,
        policy.name,
        policy.description,
        policy.scope,
        JSON.stringify(policy.applicableAgents),
        JSON.stringify(policy.applicableTools),
        policy.enforcement,
        policy.severity,
        policy.priority,
        policy.enabled ? 1 : 0,
        policy.mandatory ? 1 : 0,
        policy.status,
        policy.updatedAt,
        policy.advisoryNote ?? null,
        JSON.stringify(policy.revisions)
      );
    return policy;
  }

  public updatePolicy(
    id: string,
    patch: Partial<Omit<PolicyRecord, 'id' | 'revisions' | 'workspaceId'>>,
    updatedBy: string,
    revisionSummary: string,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): PolicyRecord | null {
    const existing = this.getPolicy(id, workspaceId);
    if (!existing) return null;
    const enabled = patch.enabled !== undefined ? patch.enabled : existing.enabled;
    const status = patch.status ?? (enabled ? 'active' : 'paused');
    const nextVersion = (existing.revisions[0]?.version ?? 0) + 1;
    const newRevision = {
      version: nextVersion,
      updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      updatedBy,
      summary: revisionSummary,
    };
    const next: PolicyRecord = {
      ...existing,
      ...patch,
      enabled,
      status,
      updatedAt: enabled ? 'Just now' : 'Just now • Paused',
      revisions: [newRevision, ...existing.revisions],
    };
    this.store.db
      .prepare(`
        UPDATE policies
        SET name = ?, description = ?, scope = ?, applicable_agents_json = ?, applicable_tools_json = ?, enforcement = ?, severity = ?, priority = ?, enabled = ?, status = ?, updated_at = ?, revisions_json = ?
        WHERE id = ? AND workspace_id = ?
      `)
      .run(
        next.name,
        next.description,
        next.scope,
        JSON.stringify(next.applicableAgents),
        JSON.stringify(next.applicableTools),
        next.enforcement,
        next.severity,
        next.priority,
        next.enabled ? 1 : 0,
        next.status,
        next.updatedAt,
        JSON.stringify(next.revisions),
        next.id,
        workspaceId
      );
    return next;
  }

  // ==================== APPROVALS ====================

  public listApprovals(
    statusFilter?: string,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): ApprovalRecord[] {
    const query =
      statusFilter && statusFilter !== 'ALL'
        ? this.store.db
            .prepare(
              'SELECT * FROM approval_requests WHERE workspace_id = ? AND status = ? ORDER BY rowid DESC'
            )
            .all(workspaceId, statusFilter)
        : this.store.db
            .prepare('SELECT * FROM approval_requests WHERE workspace_id = ? ORDER BY rowid DESC')
            .all(workspaceId);

    return (query as Array<Record<string, unknown>>).map((r) =>
      toPublicApproval(rowToInternalApproval(r))
    );
  }

  public getApproval(id: string, workspaceId = DEFAULT_WORKSPACE_ID): ApprovalRecord | null {
    const internal = this.getInternalApproval(id, workspaceId);
    return internal ? toPublicApproval(internal) : null;
  }

  public getInternalApproval(
    id: string,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): InternalApprovalRecord | null {
    const row = this.store.db
      .prepare('SELECT * FROM approval_requests WHERE id = ? AND workspace_id = ? LIMIT 1')
      .get(id, workspaceId) as Record<string, unknown> | undefined;
    return row ? rowToInternalApproval(row) : null;
  }

  public insertApproval(apr: InternalApprovalRecord): void {
    this.store.db
      .prepare(`
        INSERT INTO approval_requests (
          id, workspace_id, event_id, request_id, request_hash, agent_id, agent_name, policy_id, policy_revision_hash,
          tool_name, tool_version, operation, encrypted_arguments_json, redacted_arguments_json,
          dangerous_param_highlight, reason, requested_permissions, risk_level, policy_explanation,
          status, created_at, expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        apr.id,
        apr.workspaceId,
        apr.eventId,
        apr.requestId ?? null,
        apr.requestHash,
        apr.agentId,
        apr.agentName,
        apr.policyId,
        apr.policyRevisionHash,
        apr.toolName,
        apr.toolVersion,
        apr.operation,
        apr.encryptedArgumentsJson,
        JSON.stringify(apr.redactedArguments),
        apr.dangerousParamHighlight,
        apr.reason,
        apr.requestedPermissions,
        apr.riskLevel,
        apr.policyExplanation,
        apr.status,
        apr.createdAt,
        apr.expiresAt
      );
  }

  /**
   * Atomic claim: only one concurrent caller can transition PENDING -> EXECUTING.
   */
  public claimPendingApprovalForExecution(
    id: string,
    workspaceId: string,
    reviewer: string,
    reviewedAt: string
  ): boolean {
    const res = this.store.db
      .prepare(
        `UPDATE approval_requests
         SET status = 'EXECUTING', reviewed_by = ?, reviewed_at = ?
         WHERE id = ? AND workspace_id = ? AND status = 'PENDING'`
      )
      .run(reviewer, reviewedAt, id, workspaceId);
    return Number(res.changes ?? 0) === 1;
  }

  public finalizeClaimedApproval(
    id: string,
    workspaceId: string,
    status: 'EXECUTED' | 'FAILED',
    reviewNote: string,
    executionOutput?: unknown
  ): void {
    this.store.db
      .prepare(
        `UPDATE approval_requests
         SET status = ?, review_note = ?, execution_output_json = ?
         WHERE id = ? AND workspace_id = ? AND status = 'EXECUTING'`
      )
      .run(
        status,
        reviewNote,
        executionOutput !== undefined ? JSON.stringify(executionOutput) : null,
        id,
        workspaceId
      );
  }

  public revertClaimedApprovalToPending(id: string, workspaceId: string): void {
    this.store.db
      .prepare(
        `UPDATE approval_requests
         SET status = 'PENDING', reviewed_by = NULL, reviewed_at = NULL
         WHERE id = ? AND workspace_id = ? AND status = 'EXECUTING'`
      )
      .run(id, workspaceId);
  }

  public cancelInvalidatedPendingApproval(
    id: string,
    workspaceId: string,
    reviewer: string,
    reviewedAt: string,
    reason: string
  ): void {
    this.store.db
      .prepare(
        `UPDATE approval_requests
         SET status = 'CANCELLED', reviewed_by = ?, reviewed_at = ?, review_note = ?
         WHERE id = ? AND workspace_id = ? AND status IN ('PENDING', 'EXECUTING')`
      )
      .run(reviewer, reviewedAt, reason, id, workspaceId);
  }

  public claimPendingApprovalForReject(
    id: string,
    workspaceId: string,
    reviewer: string,
    reviewedAt: string,
    reviewNote: string
  ): boolean {
    const res = this.store.db
      .prepare(
        `UPDATE approval_requests
         SET status = 'REJECTED', reviewed_by = ?, reviewed_at = ?, review_note = ?
         WHERE id = ? AND workspace_id = ? AND status = 'PENDING'`
      )
      .run(reviewer, reviewedAt, reviewNote, id, workspaceId);
    return Number(res.changes ?? 0) === 1;
  }

  public expirePendingApproval(
    id: string,
    workspaceId: string,
    reviewer: string,
    reviewedAt: string
  ): boolean {
    const res = this.store.db
      .prepare(
        `UPDATE approval_requests
         SET status = 'EXPIRED', reviewed_by = ?, reviewed_at = ?, review_note = 'Expired before decision.'
         WHERE id = ? AND workspace_id = ? AND status = 'PENDING'`
      )
      .run(reviewer, reviewedAt, id, workspaceId);
    return Number(res.changes ?? 0) === 1;
  }

  // ==================== THREATS & INCIDENTS & AUDIT ====================

  public listThreatEvents(workspaceId = DEFAULT_WORKSPACE_ID): ThreatEventRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM threat_events WHERE workspace_id = ? ORDER BY created_epoch DESC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      eventId: String(r.event_id),
      workspaceId: String(r.workspace_id || workspaceId),
      timestamp: String(r.timestamp),
      agent: String(r.agent),
      source: String(r.source),
      attemptedTool: String(r.attempted_tool),
      threatType: String(r.threat_type),
      riskLevel: r.risk_level as ThreatEventRecord['riskLevel'],
      decision: r.decision as ThreatEventRecord['decision'],
      summary: String(r.summary),
      instruction: String(r.instruction),
      payload: String(r.payload),
      policyViolations: String(r.policy_violations),
      explanation: String(r.explanation),
      hash: String(r.hash),
      isSimulated: Boolean(r.is_simulated),
    }));
  }

  public insertThreatEvent(event: ThreatEventRecord, epoch: number): void {
    this.store.db
      .prepare(`
        INSERT OR REPLACE INTO threat_events (event_id, workspace_id, timestamp, agent, source, attempted_tool, threat_type, risk_level, decision, summary, instruction, payload, policy_violations, explanation, hash, is_simulated, created_epoch)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        event.eventId,
        event.workspaceId,
        event.timestamp,
        event.agent,
        event.source,
        event.attemptedTool,
        event.threatType,
        event.riskLevel,
        event.decision,
        event.summary,
        event.instruction,
        event.payload,
        event.policyViolations,
        event.explanation,
        event.hash,
        event.isSimulated ? 1 : 0,
        epoch
      );
  }

  public listIncidents(workspaceId = DEFAULT_WORKSPACE_ID): IncidentRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM incidents WHERE workspace_id = ? ORDER BY rowid DESC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id || workspaceId),
      eventId: String(r.event_id),
      title: String(r.title),
      status: r.status as IncidentRecord['status'],
      riskLevel: r.risk_level as RiskLevel,
      decisionLabel: String(r.decision_label),
      timestamp: String(r.timestamp),
      sourceAgent: String(r.source_agent),
      blockedCallsLabel: String(r.blocked_calls_label),
      dataExposedLabel: String(r.data_exposed_label),
      summary: String(r.summary),
      requestedOperation: String(r.requested_operation),
      permissionScope: String(r.permission_scope),
      policyIds: JSON.parse(String(r.policy_ids_json)),
      detectionSignals: JSON.parse(String(r.detection_signals_json)),
      argumentsPayload: JSON.parse(String(r.arguments_payload_json)),
      decisionExplanation: String(r.decision_explanation),
      timeline: JSON.parse(String(r.timeline_json)),
    }));
  }

  public getIncident(id: string, workspaceId = DEFAULT_WORKSPACE_ID): IncidentRecord | null {
    return (
      this.listIncidents(workspaceId).find((i) => i.id === id || i.eventId === id) ?? null
    );
  }

  public upsertIncident(inc: IncidentRecord): void {
    this.store.db
      .prepare(`
        INSERT OR REPLACE INTO incidents (id, workspace_id, event_id, title, status, risk_level, decision_label, timestamp, source_agent, blocked_calls_label, data_exposed_label, summary, requested_operation, permission_scope, policy_ids_json, detection_signals_json, arguments_payload_json, decision_explanation, timeline_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        inc.id,
        inc.workspaceId,
        inc.eventId,
        inc.title,
        inc.status,
        inc.riskLevel,
        inc.decisionLabel,
        inc.timestamp,
        inc.sourceAgent,
        inc.blockedCallsLabel,
        inc.dataExposedLabel,
        inc.summary,
        inc.requestedOperation,
        inc.permissionScope,
        JSON.stringify(inc.policyIds),
        JSON.stringify(inc.detectionSignals),
        JSON.stringify(inc.argumentsPayload),
        inc.decisionExplanation,
        JSON.stringify(inc.timeline)
      );
  }

  public updateIncidentStatus(
    id: string,
    status: IncidentRecord['status'],
    workspaceId = DEFAULT_WORKSPACE_ID
  ): IncidentRecord | null {
    const existing = this.getIncident(id, workspaceId);
    if (!existing) return null;
    this.store.db
      .prepare('UPDATE incidents SET status = ? WHERE id = ? AND workspace_id = ?')
      .run(status, existing.id, workspaceId);
    return { ...existing, status };
  }

  public listAuditEvents(workspaceId = DEFAULT_WORKSPACE_ID): AuditEventRecord[] {
    const rows = this.store.db
      .prepare(
        'SELECT * FROM audit_events WHERE workspace_id = ? ORDER BY epoch DESC, rowid DESC'
      )
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      eventId: String(r.event_id),
      workspaceId: String(r.workspace_id || workspaceId),
      timestamp: String(r.timestamp),
      epoch: Number(r.epoch),
      workspace: String(r.workspace),
      eventType: r.event_type as AuditEventRecord['eventType'],
      agent: String(r.agent),
      tool: String(r.tool),
      operation: String(r.operation),
      policy: String(r.policy),
      decision: r.decision as AuditEventRecord['decision'],
      executionStatus: String(r.execution_status),
      origin: String(r.origin),
      redactedArgs: String(r.redacted_args),
      permissionChecks: String(r.permission_checks),
      dlpResults: String(r.dlp_results),
      detectionSignals: String(r.detection_signals),
      outcome: String(r.outcome),
      isDemo: Boolean(r.is_demo),
    }));
  }

  public appendAuditEvent(event: AuditEventRecord): void {
    this.store.db
      .prepare(`
        INSERT INTO audit_events (event_id, workspace_id, timestamp, epoch, workspace, event_type, agent, tool, operation, policy, decision, execution_status, origin, redacted_args, permission_checks, dlp_results, detection_signals, outcome, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        event.eventId,
        event.workspaceId,
        event.timestamp,
        event.epoch,
        event.workspace,
        event.eventType,
        event.agent,
        event.tool,
        event.operation,
        event.policy,
        event.decision,
        event.executionStatus,
        event.origin,
        event.redactedArgs,
        event.permissionChecks,
        event.dlpResults,
        event.detectionSignals,
        event.outcome,
        event.isDemo ? 1 : 0
      );
  }

  // ==================== MODE CHANGE AUDIT ====================

  public recordModeChange(entry: ModeChangeAuditRecord): void {
    this.store.db
      .prepare(
        `INSERT INTO mode_change_audit (id, workspace_id, previous_mode, new_mode, actor, actor_role, reason, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.workspaceId,
        entry.previousMode,
        entry.newMode,
        entry.actor,
        entry.actorRole,
        entry.reason,
        entry.timestamp
      );
  }

  public listModeChanges(workspaceId = DEFAULT_WORKSPACE_ID): ModeChangeAuditRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM mode_change_audit WHERE workspace_id = ? ORDER BY rowid DESC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      previousMode: r.previous_mode as 'strict' | 'audit',
      newMode: r.new_mode as 'strict' | 'audit',
      actor: String(r.actor),
      actorRole: r.actor_role as OperatorRole,
      reason: String(r.reason),
      timestamp: String(r.timestamp),
    }));
  }

  // ==================== INTEGRATIONS & SETTINGS ====================

  public listIntegrations(workspaceId = DEFAULT_WORKSPACE_ID): IntegrationRecord[] {
    const rows = this.store.db
      .prepare('SELECT * FROM integrations WHERE workspace_id = ? ORDER BY rowid ASC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id || workspaceId),
      name: String(r.name),
      category: r.category as IntegrationRecord['category'],
      protocol: String(r.protocol),
      governedToolsCount: Number(r.governed_tools_count),
      status: r.status as IntegrationRecord['status'],
      endpoint: String(r.endpoint),
      lastHandshake: String(r.last_handshake),
      icon: String(r.icon),
      colorClass: String(r.color_class),
    }));
  }

  public upsertIntegration(intg: IntegrationRecord): IntegrationRecord {
    this.store.db
      .prepare(`
        INSERT OR REPLACE INTO integrations (id, workspace_id, name, category, protocol, governed_tools_count, status, endpoint, last_handshake, icon, color_class)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        intg.id,
        intg.workspaceId,
        intg.name,
        intg.category,
        intg.protocol,
        intg.governedToolsCount,
        intg.status,
        intg.endpoint,
        intg.lastHandshake,
        intg.icon,
        intg.colorClass
      );
    return intg;
  }

  public getSettings(workspaceId = DEFAULT_WORKSPACE_ID): WorkspaceSettingsRecord {
    const row = this.store.db
      .prepare('SELECT settings_json FROM workspace_settings WHERE workspace_id = ?')
      .get(workspaceId) as { settings_json: string } | undefined;
    if (!row) return INITIAL_SETTINGS;
    return JSON.parse(row.settings_json);
  }

  public updateSettings(
    patch: Partial<WorkspaceSettingsRecord>,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): WorkspaceSettingsRecord {
    const current = this.getSettings(workspaceId);
    const next: WorkspaceSettingsRecord = {
      ...current,
      ...patch,
      projectId: workspaceId,
      notifications: { ...current.notifications, ...(patch.notifications ?? {}) },
      preferences: { ...current.preferences, ...(patch.preferences ?? {}) },
    };
    this.store.db
      .prepare('UPDATE workspace_settings SET settings_json = ?, updated_at = ? WHERE workspace_id = ?')
      .run(JSON.stringify(next), new Date().toISOString(), workspaceId);
    return next;
  }

  // ==================== COMPOSITE IDEMPOTENCY ====================

  public reserveIdempotency(params: {
    principalId: string;
    workspaceId: string;
    agentId: string;
    toolName: string;
    requestId: string;
    payloadHash: string;
    staleMs?: number;
  }): IdempotencyReserveResult {
    const compositeKey = [
      params.principalId,
      params.workspaceId,
      params.agentId,
      params.toolName,
      params.requestId,
    ].join('|');

    const staleMs = params.staleMs ?? 30_000;
    const nowIso = new Date().toISOString();

    this.store.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.store.db
        .prepare('SELECT payload_hash, status, response_json, updated_at FROM idempotency_cache WHERE composite_key = ?')
        .get(compositeKey) as
        | { payload_hash: string; status: string; response_json: string | null; updated_at: string }
        | undefined;

      if (!existing) {
        this.store.db
          .prepare(
            `INSERT INTO idempotency_cache (composite_key, principal_id, workspace_id, agent_id, tool_name, request_id, payload_hash, status, response_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'PROCESSING', NULL, ?, ?)`
          )
          .run(
            compositeKey,
            params.principalId,
            params.workspaceId,
            params.agentId,
            params.toolName,
            params.requestId,
            params.payloadHash,
            nowIso,
            nowIso
          );
        this.store.db.exec('COMMIT;');
        return { state: 'RESERVED', compositeKey };
      }

      if (existing.payload_hash !== params.payloadHash) {
        this.store.db.exec('COMMIT;');
        return { state: 'CONFLICT', compositeKey };
      }

      if (existing.status === 'COMPLETED' && existing.response_json) {
        this.store.db.exec('COMMIT;');
        return { state: 'COMPLETED', compositeKey, responseJson: existing.response_json };
      }

      const ageMs = Date.now() - Date.parse(existing.updated_at);
      if (existing.status === 'FAILED' || ageMs > staleMs) {
        this.store.db
          .prepare("UPDATE idempotency_cache SET status = 'PROCESSING', response_json = NULL, updated_at = ? WHERE composite_key = ?")
          .run(nowIso, compositeKey);
        this.store.db.exec('COMMIT;');
        return { state: 'RESERVED', compositeKey };
      }

      this.store.db.exec('COMMIT;');
      return { state: 'IN_PROGRESS', compositeKey };
    } catch (err) {
      try {
        this.store.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }

  public completeIdempotency(compositeKey: string, responseJson: string): void {
    this.store.db
      .prepare("UPDATE idempotency_cache SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE composite_key = ?")
      .run(responseJson, new Date().toISOString(), compositeKey);
  }

  public failIdempotency(compositeKey: string): void {
    this.store.db
      .prepare("UPDATE idempotency_cache SET status = 'FAILED', updated_at = ? WHERE composite_key = ?")
      .run(new Date().toISOString(), compositeKey);
  }

  // ==================== MULTI-WORKSPACE MEMBERSHIPS ====================
  // V1.2: Workspace-scoped membership model. Users belong to many workspaces,
  // each with a workspace-scoped role and status.

  public getMembership(
    user_id: string,
    workspaceId: string
  ): Record<string, unknown> | null {
    const row = this.store.db
      .prepare("SELECT * FROM workspace_memberships WHERE user_id = ? AND workspace_id = ? LIMIT 1")
      .get(user_id, workspaceId) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  public getActiveMembership(
    user_id: string,
    workspaceId: string
  ): Record<string, unknown> | null {
    const row = this.store.db
      .prepare("SELECT * FROM workspace_memberships WHERE user_id = ? AND workspace_id = ? AND status = 'ACTIVE' LIMIT 1")
      .get(user_id, workspaceId) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  public isUserMember(
    user_id: string,
    workspaceId: string,
    status: string = 'ACTIVE'
  ): boolean {
    const row = this.store.db
      .prepare("SELECT COUNT(*) as cnt FROM workspace_memberships WHERE user_id = ? AND workspace_id = ? AND status = ?")
      .get(user_id, workspaceId, status) as { cnt: number };
    return Number(row.cnt) > 0;
  }

  public listMembershipsForUser(
    user_id: string
  ): Array<Record<string, unknown>> {
    const rows = this.store.db
      .prepare("SELECT * FROM workspace_memberships WHERE user_id = ? ORDER BY updated_at DESC")
      .all(user_id) as Array<Record<string, unknown>>;
    return rows;
  }

  public listWorkspaceMembers(
    workspaceId: string
  ): Array<Record<string, unknown>> {
    const rows = this.store.db
      .prepare(
        "SELECT m.*, u.username, u.display_name, u.email, u.active, u.created_at as user_created_at " +
        "FROM workspace_memberships m " +
        "JOIN users u ON u.id = m.user_id " +
        "WHERE m.workspace_id = ? ORDER BY m.role, u.username"
      )
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows;
  }

  public listWorkspacesForUser(
    user_id: string
  ): Array<Record<string, unknown>> {
    const rows = this.store.db
      .prepare(
        "SELECT DISTINCT w.* FROM workspace_memberships m " +
        "JOIN workspaces w ON w.id = m.workspace_id " +
        "WHERE m.user_id = ? ORDER BY w.created_at DESC"
      )
      .all(user_id) as Array<Record<string, unknown>>;
    return rows;
  }

  public getUserRoleInWorkspace(
    user_id: string,
    workspaceId: string
  ): { role: string; status: string } | null {
    const row = this.store.db
      .prepare(
        "SELECT role, status FROM workspace_memberships " +
        "WHERE user_id = ? AND workspace_id = ? AND status = 'ACTIVE' LIMIT 1"
      )
      .get(user_id, workspaceId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return { role: String(row.role), status: String(row.status) };
  }

  public createMembership(membership: {
    id: string;
    user_id: string;
    workspace_id: string;
    role: string;
    status: string;
    created_at: string;
    updated_at: string;
    joined_at?: string;
    invited_by?: string;
  }): void {
    this.store.db
      .prepare(
        "INSERT INTO workspace_memberships (id, user_id, workspace_id, role, status, created_at, updated_at, joined_at, invited_by) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(
        membership.id,
        membership.user_id,
        membership.workspace_id,
        membership.role,
        membership.status,
        membership.created_at,
        membership.updated_at,
        membership.joined_at ?? membership.created_at,
        membership.invited_by ?? null
      );
  }

  public updateMembershipStatus(
    id: string,
    status: string,
    updated_by: string,
    updated_at: string
  ): number {
    const res = this.store.db
      .prepare(
        "UPDATE workspace_memberships SET status = ?, updated_at = ? " +
        "WHERE id = ? AND status NOT IN ('REVOKED', 'SUSPENDED')"
      )
      .run(status, updated_at, id);
    return Number(res.changes ?? 0);
  }

  public revokeMembership(
    id: string,
    revoked_by: string,
    revoked_at: string
  ): number {
    const res = this.store.db
      .prepare(
        "UPDATE workspace_memberships SET status = 'REVOKED', updated_at = ? " +
        "WHERE id = ? AND status IN ('ACTIVE', 'INVITED', 'SUSPENDED')"
      )
      .run(revoked_at, id);
    return Number(res.changes ?? 0);
  }

  public getMembershipById(id: string): Record<string, unknown> | null {
    const row = this.store.db
      .prepare("SELECT * FROM workspace_memberships WHERE id = ? LIMIT 1")
      .get(id) as Record<string, unknown> | undefined;
    return row ?? null;
  }
}