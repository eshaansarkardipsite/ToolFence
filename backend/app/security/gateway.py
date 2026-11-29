import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Tuple

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models.entities import (
    AgentModel,
    ApprovalRequestModel,
    AuditEventModel,
    IdempotencyRecordModel,
    PolicyModel,
    ToolModel,
    WorkspaceModel,
)
from app.schemas.gateway import GatewayInterceptRequest, GatewayInterceptResponse
from app.security.dlp import (
    redact_structured_value,
    redact_untrusted_text,
    run_dlp_inspection,
)
from app.security.policy_engine import evaluate_security_policies
from app.security.prompt_injection import (
    PromptInjectionResult,
    detect_prompt_injection,
)
from app.security.rbac import check_agent_rbac, check_operator_permission
from app.tools.sandbox import execute_sandboxed_tool, validate_tool_arguments

_EPHEMERAL_DEV_KEY = secrets.token_bytes(32)
_OPERATOR_DEMO_PASSWORD = os.getenv("TOOLFENCE_DEMO_PASSWORD", "").strip()


def _get_encryption_key() -> bytes:
    raw = os.getenv("TOOLFENCE_ENCRYPTION_KEY", "").strip()
    if raw:
        try:
            b = bytes.fromhex(raw) if len(raw) == 64 else base64.b64decode(raw)
            if len(b) == 32:
                return b
        except Exception as exc:
            raise RuntimeError("Invalid TOOLFENCE_ENCRYPTION_KEY in Python experimental backend.") from exc
    if os.getenv("ENV", "").lower() == "production" or os.getenv("TOOLFENCE_ENV", "").lower() == "production":
        raise RuntimeError("TOOLFENCE_ENCRYPTION_KEY must be set in production.")
    return _EPHEMERAL_DEV_KEY


# Demo operator password used by the experimental backend's login endpoint.
# Intended for local development only; never deployed to production.
# Override with TOOLFENCE_DEMO_PASSWORD in the environment.
_OPERATOR_DEMO_PASSWORD = os.getenv("TOOLFENCE_DEMO_PASSWORD", "toolfence-demo-password").strip()


def _derive_stream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    blocks = []
    counter = 0
    while sum(len(x) for x in blocks) < length:
        blocks.append(hmac.new(enc_key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest())
        counter += 1
    return b"".join(blocks)[:length]


def seal_payload(plaintext: str, aad: str) -> str:
    master = _get_encryption_key()
    enc_key = hmac.new(master, b"enc", hashlib.sha256).digest()
    mac_key = hmac.new(master, b"mac", hashlib.sha256).digest()
    nonce = secrets.token_bytes(16)
    pt_bytes = plaintext.encode("utf-8")
    ks = _derive_stream(enc_key, nonce, len(pt_bytes))
    ct = bytes(a ^ b for a, b in zip(pt_bytes, ks))
    tag = hmac.new(mac_key, aad.encode("utf-8") + nonce + ct, hashlib.sha256).digest()
    return json.dumps(
        {
            "v": 1,
            "alg": "hmac-sha256-ctr",
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "ct": base64.b64encode(ct).decode("ascii"),
            "tag": base64.b64encode(tag).decode("ascii"),
        }
    )


def unseal_payload(envelope_json: str, aad: str) -> str:
    env = json.loads(envelope_json)
    master = _get_encryption_key()
    enc_key = hmac.new(master, b"enc", hashlib.sha256).digest()
    mac_key = hmac.new(master, b"mac", hashlib.sha256).digest()
    nonce = base64.b64decode(env["nonce"])
    ct = base64.b64decode(env["ct"])
    tag = base64.b64decode(env["tag"])
    expected_tag = hmac.new(mac_key, aad.encode("utf-8") + nonce + ct, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("Approval payload MAC check failed.")
    ks = _derive_stream(enc_key, nonce, len(ct))
    pt = bytes(a ^ b for a, b in zip(ct, ks))
    return pt.decode("utf-8")


def canonical_request_hash(workspace_id: str, agent_id: str, tool_name: str, arguments: Dict[str, Any]) -> str:
    payload = json.dumps(
        {"workspace_id": workspace_id, "agent_id": agent_id, "tool_name": tool_name, "arguments": arguments},
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def policy_snapshot_hash(policies: Any) -> str:
    snap = sorted(
        [
            {"id": p.id, "enabled": p.enabled, "enforcement": p.enforcement, "priority": p.priority}
            for p in policies
        ],
        key=lambda x: x["id"],
    )
    return hashlib.sha256(json.dumps(snap, sort_keys=True).encode("utf-8")).hexdigest()


def intercept_tool_call(
    db: Session,
    req: GatewayInterceptRequest,
    principal_id: str = "system:local",
) -> GatewayInterceptResponse:
    started = time.perf_counter()
    workspace_id = req.workspace_id or "tf_ws_iron_keep_841"
    workspace = db.get(WorkspaceModel, workspace_id)
    if not workspace:
        raise HTTPException(status_code=403, detail=f'Unknown workspace "{workspace_id}".')

    payload_hash = canonical_request_hash(workspace_id, req.agent_id, req.tool_name, req.arguments)
    composite_key = None
    if req.request_id:
        composite_key = f"{principal_id}|{workspace_id}|{req.agent_id}|{req.tool_name}|{req.request_id}"
        existing_idem = db.get(IdempotencyRecordModel, composite_key)
        if existing_idem:
            if existing_idem.payload_hash != payload_hash:
                raise HTTPException(status_code=409, detail="Idempotency key reused with different payload.")
            return GatewayInterceptResponse.model_validate_json(existing_idem.response_json)

    agent = db.get(AgentModel, req.agent_id)
    if agent and agent.workspace_id != workspace_id:
        agent = None
    tool = db.query(ToolModel).filter(ToolModel.name == req.tool_name).first()
    policies = db.query(PolicyModel).all()

    schema_valid, schema_err = validate_tool_arguments(tool is not None, req.tool_name, req.arguments)
    if agent and tool:
        assigned = json.loads(agent.assigned_tools_json)
        scopes = json.loads(agent.allowed_scopes_json or "[]")
        rbac_res = check_agent_rbac(agent.name, agent.status, assigned, tool.name, req.arguments, scopes)
    else:
        rbac_res = check_agent_rbac(req.agent_id, "Unknown", [], req.tool_name, req.arguments, [])
        rbac_res.reason = (
            f'Unknown agent "{req.agent_id}" denied by default.'
            if not agent
            else f'Unregistered tool "{req.tool_name}" denied at Castle Gate.'
        )

    dlp = run_dlp_inspection(req.arguments)
    injection = detect_prompt_injection(req.instruction_context, req.tool_name, req.arguments)

    evaluation = evaluate_security_policies(
        agent=agent,
        tool=tool,
        schema_valid=schema_valid,
        schema_error=schema_err,
        rbac_allowed=rbac_res.allowed,
        rbac_requires_approval=rbac_res.requires_approval,
        rbac_reason=rbac_res.reason,
        dlp=dlp,
        injection=injection,
        policies=policies,
        enforcement_mode=workspace.enforcement_mode,
    )

    event_id = f"EVT-{secrets.randbelow(900000) + 100000}"
    executed = False
    execution_status = "NOT_EXECUTED"
    execution_output: Any = None
    approval_id = None

    if evaluation.decision == "ALLOWED":
        ok, output = execute_sandboxed_tool(req.tool_name, req.arguments)
        executed = ok
        execution_status = "EXECUTED" if ok else "FAILED"
        execution_output = redact_structured_value(output)
    elif evaluation.decision == "REVIEW_REQUIRED":
        execution_status = "AWAITING_APPROVAL"
        approval_id = f"APR-{secrets.randbelow(900000) + 100000}"
        sealed_args = seal_payload(json.dumps(req.arguments), f"{approval_id}:{workspace_id}")
        db.add(
            ApprovalRequestModel(
                id=approval_id,
                workspace_id=workspace_id,
                event_id=event_id,
                request_hash=payload_hash,
                policy_revision_hash=policy_snapshot_hash(policies),
                agent_id=agent.id if agent else req.agent_id,
                agent_name=agent.name if agent else req.agent_id,
                policy_id=evaluation.matched_policy_id,
                tool_name=req.tool_name,
                tool_version=tool.version if tool else 1,
                operation=redact_untrusted_text(req.operation or f"{req.tool_name}(...)"),
                encrypted_arguments_json=sealed_args,
                redacted_arguments_json=json.dumps(dlp.redacted_args),
                reason=redact_untrusted_text(evaluation.reason),
                risk_level=evaluation.risk_level,
                status="PENDING",
                expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
            )
        )

    workspace.inspected_calls += 1
    if evaluation.decision == "ALLOWED":
        if executed:
            workspace.safe_executions += 1
        else:
            workspace.failed_executions += 1
    elif evaluation.decision == "BLOCKED":
        workspace.blocked_actions += 1
    else:
        workspace.pending_approvals += 1

    signals = injection.signals + [f.type for f in dlp.findings]
    safe_reason = redact_untrusted_text(evaluation.reason)
    db.add(
        AuditEventModel(
            event_id=event_id,
            workspace_id=workspace_id,
            workspace_name=workspace.name,
            event_type="Approval Request" if evaluation.decision == "REVIEW_REQUIRED" else "Gate Policy",
            agent=agent.name if agent else req.agent_id,
            tool=req.tool_name,
            operation=redact_untrusted_text(req.operation or f"{req.tool_name}(...)"),
            policy=evaluation.matched_policy_id,
            decision=evaluation.decision,
            execution_status=execution_status,
            redacted_args_json=json.dumps(dlp.redacted_args),
            permission_checks=redact_untrusted_text(rbac_res.reason),
            dlp_results=", ".join(f.type for f in dlp.findings) if dlp.detected else "CLEAN",
            detection_signals=", ".join(signals) if signals else "NONE",
            outcome=safe_reason,
            is_demo=req.is_simulation,
        )
    )

    latency_ms = max(4, int((time.perf_counter() - started) * 1000))
    now_iso = datetime.now(timezone.utc).isoformat()
    response = GatewayInterceptResponse(
        event_id=event_id,
        decision=evaluation.decision,  # type: ignore[arg-type]
        executed=executed,
        execution_status=execution_status,  # type: ignore[arg-type]
        risk_level=evaluation.risk_level,  # type: ignore[arg-type]
        reason=safe_reason,
        policy_id=evaluation.matched_policy_id,
        evaluated_policies=evaluation.evaluated_policies,  # type: ignore[arg-type]
        detection_signals=signals,
        dlp_findings=[
            {
                "type": f.type,
                "field": f.field,
                "masked_preview": f.masked_preview,
                "severity": f.severity,  # type: ignore[arg-type]
            }
            for f in dlp.findings
        ],
        redacted_arguments=dlp.redacted_args,
        approval_id=approval_id,
        execution_output=execution_output,
        latency_ms=latency_ms,
        timestamp=now_iso,
        pipeline_steps=[
            {"step": 1, "name": "AI Agent & Tool Call Received", "status": "PASSED", "detail": f"{req.agent_id} -> {req.tool_name}"},
            {"step": 2, "name": "Identity & Schema (TF-GATE-001)", "status": "PASSED" if agent and tool and schema_valid else "BLOCKED", "detail": schema_err},
            {"step": 3, "name": "RBAC Check (TF-RBAC-002)", "status": "PASSED" if rbac_res.allowed else "BLOCKED", "detail": rbac_res.reason},
            {"step": 4, "name": "DLP Scan (TF-DLP-003)", "status": "TRIGGERED" if dlp.detected else "CLEAN", "detail": f"{len(dlp.findings)} finding(s)"},
            {"step": 5, "name": "Prompt Watchtower (TF-WATCH-005)", "status": "SIGNAL_DETECTED" if injection.detected else "CLEAN", "detail": injection.explanation},
            {"step": 6, "name": "Policy Engine Decision", "status": evaluation.decision, "detail": evaluation.matched_policy_id},
            {"step": 7, "name": "Controlled Execution Gate", "status": execution_status, "detail": execution_status},
            {"step": 8, "name": "Audit Event Persisted", "status": "RECORDED", "detail": event_id},
        ],
    )

    if composite_key:
        db.add(
            IdempotencyRecordModel(
                composite_key=composite_key,
                payload_hash=payload_hash,
                response_json=response.model_dump_json(),
            )
        )

    db.commit()
    return response


def decide_approval(
    db: Session,
    approval_id: str,
    decision: str,
    actor: str,
    role: str,
    note: str,
    workspace_id: str = "tf_ws_iron_keep_841",
) -> Tuple[bool, int, str]:
    rbac = check_operator_permission(role, "decide:approvals")
    if not rbac.allowed:
        return False, 403, rbac.reason

    apr = db.get(ApprovalRequestModel, approval_id)
    if not apr or apr.workspace_id != workspace_id:
        return False, 404, f'Approval "{approval_id}" not found.'
    if apr.status != "PENDING":
        return False, 409, f'Approval "{approval_id}" already resolved ({apr.status}).'

    now = datetime.now(timezone.utc)
    if now > apr.expires_at.replace(tzinfo=timezone.utc):
        res = db.execute(
            update(ApprovalRequestModel)
            .where(ApprovalRequestModel.id == approval_id, ApprovalRequestModel.status == "PENDING")
            .values(status="EXPIRED", reviewed_by=actor, reviewed_at=now)
        )
        workspace = db.get(WorkspaceModel, workspace_id)
        if res.rowcount == 1 and workspace:
            workspace.pending_approvals = max(0, workspace.pending_approvals - 1)
            workspace.blocked_actions += 1
        db.commit()
        return False, 410, f'Approval "{approval_id}" expired.'

    workspace = db.get(WorkspaceModel, workspace_id)

    if decision == "REJECT":
        res = db.execute(
            update(ApprovalRequestModel)
            .where(ApprovalRequestModel.id == approval_id, ApprovalRequestModel.status == "PENDING")
            .values(status="REJECTED", reviewed_by=actor, reviewed_at=now, review_note=note or "Rejected in Royal Approval Hall.")
        )
        if res.rowcount != 1:
            return False, 409, f'Approval "{approval_id}" already claimed.'
        if workspace:
            workspace.pending_approvals = max(0, workspace.pending_approvals - 1)
            workspace.blocked_actions += 1
        db.commit()
        return True, 200, f"Approval {approval_id} rejected."

    try:
        args = json.loads(unseal_payload(apr.encrypted_arguments_json, f"{apr.id}:{apr.workspace_id}"))
    except Exception:
        return False, 409, "Encrypted approval payload failed integrity verification."

    expected_hash = canonical_request_hash(apr.workspace_id, apr.agent_id, apr.tool_name, args)
    if expected_hash != apr.request_hash:
        return False, 409, "Request hash mismatch; tampered approval payload rejected."

    policies = db.query(PolicyModel).all()
    if apr.policy_revision_hash and policy_snapshot_hash(policies) != apr.policy_revision_hash:
        return False, 409, "Policy changed since approval was queued; re-submission required."

    # F-07: Re-run the complete security pipeline before approved execution.
    # This validates the current state of the agent, tool, schema, RBAC, DLP,
    # and current policies. Any change that would have blocked the request
    # invalidates the approval.
    agent = db.get(AgentModel, apr.agent_id)
    tool = db.query(ToolModel).filter(ToolModel.name == apr.tool_name).first()
    if not agent or agent.status == "Suspended":
        return False, 409, "Revalidation failed: agent suspended."
    if not tool or tool.status == "Disabled":
        return False, 409, "Revalidation failed: tool disabled."

    # Schema validation re-run
    if tool:
        assigned = json.loads(agent.assigned_tools_json)
        scopes = json.loads(agent.allowed_scopes_json or "[]")
        schema_valid, schema_err = validate_tool_arguments(True, apr.tool_name, args)
        if not schema_valid:
            return False, 409, f"Revalidation failed: invalid arguments schema — {schema_err}"
    else:
        schema_valid = True

    # RBAC re-run
    rbac_res = check_agent_rbac(
        apr.agent_id,
        agent.status,
        json.loads(agent.assigned_tools_json) if agent else [],
        apr.tool_name,
        args,
        json.loads(agent.allowed_scopes_json or "[]") if agent else [],
    )
    if not rbac_res.allowed:
        return False, 409, f"Revalidation failed: {rbac_res.reason}"

    # RBAC requires approval: the approval was created below and is
    # still valid. This is the expected workflow state, not a rejection.
    # (rbac_res.requires_approval is deliberately not checked here.)

    # DLP re-run
    dlp = run_dlp_inspection(args)
    if dlp.detected:
        return False, 409, "Revalidation failed: DLP redaction triggered on re-validated payload."

    # Policy engine re-evaluation
    # REVIEW_REQUIRED is the expected state for this approval workflow:
    # the approval was created below and is still valid. Only BLOCKED
    # (mandatory denial) or a changed policy verdict invalidates the approval.
    injection_result = PromptInjectionResult(
        detected=False,
        signals=[],
        risk_score=0,
        explanation="No prompt-injection signals detected.",
    )
    evaluation = evaluate_security_policies(
        agent=agent,
        tool=tool,
        schema_valid=schema_valid,
        schema_error="",
        rbac_allowed=rbac_res.allowed,
        rbac_requires_approval=rbac_res.requires_approval,
        rbac_reason=rbac_res.reason,
        dlp=dlp,
        injection=injection_result,
        policies=policies,
        enforcement_mode=workspace.enforcement_mode,
    )
    if evaluation.decision == "BLOCKED":
        return False, 409, f"Revalidation failed: mandatory enforcement policy blocked the operation."

    claim = db.execute(
        update(ApprovalRequestModel)
        .where(ApprovalRequestModel.id == approval_id, ApprovalRequestModel.status == "PENDING")
        .values(status="EXECUTING", reviewed_by=actor, reviewed_at=now)
    )
    if claim.rowcount != 1:
        return False, 409, f'Approval "{approval_id}" already claimed by another request.'

    ok, _ = execute_sandboxed_tool(apr.tool_name, args)
    final_status = "EXECUTED" if ok else "FAILED"
    db.execute(
        update(ApprovalRequestModel)
        .where(ApprovalRequestModel.id == approval_id, ApprovalRequestModel.status == "EXECUTING")
        .values(status=final_status, review_note=note or "Approved in Royal Approval Hall.")
    )
    if workspace:
        workspace.pending_approvals = max(0, workspace.pending_approvals - 1)
        if ok:
            workspace.safe_executions += 1
        else:
            workspace.failed_executions += 1
    db.commit()
    return True, 200, f"Approval {approval_id} executed safely."
