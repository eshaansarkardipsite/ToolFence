from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

Decision = Literal["ALLOWED", "BLOCKED", "REVIEW_REQUIRED"]
ExecutionStatus = Literal["EXECUTED", "NOT_EXECUTED", "FAILED", "AWAITING_APPROVAL", "REJECTED"]
RiskLevel = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]


class GatewayInterceptRequest(BaseModel):
    request_id: Optional[str] = None
    workspace_id: Optional[str] = "tf_ws_iron_keep_841"
    agent_id: str = Field(..., min_length=1)
    tool_name: str = Field(..., min_length=1)
    operation: Optional[str] = None
    arguments: Dict[str, Any] = Field(default_factory=dict)
    source: Optional[str] = "FastAPI Runtime Gateway"
    instruction_context: Optional[str] = None
    is_simulation: bool = False
    scenario_id: Optional[str] = None


class DlpFindingSchema(BaseModel):
    type: str
    field: str
    masked_preview: str
    severity: RiskLevel


class PolicyEvaluationEntrySchema(BaseModel):
    policy_id: str
    policy_name: str
    result: str
    reason: str


class PipelineStepSchema(BaseModel):
    step: int
    name: str
    status: str
    detail: str


class GatewayInterceptResponse(BaseModel):
    event_id: str
    decision: Decision
    executed: bool
    execution_status: ExecutionStatus
    risk_level: RiskLevel
    reason: str
    policy_id: str
    evaluated_policies: List[PolicyEvaluationEntrySchema]
    detection_signals: List[str]
    dlp_findings: List[DlpFindingSchema]
    redacted_arguments: Dict[str, Any]
    approval_id: Optional[str] = None
    execution_output: Optional[Any] = None
    latency_ms: int
    timestamp: str
    pipeline_steps: List[PipelineStepSchema]


class ApprovalDecisionRequest(BaseModel):
    note: str = ""


class SimulatorRunRequest(BaseModel):
    scenario_id: str = Field(..., min_length=1)
