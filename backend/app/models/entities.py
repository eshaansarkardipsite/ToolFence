from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database.db import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class WorkspaceModel(Base):
    __tablename__ = "workspaces"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    environment = Column(String, nullable=False, default="DEMO MODE")
    enforcement_mode = Column(String, nullable=False, default="strict")
    inspected_calls = Column(Integer, nullable=False, default=12486)
    blocked_actions = Column(Integer, nullable=False, default=247)
    pending_approvals = Column(Integer, nullable=False, default=18)
    safe_executions = Column(Integer, nullable=False, default=12221)
    failed_executions = Column(Integer, nullable=False, default=0)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class AgentModel(Base):
    __tablename__ = "agents"

    id = Column(String, primary_key=True, index=True)
    workspace_id = Column(String, ForeignKey("workspaces.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    framework = Column(String, nullable=False)
    role_scope = Column(String, nullable=False)
    status = Column(String, nullable=False, default="Active")
    assigned_tools_json = Column(Text, nullable=False, default="[]")
    allowed_scopes_json = Column(Text, nullable=False, default="[]")
    blocked_count = Column(Integer, nullable=False, default=0)


class AgentCredentialModel(Base):
    __tablename__ = "agent_credentials"

    id = Column(String, primary_key=True, index=True)
    agent_id = Column(String, ForeignKey("agents.id"), nullable=False, index=True)
    workspace_id = Column(String, ForeignKey("workspaces.id"), nullable=False, index=True)
    key_prefix = Column(String, nullable=False)
    key_hash = Column(String, unique=True, nullable=False, index=True)
    status = Column(String, nullable=False, default="ACTIVE")
    created_at = Column(DateTime(timezone=True), default=utc_now)


class ToolModel(Base):
    __tablename__ = "tools"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False, index=True)
    description = Column(Text, nullable=False)
    protocol = Column(String, nullable=False)
    connected_agent = Column(String, nullable=False)
    permission = Column(String, nullable=False)
    risk = Column(String, nullable=False)
    status = Column(String, nullable=False, default="Available")
    governed = Column(Boolean, nullable=False, default=True)
    version = Column(Integer, nullable=False, default=1)
    input_schema_json = Column(Text, nullable=False, default="{}")
    permission_scope = Column(String, nullable=False)
    allow_unvetted_external = Column(Boolean, nullable=False, default=False)


class PolicyModel(Base):
    __tablename__ = "policies"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    scope = Column(String, nullable=False)
    applicable_agents_json = Column(Text, nullable=False, default='["*"]')
    applicable_tools_json = Column(Text, nullable=False, default='["*"]')
    enforcement = Column(String, nullable=False)
    severity = Column(String, nullable=False)
    priority = Column(Integer, nullable=False, default=1)
    enabled = Column(Boolean, nullable=False, default=True)
    status = Column(String, nullable=False, default="active")
    revisions = relationship("PolicyRevisionModel", back_populates="policy")


class PolicyRevisionModel(Base):
    __tablename__ = "policy_revisions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    policy_id = Column(String, ForeignKey("policies.id"), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now)
    updated_by = Column(String, nullable=False)
    summary = Column(Text, nullable=False)

    policy = relationship("PolicyModel", back_populates="revisions")


class ApprovalRequestModel(Base):
    __tablename__ = "approval_requests"

    id = Column(String, primary_key=True, index=True)
    workspace_id = Column(String, nullable=False, default="tf_ws_iron_keep_841", index=True)
    event_id = Column(String, nullable=False, index=True)
    request_hash = Column(String, nullable=False)
    policy_revision_hash = Column(String, nullable=False, default="")
    agent_id = Column(String, nullable=False)
    agent_name = Column(String, nullable=False)
    policy_id = Column(String, nullable=False)
    tool_name = Column(String, nullable=False)
    tool_version = Column(Integer, nullable=False, default=1)
    operation = Column(String, nullable=False)
    encrypted_arguments_json = Column(Text, nullable=False)
    redacted_arguments_json = Column(Text, nullable=False)
    reason = Column(Text, nullable=False)
    risk_level = Column(String, nullable=False)
    status = Column(String, nullable=False, default="PENDING", index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    reviewed_by = Column(String, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    review_note = Column(Text, nullable=True)


class AuditEventModel(Base):
    __tablename__ = "audit_events"

    event_id = Column(String, primary_key=True, index=True)
    workspace_id = Column(String, nullable=False, default="tf_ws_iron_keep_841", index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, index=True)
    workspace_name = Column(String, nullable=False)
    event_type = Column(String, nullable=False)
    agent = Column(String, nullable=False)
    tool = Column(String, nullable=False)
    operation = Column(String, nullable=False)
    policy = Column(String, nullable=False)
    decision = Column(String, nullable=False, index=True)
    execution_status = Column(String, nullable=False)
    redacted_args_json = Column(Text, nullable=False)
    permission_checks = Column(Text, nullable=False)
    dlp_results = Column(Text, nullable=False)
    detection_signals = Column(Text, nullable=False)
    outcome = Column(Text, nullable=False)
    is_demo = Column(Boolean, nullable=False, default=True)


class IdempotencyRecordModel(Base):
    __tablename__ = "idempotency_cache"

    composite_key = Column(String, primary_key=True, index=True)
    payload_hash = Column(String, nullable=False)
    response_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
