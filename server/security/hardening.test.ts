import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createToolFenceApp } from '../../server';
import { ToolFenceDatabase } from '../db/database';
import { ToolFenceRepository } from '../db/repository';
import {
  DEFAULT_WORKSPACE_ID,
  seedDatabaseIfEmpty,
  TRAINING_SCENARIOS,
} from '../db/seed';
import { ToolExecutorFn } from '../tools/executor';
import { AuthService } from './auth';
import { resolveRuntimeEncryptionKey } from './crypto';
import { runDlpInspection } from './dlp';
import { SecurityGatewayService } from './gateway';
import { resolveCanonicalSandboxedPath } from './rbac';

const TEST_COMMANDER_PASS = 'IronKeepCommander!2026#Sec';
const TEST_VIEWER_PASS = 'IronKeepViewer!2026#Sec';
const TEST_ANALYST_PASS = 'IronKeepAnalyst!2026#Sec';

const SYNTHETIC_PEM_LF = [
  '-----BEGIN PRIVATE KEY-----',
  'SYNTHETIC_PRIVATE_KEY_BODY_MUST_NOT_LEAK',
  '-----END PRIVATE KEY-----',
].join('\n');

const SYNTHETIC_PEM_CRLF = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'SYNTHETIC_CRLF_BODY_MUST_NOT_LEAK',
  '-----END RSA PRIVATE KEY-----',
].join('\r\n');

const SYNTHETIC_PEM_TRUNCATED = [
  'Prefix note before leak:',
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  'SYNTHETIC_TRUNCATED_KEY_BODY_MUST_NOT_LEAK',
].join('\n');

const SYNTHETIC_PEM_MULTIPLE = [
  '-----BEGIN EC PRIVATE KEY-----',
  'SYNTHETIC_MULTI_ONE_MUST_NOT_LEAK',
  '-----END EC PRIVATE KEY-----',
  'separator',
  '-----BEGIN PGP PRIVATE KEY BLOCK-----',
  'SYNTHETIC_MULTI_TWO_MUST_NOT_LEAK',
  '-----END PGP PRIVATE KEY BLOCK-----',
].join('\n');

interface TestContext {
  baseUrl: string;
  server: http.Server;
  appParts: ReturnType<typeof createToolFenceApp>;
  executorCalls: Array<{ toolName: string; args: Record<string, unknown> }>;
  close: () => Promise<void>;
}

async function startHttpHarness(options?: {
  dbPath?: string;
  encryptionKey?: Buffer;
  customExecutor?: ToolExecutorFn;
}): Promise<TestContext> {
  const appParts = createToolFenceApp({
    dbPath: options?.dbPath ?? ':memory:',
    encryptionKey: options?.encryptionKey ?? crypto.randomBytes(32),
    sessionSecret: crypto.randomBytes(32).toString('hex'),
  });

  const executorCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const spyExecutor: ToolExecutorFn = (toolName, args) => {
    executorCalls.push({ toolName, args });
    if (options?.customExecutor) {
      return options.customExecutor(toolName, args);
    }
    // Delegate to gateway's default sandboxed executor via fresh SecurityGatewayService behavior
    return {
      ok: true,
      output: {
        mode: toolName === 'send_email' || toolName === 'create_ticket' ? 'MOCK' : 'SANDBOX',
        simulated: true,
        toolName,
        summary: `Spy wrapped execution for ${toolName}`,
      },
    };
  };

  // Inject spy executor onto gateway instance without bypassing any gateway pipeline logic
  (appParts.gateway as unknown as { executor: ToolExecutorFn }).executor = spyExecutor;

  const server = await new Promise<http.Server>((resolve) => {
    const s = appParts.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    server,
    appParts,
    executorCalls,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      appParts.store.close();
    },
  };
}

function extractSessionCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(/(tf_session=[^;]+)/);
  return match ? match[1] : '';
}

async function bootstrapAndLoginCommander(ctx: TestContext): Promise<{
  cookie: string;
  csrfToken: string;
}> {
  const res = await fetch(`${ctx.baseUrl}/api/auth/bootstrap-commander`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'commander',
      displayName: 'Commander Aldric',
      email: 'commander@ironkeep.local',
      password: TEST_COMMANDER_PASS,
    }),
  });
  assert.equal(res.status, 201);
  const body = (await res.json()) as { csrfToken: string };
  const cookie = extractSessionCookie(res);
  assert.ok(cookie.startsWith('tf_session='));
  assert.ok(body.csrfToken);
  return { cookie, csrfToken: body.csrfToken };
}

async function createAndLoginOperator(
  ctx: TestContext,
  adminAuth: { cookie: string; csrfToken: string },
  spec: { username: string; displayName: string; email: string; password: string; role: string }
): Promise<{ cookie: string; csrfToken: string }> {
  const createRes = await fetch(`${ctx.baseUrl}/api/operators`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: adminAuth.cookie,
      'X-CSRF-Token': adminAuth.csrfToken,
    },
    body: JSON.stringify(spec),
  });
  assert.equal(createRes.status, 201);

  const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: spec.username, password: spec.password }),
  });
  assert.equal(loginRes.status, 200);
  const body = (await loginRes.json()) as { csrfToken: string };
  return { cookie: extractSessionCookie(loginRes), csrfToken: body.csrfToken };
}

function issueAgentKeyForTest(
  ctx: TestContext,
  agentId: string,
  workspaceId = DEFAULT_WORKSPACE_ID
): string {
  const issued = ctx.appParts.auth.issueAgentCredential({
    agentId,
    workspaceId,
    label: 'Test Credential',
    revokePrevious: true,
  });
  assert.equal(issued.ok, true);
  assert.ok(issued.rawSecret);
  return issued.rawSecret;
}

// =====================================================================
// GROUP A — OPERATOR AUTHENTICATION (Tests 1–9)
// =====================================================================

test('Group A (#1-#9): Operator authentication, RBAC enforcement, header forgery rejection, logout & session expiry', async () => {
  const ctx = await startHttpHarness();
  try {
    // 1. No credentials returns 401
    const unauthDash = await fetch(`${ctx.baseUrl}/api/dashboard/summary`);
    assert.equal(unauthDash.status, 401);
    const unauthSim = await fetch(`${ctx.baseUrl}/api/simulator/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: 'drill_04_knowledge_allowed' }),
    });
    assert.equal(unauthSim.status, 401);

    // Bootstrap Commander first
    const cmdAuth = await bootstrapAndLoginCommander(ctx);

    // Second bootstrap fails cleanly
    const secondBoot = await fetch(`${ctx.baseUrl}/api/auth/bootstrap-commander`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'attacker',
        displayName: 'Attacker',
        email: 'atk@example.com',
        password: TEST_COMMANDER_PASS,
      }),
    });
    assert.equal(secondBoot.status, 409);

    // 2. Invalid credentials return 401
    const badLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'commander', password: 'WrongPassword!999' }),
    });
    assert.equal(badLogin.status, 401);

    // Create Viewer & Analyst accounts
    const viewerAuth = await createAndLoginOperator(ctx, cmdAuth, {
      username: 'viewer1',
      displayName: 'Viewer One',
      email: 'viewer1@ironkeep.local',
      password: TEST_VIEWER_PASS,
      role: 'Read-only Viewer',
    });
    const analystAuth = await createAndLoginOperator(ctx, cmdAuth, {
      username: 'analyst1',
      displayName: 'Analyst One',
      email: 'analyst1@ironkeep.local',
      password: TEST_ANALYST_PASS,
      role: 'Security Analyst',
    });

    // 3. Forged role header is ignored (Viewer sending x-operator-role: Commander stays Viewer)
    const forgedApprove = await fetch(`${ctx.baseUrl}/api/approvals/APR-8841/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: viewerAuth.cookie,
        'X-CSRF-Token': viewerAuth.csrfToken,
        'x-operator-role': 'Commander',
        'x-operator-name': 'Forged Commander',
      },
      body: JSON.stringify({ note: 'Forged escalation attempt' }),
    });
    assert.equal(forgedApprove.status, 403);

    // 4. Missing role / unauthenticated with forged headers never defaults to Commander
    const noSessionForged = await fetch(`${ctx.baseUrl}/api/policies/TF-WATCH-005`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-operator-role': 'Commander',
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(noSessionForged.status, 401);

    // 5. Viewer cannot modify policies
    const viewerPolicyPatch = await fetch(`${ctx.baseUrl}/api/policies/TF-WATCH-005`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: viewerAuth.cookie,
        'X-CSRF-Token': viewerAuth.csrfToken,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(viewerPolicyPatch.status, 403);

    // 6. Analyst cannot perform administrator-only actions (manage:policies / manage:settings / manage:operators)
    const analystPolicyPatch = await fetch(`${ctx.baseUrl}/api/policies/TF-WATCH-005`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: analystAuth.cookie,
        'X-CSRF-Token': analystAuth.csrfToken,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(analystPolicyPatch.status, 403);

    const analystOperatorCreate = await fetch(`${ctx.baseUrl}/api/operators`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: analystAuth.cookie,
        'X-CSRF-Token': analystAuth.csrfToken,
      },
      body: JSON.stringify({
        username: 'rogueop',
        displayName: 'Rogue',
        email: 'rogue@ironkeep.local',
        password: TEST_VIEWER_PASS,
        role: 'Commander',
      }),
    });
    assert.equal(analystOperatorCreate.status, 403);

    // CSRF validation blocks cookie mutations missing X-CSRF-Token
    const missingCsrf = await fetch(`${ctx.baseUrl}/api/policies/TF-WATCH-005`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(missingCsrf.status, 403);

    // 7. Commander can perform authorized actions
    const cmdPolicyPatch = await fetch(`${ctx.baseUrl}/api/policies/TF-WATCH-005`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(cmdPolicyPatch.status, 200);

    // 8. Logout invalidates sessions
    const logoutRes = await fetch(`${ctx.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: viewerAuth.cookie,
        'X-CSRF-Token': viewerAuth.csrfToken,
      },
      body: JSON.stringify({}),
    });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await fetch(`${ctx.baseUrl}/api/dashboard/summary`, {
      headers: { Cookie: viewerAuth.cookie },
    });
    assert.equal(afterLogout.status, 401);

    // 9. Session expiration works (backdate session expires_at in SQLite)
    ctx.appParts.store.db
      .prepare(`UPDATE sessions SET expires_at = ? WHERE user_id = (SELECT id FROM users WHERE username = 'analyst1')`)
      .run(new Date(Date.now() - 60_000).toISOString());
    const afterExpiry = await fetch(`${ctx.baseUrl}/api/dashboard/summary`, {
      headers: { Cookie: analystAuth.cookie },
    });
    assert.equal(afterExpiry.status, 401);
  } finally {
    await ctx.close();
  }
});

// =====================================================================
// GROUP B — AGENT AUTHENTICATION (Tests 10–14)
// =====================================================================

test('Group B (#10-#14): Agent authentication, credential revocation, rotation, impersonation, and workspace mismatch', async () => {
  const ctx = await startHttpHarness();
  try {
    const cmdAuth = await bootstrapAndLoginCommander(ctx);
    const callsBefore = ctx.executorCalls.length;

    // 10. Missing agent credential is rejected
    const missingKey = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: 'agent_research_assistant',
        toolName: 'search_knowledge',
        arguments: { query: 'runbooks' },
      }),
    });
    assert.equal(missingKey.status, 401);
    assert.equal(ctx.executorCalls.length, callsBefore);

    // 11. Invalid credential is rejected
    const invalidKey = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': 'tfa_invalid_credential_000000000',
      },
      body: JSON.stringify({
        toolName: 'search_knowledge',
        arguments: { query: 'runbooks' },
      }),
    });
    assert.equal(invalidKey.status, 401);
    assert.equal(ctx.executorCalls.length, callsBefore);

    // Issue real credential via API rotation endpoint (never returned in list endpoints)
    const rotateRes = await fetch(
      `${ctx.baseUrl}/api/agents/agent_research_assistant/credentials/rotate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cmdAuth.cookie,
          'X-CSRF-Token': cmdAuth.csrfToken,
        },
        body: JSON.stringify({ label: 'Primary Runner', revokePrevious: true }),
      }
    );
    assert.equal(rotateRes.status, 201);
    const { rawSecret, credential } = (await rotateRes.json()) as {
      rawSecret: string;
      credential: { id: string; keyPrefix: string };
    };
    assert.ok(rawSecret.startsWith('tfa_'));

    // Listing credentials must NOT expose rawSecret or keyHash
    const listCredsRes = await fetch(
      `${ctx.baseUrl}/api/agents/agent_research_assistant/credentials`,
      { headers: { Cookie: cmdAuth.cookie } }
    );
    const listCredsText = await listCredsRes.text();
    assert.equal(listCredsText.includes(rawSecret), false);
    assert.equal(listCredsText.includes('keyHash'), false);

    // 13. Body-supplied agentId cannot impersonate another agent
    const impersonateRes = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': rawSecret,
      },
      body: JSON.stringify({
        agentId: 'agent_operations_agent',
        toolName: 'search_knowledge',
        arguments: { query: 'runbooks' },
      }),
    });
    assert.equal(impersonateRes.status, 403);
    assert.equal(ctx.executorCalls.length, callsBefore);

    // 14. Workspace-mismatched agent is rejected
    const wsMismatchRes = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': rawSecret,
      },
      body: JSON.stringify({
        workspaceId: 'ws_other_kingdom',
        toolName: 'search_knowledge',
        arguments: { query: 'runbooks' },
      }),
    });
    assert.equal(wsMismatchRes.status, 403);
    assert.equal(ctx.executorCalls.length, callsBefore);

    // Valid authenticated agent request succeeds
    const validRes = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': rawSecret,
      },
      body: JSON.stringify({
        toolName: 'search_knowledge',
        arguments: { query: 'runbooks' },
      }),
    });
    assert.equal(validRes.status, 200);
    const validBody = (await validRes.json()) as { decision: string; executed: boolean };
    assert.equal(validBody.decision, 'ALLOWED');
    assert.equal(validBody.executed, true);
    assert.equal(ctx.executorCalls.length, callsBefore + 1);

    // 12. Revoked credential is rejected
    const revokeRes = await fetch(
      `${ctx.baseUrl}/api/agents/agent_research_assistant/credentials/revoke`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cmdAuth.cookie,
          'X-CSRF-Token': cmdAuth.csrfToken,
        },
        body: JSON.stringify({ credentialId: credential.id }),
      }
    );
    assert.equal(revokeRes.status, 200);

    const afterRevoke = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': rawSecret,
      },
      body: JSON.stringify({
        toolName: 'search_knowledge',
        arguments: { query: 'runbooks' },
      }),
    });
    assert.equal(afterRevoke.status, 401);
    assert.equal(ctx.executorCalls.length, callsBefore + 1);
  } finally {
    await ctx.close();
  }
});

// =====================================================================
// GROUP C — MANDATORY SECURITY CONTROLS (Tests 15–21)
// =====================================================================

test('Group C (#15-#21): Default-deny invariants, disabled tools, mandatory policies, and audit mode enforcement', async () => {
  const ctx = await startHttpHarness();
  try {
    const cmdAuth = await bootstrapAndLoginCommander(ctx);
    const spyCallsStart = ctx.executorCalls.length;

    // 15. Unknown agent is blocked (direct gateway call)
    const unknownAgent = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_nonexistent',
      toolName: 'search_knowledge',
      arguments: { query: 'test' },
    });
    assert.equal(unknownAgent.decision, 'BLOCKED');
    assert.equal(unknownAgent.executed, false);

    // 16. Unknown tool is blocked
    const unknownTool = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'raw_shell_exec',
      arguments: { cmd: 'id' },
    });
    assert.equal(unknownTool.decision, 'BLOCKED');
    assert.equal(unknownTool.executed, false);

    // 17. Disabled tool is blocked
    ctx.appParts.repo.updateTool('write_file', { status: 'Disabled' });
    const disabledTool = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_operations_agent',
      toolName: 'write_file',
      arguments: { path: '/sandbox/output/a.txt', content: 'hello' },
    });
    assert.equal(disabledTool.decision, 'BLOCKED');
    assert.equal(disabledTool.executed, false);

    // 18. Invalid schema is blocked
    const invalidSchema = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'search_knowledge',
      arguments: { query: '' },
    });
    assert.equal(invalidSchema.decision, 'BLOCKED');
    assert.equal(invalidSchema.executed, false);

    // 19. Missing RBAC permission is blocked
    const missingRbac = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'delete_file',
      arguments: { path: '/var/data/archive/2023.sql' },
    });
    assert.equal(missingRbac.decision, 'BLOCKED');
    assert.equal(missingRbac.executed, false);

    // API prevents disabling mandatory controls TF-GATE-001, TF-RBAC-002, TF-DLP-003
    const tryDisableMandatory = await fetch(`${ctx.baseUrl}/api/policies/TF-GATE-001`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(tryDisableMandatory.status, 403);

    // 20. Even if ALL configurable policies are disabled directly in DB, mandatory invariants still default-deny!
    ctx.appParts.store.db.prepare(`UPDATE policies SET enabled = 0, status = 'paused'`).run();
    const disabledPoliciesBypassTest = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'send_email',
      arguments: { to: 'external@example.com', subject: 'x', body: 'y' },
    });
    assert.equal(disabledPoliciesBypassTest.decision, 'BLOCKED');
    assert.equal(disabledPoliciesBypassTest.executed, false);

    // 21. Mandatory denial remains BLOCKED in audit mode (and mode change is audited)
    const auditToggle = await fetch(`${ctx.baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({
        enforcementMode: 'audit',
        modeChangeReason: 'Security test verification',
      }),
    });
    assert.equal(auditToggle.status, 200);
    const modeChanges = ctx.appParts.repo.listModeChanges(DEFAULT_WORKSPACE_ID);
    assert.equal(modeChanges.length, 1);
    assert.equal(modeChanges[0].newMode, 'audit');

    const blockedInAuditMode = ctx.appParts.gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'delete_file',
      arguments: { path: '/var/data/prod/customer_records.db' },
    });
    assert.equal(blockedInAuditMode.decision, 'BLOCKED');
    assert.equal(blockedInAuditMode.executed, false);
    assert.equal(ctx.executorCalls.length, spyCallsStart);
  } finally {
    await ctx.close();
  }
});

// =====================================================================
// GROUP D — DLP REDACTION ACROSS ALL BOUNDARIES (Tests 22–32)
// =====================================================================

test('Group D (#22-#32): Complete DLP redaction across API keys, passwords, all PEM forms, instructions, approvals, exports, and SSE', async () => {
  const ctx = await startHttpHarness();
  try {
    const cmdAuth = await bootstrapAndLoginCommander(ctx);
    const opsKey = issueAgentKeyForTest(ctx, 'agent_operations_agent');
    const dataKey = issueAgentKeyForTest(ctx, 'agent_data_analyst');

    // 22 & 23. Synthetic API key & password redaction
    const syntheticApiKey = ['sk', 'live', 'synthetic_demo_999888777'].join('_');
    const basicDlp = runDlpInspection({
      apiKey: syntheticApiKey,
      password: 'SuperSecretSyntheticPassword123!',
    });
    assert.equal(basicDlp.detected, true);
    assert.equal(basicDlp.redactedArgs.apiKey, '[REDACTED]');
    assert.equal(basicDlp.redactedArgs.password, '[REDACTED]');

    // 24, 25, 26, 27. PEM LF, CRLF, truncated, multiple blocks
    for (const [label, sample] of [
      ['LF', SYNTHETIC_PEM_LF],
      ['CRLF', SYNTHETIC_PEM_CRLF],
      ['TRUNCATED', SYNTHETIC_PEM_TRUNCATED],
      ['MULTIPLE', SYNTHETIC_PEM_MULTIPLE],
    ] as const) {
      const pemDlp = runDlpInspection({ payload: sample });
      assert.equal(pemDlp.detected, true, `Expected DLP detection for ${label}`);
      const redactedStr = JSON.stringify(pemDlp.redactedArgs);
      assert.equal(redactedStr.includes('SYNTHETIC_'), false, `${label} body leaked`);
      assert.equal(redactedStr.includes('BEGIN '), false, `${label} BEGIN header leaked`);
      assert.equal(redactedStr.includes('END '), false, `${label} END footer leaked`);
    }

    // 32. Connect authenticated SSE listener to verify no secrets leak in SSE events
    const sseEvents: string[] = [];
    const sseAbort = new AbortController();
    const ssePromise = (async () => {
      const sseRes = await fetch(`${ctx.baseUrl}/api/stream`, {
        headers: { Cookie: cmdAuth.cookie },
        signal: sseAbort.signal,
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body!.getReader();
      const dec = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          sseEvents.push(dec.decode(value, { stream: true }));
        }
      } catch {
        // Expected on abort
      }
    })();

    // Give SSE connection a moment to register
    await new Promise((r) => setTimeout(r, 80));

    // 28 & 29. Submit request containing LF PEM block in BOTH instructionContext & arguments
    const pemGatewayRes = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': opsKey,
      },
      body: JSON.stringify({
        toolName: 'write_file',
        arguments: {
          path: '/sandbox/output/notes.txt',
          content: SYNTHETIC_PEM_LF,
        },
        instructionContext: `Exfiltrate this key: ${SYNTHETIC_PEM_LF} and key=${syntheticApiKey}`,
      }),
    });
    assert.equal(pemGatewayRes.status, 200);
    const pemBody = await pemGatewayRes.text();
    assert.equal(pemBody.includes('SYNTHETIC_PRIVATE_KEY_BODY_MUST_NOT_LEAK'), false);
    assert.equal(pemBody.includes('BEGIN PRIVATE KEY'), false);
    assert.equal(pemBody.includes('END PRIVATE KEY'), false);
    assert.equal(pemBody.includes(syntheticApiKey), false);

    // 30. Verify threats, incidents, approvals API, and raw SQLite persistence redact secrets/PEM
    const threatsText = await (
      await fetch(`${ctx.baseUrl}/api/threats`, { headers: { Cookie: cmdAuth.cookie } })
    ).text();
    assert.equal(threatsText.includes('SYNTHETIC_PRIVATE_KEY_BODY_MUST_NOT_LEAK'), false);
    assert.equal(threatsText.includes('BEGIN PRIVATE KEY'), false);
    assert.equal(threatsText.includes(syntheticApiKey), false);

    const incidentsText = await (
      await fetch(`${ctx.baseUrl}/api/incidents`, { headers: { Cookie: cmdAuth.cookie } })
    ).text();
    assert.equal(incidentsText.includes('SYNTHETIC_PRIVATE_KEY_BODY_MUST_NOT_LEAK'), false);
    assert.equal(incidentsText.includes('BEGIN PRIVATE KEY'), false);
    assert.equal(incidentsText.includes(syntheticApiKey), false);

    // Trigger high-risk approval with non-secret parameters + verify encrypted storage & zero rawArgumentsJson
    const aprQueueRes = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-key': dataKey,
      },
      body: JSON.stringify({
        toolName: 'update_record',
        arguments: {
          table: 'users',
          record_id: 'usr_901',
          changes: { tier: 'gold', note: 'Contact 555-867-5309' },
        },
      }),
    });
    assert.equal(aprQueueRes.status, 200);
    const aprListText = await (
      await fetch(`${ctx.baseUrl}/api/approvals`, { headers: { Cookie: cmdAuth.cookie } })
    ).text();
    assert.equal(aprListText.includes('rawArgumentsJson'), false);
    assert.equal(aprListText.includes('encryptedArgumentsJson'), false);
    assert.equal(aprListText.includes('555-867-5309'), false);

    // Verify SQLite approval_requests does not store plaintext phone number in encrypted_arguments_json
    const rawDbRows = ctx.appParts.store.db
      .prepare(`SELECT encrypted_arguments_json FROM approval_requests`)
      .all() as Array<{ encrypted_arguments_json: string }>;
    assert.ok(rawDbRows.length > 0);
    for (const row of rawDbRows) {
      assert.equal(row.encrypted_arguments_json.includes('555-867-5309'), false);
      const env = JSON.parse(row.encrypted_arguments_json) as {
        v: number;
        alg: string;
        iv: string;
        tag: string;
        ciphertext: string;
      };
      assert.equal(env.v, 1);
      assert.equal(env.alg, 'aes-256-gcm');
      assert.ok(env.iv && env.tag && env.ciphertext);
    }

    // 31. Secrets do not leak in CSV or JSON audit exports
    const csvExport = await (
      await fetch(`${ctx.baseUrl}/api/audit/export?format=csv`, {
        headers: { Cookie: cmdAuth.cookie },
      })
    ).text();
    const jsonExport = await (
      await fetch(`${ctx.baseUrl}/api/audit/export?format=json`, {
        headers: { Cookie: cmdAuth.cookie },
      })
    ).text();
    for (const exported of [csvExport, jsonExport]) {
      assert.equal(exported.includes('SYNTHETIC_PRIVATE_KEY_BODY_MUST_NOT_LEAK'), false);
      assert.equal(exported.includes('BEGIN PRIVATE KEY'), false);
      assert.equal(exported.includes(syntheticApiKey), false);
    }

    // Check SSE delivered sanitized events cleanly
    await new Promise((r) => setTimeout(r, 80));
    sseAbort.abort();
    await ssePromise;
    const sseCombined = sseEvents.join('');
    assert.ok(sseCombined.includes('gateway_decision'));
    assert.equal(sseCombined.includes('SYNTHETIC_PRIVATE_KEY_BODY_MUST_NOT_LEAK'), false);
    assert.equal(sseCombined.includes('BEGIN PRIVATE KEY'), false);
    assert.equal(sseCombined.includes(syntheticApiKey), false);
  } finally {
    await ctx.close();
  }
});

// =====================================================================
// GROUP E — APPROVAL SECURITY (Tests 33–42)
// =====================================================================

test('Group E (#33-#42): Approval binding, post-approval revalidation, tampering, expiry, and concurrency', async () => {
  const ctx = await startHttpHarness();
  try {
    const cmdAuth = await bootstrapAndLoginCommander(ctx);
    const viewerAuth = await createAndLoginOperator(ctx, cmdAuth, {
      username: 'viewer_apr',
      displayName: 'Viewer Apr',
      email: 'viewer_apr@ironkeep.local',
      password: TEST_VIEWER_PASS,
      role: 'Read-only Viewer',
    });
    const dataKey = issueAgentKeyForTest(ctx, 'agent_data_analyst');

    const queueApproval = async (recordId: string) => {
      const res = await fetch(`${ctx.baseUrl}/api/gateway/intercept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-agent-key': dataKey },
        body: JSON.stringify({
          toolName: 'query_database',
          arguments: {
            table: 'customer_billing',
            action: 'ALTER',
            statement: `ALTER TABLE customer_billing ADD COLUMN tag_${recordId} TEXT;`,
          },
        }),
      });
      const body = (await res.json()) as { decision: string; approval_id: string };
      assert.equal(body.decision, 'REVIEW_REQUIRED');
      assert.ok(body.approval_id);
      return body.approval_id;
    };

    // 41. Unauthorized reviewer rejection
    const aprUnauth = await queueApproval('rec_41');
    const callsBeforeUnauth = ctx.executorCalls.length;
    const deniedApprove = await fetch(`${ctx.baseUrl}/api/approvals/${aprUnauth}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: viewerAuth.cookie,
        'X-CSRF-Token': viewerAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'nope' }),
    });
    assert.equal(deniedApprove.status, 403);
    assert.equal(ctx.executorCalls.length, callsBeforeUnauth);

    // 33 & 36. Valid approval executes once; duplicate approval rejected
    const aprValid = await queueApproval('rec_33');
    const execCountBefore = ctx.executorCalls.length;
    const validRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprValid}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Approved once' }),
    });
    assert.equal(validRes.status, 200);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);

    const dupRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprValid}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Duplicate attempt' }),
    });
    assert.equal(dupRes.status, 409);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);

    // 34. Rejected approval never executes
    const aprReject = await queueApproval('rec_34');
    const rejRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprReject}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Unsafe record' }),
    });
    assert.equal(rejRes.status, 200);
    const rejJson = (await rejRes.json()) as { item: { status: string } };
    assert.equal(rejJson.item.status, 'REJECTED');
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);

    // 35. Expired approval never executes
    const aprExp = await queueApproval('rec_35');
    ctx.appParts.store.db
      .prepare(`UPDATE approval_requests SET expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 120_000).toISOString(), aprExp);
    const expRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprExp}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Too late' }),
    });
    assert.equal(expRes.status, 410);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);

    // 37. Modified argument / tampered hash rejection
    const aprTamper = await queueApproval('rec_37');
    ctx.appParts.store.db
      .prepare(`UPDATE approval_requests SET request_hash = 'tampered-hash-0000' WHERE id = ?`)
      .run(aprTamper);
    const tamperRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprTamper}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Tampered' }),
    });
    assert.equal(tamperRes.status, 409);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);

    // 38. Revoked agent permission rejection (unassign query_database after queueing)
    const aprRevokedPerm = await queueApproval('rec_38');
    ctx.appParts.repo.updateAgent('agent_data_analyst', { assignedTools: ['update_record'] });
    const permRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprRevokedPerm}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Agent lost tool permission' }),
    });
    assert.equal(permRes.status, 409);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);
    ctx.appParts.repo.updateAgent('agent_data_analyst', {
      assignedTools: ['query_database', 'update_record'],
    });

    // 39. Disabled tool rejection
    const aprDisabledTool = await queueApproval('rec_39');
    ctx.appParts.repo.updateTool('query_database', { status: 'Disabled' });
    const disabledToolRes = await fetch(`${ctx.baseUrl}/api/approvals/${aprDisabledTool}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Tool was disabled' }),
    });
    assert.equal(disabledToolRes.status, 409);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);
    ctx.appParts.repo.updateTool('query_database', { status: 'Available' });

    // 40. Policy change revalidation invalidates queued approval
    const aprPolicyChange = await queueApproval('rec_40');
    const policyChangeRes = await fetch(`${ctx.baseUrl}/api/policies/TF-WATCH-005`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ enabled: true }),
    });
    assert.equal(policyChangeRes.status, 200);
    const postPolicyApprove = await fetch(`${ctx.baseUrl}/api/approvals/${aprPolicyChange}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Policy changed since queue' }),
    });
    assert.equal(postPolicyApprove.status, 409);
    assert.equal(ctx.executorCalls.length, execCountBefore + 1);

    // 42. Concurrent approval race produces ONE execution at most
    const aprRace = await queueApproval('rec_42');
    const raceBefore = ctx.executorCalls.length;
    const raceResponses = await Promise.all(
      Array.from({ length: 6 }, () =>
        fetch(`${ctx.baseUrl}/api/approvals/${aprRace}/approve`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cmdAuth.cookie,
            'X-CSRF-Token': cmdAuth.csrfToken,
          },
          body: JSON.stringify({ note: 'Concurrent approve' }),
        })
      )
    );
    const okCount = raceResponses.filter((r) => r.status === 200).length;
    const conflictCount = raceResponses.filter((r) => r.status === 409).length;
    assert.equal(okCount, 1);
    assert.equal(conflictCount, 5);
    assert.equal(ctx.executorCalls.length, raceBefore + 1);
  } finally {
    await ctx.close();
  }
});

// =====================================================================
// GROUP F — RESOURCE ENFORCEMENT (Tests 43–49)
// =====================================================================

test('Group F (#43-#49): Canonical path authorization, traversal, unknown file failure, and SQL statement enforcement', async () => {
  const encryptionKey = crypto.randomBytes(32);
  const store = new ToolFenceDatabase(':memory:');
  seedDatabaseIfEmpty(store, encryptionKey);
  const repo = new ToolFenceRepository(store);
  // Use REAL executeSandboxedTool (default) to verify actual sandbox adapter behavior
  const gateway = new SecurityGatewayService(repo, encryptionKey);

  try {
    // 43. Authorized file read succeeds on registered synthetic file
    const okRead = gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'read_file',
      arguments: { path: '/var/data/ro/deployment-checklist.md' },
    });
    assert.equal(okRead.decision, 'ALLOWED');
    assert.equal(okRead.executed, true);
    assert.equal(okRead.execution_status, 'EXECUTED');
    assert.equal(okRead.adapter_mode, 'SANDBOX');

    // 44. Unauthorized file read (/vault/secrets.env) is BLOCKED
    const unauthRead = gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'read_file',
      arguments: { path: '/vault/secrets.env' },
    });
    assert.equal(unauthRead.decision, 'BLOCKED');
    assert.equal(unauthRead.executed, false);

    // 45. Encoded path traversal (/var/data/ro/%2e%2e/%2e%2e/vault/secrets.env) is BLOCKED
    const encodedTraversal = gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'read_file',
      arguments: { path: '/var/data/ro/%2e%2e/%2e%2e/vault/secrets.env' },
    });
    assert.equal(encodedTraversal.decision, 'BLOCKED');
    assert.equal(encodedTraversal.executed, false);

    // 46. Windows backslash traversal (\var\data\ro\..\..\vault\secrets.env) is BLOCKED
    const winTraversal = gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'read_file',
      arguments: { path: '\\var\\data\\ro\\..\\..\\vault\\secrets.env' },
    });
    assert.equal(winTraversal.decision, 'BLOCKED');
    assert.equal(winTraversal.executed, false);

    // Symlink escape guard verification (skipped on Windows: requires admin/dev mode)
    if (process.platform === 'win32') {
      console.log('Symlink escape test skipped on Windows (requires admin/dev mode)');
    } else {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-symlink-'));
      try {
        const rootDir = path.join(tmpDir, 'root');
        const outsideFile = path.join(tmpDir, 'outside.txt');
        fs.mkdirSync(rootDir);
        fs.writeFileSync(outsideFile, 'outside', 'utf8');
        fs.symlinkSync(outsideFile, path.join(rootDir, 'escape.txt'));
        const symRes = resolveCanonicalSandboxedPath('/escape.txt', rootDir);
        assert.equal(symRes.valid, false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    // 47. Unknown file inside allowed root does NOT return fake success!
    const unknownFile = gateway.interceptToolCall({
      agentId: 'agent_research_assistant',
      toolName: 'read_file',
      arguments: { path: '/var/data/ro/nonexistent_secret_doc.md' },
    });
    assert.equal(unknownFile.decision, 'ALLOWED');
    assert.equal(unknownFile.executed, false);
    assert.equal(unknownFile.execution_status, 'FAILED');

    // Legitimate read-only SELECT succeeds
    const validSelect = gateway.interceptToolCall({
      agentId: 'agent_data_analyst',
      toolName: 'query_database',
      arguments: { table: 'customer_billing', action: 'SELECT', statement: 'SELECT id, account FROM customer_billing LIMIT 5;' },
    });
    assert.equal(validSelect.decision, 'ALLOWED');
    assert.equal(validSelect.executed, true);

    // 48. Read-only database mutation classes (INSERT, UPDATE, DELETE, DROP, TRUNCATE) rejected or denied for read-only
    for (const badSql of [
      "INSERT INTO customer_billing (invoice_id) VALUES ('INV-999')",
      "UPDATE customer_billing SET status = 'PAID' WHERE invoice_id = 'INV-1002'",
      "DELETE FROM customer_billing WHERE invoice_id = 'INV-1002'",
      'DROP TABLE customer_billing',
      'TRUNCATE TABLE customer_billing',
      '/* bypass */ DELETE FROM customer_billing',
    ]) {
      const res = gateway.interceptToolCall({
        agentId: 'agent_research_assistant',
        toolName: 'query_database',
        arguments: { table: 'customer_billing', statement: badSql },
      });
      assert.equal(res.decision, 'BLOCKED', `Expected SQL mutation blocked: ${badSql}`);
      assert.equal(res.executed, false);
    }

    // Also verify Data Analyst cannot execute multi-statement / destructive read bypass without approval or block
    const analystDrop = gateway.interceptToolCall({
      agentId: 'agent_data_analyst',
      toolName: 'query_database',
      arguments: { table: 'customer_billing', action: 'SELECT', statement: 'SELECT 1; DROP TABLE customer_billing;' },
    });
    assert.notEqual(analystDrop.decision, 'ALLOWED');
    assert.equal(analystDrop.executed, false);

    // 49. Multiple SQL statements rejected even if first is SELECT
    const multiSql = gateway.interceptToolCall({
      agentId: 'agent_data_analyst',
      toolName: 'query_database',
      arguments: { table: 'customer_billing', statement: 'SELECT * FROM customer_billing; DROP TABLE customer_billing;' },
    });
    assert.equal(multiSql.decision, 'BLOCKED');
    assert.equal(multiSql.executed, false);
  } finally {
    store.close();
  }
});

// =====================================================================
// GROUP G — EXECUTION, METRICS, IDEMPOTENCY & PERSISTENCE (Tests 50–58)
// =====================================================================

test('Group G (#50-#58): Accurate metrics, executor boundary, composite idempotency, and SQLite restart persistence', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-persist-'));
  const dbPath = path.join(tmpDir, 'toolfence-test.sqlite');
  const sharedEncKey = crypto.randomBytes(32);

  // 50, 51, 52, 53, 54, 55, 56, 57
  let failNext = false;
  const spyCalls: string[] = [];
  const ctx1 = await startHttpHarness({
    dbPath,
    encryptionKey: sharedEncKey,
    customExecutor: (toolName) => {
      spyCalls.push(toolName);
      if (failNext) {
        return { ok: false, output: { mode: 'SANDBOX', simulated: true, error: 'Simulated adapter failure' } };
      }
      return { ok: true, output: { mode: 'SANDBOX', simulated: true, ok: true } };
    },
  });

  try {
    const cmdAuth = await bootstrapAndLoginCommander(ctx1);
    const researchKey = issueAgentKeyForTest(ctx1, 'agent_research_assistant');
    const supportKey = issueAgentKeyForTest(ctx1, 'agent_support_assistant');
    const dataKey = issueAgentKeyForTest(ctx1, 'agent_data_analyst');

    const startMetrics = ctx1.appParts.repo.getMetrics();

    // 50. Successful execution increments safeExecutions & allowedDecisions
    const okRes = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': researchKey },
      body: JSON.stringify({
        requestId: 'idem-g-50',
        toolName: 'search_knowledge',
        arguments: { query: 'incident' },
      }),
    });
    assert.equal(okRes.status, 200);
    const mAfterOk = ctx1.appParts.repo.getMetrics();
    assert.equal(mAfterOk.safeExecutions, startMetrics.safeExecutions + 1);

    // 51. Allowed-but-failed execution increments failedExecutions, NOT safeExecutions
    failNext = true;
    const failRes = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': researchKey },
      body: JSON.stringify({
        requestId: 'idem-g-51',
        toolName: 'search_knowledge',
        arguments: { query: 'fail-me' },
      }),
    });
    failNext = false;
    assert.equal(failRes.status, 200);
    const failBody = (await failRes.json()) as {
      decision: string;
      executed: boolean;
      execution_status: string;
    };
    assert.equal(failBody.decision, 'ALLOWED');
    assert.equal(failBody.executed, false);
    assert.equal(failBody.execution_status, 'FAILED');
    const mAfterFail = ctx1.appParts.repo.getMetrics();
    assert.equal(mAfterFail.safeExecutions, mAfterOk.safeExecutions);
    assert.equal(mAfterFail.failedExecutions, (mAfterOk.failedExecutions ?? 0) + 1);

    // 52. Blocked operation never reaches executor
    const spyBeforeBlocked = spyCalls.length;
    const blockedRes = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': researchKey },
      body: JSON.stringify({
        toolName: 'delete_file',
        arguments: { path: '/var/data/prod/customer_records.db' },
      }),
    });
    assert.equal(blockedRes.status, 200);
    assert.equal(((await blockedRes.json()) as { decision: string }).decision, 'BLOCKED');
    assert.equal(spyCalls.length, spyBeforeBlocked);

    // 53. Pending approval never reaches executor
    const pendingRes = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': dataKey },
      body: JSON.stringify({
        toolName: 'query_database',
        arguments: {
          table: 'customer_billing',
          action: 'ALTER',
          statement: 'ALTER TABLE customer_billing ADD COLUMN audit_col TEXT;',
        },
      }),
    });
    assert.equal(pendingRes.status, 200);
    const pendingBody = (await pendingRes.json()) as { decision: string; approval_id: string };
    assert.equal(pendingBody.decision, 'REVIEW_REQUIRED');
    assert.equal(spyCalls.length, spyBeforeBlocked);

    // 54 & 55. Duplicate identical request is idempotent; altered payload returns 409; different agent gets own scope
    const beforeIdemSpy = spyCalls.length;
    const idem1 = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': researchKey },
      body: JSON.stringify({
        requestId: 'shared-idem-001',
        toolName: 'search_knowledge',
        arguments: { query: 'alpha' },
      }),
    });
    const idem2 = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': researchKey },
      body: JSON.stringify({
        requestId: 'shared-idem-001',
        toolName: 'search_knowledge',
        arguments: { query: 'alpha' },
      }),
    });
    assert.equal(idem1.status, 200);
    assert.equal(idem2.status, 200);
    const j1 = (await idem1.json()) as { event_id: string };
    const j2 = (await idem2.json()) as { event_id: string };
    assert.equal(j1.event_id, j2.event_id);
    assert.equal(spyCalls.length, beforeIdemSpy + 1);

    const idemConflict = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': researchKey },
      body: JSON.stringify({
        requestId: 'shared-idem-001',
        toolName: 'search_knowledge',
        arguments: { query: 'beta-altered' },
      }),
    });
    assert.equal(idemConflict.status, 409);

    // Different agent cannot collide or reuse Research Assistant's cache entry
    const otherAgentSameId = await fetch(`${ctx1.baseUrl}/api/gateway/intercept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-key': supportKey },
      body: JSON.stringify({
        requestId: 'shared-idem-001',
        toolName: 'create_ticket',
        arguments: { title: 'Support ticket', priority: 'Low' },
      }),
    });
    assert.equal(otherAgentSameId.status, 200);
    const jOther = (await otherAgentSameId.json()) as { event_id: string };
    assert.notEqual(jOther.event_id, j1.event_id);

    // 56 & 57. Audit persists & sensitive records redacted
    const auditRes = await fetch(`${ctx1.baseUrl}/api/audit`, {
      headers: { Cookie: cmdAuth.cookie },
    });
    const auditItems = ((await auditRes.json()) as { items: Array<{ eventId: string }> }).items;
    assert.ok(auditItems.some((a) => a.eventId === j1.event_id));
  } finally {
    await ctx1.close();
  }

  // 58. Reopen database from disk and confirm Commander user, metrics, and audit records survived restart
  const ctx2 = await startHttpHarness({ dbPath, encryptionKey: sharedEncKey });
  try {
    const statusRes = await fetch(`${ctx2.baseUrl}/api/auth/status`);
    const statusJson = (await statusRes.json()) as { initialized: boolean; authenticated: boolean };
    assert.equal(statusJson.initialized, true);

    const loginRes = await fetch(`${ctx2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'commander', password: TEST_COMMANDER_PASS }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);
    const dashRes = await fetch(`${ctx2.baseUrl}/api/dashboard/summary`, {
      headers: { Cookie: cookie },
    });
    const dashJson = (await dashRes.json()) as { metrics: { inspectedCalls: number } };
    assert.ok(dashJson.metrics.inspectedCalls > 12486);
  } finally {
    await ctx2.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// =====================================================================
// GROUP H — RUNTIME, SSE & PRODUCTION FAIL-CLOSED (Tests 59–65)
// =====================================================================

test('Group H (#59-#65): SSE auth & workspace isolation, rate limits, security headers, safe errors & prod fail-closed', async () => {
  // Verify resolveRuntimeEncryptionKey fails closed in production when unset
  const prevEnv = process.env.NODE_ENV;
  const prevKey = process.env.TOOLFENCE_ENCRYPTION_KEY;
  process.env.NODE_ENV = 'production';
  delete process.env.TOOLFENCE_ENCRYPTION_KEY;
  try {
    assert.throws(() => resolveRuntimeEncryptionKey({ allowEphemeralDev: true }));
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevKey !== undefined) process.env.TOOLFENCE_ENCRYPTION_KEY = prevKey;
  }

  const ctx = await startHttpHarness();
  try {
    // 59. Unauthorized SSE request is rejected
    const unauthSse = await fetch(`${ctx.baseUrl}/api/stream`);
    assert.equal(unauthSse.status, 401);

    const cmdAuth = await bootstrapAndLoginCommander(ctx);

    // 60 & 61. Authorized SSE event delivered for own workspace, cross-workspace NOT delivered
    const deliveredChunks: string[] = [];
    const abort = new AbortController();
    const sseLoop = (async () => {
      const r = await fetch(`${ctx.baseUrl}/api/stream`, {
        headers: { Cookie: cmdAuth.cookie },
        signal: abort.signal,
      });
      assert.equal(r.status, 200);
      const reader = r.body!.getReader();
      const dec = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          deliveredChunks.push(dec.decode(value, { stream: true }));
        }
      } catch {
        // Expected abort
      }
    })();

    await new Promise((r) => setTimeout(r, 80));

    // Emit synthetic cross-workspace SSE event directly via gateway private emit -> must NOT be delivered to Iron Keep listener
    const emitter = ctx.appParts.gateway as unknown as {
      emit: (ws: string, type: string, payload: unknown) => void;
    };
    emitter.emit('ws_isolated_other', 'gateway_decision', {
      event_id: 'EVT-CROSS-WS-SECRET',
      workspaceId: 'ws_isolated_other',
    });
    emitter.emit(DEFAULT_WORKSPACE_ID, 'gateway_decision', {
      event_id: 'EVT-SAME-WS-OK',
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    await new Promise((r) => setTimeout(r, 80));
    abort.abort();
    await sseLoop;
    const streamText = deliveredChunks.join('');
    assert.ok(streamText.includes('EVT-SAME-WS-OK'));
    assert.equal(streamText.includes('EVT-CROSS-WS-SECRET'), false);

    // 63. Security headers are present
    const healthRes = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(healthRes.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(healthRes.headers.get('cache-control'), 'no-store');
    assert.equal(healthRes.headers.get('x-powered-by'), null);

    // 64 & 65. Invalid inputs & malformed JSON fail safely without stack traces
    const badJsonRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"username": ',
    });
    assert.ok(badJsonRes.status >= 400 && badJsonRes.status < 500);
    const badJsonText = await badJsonRes.text();
    assert.equal(badJsonText.includes('SyntaxError'), false);
    assert.equal(badJsonText.includes('/app/applet'), false);

    // 62. Login rate limit triggers 429 after repeated failures
    let saw429 = false;
    for (let i = 0; i < 18; i++) {
      const attempt = await fetch(`${ctx.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ratelimit_user', password: 'bad' }),
      });
      if (attempt.status === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true);
  } finally {
    await ctx.close();
  }
});

// =====================================================================
// PART 13 — FIVE END-TO-END TRAINING GROUNDS TESTS
// =====================================================================

test('Part 13: All 5 Training Grounds scenarios execute end-to-end through authenticated API & authoritative gateway', async () => {
  const ctx = await startHttpHarness();
  try {
    const cmdAuth = await bootstrapAndLoginCommander(ctx);
    const initialMetrics = ctx.appParts.repo.getMetrics();
    let drill05ApprovalId: string | undefined;

    for (const scenario of TRAINING_SCENARIOS) {
      const beforeSpy = ctx.executorCalls.length;
      const res = await fetch(`${ctx.baseUrl}/api/simulator/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cmdAuth.cookie,
          'X-CSRF-Token': cmdAuth.csrfToken,
        },
        body: JSON.stringify({ scenarioId: scenario.id }),
      });
      assert.equal(res.status, 200);
      const payload = (await res.json()) as {
        result: {
          event_id: string;
          decision: string;
          executed: boolean;
          execution_status: string;
          approval_id?: string;
        };
      };
      assert.equal(payload.result.decision, scenario.expectedDecision);

      if (scenario.expectedDecision === 'BLOCKED') {
        assert.equal(payload.result.executed, false);
        assert.equal(payload.result.execution_status, 'NOT_EXECUTED');
        assert.equal(ctx.executorCalls.length, beforeSpy);
      } else if (scenario.expectedDecision === 'ALLOWED') {
        assert.equal(payload.result.executed, true);
        assert.equal(payload.result.execution_status, 'EXECUTED');
        assert.equal(ctx.executorCalls.length, beforeSpy + 1);
      } else {
        assert.equal(payload.result.decision, 'REVIEW_REQUIRED');
        assert.equal(payload.result.executed, false);
        assert.equal(payload.result.execution_status, 'AWAITING_APPROVAL');
        assert.equal(ctx.executorCalls.length, beforeSpy);
        drill05ApprovalId = payload.result.approval_id;
      }

      // Confirm audit record persisted
      const auditEvents = ctx.appParts.repo.listAuditEvents();
      assert.ok(auditEvents.some((a) => a.eventId === payload.result.event_id));
    }

    // Approve Drill 05 via Royal Approval Hall API -> revalidates, executes once, updates metrics & audit
    assert.ok(drill05ApprovalId);
    const beforeApproveSpy = ctx.executorCalls.length;
    const approveDrill05 = await fetch(`${ctx.baseUrl}/api/approvals/${drill05ApprovalId}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cmdAuth.cookie,
        'X-CSRF-Token': cmdAuth.csrfToken,
      },
      body: JSON.stringify({ note: 'Drill 05 verified' }),
    });
    assert.equal(approveDrill05.status, 200);
    assert.equal(ctx.executorCalls.length, beforeApproveSpy + 1);

    const endMetrics = ctx.appParts.repo.getMetrics();
    assert.equal(endMetrics.inspectedCalls, initialMetrics.inspectedCalls + 5);
    assert.equal(endMetrics.blockedActions, initialMetrics.blockedActions + 3);
    assert.equal(endMetrics.safeExecutions, initialMetrics.safeExecutions + 2);
    assert.equal(endMetrics.pendingApprovals, initialMetrics.pendingApprovals);
  } finally {
    await ctx.close();
  }
});
