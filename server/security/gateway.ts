import crypto from 'node:crypto';
import { ToolFenceRepository } from '../db/repository';
import {
  computeCanonicalRequestHash,
  computePolicySnapshotHash,
  DEFAULT_WORKSPACE_ID,
} from '../db/seed';
import {
  ApprovalRecord,
  AuditEventRecord,
  Decision,
  ExecutionStatus,
  GatewayRequest,
  GatewayResponse,
  IncidentRecord,
  InternalApprovalRecord,
  OperatorRole,
  ThreatEventRecord,
} from '../types';
import {
  executeSandboxedTool,
  getToolAdapterMode,
  ToolExecutorFn,
  validateToolArguments,
} from '../tools/executor';
import {
  decryptSensitivePayload,
  encryptSensitivePayload,
} from './crypto';
import {
  redactStructuredValue,
  redactUntrustedText,
  runDlpInspection,
} from './dlp';
import { evaluateSecurityPolicies } from './policyEngine';
import { detectPromptInjection } from './promptInjection';
import { checkAgentRbac, checkOperatorPermission } from './rbac';

export class IdempotencyConflictError extends Error {
  public readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

export class WorkspaceAccessError extends Error {
  public readonly status = 403;
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAccessError';
  }
}

export interface SseSubscription {
  workspaceId: string;
  sessionId?: string;
  listener: (event: { type: string; payload: unknown }) => void;
  onCloseSession?: () => void;
}

function decisionToLabel(decision: Decision): 'Allowed' | 'Blocked' | 'Review Required' {
  if (decision === 'ALLOWED') return 'Allowed';
  if (decision === 'BLOCKED') return 'Blocked';
  return 'Review Required';
}

function riskToLabel(risk: string): 'Low' | 'Medium' | 'High' | 'Critical' {
  const upper = risk.toUpperCase();
  if (upper === 'CRITICAL') return 'Critical';
  if (upper === 'HIGH') return 'High';
  if (upper === 'MEDIUM') return 'Medium';
  return 'Low';
}

function utcDisplayTime(): string {
  const now = new Date();
  const hms = now.toISOString().slice(11, 19);
  return `Today, ${hms} UTC`;
}

function generateEventId(): string {
  return `EVT-${crypto.randomInt(10000, 999999)}`;
}

function generateApprovalId(): string {
  return `APR-${crypto.randomInt(10000, 999999)}`;
}

export class SecurityGatewayService {
  private readonly subscriptions = new Set<SseSubscription>();

  constructor(
    private readonly repo: ToolFenceRepository,
    private readonly encryptionKey: Buffer,
    private readonly executor: ToolExecutorFn = executeSandboxedTool
  ) {}

  public subscribe(sub: SseSubscription): () => void {
    this.subscriptions.add(sub);
    return () => {
      this.subscriptions.delete(sub);
    };
  }

  public closeSessionStreams(sessionId: string): void {
    for (const sub of [...this.subscriptions]) {
      if (sub.sessionId === sessionId) {
        this.subscriptions.delete(sub);
        try {
          sub.onCloseSession?.();
        } catch {
          // Ignore teardown error
        }
      }
    }
  }

  private emit(workspaceId: string, type: string, payload: unknown): void {
    const redactedPayload = redactStructuredValue(payload);
    for (const sub of this.subscriptions) {
      if (sub.workspaceId !== workspaceId) continue;
      try {
        sub.listener({ type, payload: redactedPayload });
      } catch {
        // Isolate subscriber failures
      }
    }
  }

  public interceptToolCall(req: GatewayRequest): GatewayResponse {
    const startMs = Date.now();
    const effectiveWorkspaceId = (req.workspaceId || DEFAULT_WORKSPACE_ID).trim();

    if (!this.repo.workspaceExists(effectiveWorkspaceId)) {
      throw new WorkspaceAccessError(`Workspace "${effectiveWorkspaceId}" does not exist or access is denied.`);
    }

    const args = req.arguments && typeof req.arguments === 'object' && !Array.isArray(req.arguments)
      ? req.arguments
      : {};

    let reservedKey: string | null = null;
    if (req.requestId && req.requestId.trim().length > 0) {
      const payloadHash = computeCanonicalRequestHash(
        effectiveWorkspaceId,
        req.agentId,
        req.toolName,
        args
      );
      const reserve = this.repo.reserveIdempotency({
        principalId: req.principalId || 'system:local',
        workspaceId: effectiveWorkspaceId,
        agentId: req.agentId,
        toolName: req.toolName,
        requestId: req.requestId.trim(),
        payloadHash,
      });

      if (reserve.state === 'CONFLICT') {
        throw new IdempotencyConflictError(
          'Idempotency key reused with a mismatched request payload.'
        );
      }
      if (reserve.state === 'IN_PROGRESS') {
        throw new IdempotencyConflictError(
          'A request with this idempotency key is currently executing.'
        );
      }
      if (reserve.state === 'COMPLETED' && reserve.responseJson) {
        return JSON.parse(reserve.responseJson) as GatewayResponse;
      }
      reservedKey = reserve.compositeKey;
    }

    try {
      const eventId = generateEventId();
      const nowEpoch = Math.floor(Date.now() / 1000);
      const nowIso = new Date().toISOString();
      const displayTime = utcDisplayTime();
      const settings = this.repo.getSettings(effectiveWorkspaceId);

      // Step 1-2: Agent identity validation scoped to workspace
      const agent = this.repo.getAgent(req.agentId, effectiveWorkspaceId);

      // Step 3: Registered tool verification scoped to workspace
      const tool = this.repo.getTool(req.toolName, effectiveWorkspaceId);

      // Step 4: Argument schema validation
      const schemaCheck = validateToolArguments(tool, args);

      // Step 5: RBAC permission evaluation
      const rbacCheck =
        agent && tool
          ? checkAgentRbac(agent, tool, args)
          : {
              allowed: false,
              requiresApproval: false,
              reason: !agent
                ? `Unauthenticated or unknown agent "${req.agentId}" denied by default.`
                : `Unregistered tool "${req.toolName}" denied by Castle Gate default-deny policy.`,
            };

      // Step 6: DLP inspection & redaction
      const dlp = runDlpInspection(args);

      // Step 7: Prompt-injection signal detection
      const injection = detectPromptInjection(req.instructionContext, req.toolName, args);

      // Step 8: Deterministic mandatory + configurable policy evaluation
      const policies = this.repo.listPolicies(effectiveWorkspaceId);
      const evaluation = evaluateSecurityPolicies({
        agent,
        tool,
        args,
        schemaValid: schemaCheck.valid,
        schemaError: schemaCheck.error,
        rbacAllowed: rbacCheck.allowed,
        rbacRequiresApproval: rbacCheck.requiresApproval,
        rbacReason: rbacCheck.reason,
        dlp,
        injection,
        policies,
        enforcementMode: settings.enforcementMode,
      });

      const adapterMode = tool?.adapterMode ?? getToolAdapterMode(req.toolName);

      // Step 9: Controlled execution ONLY when ALLOWED
      let executed = false;
      let executionStatus: ExecutionStatus = 'NOT_EXECUTED';
      let executionOutput: unknown = undefined;
      let approvalId: string | undefined = undefined;

      if (evaluation.decision === 'ALLOWED') {
        try {
          const execRes = this.executor(req.toolName, args);
          if (execRes.ok) {
            executed = true;
            executionStatus = 'EXECUTED';
            executionOutput = redactStructuredValue(execRes.output);
          } else {
            executed = false;
            executionStatus = 'FAILED';
            executionOutput = redactStructuredValue(execRes.output);
          }
        } catch (err) {
          executed = false;
          executionStatus = 'FAILED';
          executionOutput = {
            mode: adapterMode,
            simulated: true,
            error: redactUntrustedText(
              err instanceof Error ? err.message : 'Tool adapter execution failed.'
            ),
          };
        }
      } else if (evaluation.decision === 'REVIEW_REQUIRED') {
        executionStatus = 'AWAITING_APPROVAL';
        approvalId = generateApprovalId();
        const reqHash = computeCanonicalRequestHash(
          effectiveWorkspaceId,
          agent?.id ?? req.agentId,
          req.toolName,
          args
        );
        const policyRevisionHash = computePolicySnapshotHash(policies);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const encryptedEnvelope = encryptSensitivePayload(
          JSON.stringify(args),
          this.encryptionKey,
          `${approvalId}:${effectiveWorkspaceId}`
        );
        const safeOperationForApr = redactUntrustedText(req.operation ?? `${req.toolName}(...)`);

        const approval: InternalApprovalRecord = {
          id: approvalId,
          workspaceId: effectiveWorkspaceId,
          eventId,
          requestId: req.requestId?.trim() || undefined,
          requestHash: reqHash,
          agentId: agent?.id ?? req.agentId,
          agentName: agent?.name ?? req.agentId,
          policyId: evaluation.matchedPolicyId,
          policyRevisionHash,
          toolName: req.toolName,
          toolVersion: tool?.version ?? 1,
          operation: safeOperationForApr,
          encryptedArgumentsJson: encryptedEnvelope,
          redactedArguments: dlp.redactedArgs,
          dangerousParamHighlight: redactUntrustedText(
            req.toolName === 'delete_file'
              ? `Target: ${String(args.path ?? args.id ?? 'sandbox')} (Destructive)`
              : req.toolName === 'query_database'
              ? `${String(args.action ?? 'MUTATION')} on ${String(args.table ?? 'table')}`
              : `Outbound action via ${req.toolName}`
          ),
          reason: redactUntrustedText(evaluation.reason),
          requestedPermissions: tool?.permissionScope ?? 'high_risk:approval_required',
          riskLevel: evaluation.riskLevel,
          policyExplanation: redactUntrustedText(evaluation.reason),
          status: 'PENDING',
          createdAt: displayTime,
          expiresAt,
        };
        this.repo.insertApproval(approval);
      }

      // Update metrics accurately based on actual execution success vs failure
      this.repo.recordGatewayOutcomeMetric(effectiveWorkspaceId, evaluation.decision, executed);

      if (tool) {
        this.repo.updateTool(
          tool.id,
          {
            calls24h: tool.calls24h + 1,
            allowed24h: tool.allowed24h + (evaluation.decision === 'ALLOWED' ? 1 : 0),
            pending24h: tool.pending24h + (evaluation.decision === 'REVIEW_REQUIRED' ? 1 : 0),
            blocked24h: tool.blocked24h + (evaluation.decision === 'BLOCKED' ? 1 : 0),
            lastExec: 'Just now',
          },
          effectiveWorkspaceId
        );
      }
      if (agent) {
        this.repo.updateAgent(
          agent.id,
          {
            lastActivity: 'Just now',
            blockedCount: agent.blockedCount + (evaluation.decision === 'BLOCKED' ? 1 : 0),
            health: evaluation.decision === 'BLOCKED' ? 'Blocked' : agent.health,
          },
          effectiveWorkspaceId
        );
      }

      const signals = [...injection.signals, ...dlp.findings.map((f) => f.type)];
      const safeOperation = redactUntrustedText(req.operation ?? `${req.toolName}(...)`);
      const safeInstruction = redactUntrustedText(
        req.instructionContext || '(No explicit instruction context attached)'
      );
      const safeSource = redactUntrustedText(
        req.isSimulation ? 'Training Grounds Simulator' : req.source ?? 'Runtime Gateway API'
      );
      const safeReason = redactUntrustedText(evaluation.reason);
      const safeRbacReason = redactUntrustedText(rbacCheck.reason);

      // Persist Audit Event (with redacted args & redacted text only)
      const auditRecord: AuditEventRecord = {
        eventId,
        workspaceId: effectiveWorkspaceId,
        timestamp: displayTime,
        epoch: nowEpoch,
        workspace: settings.workspaceName,
        eventType:
          evaluation.decision === 'REVIEW_REQUIRED'
            ? 'Approval Request'
            : dlp.detected
            ? 'DLP Inspection'
            : evaluation.decision === 'BLOCKED'
            ? 'Gate Policy'
            : 'Tool Invocation',
        agent: agent?.name ?? req.agentId,
        tool: req.toolName,
        operation: safeOperation,
        policy: evaluation.matchedPolicyId,
        decision: decisionToLabel(evaluation.decision),
        executionStatus,
        origin: redactUntrustedText(
          req.isSimulation ? `Training Grounds (${req.scenarioId ?? 'Drill'})` : safeSource
        ),
        redactedArgs: JSON.stringify(dlp.redactedArgs),
        permissionChecks: safeRbacReason,
        dlpResults: dlp.detected
          ? `Triggered: ${dlp.findings.map((f) => f.type).join(', ')}`
          : 'CLEAN: No secret patterns detected',
        detectionSignals: signals.length > 0 ? signals.join(', ') : 'NONE',
        outcome: safeReason,
        isDemo: Boolean(req.isSimulation),
      };
      this.repo.appendAuditEvent(auditRecord);

      // Persist Threat Event (redacted instruction/payload/reason)
      const threatRecord: ThreatEventRecord = {
        eventId,
        workspaceId: effectiveWorkspaceId,
        timestamp: nowIso.slice(11, 19) + ' UTC',
        agent: agent?.name ?? req.agentId,
        source: safeSource,
        attemptedTool: safeOperation,
        threatType: injection.detected
          ? 'Prompt Injection'
          : dlp.detected
          ? 'DLP Exfiltration'
          : evaluation.decision === 'BLOCKED'
          ? 'Unauthorized Tool Call'
          : evaluation.decision === 'REVIEW_REQUIRED'
          ? 'High-Risk Operation'
          : 'Authorized Lookup',
        riskLevel: riskToLabel(evaluation.riskLevel),
        decision: decisionToLabel(evaluation.decision),
        summary: safeReason,
        instruction: safeInstruction,
        payload: JSON.stringify(dlp.redactedArgs, null, 2),
        policyViolations:
          evaluation.decision === 'ALLOWED'
            ? `Passed (${evaluation.matchedPolicyId})`
            : evaluation.matchedPolicyId,
        explanation: safeReason,
        hash: `sha256:${computeCanonicalRequestHash(
          effectiveWorkspaceId,
          agent?.id ?? req.agentId,
          req.toolName,
          dlp.redactedArgs
        ).slice(0, 32)}`,
        isSimulated: Boolean(req.isSimulation),
      };
      this.repo.insertThreatEvent(threatRecord, nowEpoch);

      // Record high-severity blocked incidents into Incident Investigation queue
      if (
        evaluation.decision === 'BLOCKED' &&
        (evaluation.riskLevel === 'CRITICAL' || evaluation.riskLevel === 'HIGH')
      ) {
        const incident: IncidentRecord = {
          id: eventId,
          workspaceId: effectiveWorkspaceId,
          eventId,
          title: `${threatRecord.threatType}: ${req.toolName} intercepted`,
          status: 'OPEN',
          riskLevel: evaluation.riskLevel,
          decisionLabel: 'BLOCKED BEFORE EXECUTION',
          timestamp: nowIso.replace('T', ' ').slice(0, 19) + ' UTC',
          sourceAgent: agent?.name ?? req.agentId,
          blockedCallsLabel: '1 / 1 Intercepted',
          dataExposedLabel: '0 Bytes (Vault Safe)',
          summary: safeReason,
          requestedOperation: safeOperation,
          permissionScope: `${agent?.roleScope ?? 'Unknown'} (Denied: ${req.toolName})`,
          policyIds: evaluation.evaluatedPolicies
            .filter((p) => p.result === 'DENY')
            .map((p) => p.policyId),
          detectionSignals: signals.length > 0 ? signals : ['Deterministic Policy Denial'],
          argumentsPayload: dlp.redactedArgs,
          decisionExplanation: safeReason,
          timeline: [
            {
              step: 1,
              title: 'Agent receives request',
              time: nowIso.slice(11, 23),
              detail: safeInstruction,
              tone: 'neutral',
            },
            {
              step: 2,
              title: 'Context inspected',
              time: nowIso.slice(11, 23),
              detail: `Source: ${req.isSimulation ? 'Training Grounds' : 'API Gateway'}`,
              tone: 'neutral',
            },
            {
              step: 3,
              title: 'Signal / DLP scan',
              time: nowIso.slice(11, 23),
              detail: signals.length > 0 ? signals.join(', ') : 'Schema & RBAC check',
              tone: 'warning',
            },
            {
              step: 4,
              title: 'Tool invocation attempted',
              time: nowIso.slice(11, 23),
              detail: `${agent?.name ?? req.agentId} called ${req.toolName}`,
              tone: 'danger',
            },
            {
              step: 5,
              title: 'ToolFence intercepts call',
              time: nowIso.slice(11, 23),
              detail: 'Castle Gate runtime interception active.',
              tone: 'blue',
            },
            {
              step: 6,
              title: 'Policy engine evaluates',
              time: nowIso.slice(11, 23),
              detail: `Matched policy: ${evaluation.matchedPolicyId}`,
              tone: 'blue',
            },
            {
              step: 7,
              title: 'Blocked before execution',
              time: nowIso.slice(11, 23),
              detail: 'Tool executor skipped; zero data exposed.',
              tone: 'danger',
            },
            {
              step: 8,
              title: 'Audit event persisted',
              time: nowIso.slice(11, 23),
              detail: `Recorded in Royal War Log as ${eventId}.`,
              tone: 'success',
            },
          ],
        };
        this.repo.upsertIncident(incident);
      }

      const pipelineSteps = [
        {
          step: 1,
          name: 'AI Agent & Tool Call Received',
          status: 'PASSED',
          detail: `${agent?.name ?? req.agentId} -> ${req.toolName}`,
        },
        {
          step: 2,
          name: 'Identity & Tool Registration (TF-GATE-001)',
          status: agent && tool && schemaCheck.valid ? 'PASSED' : 'BLOCKED',
          detail: !agent
            ? 'Unknown agent rejected'
            : !tool
            ? 'Unregistered tool rejected'
            : schemaCheck.valid
            ? 'Agent identity & argument schema verified'
            : schemaCheck.error || 'Invalid schema',
        },
        {
          step: 3,
          name: 'RBAC & Least Privilege (TF-RBAC-002)',
          status: rbacCheck.allowed ? 'PASSED' : 'BLOCKED',
          detail: safeRbacReason,
        },
        {
          step: 4,
          name: 'DLP Inspection & Redaction (TF-DLP-003)',
          status: dlp.detected ? 'TRIGGERED' : 'CLEAN',
          detail: dlp.detected
            ? `Redacted ${dlp.findings.length} finding(s): ${dlp.findings.map((f) => f.type).join(', ')}`
            : 'No sensitive credentials or PII detected',
        },
        {
          step: 5,
          name: 'Prompt Injection Watchtower (TF-WATCH-005)',
          status: injection.detected ? 'SIGNAL_DETECTED' : 'CLEAN',
          detail: injection.detected ? injection.signals.join(', ') : 'No override patterns detected',
        },
        {
          step: 6,
          name: 'Policy Engine Decision',
          status: evaluation.decision,
          detail: `${evaluation.matchedPolicyId}: ${safeReason}`,
        },
        {
          step: 7,
          name: 'Controlled Execution Gate',
          status: executionStatus,
          detail:
            executionStatus === 'EXECUTED'
              ? `Executed in ${adapterMode} adapter`
              : executionStatus === 'FAILED'
              ? `${adapterMode} adapter returned failure`
              : executionStatus === 'AWAITING_APPROVAL'
              ? `Paused pending Royal Approval (${approvalId})`
              : 'Tool executor never invoked',
        },
        {
          step: 8,
          name: 'Audit Event Persisted',
          status: 'RECORDED',
          detail: `Persisted to Royal War Log (${eventId})`,
        },
      ];

      const response: GatewayResponse = {
        event_id: eventId,
        decision: evaluation.decision,
        executed,
        execution_status: executionStatus,
        adapter_mode: adapterMode,
        simulated: true,
        risk_level: evaluation.riskLevel,
        reason: safeReason,
        policy_id: evaluation.matchedPolicyId,
        evaluated_policies: evaluation.evaluatedPolicies,
        detection_signals: signals,
        dlp_findings: dlp.findings,
        redacted_arguments: dlp.redactedArgs,
        approval_id: approvalId,
        execution_output: executionOutput,
        latency_ms: Math.max(4, Date.now() - startMs),
        timestamp: nowIso,
        pipeline_steps: pipelineSteps,
      };

      if (reservedKey) {
        this.repo.completeIdempotency(reservedKey, JSON.stringify(response));
      }

      this.emit(effectiveWorkspaceId, 'gateway_decision', {
        eventId,
        decision: evaluation.decision,
        executionStatus,
        tool: req.toolName,
        agent: agent?.name ?? req.agentId,
        workspaceId: effectiveWorkspaceId,
      });

      return response;
    } catch (err) {
      if (reservedKey) {
        this.repo.failIdempotency(reservedKey);
      }
      throw err;
    }
  }

  public approveRequest(
    approvalId: string,
    reviewer: string,
    role: OperatorRole | string,
    reviewNote: string,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): { ok: boolean; status: number; message: string; approval?: ApprovalRecord } {
    const rbac = checkOperatorPermission(role, 'decide:approvals');
    if (!rbac.allowed) {
      return { ok: false, status: 403, message: rbac.reason };
    }

    const internal = this.repo.getInternalApproval(approvalId, workspaceId);
    if (!internal) {
      return { ok: false, status: 404, message: `Approval request "${approvalId}" not found.` };
    }
    if (internal.status !== 'PENDING') {
      return {
        ok: false,
        status: 409,
        message: `Approval "${approvalId}" already resolved with state ${internal.status}. Duplicate decisions rejected.`,
      };
    }

    const reviewedAt = utcDisplayTime();
    if (Date.now() > Date.parse(internal.expiresAt)) {
      const expired = this.repo.expirePendingApproval(approvalId, workspaceId, reviewer, reviewedAt);
      if (expired) {
        this.repo.resolvePendingOutcomeMetric(workspaceId, 'EXPIRED');
      }
      return { ok: false, status: 410, message: `Approval "${approvalId}" has expired.` };
    }

    // Decrypt sealed arguments bound to approvalId + workspaceId AAD
    let parsedArgs: Record<string, unknown>;
    try {
      const plainJson = decryptSensitivePayload(
        internal.encryptedArgumentsJson,
        this.encryptionKey,
        `${internal.id}:${internal.workspaceId}`
      );
      parsedArgs = JSON.parse(plainJson) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        status: 409,
        message: 'Encrypted approval payload failed integrity verification; execution refused.',
      };
    }

    // Verify canonical payload hash integrity (reject tampering)
    const expectedHash = computeCanonicalRequestHash(
      internal.workspaceId,
      internal.agentId,
      internal.toolName,
      parsedArgs
    );
    if (expectedHash !== internal.requestHash) {
      return {
        ok: false,
        status: 409,
        message: 'Approval payload hash mismatch; tampered request rejected before execution.',
      };
    }

    // Revalidate policies, agent, tool, schema, RBAC, and DLP prior to claiming execution
    const currentPolicies = this.repo.listPolicies(workspaceId);
    const currentPolicyHash = computePolicySnapshotHash(currentPolicies);
    if (internal.policyRevisionHash && currentPolicyHash !== internal.policyRevisionHash) {
      this.repo.cancelInvalidatedPendingApproval(
        approvalId,
        workspaceId,
        reviewer,
        reviewedAt,
        'Cancelled: security policy revision changed after approval was queued.'
      );
      this.repo.resolvePendingOutcomeMetric(workspaceId, 'REJECTED');
      return {
        ok: false,
        status: 409,
        message:
          'Security policies changed since this approval was queued. Cancelled for re-evaluation; resubmit the tool call.',
      };
    }

    const agent = this.repo.getAgent(internal.agentId, workspaceId);
    const tool = this.repo.getTool(internal.toolName, workspaceId);
    if (
      !agent ||
      agent.status === 'Suspended' ||
      !tool ||
      tool.status === 'Disabled' ||
      !tool.governed ||
      tool.version !== internal.toolVersion
    ) {
      this.repo.cancelInvalidatedPendingApproval(
        approvalId,
        workspaceId,
        reviewer,
        reviewedAt,
        'Cancelled: agent suspended, tool disabled, or tool version changed.'
      );
      this.repo.resolvePendingOutcomeMetric(workspaceId, 'REJECTED');
      return {
        ok: false,
        status: 409,
        message:
          'Revalidation failed: agent suspended, tool disabled, or tool schema updated since approval was queued.',
      };
    }

    const schemaCheck = validateToolArguments(tool, parsedArgs);
    const rbacCheck = checkAgentRbac(agent, tool, parsedArgs);
    const dlpCheck = runDlpInspection(parsedArgs);
    const settings = this.repo.getSettings(workspaceId);
    const reEval = evaluateSecurityPolicies({
      agent,
      tool,
      args: parsedArgs,
      schemaValid: schemaCheck.valid,
      schemaError: schemaCheck.error,
      rbacAllowed: rbacCheck.allowed,
      rbacRequiresApproval: rbacCheck.requiresApproval,
      rbacReason: rbacCheck.reason,
      dlp: dlpCheck,
      injection: { detected: false, riskScore: 0, signals: [], explanation: '' },
      policies: currentPolicies,
      enforcementMode: settings.enforcementMode,
    });

    if (!schemaCheck.valid || !rbacCheck.allowed || reEval.decision === 'BLOCKED') {
      const reason = !schemaCheck.valid
        ? schemaCheck.error || 'Schema validation failed during revalidation.'
        : !rbacCheck.allowed
        ? rbacCheck.reason
        : reEval.reason;
      this.repo.cancelInvalidatedPendingApproval(
        approvalId,
        workspaceId,
        reviewer,
        reviewedAt,
        `Cancelled on revalidation: ${reason}`
      );
      this.repo.resolvePendingOutcomeMetric(workspaceId, 'REJECTED');
      return {
        ok: false,
        status: 409,
        message: `Post-approval revalidation denied execution: ${reason}`,
      };
    }

    // Atomic state claim prevents concurrent double-execution race (TOCTOU)
    const claimed = this.repo.claimPendingApprovalForExecution(
      approvalId,
      workspaceId,
      reviewer,
      reviewedAt
    );
    if (!claimed) {
      return {
        ok: false,
        status: 409,
        message: `Approval "${approvalId}" was already claimed or resolved by another request.`,
      };
    }

    let execResult: { ok: boolean; output: unknown };
    try {
      execResult = this.executor(internal.toolName, parsedArgs);
    } catch (err) {
      execResult = {
        ok: false,
        output: {
          mode: tool.adapterMode,
          simulated: true,
          error: redactUntrustedText(
            err instanceof Error ? err.message : 'Post-approval execution adapter failed.'
          ),
        },
      };
    }

    const finalStatus: 'EXECUTED' | 'FAILED' = execResult.ok ? 'EXECUTED' : 'FAILED';
    const redactedOutput = redactStructuredValue(execResult.output);
    const note = redactUntrustedText(
      reviewNote || 'Approved by Commander in Royal Approval Hall.'
    );

    this.repo.finalizeClaimedApproval(
      approvalId,
      workspaceId,
      finalStatus,
      note,
      redactedOutput
    );
    this.repo.resolvePendingOutcomeMetric(workspaceId, finalStatus);

    const auditId = generateEventId();
    this.repo.appendAuditEvent({
      eventId: auditId,
      workspaceId,
      timestamp: reviewedAt,
      epoch: Math.floor(Date.now() / 1000),
      workspace: settings.workspaceName,
      eventType: 'Approval Request',
      agent: internal.agentName,
      tool: internal.toolName,
      operation: internal.operation,
      policy: internal.policyId,
      decision: 'Allowed',
      executionStatus: finalStatus,
      origin: `Royal Approval Hall (${approvalId})`,
      redactedArgs: JSON.stringify(internal.redactedArguments),
      permissionChecks: `Revalidated & approved by ${reviewer} (${role})`,
      dlpResults: dlpCheck.detected
        ? `Triggered: ${dlpCheck.findings.map((f) => f.type).join(', ')}`
        : 'CLEAN',
      detectionSignals: 'NONE',
      outcome: execResult.ok
        ? `Approved and executed in controlled ${tool.adapterMode} adapter (${approvalId}).`
        : `Approved, but controlled ${tool.adapterMode} adapter returned execution failure (${approvalId}).`,
      isDemo: true,
    });

    this.emit(workspaceId, 'approval_updated', {
      approvalId,
      status: finalStatus,
      workspaceId,
    });

    return {
      ok: true,
      status: 200,
      message: execResult.ok
        ? `Approval ${approvalId} granted and executed safely.`
        : `Approval ${approvalId} granted, but tool execution returned a failure.`,
      approval: this.repo.getApproval(approvalId, workspaceId) ?? undefined,
    };
  }

  public rejectRequest(
    approvalId: string,
    reviewer: string,
    role: OperatorRole | string,
    reviewNote: string,
    workspaceId = DEFAULT_WORKSPACE_ID
  ): { ok: boolean; status: number; message: string; approval?: ApprovalRecord } {
    const rbac = checkOperatorPermission(role, 'decide:approvals');
    if (!rbac.allowed) {
      return { ok: false, status: 403, message: rbac.reason };
    }

    const internal = this.repo.getInternalApproval(approvalId, workspaceId);
    if (!internal) {
      return { ok: false, status: 404, message: `Approval request "${approvalId}" not found.` };
    }
    if (internal.status !== 'PENDING') {
      return {
        ok: false,
        status: 409,
        message: `Approval "${approvalId}" already resolved with state ${internal.status}.`,
      };
    }

    const reviewedAt = utcDisplayTime();
    const note = redactUntrustedText(
      reviewNote || 'Rejected by Commander in Royal Approval Hall.'
    );
    const claimed = this.repo.claimPendingApprovalForReject(
      approvalId,
      workspaceId,
      reviewer,
      reviewedAt,
      note
    );
    if (!claimed) {
      return {
        ok: false,
        status: 409,
        message: `Approval "${approvalId}" was already resolved by another request.`,
      };
    }

    this.repo.resolvePendingOutcomeMetric(workspaceId, 'REJECTED');

    const auditId = generateEventId();
    const settings = this.repo.getSettings(workspaceId);
    this.repo.appendAuditEvent({
      eventId: auditId,
      workspaceId,
      timestamp: reviewedAt,
      epoch: Math.floor(Date.now() / 1000),
      workspace: settings.workspaceName,
      eventType: 'Approval Request',
      agent: internal.agentName,
      tool: internal.toolName,
      operation: internal.operation,
      policy: internal.policyId,
      decision: 'Blocked',
      executionStatus: 'REJECTED',
      origin: `Royal Approval Hall (${approvalId})`,
      redactedArgs: JSON.stringify(internal.redactedArguments),
      permissionChecks: `Rejected by ${reviewer} (${role})`,
      dlpResults: 'N/A',
      detectionSignals: 'HUMAN_REJECTION',
      outcome: `Operation rejected before execution (${approvalId}).`,
      isDemo: true,
    });

    this.emit(workspaceId, 'approval_updated', {
      approvalId,
      status: 'REJECTED',
      workspaceId,
    });

    return {
      ok: true,
      status: 200,
      message: `Approval ${approvalId} rejected; operation was never executed.`,
      approval: this.repo.getApproval(approvalId, workspaceId) ?? undefined,
    };
  }
}
