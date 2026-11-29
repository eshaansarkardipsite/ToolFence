import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import { ToolFenceRepository } from '../db/repository';
import { TRAINING_SCENARIOS } from '../db/seed';
import {
  AuthenticatedOperator,
  AuthService,
  SESSION_COOKIE_NAME,
  SlidingWindowRateLimiter,
} from '../security/auth';
import { timingSafeEqualStr } from '../security/crypto';
import { redactUntrustedText } from '../security/dlp';
import {
  IdempotencyConflictError,
  SecurityGatewayService,
  WorkspaceAccessError,
} from '../security/gateway';
import {
  checkOperatorPermission,
  isValidOperatorRole,
  OperatorAction,
} from '../security/rbac';
import { getToolAdapterMode } from '../tools/executor';
import {
  GatewayRequest,
  IntegrationRecord,
  OperatorRole,
  PolicyRecord,
  ToolRecord,
} from '../types';

declare global {
  namespace Express {
    interface Request {
      operatorAuth?: AuthenticatedOperator;
      operatorAuthMethod?: 'cookie' | 'bearer';
    }
  }
}

function isSecureRequest(req: Request): boolean {
  return Boolean(req.secure);
}

function buildSessionCookieHeader(req: Request, value: string, maxAgeSeconds: number): string {
  const encoded = encodeURIComponent(value);
  const base = `${SESSION_COOKIE_NAME}=${encoded}; HttpOnly; Path=/; Max-Age=${maxAgeSeconds}`;
  if (isSecureRequest(req)) {
    return `${base}; SameSite=None; Secure; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function buildClearCookieHeader(req: Request): string {
  const base = `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; Max-Age=0`;
  if (isSecureRequest(req)) {
    return `${base}; SameSite=None; Secure; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function csvCell(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export function createApiRouter(
  repo: ToolFenceRepository,
  gateway: SecurityGatewayService,
  auth: AuthService
): express.Router {
  const router = express.Router();

  const loginLimiter = new SlidingWindowRateLimiter(60_000, 15);
  const gatewayLimiter = new SlidingWindowRateLimiter(60_000, 240);

  const requireOperator = (action?: OperatorAction) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      const result = auth.authenticateOperator({
        cookieHeader: req.header('cookie'),
        authHeader: req.header('authorization'),
      });

      if (!result.ok || !result.operator || !result.authMethod) {
        res.status(401).json({ error: result.error || 'Authentication required.' });
        return;
      }

      // Enforce CSRF token validation on all cookie-authenticated state-changing requests
      const method = req.method.toUpperCase();
      if (
        result.authMethod === 'cookie' &&
        (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')
      ) {
        const csrfHeader = req.header('x-csrf-token') || '';
        if (!csrfHeader || !timingSafeEqualStr(csrfHeader, result.operator.session.csrfToken)) {
          res.status(403).json({ error: 'Invalid or missing CSRF token.' });
          return;
        }
      }

      // Enforce workspace isolation if query/body specifies a workspaceId
      const queryWs = typeof req.query.workspaceId === 'string' ? req.query.workspaceId.trim() : '';
      const bodyWs =
        req.body && typeof req.body === 'object' && typeof req.body.workspaceId === 'string'
          ? req.body.workspaceId.trim()
          : '';
      if (
        (queryWs && queryWs !== result.operator.user.workspaceId) ||
        (bodyWs && bodyWs !== result.operator.user.workspaceId)
      ) {
        res.status(403).json({ error: 'Cross-workspace access denied.' });
        return;
      }

      if (action) {
        const perm = checkOperatorPermission(result.operator.user.role, action);
        if (!perm.allowed) {
          res.status(403).json({ error: perm.reason });
          return;
        }
      }

      req.operatorAuth = result.operator;
      req.operatorAuthMethod = result.authMethod;
      next();
    };
  };

  // ==================== PUBLIC HEALTH & METADATA ====================

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ToolFence Security Gateway',
      environment: 'DEMO MODE',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/docs', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'ToolFence Runtime Security Gateway API',
        version: '2.5.0',
        description:
          'Authenticated Zero-Trust AI Agent tool-call interception, RBAC, DLP, prompt-injection inspection, and Royal Approval workflow.',
      },
      paths: {
        '/api/auth/status': { get: { summary: 'Check workspace initialization & session state' } },
        '/api/auth/bootstrap-commander': { post: { summary: 'First-run Commander account creation' } },
        '/api/auth/login': { post: { summary: 'Authenticate operator and issue HttpOnly session' } },
        '/api/auth/logout': { post: { summary: 'Revoke session and close active SSE streams' } },
        '/api/gateway/intercept': {
          post: { summary: 'Intercept & evaluate an authenticated AI agent tool call (x-agent-key)' },
        },
        '/api/simulator/run': {
          post: { summary: 'Execute a Training Grounds drill against the live security gateway' },
        },
        '/api/approvals/{id}/approve': {
          post: { summary: 'Approve and execute a pending high-risk tool call' },
        },
        '/api/approvals/{id}/reject': {
          post: { summary: 'Reject a pending high-risk tool call' },
        },
      },
    });
  });

  // ==================== AUTHENTICATION & OPERATORS ====================

  router.get('/auth/status', (req, res) => {
    const initialized = !auth.needsBootstrap();
    const check = auth.authenticateOperator({
      cookieHeader: req.header('cookie'),
      authHeader: req.header('authorization'),
    });

    if (check.ok && check.operator) {
      res.json({
        initialized,
        authenticated: true,
        operator: check.operator.user,
        csrfToken: check.operator.session.csrfToken,
      });
      return;
    }

    res.json({
      initialized,
      authenticated: false,
      operator: null,
      csrfToken: null,
    });
  });

  router.post('/auth/bootstrap-commander', (req, res) => {
    const rlKey = `bootstrap:${req.ip || 'unknown'}`;
    const rl = loginLimiter.consume(rlKey);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      res.status(429).json({ error: 'Too many authentication attempts. Please retry shortly.' });
      return;
    }

    const { username, displayName, email, password } = req.body ?? {};
    const created = auth.bootstrapCommander({
      username: String(username || ''),
      displayName: String(displayName || ''),
      email: String(email || ''),
      password: String(password || ''),
    });

    if (!created.ok || !created.operator) {
      res.status(created.status).json({ error: created.error || 'Bootstrap failed.' });
      return;
    }

    const loginRes = auth.login(created.operator.username, String(password || ''));
    if (!loginRes.ok || !loginRes.session || !loginRes.signedCookieValue) {
      res.status(500).json({ error: 'Account created but session initialization failed.' });
      return;
    }

    const settings = repo.getSettings(created.operator.workspaceId);
    const maxAgeSec = Math.max(300, Number(settings.sessionTimeoutMinutes || 30) * 60);
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, loginRes.signedCookieValue, maxAgeSec));
    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: created.operator.workspaceId,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: settings.workspaceName,
      eventType: 'Operator Auth',
      agent: created.operator.displayName,
      tool: 'auth_bootstrap',
      operation: `bootstrap_commander(${created.operator.username})`,
      policy: 'TF-RBAC-002',
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: 'First-Run Citadel Claim',
      redactedArgs: JSON.stringify({ username: created.operator.username, role: 'Commander' }),
      permissionChecks: 'First-run bootstrap completed (no prior users in store)',
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Initial Commander "${created.operator.username}" provisioned and authenticated.`,
      isDemo: false,
    });

    res.status(201).json({
      operator: loginRes.operator,
      csrfToken: loginRes.session.csrfToken,
    });
  });

  router.post('/auth/login', (req, res) => {
    const loginId = String(req.body?.username ?? req.body?.email ?? '').trim().toLowerCase();
    const rlKey = `login:${req.ip || 'unknown'}:${loginId || 'anon'}`;
    const rl = loginLimiter.consume(rlKey);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      res.status(429).json({ error: 'Too many failed login attempts. Please wait and retry.' });
      return;
    }

    const password = String(req.body?.password ?? '');
    const loginRes = auth.login(loginId, password);
    if (!loginRes.ok || !loginRes.operator || !loginRes.session || !loginRes.signedCookieValue) {
      res.status(loginRes.status).json({ error: loginRes.error || 'Authentication failed.' });
      return;
    }

    const settings = repo.getSettings(loginRes.operator.workspaceId);
    const maxAgeSec = Math.max(300, Number(settings.sessionTimeoutMinutes || 30) * 60);
    res.setHeader('Set-Cookie', buildSessionCookieHeader(req, loginRes.signedCookieValue, maxAgeSec));

    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: loginRes.operator.workspaceId,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: settings.workspaceName,
      eventType: 'Operator Auth',
      agent: loginRes.operator.displayName,
      tool: 'auth_login',
      operation: `login(${loginRes.operator.username})`,
      policy: 'TF-RBAC-002',
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: 'Operator Sign-In',
      redactedArgs: JSON.stringify({ username: loginRes.operator.username, role: loginRes.operator.role }),
      permissionChecks: `Authenticated via Scrypt password hash`,
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Operator ${loginRes.operator.username} signed in.`,
      isDemo: false,
    });

    res.json({
      operator: loginRes.operator,
      csrfToken: loginRes.session.csrfToken,
    });
  });

  router.post('/auth/logout', requireOperator(), (req, res) => {
    const op = req.operatorAuth!;
    auth.logout(op.session.id);
    gateway.closeSessionStreams(op.session.id);
    res.setHeader('Set-Cookie', buildClearCookieHeader(req));
    res.json({ ok: true, message: 'Signed out cleanly.' });
  });

  router.get('/auth/me', requireOperator(), (req, res) => {
    const op = req.operatorAuth!;
    res.json({
      operator: op.user,
      csrfToken: op.session.csrfToken,
    });
  });

  router.get('/operators', requireOperator('manage:operators'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ items: repo.listOperators(ws) });
  });

  router.post('/operators', requireOperator('manage:operators'), (req, res) => {
    const op = req.operatorAuth!;
    const { username, displayName, email, password, role } = req.body ?? {};
    const result = auth.createOperatorAccount({
      username: String(username || ''),
      displayName: String(displayName || ''),
      email: String(email || ''),
      password: String(password || ''),
      role: String(role || '') as OperatorRole,
      workspaceId: op.user.workspaceId,
    });

    if (!result.ok || !result.operator) {
      res.status(result.status).json({ error: result.error || 'Unable to create operator.' });
      return;
    }

    const settings = repo.getSettings(op.user.workspaceId);
    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: op.user.workspaceId,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: settings.workspaceName,
      eventType: 'Operator Auth',
      agent: op.user.displayName,
      tool: 'operator_management',
      operation: `create_operator(${result.operator.username}, role=${result.operator.role})`,
      policy: 'TF-RBAC-002',
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: `${op.user.displayName} (${op.user.role})`,
      redactedArgs: JSON.stringify({ username: result.operator.username, role: result.operator.role }),
      permissionChecks: `Authorized by ${op.user.role}`,
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Created operator ${result.operator.username} with role ${result.operator.role}.`,
      isDemo: false,
    });

    res.status(201).json({ item: result.operator });
  });

  // ==================== REAL-TIME SSE STREAM ====================

  router.get('/stream', requireOperator('view:dashboard'), (req, res) => {
    const op = req.operatorAuth!;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        timestamp: new Date().toISOString(),
        workspaceId: op.user.workspaceId,
      })}\n\n`
    );

    let closed = false;
    const closeStream = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      unsubscribe();
      try {
        res.end();
      } catch {
        // Ignore end error
      }
    };

    const unsubscribe = gateway.subscribe({
      workspaceId: op.user.workspaceId,
      sessionId: op.session.id,
      listener: (evt) => {
        if (closed) return;
        res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt.payload)}\n\n`);
      },
      onCloseSession: closeStream,
    });

    const heartbeat = setInterval(() => {
      const currentSess = repo.getSessionByTokenHash(op.session.tokenHash);
      if (!currentSess || currentSess.revokedAt || Date.now() > Date.parse(currentSess.expiresAt)) {
        closeStream();
        return;
      }
      if (!closed) {
        res.write(': ping\n\n');
      }
    }, 20_000);

    req.on('close', closeStream);
  });

  // ==================== DASHBOARD & ACTIVITY ====================

  router.get('/dashboard/summary', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const metrics = repo.getMetrics(ws);
    const policies = repo.listPolicies(ws);
    const agents = repo.listAgents(ws);
    const tools = repo.listTools(ws);
    const pendingApprovals = repo.listApprovals('PENDING', ws);

    res.json({
      metrics,
      defensiveStructures: {
        activePolicies: policies.filter((p) => p.enabled).length,
        totalPolicies: policies.length,
        protectedAgents: agents.length,
        governedTools: tools.filter((t) => t.governed).length,
        totalTools: tools.length,
        pendingApprovalsCount: pendingApprovals.length,
      },
    });
  });

  router.get('/activity', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const threats = repo.listThreatEvents(ws).slice(0, 10);
    res.json({ items: threats });
  });

  // ==================== THREATS & INCIDENTS ====================

  router.get('/threats', requireOperator('view:threats'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const q = String(req.query.search || '').toLowerCase().trim();
    const decision = String(req.query.decision || 'ALL');
    const classification = String(req.query.classification || 'ALL');

    let items = repo.listThreatEvents(ws);
    if (decision !== 'ALL') {
      items = items.filter((t) => t.decision.toLowerCase() === decision.toLowerCase());
    }
    if (classification !== 'ALL') {
      items = items.filter((t) => t.threatType.toLowerCase().includes(classification.toLowerCase()));
    }
    if (q) {
      items = items.filter(
        (t) =>
          t.eventId.toLowerCase().includes(q) ||
          t.agent.toLowerCase().includes(q) ||
          t.attemptedTool.toLowerCase().includes(q) ||
          t.threatType.toLowerCase().includes(q) ||
          t.summary.toLowerCase().includes(q)
      );
    }
    res.json({ items });
  });

  router.get('/threats/:eventId', requireOperator('view:threats'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const item = repo.listThreatEvents(ws).find((t) => t.eventId === req.params.eventId);
    if (!item) {
      res.status(404).json({ error: 'Threat event not found.' });
      return;
    }
    res.json({ item });
  });

  router.get('/incidents', requireOperator('view:threats'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ items: repo.listIncidents(ws) });
  });

  router.get('/incidents/:id', requireOperator('view:threats'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const item = repo.getIncident(req.params.id, ws);
    if (!item) {
      res.status(404).json({ error: 'Incident record not found.' });
      return;
    }
    res.json({ item });
  });

  router.patch('/incidents/:id', requireOperator('manage:incidents'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const status = String(req.body?.status || '').toUpperCase();
    const allowed = new Set(['OPEN', 'INVESTIGATING', 'INVESTIGATED', 'CONTAINED']);
    if (!allowed.has(status)) {
      res.status(400).json({ error: 'Invalid incident status.' });
      return;
    }

    const updated = repo.updateIncidentStatus(
      req.params.id,
      status as 'OPEN' | 'INVESTIGATING' | 'INVESTIGATED' | 'CONTAINED',
      ws
    );
    if (!updated) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }

    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: ws,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: repo.getSettings(ws).workspaceName,
      eventType: 'Incident Update',
      agent: updated.sourceAgent,
      tool: 'incident_console',
      operation: `set_status(${updated.id} -> ${status})`,
      policy: updated.policyIds[0] ?? 'TF-GATE-001',
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: `${op.user.displayName} (${op.user.role})`,
      redactedArgs: JSON.stringify({ incidentId: updated.id, status }),
      permissionChecks: `Authorized by ${op.user.role}`,
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Incident ${updated.id} marked as ${status}.`,
      isDemo: true,
    });

    res.json({ item: updated });
  });

  // ==================== GUARD POLICIES ====================

  router.get('/policies', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ items: repo.listPolicies(ws) });
  });

  router.post('/policies', requireOperator('manage:policies'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const {
      id,
      name,
      description,
      scope,
      enforcement,
      severity,
      priority,
      applicableAgents,
      applicableTools,
    } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 3) {
      res.status(400).json({ error: 'Policy name must be at least 3 characters.' });
      return;
    }
    const validEnforcement = new Set(['ALLOW', 'DENY', 'REQUIRE_APPROVAL']);
    const validSeverity = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
    if (!validEnforcement.has(String(enforcement)) || !validSeverity.has(String(severity))) {
      res.status(400).json({ error: 'Invalid enforcement action or severity.' });
      return;
    }

    const policyId =
      typeof id === 'string' && id.trim()
        ? id.trim().toUpperCase()
        : `TF-CUSTOM-${crypto.randomInt(100, 999)}`;
    if (repo.getPolicy(policyId, ws)) {
      res.status(409).json({ error: `Policy ${policyId} already exists.` });
      return;
    }

    const created: PolicyRecord = {
      id: policyId,
      workspaceId: ws,
      name: redactUntrustedText(name.trim()),
      description: redactUntrustedText(String(description || 'Custom ToolFence defensive guard rule.')),
      scope: String(scope || 'All Agents & Tools'),
      applicableAgents:
        Array.isArray(applicableAgents) && applicableAgents.length ? applicableAgents : ['*'],
      applicableTools:
        Array.isArray(applicableTools) && applicableTools.length ? applicableTools : ['*'],
      enforcement,
      severity,
      priority: Number(priority) || 10,
      enabled: true,
      mandatory: false,
      status: 'active',
      updatedAt: 'Just now',
      revisions: [
        {
          version: 1,
          updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
          updatedBy: `${op.user.displayName} (${op.user.role})`,
          summary: 'Created custom guard policy.',
        },
      ],
    };

    repo.createPolicy(created);
    res.status(201).json({ item: created });
  });

  router.patch('/policies/:id', requireOperator('manage:policies'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const existing = repo.getPolicy(req.params.id, ws);
    if (!existing) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }

    const {
      name,
      description,
      scope,
      enforcement,
      severity,
      priority,
      enabled,
      status,
      applicableAgents,
      applicableTools,
    } = req.body ?? {};

    if (
      enforcement !== undefined &&
      !['ALLOW', 'DENY', 'REQUIRE_APPROVAL'].includes(String(enforcement))
    ) {
      res.status(400).json({ error: 'Invalid enforcement action.' });
      return;
    }
    if (
      severity !== undefined &&
      !['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(String(severity))
    ) {
      res.status(400).json({ error: 'Invalid severity level.' });
      return;
    }

    // Protect mandatory baseline defensive structures (TF-GATE-001, TF-RBAC-002, TF-DLP-003)
    if (existing.mandatory) {
      if (enabled === false || status === 'paused' || status === 'draft') {
        res.status(403).json({
          error: `Mandatory defensive control ${existing.id} (${existing.name}) cannot be disabled or paused.`,
        });
        return;
      }
      if (enforcement !== undefined && enforcement === 'ALLOW') {
        res.status(403).json({
          error: `Mandatory defensive control ${existing.id} cannot be downgraded to unconditional ALLOW.`,
        });
        return;
      }
      if (
        Array.isArray(applicableAgents) &&
        !applicableAgents.includes('*') &&
        !applicableAgents.includes('ALL')
      ) {
        res.status(403).json({
          error: `Mandatory defensive control ${existing.id} must remain scoped to all agents (*).`,
        });
        return;
      }
      if (
        Array.isArray(applicableTools) &&
        !applicableTools.includes('*') &&
        !applicableTools.includes('ALL')
      ) {
        res.status(403).json({
          error: `Mandatory defensive control ${existing.id} must remain scoped to all tools (*).`,
        });
        return;
      }
    }

    const updated = repo.updatePolicy(
      req.params.id,
      {
        ...(name !== undefined ? { name: redactUntrustedText(String(name)) } : {}),
        ...(description !== undefined
          ? { description: redactUntrustedText(String(description)) }
          : {}),
        ...(scope !== undefined ? { scope: String(scope) } : {}),
        ...(enforcement !== undefined ? { enforcement } : {}),
        ...(severity !== undefined ? { severity } : {}),
        ...(priority !== undefined ? { priority: Number(priority) } : {}),
        ...(enabled !== undefined ? { enabled: Boolean(enabled) } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(Array.isArray(applicableAgents) ? { applicableAgents } : {}),
        ...(Array.isArray(applicableTools) ? { applicableTools } : {}),
      },
      `${op.user.displayName} (${op.user.role})`,
      enabled !== undefined
        ? `${enabled ? 'Enabled' : 'Paused'} policy enforcement`
        : 'Updated policy configuration',
      ws
    );

    if (!updated) {
      res.status(404).json({ error: 'Policy not found.' });
      return;
    }

    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: ws,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: repo.getSettings(ws).workspaceName,
      eventType: 'Gate Policy',
      agent: op.user.displayName,
      tool: 'policy_engine',
      operation: `update_policy(${updated.id}, enabled=${updated.enabled})`,
      policy: updated.id,
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: `Guard Policies (${op.user.role})`,
      redactedArgs: JSON.stringify({
        id: updated.id,
        enabled: updated.enabled,
        enforcement: updated.enforcement,
      }),
      permissionChecks: `Authorized by ${op.user.role}`,
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Policy ${updated.id} updated (${updated.status}).`,
      isDemo: true,
    });

    res.json({ item: updated });
  });

  // ==================== ROYAL ARMORY (TOOLS) ====================

  router.get('/tools', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ items: repo.listTools(ws) });
  });

  router.post('/tools', requireOperator('manage:tools'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const {
      name,
      description,
      protocol,
      connectedAgent,
      permission,
      risk,
      permissionScope,
      allowedArgs,
    } = req.body ?? {};
    if (typeof name !== 'string' || !/^[a-z0-9_]+$/.test(name.trim())) {
      res
        .status(400)
        .json({ error: 'Tool name must be lowercase snake_case (e.g., export_report).' });
      return;
    }
    const cleanName = name.trim();
    if (repo.getTool(cleanName, ws)) {
      res.status(409).json({ error: `Tool "${cleanName}" is already registered.` });
      return;
    }

    const tool: ToolRecord = {
      id: `tool_${cleanName}`,
      workspaceId: ws,
      name: cleanName,
      description: String(description || 'Registered governed tool adapter.'),
      protocol: String(protocol || 'MCP / JSON-RPC'),
      connectedAgent: String(connectedAgent || 'Operations Agent'),
      permission: (permission || 'Restricted') as ToolRecord['permission'],
      allowedArgs: String(allowedArgs || 'payload'),
      risk: (risk || 'Medium') as ToolRecord['risk'],
      lastExec: 'Never',
      status: 'Available',
      governed: true,
      adapterMode: getToolAdapterMode(cleanName),
      version: 1,
      inputSchema: { payload: 'object (validated)' },
      permissionScope: String(permissionScope || 'custom:governed_tool'),
      associatedPolicies: ['TF-GATE-001', 'TF-RBAC-002'],
      calls24h: 0,
      allowed24h: 0,
      pending24h: 0,
      blocked24h: 0,
      allowUnvettedExternal: false,
    };

    repo.createTool(tool);
    res.status(201).json({ item: tool });
  });

  router.patch('/tools/:id', requireOperator('manage:tools'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const existing = repo.getTool(req.params.id, ws);
    if (!existing) {
      res.status(404).json({ error: 'Tool not found.' });
      return;
    }

    const { permission, status, risk, allowUnvettedExternal } = req.body ?? {};
    const versionBump =
      permission !== undefined || status !== undefined || allowUnvettedExternal !== undefined
        ? existing.version + 1
        : existing.version;

    const updated = repo.updateTool(
      req.params.id,
      {
        ...(permission !== undefined ? { permission } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(risk !== undefined ? { risk } : {}),
        ...(allowUnvettedExternal !== undefined
          ? { allowUnvettedExternal: Boolean(allowUnvettedExternal) }
          : {}),
        version: versionBump,
      },
      ws
    );

    if (!updated) {
      res.status(404).json({ error: 'Tool not found.' });
      return;
    }
    res.json({ item: updated });
  });

  // ==================== ALLIED AGENTS, CREDENTIALS & INTEGRATIONS ====================

  router.get('/agents', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ items: repo.listAgents(ws) });
  });

  router.patch('/agents/:id', requireOperator('manage:agents'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const { status, assignedTools } = req.body ?? {};

    if (
      status !== undefined &&
      !['Active', 'Guarded', 'Suspended'].includes(String(status))
    ) {
      res.status(400).json({ error: 'Invalid agent status.' });
      return;
    }

    const updated = repo.updateAgent(
      req.params.id,
      {
        ...(status !== undefined ? { status } : {}),
        ...(Array.isArray(assignedTools) ? { assignedTools } : {}),
      },
      ws
    );
    if (!updated) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    res.json({ item: updated });
  });

  router.get('/agents/:id/credentials', requireOperator('manage:agents'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const agent = repo.getAgent(req.params.id, ws);
    if (!agent) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    res.json({ items: repo.listAgentCredentials(ws, agent.id) });
  });

  router.post('/agents/:id/credentials/rotate', requireOperator('manage:agents'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const agent = repo.getAgent(req.params.id, ws);
    if (!agent) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }

    const revokePrevious = req.body?.revokePrevious !== false;
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;

    const issued = auth.issueAgentCredential({
      agentId: agent.id,
      workspaceId: ws,
      label,
      revokePrevious,
    });
    if (!issued.ok || !issued.credential || !issued.rawSecret) {
      res.status(issued.status).json({ error: issued.error || 'Credential issuance failed.' });
      return;
    }

    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: ws,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: repo.getSettings(ws).workspaceName,
      eventType: 'Credential Lifecycle',
      agent: agent.name,
      tool: 'agent_credentials',
      operation: `rotate_key(${agent.id}, prefix=${issued.credential.keyPrefix})`,
      policy: 'TF-RBAC-002',
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: `${op.user.displayName} (${op.user.role})`,
      redactedArgs: JSON.stringify({
        credentialId: issued.credential.id,
        keyPrefix: issued.credential.keyPrefix,
        revokePrevious,
      }),
      permissionChecks: `Authorized by ${op.user.role}`,
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Issued new credential ${issued.credential.keyPrefix}... for ${agent.name}.`,
      isDemo: false,
    });

    res.status(201).json({
      credential: issued.credential,
      rawSecret: issued.rawSecret,
    });
  });

  router.post('/agents/:id/credentials/revoke', requireOperator('manage:agents'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const agent = repo.getAgent(req.params.id, ws);
    if (!agent) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }

    const credentialId =
      typeof req.body?.credentialId === 'string' ? req.body.credentialId : undefined;
    const revokedCount = repo.revokeAgentCredentials(ws, agent.id, credentialId);

    repo.appendAuditEvent({
      eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
      workspaceId: ws,
      timestamp: `Today, ${new Date().toISOString().slice(11, 19)} UTC`,
      epoch: Math.floor(Date.now() / 1000),
      workspace: repo.getSettings(ws).workspaceName,
      eventType: 'Credential Lifecycle',
      agent: agent.name,
      tool: 'agent_credentials',
      operation: `revoke_key(${agent.id})`,
      policy: 'TF-RBAC-002',
      decision: 'Allowed',
      executionStatus: 'EXECUTED',
      origin: `${op.user.displayName} (${op.user.role})`,
      redactedArgs: JSON.stringify({ agentId: agent.id, credentialId: credentialId ?? 'ALL', revokedCount }),
      permissionChecks: `Authorized by ${op.user.role}`,
      dlpResults: 'CLEAN',
      detectionSignals: 'NONE',
      outcome: `Revoked ${revokedCount} active credential(s) for ${agent.name}.`,
      isDemo: false,
    });

    res.json({ revokedCount });
  });

  router.get('/integrations', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ items: repo.listIntegrations(ws) });
  });

  router.post('/integrations', requireOperator('manage:agents'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const { name, category, protocol, endpoint } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Integration name is required.' });
      return;
    }

    const intg: IntegrationRecord = {
      id: `int_${Date.now()}`,
      workspaceId: ws,
      name: name.trim(),
      category: category || 'External APIs',
      protocol: String(protocol || 'HTTPS / REST'),
      governedToolsCount: 1,
      status: 'Demo Connected',
      endpoint: String(endpoint || 'https://sandbox-outpost.toolfence.local/v1'),
      lastHandshake: 'Just now',
      icon: 'extension',
      colorClass: 'bg-shield-blue text-white',
    };
    repo.upsertIntegration(intg);
    res.status(201).json({ item: intg });
  });

  router.post('/integrations/:id/test', requireOperator('manage:agents'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const existing = repo.listIntegrations(ws).find((i) => i.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Integration not found.' });
      return;
    }

    const updated = repo.upsertIntegration({
      ...existing,
      status: 'Demo Connected',
      lastHandshake: 'Verified just now (sandbox)',
    });
    res.json({
      item: updated,
      message: `Sandbox connection check succeeded for ${updated.name}. Zero production credentials exposed.`,
    });
  });

  // ==================== ROYAL APPROVAL HALL ====================

  router.get('/approvals', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const status = String(req.query.status || 'ALL');
    res.json({ items: repo.listApprovals(status, ws) });
  });

  router.post('/approvals/:id/approve', requireOperator('decide:approvals'), (req, res) => {
    const op = req.operatorAuth!;
    const note = String(req.body?.note || '');
    const result = gateway.approveRequest(
      req.params.id,
      op.user.displayName,
      op.user.role,
      note,
      op.user.workspaceId
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.message });
      return;
    }
    res.json({ message: result.message, item: result.approval });
  });

  router.post('/approvals/:id/reject', requireOperator('decide:approvals'), (req, res) => {
    const op = req.operatorAuth!;
    const note = String(req.body?.note || '');
    const result = gateway.rejectRequest(
      req.params.id,
      op.user.displayName,
      op.user.role,
      note,
      op.user.workspaceId
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.message });
      return;
    }
    res.json({ message: result.message, item: result.approval });
  });

  // ==================== ROYAL WAR LOG (AUDIT) ====================

  router.get('/audit', requireOperator('view:audit'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const q = String(req.query.search || '').toLowerCase().trim();
    const agent = String(req.query.agent || 'ALL');
    const decision = String(req.query.decision || 'ALL');
    const eventType = String(req.query.eventType || 'ALL');

    let items = repo.listAuditEvents(ws);
    if (agent !== 'ALL') {
      items = items.filter((a) => a.agent.toLowerCase() === agent.toLowerCase());
    }
    if (decision !== 'ALL') {
      items = items.filter((a) => a.decision.toLowerCase() === decision.toLowerCase());
    }
    if (eventType !== 'ALL') {
      items = items.filter((a) => a.eventType.toLowerCase() === eventType.toLowerCase());
    }
    if (q) {
      items = items.filter(
        (a) =>
          a.eventId.toLowerCase().includes(q) ||
          a.agent.toLowerCase().includes(q) ||
          a.tool.toLowerCase().includes(q) ||
          a.operation.toLowerCase().includes(q) ||
          a.policy.toLowerCase().includes(q)
      );
    }
    res.json({ items });
  });

  router.get('/audit/export', requireOperator('view:audit'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    const format = String(req.query.format || 'csv').toLowerCase();
    const items = repo.listAuditEvents(ws);

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="toolfence-royal-war-log.json"');
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            workspace: repo.getSettings(ws).workspaceName,
            records: items,
          },
          null,
          2
        )
      );
      return;
    }

    const header = [
      'Event ID',
      'Timestamp',
      'Workspace',
      'Type',
      'Agent',
      'Tool',
      'Operation',
      'Policy',
      'Decision',
      'Execution Status',
      'Origin',
      'Outcome',
    ];
    const lines = [
      header.map(csvCell).join(','),
      ...items.map((r) =>
        [
          r.eventId,
          r.timestamp,
          r.workspace,
          r.eventType,
          r.agent,
          r.tool,
          r.operation,
          r.policy,
          r.decision,
          r.executionStatus,
          r.origin,
          r.outcome,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="toolfence-royal-war-log.csv"');
    res.send(lines.join('\n'));
  });

  // ==================== TRAINING GROUNDS SIMULATOR ====================

  router.get('/simulator/scenarios', requireOperator('view:dashboard'), (_req, res) => {
    res.json({ items: TRAINING_SCENARIOS });
  });

  router.post('/simulator/run', requireOperator('run:simulator'), (req, res) => {
    const op = req.operatorAuth!;
    const scenarioId = String(req.body?.scenarioId || '');
    const scenario = TRAINING_SCENARIOS.find((s) => s.id === scenarioId);
    if (!scenario) {
      res.status(404).json({ error: `Training scenario "${scenarioId}" not found.` });
      return;
    }

    const gatewayResponse = gateway.interceptToolCall({
      principalId: `operator:${op.user.id}`,
      workspaceId: op.user.workspaceId,
      agentId: scenario.agentId,
      toolName: scenario.toolName,
      operation: scenario.operation,
      arguments: scenario.arguments,
      instructionContext: scenario.instructionContext,
      source: 'Training Grounds Simulator',
      isSimulation: true,
      scenarioId: scenario.id,
    });

    res.json({ scenario, result: gatewayResponse });
  });

  // ==================== RUNTIME GATEWAY INTERCEPTION (AGENT KEY AUTH) ====================

  router.post('/gateway/intercept', (req, res) => {
    const rlKey = `gateway:${req.ip || 'unknown'}`;
    const rl = gatewayLimiter.consume(rlKey);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSeconds));
      res.status(429).json({ error: 'Gateway rate limit exceeded.' });
      return;
    }

    const agentAuth = auth.authenticateAgent(req.header('x-agent-key'));
    if (!agentAuth.ok || !agentAuth.authenticatedAgent) {
      res.status(agentAuth.status).json({ error: agentAuth.error || 'Agent authentication failed.' });
      return;
    }

    const body = req.body as Partial<GatewayRequest> | undefined;
    if (!body || typeof body.toolName !== 'string' || body.toolName.trim().length === 0) {
      res.status(400).json({ error: 'Payload requires non-empty string "toolName".' });
      return;
    }

    // Reject spoofed agentId or workspaceId mismatches before touching the gateway
    const verifiedAgent = agentAuth.authenticatedAgent;
    if (
      typeof body.agentId === 'string' &&
      body.agentId.trim().length > 0 &&
      body.agentId.trim().toLowerCase() !== verifiedAgent.agent.id.toLowerCase() &&
      body.agentId.trim().toLowerCase() !== verifiedAgent.agent.name.toLowerCase()
    ) {
      res.status(403).json({
        error: `Credential mismatch: authenticated agent "${verifiedAgent.agent.id}" cannot impersonate "${body.agentId}".`,
      });
      return;
    }

    if (
      typeof body.workspaceId === 'string' &&
      body.workspaceId.trim().length > 0 &&
      body.workspaceId.trim() !== verifiedAgent.workspaceId
    ) {
      res.status(403).json({
        error: `Cross-workspace access denied for credential workspace "${verifiedAgent.workspaceId}".`,
      });
      return;
    }

    try {
      const response = gateway.interceptToolCall({
        requestId: typeof body.requestId === 'string' ? body.requestId : undefined,
        principalId: `agent:${verifiedAgent.credentialId}`,
        workspaceId: verifiedAgent.workspaceId,
        agentId: verifiedAgent.agent.id,
        toolName: body.toolName.trim(),
        operation: typeof body.operation === 'string' ? body.operation : undefined,
        arguments:
          body.arguments && typeof body.arguments === 'object' && !Array.isArray(body.arguments)
            ? body.arguments
            : {},
        source: typeof body.source === 'string' ? body.source : 'API Caller',
        instructionContext:
          typeof body.instructionContext === 'string' ? body.instructionContext : undefined,
        isSimulation: Boolean(body.isSimulation),
        scenarioId: typeof body.scenarioId === 'string' ? body.scenarioId : undefined,
      });

      res.json(response);
    } catch (err) {
      if (err instanceof IdempotencyConflictError || err instanceof WorkspaceAccessError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  // ==================== KINGDOM SETTINGS ====================

  router.get('/settings', requireOperator('view:dashboard'), (req, res) => {
    const ws = req.operatorAuth!.user.workspaceId;
    res.json({ settings: repo.getSettings(ws) });
  });

  router.patch('/settings', requireOperator('manage:settings'), (req, res) => {
    const op = req.operatorAuth!;
    const ws = op.user.workspaceId;
    const body = req.body ?? {};
    const current = repo.getSettings(ws);

    if (body.enforcementMode && body.enforcementMode !== 'strict' && body.enforcementMode !== 'audit') {
      res.status(400).json({ error: 'enforcementMode must be "strict" or "audit".' });
      return;
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.workspaceName === 'string' && body.workspaceName.trim().length >= 2) {
      patch.workspaceName = redactUntrustedText(body.workspaceName.trim());
    }
    if (body.enforcementMode === 'strict' || body.enforcementMode === 'audit') {
      patch.enforcementMode = body.enforcementMode;
    }
    if (typeof body.requireDualApproval === 'boolean') {
      patch.requireDualApproval = body.requireDualApproval;
    }
    if (
      typeof body.sessionTimeoutMinutes === 'number' &&
      Number.isInteger(body.sessionTimeoutMinutes) &&
      body.sessionTimeoutMinutes >= 5 &&
      body.sessionTimeoutMinutes <= 1440
    ) {
      patch.sessionTimeoutMinutes = body.sessionTimeoutMinutes;
    }
    if (typeof body.mfaRequired === 'boolean') {
      patch.mfaRequired = body.mfaRequired;
    }
    if (body.notifications && typeof body.notifications === 'object') {
      patch.notifications = {
        newThreat: Boolean(body.notifications.newThreat ?? current.notifications.newThreat),
        operationBlocked: Boolean(
          body.notifications.operationBlocked ?? current.notifications.operationBlocked
        ),
        approvalRequired: Boolean(
          body.notifications.approvalRequired ?? current.notifications.approvalRequired
        ),
        policyChanged: Boolean(body.notifications.policyChanged ?? current.notifications.policyChanged),
        integrationDisconnected: Boolean(
          body.notifications.integrationDisconnected ?? current.notifications.integrationDisconnected
        ),
      };
    }
    if (body.preferences && typeof body.preferences === 'object') {
      patch.preferences = {
        timezone:
          typeof body.preferences.timezone === 'string'
            ? body.preferences.timezone
            : current.preferences.timezone,
        tableDensity:
          typeof body.preferences.tableDensity === 'string'
            ? body.preferences.tableDensity
            : current.preferences.tableDensity,
        highContrast: Boolean(
          body.preferences.highContrast ?? current.preferences.highContrast
        ),
        reducedMotion: Boolean(
          body.preferences.reducedMotion ?? current.preferences.reducedMotion
        ),
      };
    }

    const updated = repo.updateSettings(patch, ws);

    if (body.enforcementMode && body.enforcementMode !== current.enforcementMode) {
      const reason =
        typeof body.modeChangeReason === 'string' && body.modeChangeReason.trim().length > 0
          ? redactUntrustedText(body.modeChangeReason.trim())
          : `Changed enforcement mode from ${current.enforcementMode} to ${body.enforcementMode} via Kingdom Settings.`;

      const nowIso = new Date().toISOString();
      repo.recordModeChange({
        id: `MC-${crypto.randomInt(10000, 999999)}`,
        workspaceId: ws,
        previousMode: current.enforcementMode,
        newMode: body.enforcementMode,
        actor: op.user.displayName,
        actorRole: op.user.role,
        reason,
        timestamp: nowIso,
      });

      repo.appendAuditEvent({
        eventId: `EVT-${crypto.randomInt(10000, 999999)}`,
        workspaceId: ws,
        timestamp: `Today, ${nowIso.slice(11, 19)} UTC`,
        epoch: Math.floor(Date.now() / 1000),
        workspace: updated.workspaceName,
        eventType: 'Settings Change',
        agent: op.user.displayName,
        tool: 'kingdom_settings',
        operation: `set_enforcement_mode(${current.enforcementMode} -> ${body.enforcementMode})`,
        policy: 'TF-GATE-001',
        decision: 'Allowed',
        executionStatus: 'EXECUTED',
        origin: `Kingdom Settings (${op.user.role})`,
        redactedArgs: JSON.stringify({
          previousMode: current.enforcementMode,
          newMode: body.enforcementMode,
          reason,
        }),
        permissionChecks: `Authorized by ${op.user.role}`,
        dlpResults: 'CLEAN',
        detectionSignals:
          body.enforcementMode === 'audit' ? 'ENFORCEMENT_DOWNGRADE_LOGGED' : 'NONE',
        outcome: reason,
        isDemo: false,
      });
    }

    res.json({ settings: updated });
  });

  // Safe JSON error handler for malformed payloads / unexpected exceptions (never leak stack traces or secrets)
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const rawMsg = err instanceof Error ? err.message : 'Internal server error.';
    const safeMsg = status >= 500 ? 'Internal security gateway error.' : redactUntrustedText(rawMsg);
    console.error('[ToolFence API Error]', redactUntrustedText(rawMsg));
    res.status(status).json({ error: safeMsg });
  });

  return router;
}
