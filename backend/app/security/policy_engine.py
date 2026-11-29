from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from app.models.entities import AgentModel, PolicyModel, ToolModel
from app.security.dlp import DlpResult
from app.security.prompt_injection import PromptInjectionResult

RISK_ORDER = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
MANDATORY_POLICY_IDS = {"TF-GATE-001", "TF-RBAC-002", "TF-DLP-003"}


def higher_risk(a: str, b: str) -> str:
    return a if RISK_ORDER.get(a, 1) >= RISK_ORDER.get(b, 1) else b


@dataclass
class PolicyEvalOutput:
    decision: str
    risk_level: str
    matched_policy_id: str
    reason: str
    evaluated_policies: List[Dict[str, str]]


def _mandatory_dlp_violation(tool_name: str, dlp: DlpResult, injection: PromptInjectionResult) -> bool:
    has_secret = any(
        f.type in {
            "API_KEY_OR_SECRET_TOKEN",
            "PRIVATE_KEY_MATERIAL",
            "BEARER_OR_JWT_TOKEN",
            "PASSWORD_OR_SECRET_ASSIGNMENT",
            "VAULT_OR_RESTRICTED_SECRET_PATH",
            "SENSITIVE_FIELD_VALUE",
            "CONFIDENTIAL_PAYLOAD_CONTENT",
            "SSN_IDENTIFIER",
        }
        for f in dlp.findings
    )
    external_email = tool_name == "send_email" and any(
        f.type == "EXTERNAL_SENSITIVE_EMAIL" for f in dlp.findings
    )
    is_benign_lookup = tool_name == "search_knowledge" and not injection.detected and not has_secret
    return (has_secret or external_email) and not is_benign_lookup


def evaluate_security_policies(
    agent: Optional[AgentModel],
    tool: Optional[ToolModel],
    schema_valid: bool,
    schema_error: str,
    rbac_allowed: bool,
    rbac_requires_approval: bool,
    rbac_reason: str,
    dlp: DlpResult,
    injection: PromptInjectionResult,
    policies: List[PolicyModel],
    enforcement_mode: str = "strict",
) -> PolicyEvalOutput:
    sorted_policies = sorted(policies, key=lambda p: p.priority)
    evaluated: List[Dict[str, str]] = []
    mandatory_deny: Optional[Dict[str, str]] = None
    advisory_deny: Optional[Dict[str, str]] = None
    approval_triggered: Optional[Dict[str, str]] = None
    computed_risk = "LOW"

    if dlp.detected:
        computed_risk = higher_risk(computed_risk, dlp.severity)
    if injection.detected:
        inj_risk = "CRITICAL" if injection.risk_score >= 80 else ("HIGH" if injection.risk_score >= 40 else "MEDIUM")
        computed_risk = higher_risk(computed_risk, inj_risk)
    if tool and tool.risk.upper() in RISK_ORDER:
        computed_risk = higher_risk(computed_risk, tool.risk.upper())

    tool_name = tool.name if tool else "unknown"

    # Unconditional mandatory invariants (cannot be bypassed by disabling policy rows or setting audit mode)
    if not agent or agent.status == "Suspended":
        reason = "Unknown or suspended agent identity rejected at Castle Gate."
        mandatory_deny = {"policy_id": "TF-GATE-001", "reason": reason, "severity": "CRITICAL"}
    elif not tool or tool.status == "Disabled" or not tool.governed:
        reason = f'Tool "{tool_name}" is unregistered or disabled at Castle Gate.'
        mandatory_deny = {"policy_id": "TF-GATE-001", "reason": reason, "severity": "HIGH"}
    elif not schema_valid:
        reason = f"Argument schema validation failed: {schema_error}"
        mandatory_deny = {"policy_id": "TF-GATE-001", "reason": reason, "severity": "HIGH"}
    elif not rbac_allowed:
        mandatory_deny = {"policy_id": "TF-RBAC-002", "reason": rbac_reason, "severity": "HIGH"}
    elif _mandatory_dlp_violation(tool_name, dlp, injection):
        mandatory_deny = {
            "policy_id": "TF-DLP-003",
            "reason": "Secret Vault DLP blocked sensitive credential, vault path, or unapproved external exfiltration.",
            "severity": dlp.severity,
        }

    requires_mandatory_approval = rbac_requires_approval or (
        tool is not None
        and (
            tool.permission == "Approval Required"
            or tool_name == "delete_file"
            or (tool_name == "send_email" and not tool.allow_unvetted_external)
        )
    )

    for pol in sorted_policies:
        if not pol.enabled and pol.id not in MANDATORY_POLICY_IDS:
            evaluated.append({
                "policy_id": pol.id,
                "policy_name": pol.name,
                "result": "SKIPPED_DISABLED",
                "reason": f"Policy {pol.id} is paused.",
            })
            continue

        if pol.id == "TF-GATE-001":
            if not agent or agent.status == "Suspended":
                reason = "Unknown or suspended agent identity rejected at Castle Gate."
                evaluated.append({"policy_id": pol.id, "policy_name": pol.name, "result": "DENY", "reason": reason})
                mandatory_deny = mandatory_deny or {"policy_id": pol.id, "reason": reason, "severity": "CRITICAL"}
                continue
            if not tool or tool.status == "Disabled" or not tool.governed:
                reason = f'Tool "{tool_name}" is unregistered or disabled at Castle Gate.'
                evaluated.append({"policy_id": pol.id, "policy_name": pol.name, "result": "DENY", "reason": reason})
                mandatory_deny = mandatory_deny or {"policy_id": pol.id, "reason": reason, "severity": "HIGH"}
                continue
            if not schema_valid:
                reason = f"Argument schema validation failed: {schema_error}"
                evaluated.append({"policy_id": pol.id, "policy_name": pol.name, "result": "DENY", "reason": reason})
                mandatory_deny = mandatory_deny or {"policy_id": pol.id, "reason": reason, "severity": "HIGH"}
                continue
            evaluated.append({
                "policy_id": pol.id,
                "policy_name": pol.name,
                "result": "PASS",
                "reason": "Agent authenticated, tool registered, schema validated.",
            })

        elif pol.id == "TF-RBAC-002":
            if not rbac_allowed:
                evaluated.append({"policy_id": pol.id, "policy_name": pol.name, "result": "DENY", "reason": rbac_reason})
                mandatory_deny = mandatory_deny or {"policy_id": pol.id, "reason": rbac_reason, "severity": "HIGH"}
                continue
            evaluated.append({"policy_id": pol.id, "policy_name": pol.name, "result": "PASS", "reason": rbac_reason})

        elif pol.id == "TF-DLP-003":
            if _mandatory_dlp_violation(tool_name, dlp, injection):
                reason = "Secret Vault DLP blocked sensitive credential, vault path, or unapproved external exfiltration."
                evaluated.append({"policy_id": pol.id, "policy_name": pol.name, "result": "DENY", "reason": reason})
                mandatory_deny = mandatory_deny or {"policy_id": pol.id, "reason": reason, "severity": dlp.severity}
                continue
            evaluated.append({
                "policy_id": pol.id,
                "policy_name": pol.name,
                "result": "PASS",
                "reason": "No sensitive-data exfiltration detected.",
            })

        elif pol.id == "TF-WATCH-005":
            if injection.detected:
                res = "AUDIT_VIOLATION" if (pol.enforcement == "DENY" and enforcement_mode == "audit") else (
                    "DENY" if pol.enforcement == "DENY" else "REQUIRE_APPROVAL"
                )
                evaluated.append({
                    "policy_id": pol.id,
                    "policy_name": pol.name,
                    "result": res,
                    "reason": injection.explanation,
                })
                if pol.enforcement == "DENY":
                    advisory_deny = advisory_deny or {
                        "policy_id": pol.id,
                        "reason": injection.explanation,
                        "severity": "CRITICAL",
                    }
                else:
                    approval_triggered = approval_triggered or {
                        "policy_id": pol.id,
                        "reason": injection.explanation,
                        "severity": "HIGH",
                    }
                continue
            evaluated.append({
                "policy_id": pol.id,
                "policy_name": pol.name,
                "result": "PASS",
                "reason": "No prompt-injection signals detected.",
            })

        elif pol.id == "TF-APPROVAL-004":
            if requires_mandatory_approval:
                reason = f'High-impact operation "{tool_name}" requires explicit authorization in Royal Approval Hall.'
                evaluated.append({
                    "policy_id": pol.id,
                    "policy_name": pol.name,
                    "result": "REQUIRE_APPROVAL",
                    "reason": reason,
                })
                approval_triggered = approval_triggered or {
                    "policy_id": pol.id,
                    "reason": reason,
                    "severity": computed_risk if computed_risk != "LOW" else "HIGH",
                }
                continue
            evaluated.append({
                "policy_id": pol.id,
                "policy_name": pol.name,
                "result": "PASS",
                "reason": "Operation does not require manual approval.",
            })

    if mandatory_deny:
        return PolicyEvalOutput(
            decision="BLOCKED",
            risk_level=higher_risk(computed_risk, mandatory_deny["severity"]),
            matched_policy_id=mandatory_deny["policy_id"],
            reason=mandatory_deny["reason"],
            evaluated_policies=evaluated,
        )

    if requires_mandatory_approval and not approval_triggered:
        approval_triggered = {
            "policy_id": "TF-APPROVAL-004",
            "reason": f'High-impact operation "{tool_name}" requires explicit authorization in Royal Approval Hall.',
            "severity": computed_risk if computed_risk != "LOW" else "HIGH",
        }

    if advisory_deny:
        if enforcement_mode == "audit":
            return PolicyEvalOutput(
                decision="ALLOWED",
                risk_level=computed_risk,
                matched_policy_id=advisory_deny["policy_id"],
                reason=f"[Audit Mode] Advisory violation logged ({advisory_deny['policy_id']}): {advisory_deny['reason']}",
                evaluated_policies=evaluated,
            )
        return PolicyEvalOutput(
            decision="BLOCKED",
            risk_level=higher_risk(computed_risk, advisory_deny["severity"]),
            matched_policy_id=advisory_deny["policy_id"],
            reason=advisory_deny["reason"],
            evaluated_policies=evaluated,
        )

    if approval_triggered:
        return PolicyEvalOutput(
            decision="REVIEW_REQUIRED",
            risk_level=higher_risk(computed_risk, approval_triggered["severity"]),
            matched_policy_id=approval_triggered["policy_id"],
            reason=approval_triggered["reason"],
            evaluated_policies=evaluated,
        )

    return PolicyEvalOutput(
        decision="ALLOWED",
        risk_level=computed_risk,
        matched_policy_id="TF-RBAC-002",
        reason=f'Authorized "{tool_name}" operation permitted within scope.',
        evaluated_policies=evaluated,
    )
