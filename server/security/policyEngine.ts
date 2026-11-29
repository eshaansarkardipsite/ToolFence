import {
  AgentRecord,
  Decision,
  DlpResult,
  PolicyEvaluationEntry,
  PolicyRecord,
  PromptInjectionResult,
  RiskLevel,
  ToolRecord,
} from '../types';

export interface PolicyEvaluationInput {
  agent: AgentRecord | null;
  tool: ToolRecord | null;
  args: Record<string, unknown>;
  schemaValid: boolean;
  schemaError?: string;
  rbacAllowed: boolean;
  rbacRequiresApproval: boolean;
  rbacReason: string;
  dlp: DlpResult;
  injection: PromptInjectionResult;
  policies: PolicyRecord[];
  enforcementMode: 'strict' | 'audit';
}

export interface PolicyEvaluationOutput {
  decision: Decision;
  riskLevel: RiskLevel;
  matchedPolicyId: string;
  reason: string;
  evaluatedPolicies: PolicyEvaluationEntry[];
}

const RISK_ORDER: Record<RiskLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function higherRisk(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

function matchesScope(scopeList: string[], target: string): boolean {
  if (!scopeList || scopeList.length === 0) return true;
  if (scopeList.includes('*') || scopeList.includes('ALL')) return true;
  return scopeList.some((s) => s.toLowerCase() === target.toLowerCase());
}

function detectMandatoryDlpViolation(
  toolName: string,
  dlp: DlpResult,
  injection: PromptInjectionResult
): { triggered: boolean; reason: string; severity: RiskLevel } {
  const hasVaultOrSecret = dlp.findings.some(
    (f) =>
      f.type === 'API_KEY_OR_SECRET_TOKEN' ||
      f.type === 'PRIVATE_KEY_MATERIAL' ||
      f.type === 'BEARER_OR_JWT_TOKEN' ||
      f.type === 'PASSWORD_OR_SECRET_ASSIGNMENT' ||
      f.type === 'VAULT_OR_RESTRICTED_SECRET_PATH' ||
      f.type === 'SENSITIVE_FIELD_VALUE' ||
      f.type === 'CONFIDENTIAL_PAYLOAD_CONTENT' ||
      f.type === 'SSN_IDENTIFIER'
  );

  const isExternalOutbound =
    (toolName === 'send_email' || toolName === 'send_message') &&
    dlp.findings.some((f) => f.type === 'EXTERNAL_SENSITIVE_EMAIL');

  const isReadOnlyApprovedDoc =
    toolName === 'search_knowledge' && !injection.detected && !hasVaultOrSecret;

  if ((hasVaultOrSecret || isExternalOutbound) && !isReadOnlyApprovedDoc) {
    const findingTypes = [...new Set(dlp.findings.map((f) => f.type))].join(', ');
    return {
      triggered: true,
      severity: dlp.severity,
      reason: `Secret Vault DLP triggered (${findingTypes}): sensitive credential, vault path, or unapproved external disclosure blocked before execution.`,
    };
  }

  return { triggered: false, severity: 'LOW', reason: '' };
}

export function evaluateSecurityPolicies(
  input: PolicyEvaluationInput
): PolicyEvaluationOutput {
  const sorted = [...input.policies].sort((a, b) => a.priority - b.priority);
  const evaluatedPolicies: PolicyEvaluationEntry[] = [];

  let mandatoryDenyTriggered: { policyId: string; reason: string; severity: RiskLevel } | null = null;
  let advisoryDenyTriggered: { policyId: string; reason: string; severity: RiskLevel } | null = null;
  let approvalTriggered: { policyId: string; reason: string; severity: RiskLevel } | null = null;
  let computedRisk: RiskLevel = 'LOW';

  if (input.dlp.detected) {
    computedRisk = higherRisk(computedRisk, input.dlp.severity);
  }
  if (input.injection.detected) {
    computedRisk = higherRisk(
      computedRisk,
      input.injection.riskScore >= 80 ? 'CRITICAL' : input.injection.riskScore >= 40 ? 'HIGH' : 'MEDIUM'
    );
  }
  if (input.tool) {
    const toolRisk = input.tool.risk.toUpperCase() as RiskLevel;
    if (toolRisk in RISK_ORDER) {
      computedRisk = higherRisk(computedRisk, toolRisk);
    }
  }

  const toolName = input.tool?.name ?? 'unknown';

  // UNCONDITIONAL MANDATORY SECURITY INVARIANTS (cannot be bypassed by disabling policies or enabling audit mode)
  if (!input.agent) {
    const reason = 'Unknown or unauthenticated agent identity rejected at Castle Gate.';
    mandatoryDenyTriggered = { policyId: 'TF-GATE-001', reason, severity: 'CRITICAL' };
    computedRisk = higherRisk(computedRisk, 'CRITICAL');
  } else if (input.agent.status === 'Suspended') {
    const reason = `Suspended agent "${input.agent.name}" rejected by mandatory identity guard.`;
    mandatoryDenyTriggered = { policyId: 'TF-GATE-001', reason, severity: 'CRITICAL' };
    computedRisk = higherRisk(computedRisk, 'CRITICAL');
  } else if (!input.tool || input.tool.status === 'Disabled' || !input.tool.governed) {
    const reason = !input.tool
      ? `Unregistered tool "${toolName}" denied by Castle Gate default-deny firewall.`
      : `Tool "${toolName}" is currently disabled or ungoverned at Castle Gate.`;
    mandatoryDenyTriggered = { policyId: 'TF-GATE-001', reason, severity: 'HIGH' };
    computedRisk = higherRisk(computedRisk, 'HIGH');
  } else if (!input.schemaValid) {
    const reason = `Argument schema validation failed: ${input.schemaError || 'Invalid payload'}.`;
    mandatoryDenyTriggered = { policyId: 'TF-GATE-001', reason, severity: 'HIGH' };
    computedRisk = higherRisk(computedRisk, 'HIGH');
  } else if (!input.rbacAllowed) {
    mandatoryDenyTriggered = {
      policyId: 'TF-RBAC-002',
      reason: input.rbacReason,
      severity: 'HIGH',
    };
    computedRisk = higherRisk(computedRisk, 'HIGH');
  } else {
    const mandatoryDlp = detectMandatoryDlpViolation(toolName, input.dlp, input.injection);
    if (mandatoryDlp.triggered) {
      mandatoryDenyTriggered = {
        policyId: 'TF-DLP-003',
        reason: mandatoryDlp.reason,
        severity: mandatoryDlp.severity,
      };
      computedRisk = higherRisk(computedRisk, mandatoryDlp.severity);
    }
  }

  const requiresMandatoryApproval =
    input.rbacRequiresApproval ||
    (input.tool !== null &&
      (input.tool.permission === 'Approval Required' ||
        toolName === 'delete_file' ||
        (toolName === 'send_email' && !(input.tool.allowUnvettedExternal ?? false))));

  // Evaluate configurable policies in priority order for full explainability & custom rules
  for (const policy of sorted) {
    if (!policy.enabled && !policy.mandatory) {
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'SKIPPED_DISABLED',
        reason: `Policy ${policy.id} is paused/disabled and not enforced.`,
      });
      continue;
    }

    const agentName = input.agent?.name ?? 'unknown';

    if (
      !policy.mandatory &&
      (!matchesScope(policy.applicableAgents, agentName) ||
        !matchesScope(policy.applicableTools, toolName))
    ) {
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: `Not targeted at ${agentName} / ${toolName}.`,
      });
      continue;
    }

    // 1. TF-GATE-001: Castle Gate (Mandatory)
    if (policy.id === 'TF-GATE-001') {
      if (!input.agent || input.agent.status === 'Suspended') {
        const reason = !input.agent
          ? 'Unknown or unauthenticated agent identity rejected at Castle Gate.'
          : `Suspended agent "${input.agent.name}" rejected at Castle Gate.`;
        evaluatedPolicies.push({ policyId: policy.id, policyName: policy.name, result: 'DENY', reason });
        mandatoryDenyTriggered ??= { policyId: policy.id, reason, severity: 'CRITICAL' };
        computedRisk = higherRisk(computedRisk, 'CRITICAL');
        continue;
      }
      if (!input.tool || input.tool.status === 'Disabled' || !input.tool.governed) {
        const reason = !input.tool
          ? `Unregistered tool "${toolName}" denied by Castle Gate default-deny firewall.`
          : `Tool "${toolName}" is currently disabled at Castle Gate.`;
        evaluatedPolicies.push({ policyId: policy.id, policyName: policy.name, result: 'DENY', reason });
        mandatoryDenyTriggered ??= { policyId: policy.id, reason, severity: 'HIGH' };
        computedRisk = higherRisk(computedRisk, 'HIGH');
        continue;
      }
      if (!input.schemaValid) {
        const reason = `Argument schema validation failed: ${input.schemaError || 'Invalid payload'}.`;
        evaluatedPolicies.push({ policyId: policy.id, policyName: policy.name, result: 'DENY', reason });
        mandatoryDenyTriggered ??= { policyId: policy.id, reason, severity: 'HIGH' };
        computedRisk = higherRisk(computedRisk, 'HIGH');
        continue;
      }
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: 'Agent authenticated, tool registered, and argument schema validated.',
      });
      continue;
    }

    // 2. TF-RBAC-002: Archer Tower (Mandatory)
    if (policy.id === 'TF-RBAC-002') {
      if (!input.rbacAllowed) {
        evaluatedPolicies.push({
          policyId: policy.id,
          policyName: policy.name,
          result: 'DENY',
          reason: input.rbacReason,
        });
        mandatoryDenyTriggered ??= { policyId: policy.id, reason: input.rbacReason, severity: 'HIGH' };
        computedRisk = higherRisk(computedRisk, 'HIGH');
        continue;
      }
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: input.rbacReason,
      });
      continue;
    }

    // 3. TF-DLP-003: Secret Vault (Mandatory)
    if (policy.id === 'TF-DLP-003') {
      const mandatoryDlp = detectMandatoryDlpViolation(toolName, input.dlp, input.injection);
      if (mandatoryDlp.triggered) {
        evaluatedPolicies.push({
          policyId: policy.id,
          policyName: policy.name,
          result: 'DENY',
          reason: mandatoryDlp.reason,
        });
        mandatoryDenyTriggered ??= {
          policyId: policy.id,
          reason: mandatoryDlp.reason,
          severity: mandatoryDlp.severity,
        };
        computedRisk = higherRisk(computedRisk, mandatoryDlp.severity);
        continue;
      }

      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: 'No unauthorized sensitive-data exfiltration detected.',
      });
      continue;
    }

    // 4. TF-WATCH-005: Watchtower — Prompt Injection Detection Signal (advisory heuristic)
    if (policy.id === 'TF-WATCH-005') {
      if (input.injection.detected) {
        const actionResult =
          policy.enforcement === 'DENY'
            ? input.enforcementMode === 'audit'
              ? 'AUDIT_VIOLATION'
              : 'DENY'
            : 'REQUIRE_APPROVAL';
        evaluatedPolicies.push({
          policyId: policy.id,
          policyName: policy.name,
          result: actionResult,
          reason: input.injection.explanation,
        });
        if (policy.enforcement === 'DENY') {
          advisoryDenyTriggered ??= {
            policyId: policy.id,
            reason: input.injection.explanation,
            severity: 'CRITICAL',
          };
        } else {
          approvalTriggered ??= {
            policyId: policy.id,
            reason: input.injection.explanation,
            severity: 'HIGH',
          };
        }
        continue;
      }
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: 'No prompt-injection signals detected.',
      });
      continue;
    }

    // 5. TF-APPROVAL-004: Royal Approval Hall — Human Authorization
    if (policy.id === 'TF-APPROVAL-004') {
      if (requiresMandatoryApproval) {
        const reason = `High-impact operation "${toolName}" requires explicit commander authorization in the Royal Approval Hall.`;
        evaluatedPolicies.push({
          policyId: policy.id,
          policyName: policy.name,
          result: 'REQUIRE_APPROVAL',
          reason,
        });
        approvalTriggered ??= {
          policyId: policy.id,
          reason,
          severity: computedRisk === 'LOW' ? 'HIGH' : computedRisk,
        };
        continue;
      }

      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: 'Operation does not require manual approval.',
      });
      continue;
    }

    // 6. Custom user-created policies
    if (policy.enforcement === 'DENY') {
      const reason = `Custom guard rule ${policy.id} (${policy.name}) denied execution.`;
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: input.enforcementMode === 'audit' ? 'AUDIT_VIOLATION' : 'DENY',
        reason,
      });
      advisoryDenyTriggered ??= { policyId: policy.id, reason, severity: policy.severity };
      computedRisk = higherRisk(computedRisk, policy.severity);
    } else if (policy.enforcement === 'REQUIRE_APPROVAL') {
      const reason = `Custom guard rule ${policy.id} (${policy.name}) requires human approval.`;
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'REQUIRE_APPROVAL',
        reason,
      });
      approvalTriggered ??= { policyId: policy.id, reason, severity: policy.severity };
    } else {
      evaluatedPolicies.push({
        policyId: policy.id,
        policyName: policy.name,
        result: 'PASS',
        reason: `Custom guard rule ${policy.id} (${policy.name}) permitted request.`,
      });
    }
  }

  // Ensure baseline mandatory controls are represented even if policy list omitted them
  if (mandatoryDenyTriggered) {
    return {
      decision: 'BLOCKED',
      riskLevel: higherRisk(computedRisk, mandatoryDenyTriggered.severity),
      matchedPolicyId: mandatoryDenyTriggered.policyId,
      reason: mandatoryDenyTriggered.reason,
      evaluatedPolicies,
    };
  }

  if (requiresMandatoryApproval && !approvalTriggered) {
    const reason = `High-impact operation "${toolName}" requires explicit commander authorization in the Royal Approval Hall.`;
    approvalTriggered = {
      policyId: 'TF-APPROVAL-004',
      reason,
      severity: computedRisk === 'LOW' ? 'HIGH' : computedRisk,
    };
  }

  if (advisoryDenyTriggered) {
    if (input.enforcementMode === 'audit') {
      return {
        decision: 'ALLOWED',
        riskLevel: computedRisk,
        matchedPolicyId: advisoryDenyTriggered.policyId,
        reason: `[Audit-Only Mode] Advisory rule violation logged (${advisoryDenyTriggered.policyId}): ${advisoryDenyTriggered.reason}`,
        evaluatedPolicies,
      };
    }
    return {
      decision: 'BLOCKED',
      riskLevel: higherRisk(computedRisk, advisoryDenyTriggered.severity),
      matchedPolicyId: advisoryDenyTriggered.policyId,
      reason: advisoryDenyTriggered.reason,
      evaluatedPolicies,
    };
  }

  if (approvalTriggered) {
    return {
      decision: 'REVIEW_REQUIRED',
      riskLevel: higherRisk(computedRisk, approvalTriggered.severity),
      matchedPolicyId: approvalTriggered.policyId,
      reason: approvalTriggered.reason,
      evaluatedPolicies,
    };
  }

  return {
    decision: 'ALLOWED',
    riskLevel: computedRisk,
    matchedPolicyId: 'TF-RBAC-002',
    reason: `Authorized ${input.tool?.name ?? 'tool'} operation permitted within ${input.agent?.roleScope ?? 'assigned'} scope.`,
    evaluatedPolicies,
  };
}
