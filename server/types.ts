export type Decision = 'ALLOWED' | 'BLOCKED' | 'REVIEW_REQUIRED';

export type ExecutionStatus =
  | 'EXECUTED'
  | 'NOT_EXECUTED'
  | 'FAILED'
  | 'AWAITING_APPROVAL'
  | 'REJECTED';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type OperatorRole =
  | 'Commander'
  | 'Administrator'
  | 'Security Analyst'
  | 'Agent Operator'
  | 'Read-only Viewer';

export type PolicyAction = 'ALLOW' | 'DENY' | 'REQUIRE_APPROVAL';

export type AdapterMode = 'SANDBOX' | 'MOCK' | 'REAL';

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: OperatorRole;
  workspaceId: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PublicOperator {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: OperatorRole;
  workspaceId: string;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  workspaceId: string;
  csrfToken: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  revokedAt?: string;
}

export interface AgentCredentialRecord {
  id: string;
  agentId: string;
  workspaceId: string;
  label: string;
  keyPrefix: string;
  keyHash: string;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
}

export interface PublicAgentCredential {
  id: string;
  agentId: string;
  workspaceId: string;
  label: string;
  keyPrefix: string;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
}

export interface AgentRecord {
  id: string;
  workspaceId: string;
  name: string;
  framework: string;
  roleScope: string;
  status: 'Active' | 'Guarded' | 'Suspended';
  assignedTools: string[];
  allowedScopes: string[];
  lastActivity: string;
  health: 'Healthy' | 'Blocked' | 'Warning';
  blockedCount: number;
  avatarUrl: string;
  icon: string;
}

export interface ToolRecord {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  protocol: string;
  connectedAgent: string;
  permission: 'Read-only' | 'Write' | 'Restricted' | 'Approval Required' | 'Disabled';
  allowedArgs: string;
  risk: 'Low' | 'Medium' | 'High' | 'Critical';
  lastExec: string;
  status: 'Available' | 'Disabled';
  governed: boolean;
  adapterMode: AdapterMode;
  version: number;
  inputSchema: Record<string, string>;
  permissionScope: string;
  associatedPolicies: string[];
  calls24h: number;
  allowed24h: number;
  pending24h: number;
  blocked24h: number;
  allowUnvettedExternal: boolean;
}

export interface PolicyRevision {
  version: number;
  updatedAt: string;
  updatedBy: string;
  summary: string;
}

export interface PolicyRecord {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  scope: string;
  applicableAgents: string[];
  applicableTools: string[];
  enforcement: PolicyAction;
  severity: RiskLevel;
  priority: number;
  enabled: boolean;
  mandatory: boolean;
  status: 'active' | 'paused' | 'draft';
  updatedAt: string;
  advisoryNote?: string;
  revisions: PolicyRevision[];
}

export interface DlpFinding {
  type: string;
  field: string;
  maskedPreview: string;
  severity: RiskLevel;
}

export interface DlpResult {
  detected: boolean;
  findings: DlpFinding[];
  redactedArgs: Record<string, unknown>;
  severity: RiskLevel;
}

export interface PromptInjectionResult {
  detected: boolean;
  signals: string[];
  riskScore: number;
  explanation: string;
}

export interface PolicyEvaluationEntry {
  policyId: string;
  policyName: string;
  result: 'PASS' | 'DENY' | 'REQUIRE_APPROVAL' | 'AUDIT_VIOLATION' | 'SKIPPED_DISABLED';
  reason: string;
}

export interface GatewayRequest {
  requestId?: string;
  principalId?: string;
  workspaceId?: string;
  agentId: string;
  toolName: string;
  operation?: string;
  arguments: Record<string, unknown>;
  source?: string;
  instructionContext?: string;
  isSimulation?: boolean;
  scenarioId?: string;
}

export interface GatewayResponse {
  event_id: string;
  decision: Decision;
  executed: boolean;
  execution_status: ExecutionStatus;
  adapter_mode?: AdapterMode;
  simulated?: boolean;
  risk_level: RiskLevel;
  reason: string;
  policy_id: string;
  evaluated_policies: PolicyEvaluationEntry[];
  detection_signals: string[];
  dlp_findings: DlpFinding[];
  redacted_arguments: Record<string, unknown>;
  approval_id?: string;
  execution_output?: unknown;
  latency_ms: number;
  timestamp: string;
  pipeline_steps: Array<{
    step: number;
    name: string;
    status: string;
    detail: string;
  }>;
}

/**
 * Public Approval DTO returned by all API endpoints.
 * Never contains rawArgumentsJson or encrypted payload envelopes.
 */
export interface ApprovalRecord {
  id: string;
  eventId: string;
  workspaceId: string;
  requestId?: string;
  requestHash: string;
  agentId: string;
  agentName: string;
  policyId: string;
  policyRevisionHash: string;
  toolName: string;
  toolVersion: number;
  operation: string;
  redactedArguments: Record<string, unknown>;
  dangerousParamHighlight: string;
  reason: string;
  requestedPermissions: string;
  riskLevel: RiskLevel;
  policyExplanation: string;
  status: 'PENDING' | 'EXECUTING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'EXECUTED' | 'FAILED';
  createdAt: string;
  expiresAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  executionOutput?: unknown;
}

/**
 * Internal-only Approval record holding encrypted execution arguments for post-approval revalidation.
 * Must NEVER be serialized directly to HTTP responses.
 */
export interface InternalApprovalRecord extends ApprovalRecord {
  encryptedArgumentsJson: string;
}

export interface ThreatEventRecord {
  eventId: string;
  workspaceId: string;
  timestamp: string;
  agent: string;
  source: string;
  attemptedTool: string;
  threatType: string;
  riskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  decision: 'Allowed' | 'Blocked' | 'Review Required';
  summary: string;
  instruction: string;
  payload: string;
  policyViolations: string;
  explanation: string;
  hash: string;
  isSimulated: boolean;
}

export interface IncidentTimelineStep {
  step: number;
  title: string;
  time: string;
  detail: string;
  tone: 'neutral' | 'warning' | 'danger' | 'blue' | 'success';
}

export interface IncidentRecord {
  id: string;
  workspaceId: string;
  eventId: string;
  title: string;
  status: 'OPEN' | 'INVESTIGATING' | 'INVESTIGATED' | 'CONTAINED';
  riskLevel: RiskLevel;
  decisionLabel: string;
  timestamp: string;
  sourceAgent: string;
  blockedCallsLabel: string;
  dataExposedLabel: string;
  summary: string;
  requestedOperation: string;
  permissionScope: string;
  policyIds: string[];
  detectionSignals: string[];
  argumentsPayload: Record<string, unknown>;
  decisionExplanation: string;
  timeline: IncidentTimelineStep[];
}

export interface AuditEventRecord {
  eventId: string;
  workspaceId: string;
  timestamp: string;
  epoch: number;
  workspace: string;
  eventType:
    | 'Tool Invocation'
    | 'DLP Inspection'
    | 'Gate Policy'
    | 'Approval Request'
    | 'Incident Update'
    | 'Mode Change'
    | 'Authentication'
    | 'Credential Rotation'
    | 'Operator Auth'
    | 'Credential Lifecycle'
    | 'Settings Change';
  agent: string;
  tool: string;
  operation: string;
  policy: string;
  decision: 'Allowed' | 'Blocked' | 'Review Required';
  executionStatus: string;
  origin: string;
  redactedArgs: string;
  permissionChecks: string;
  dlpResults: string;
  detectionSignals: string;
  outcome: string;
  isDemo: boolean;
}

export interface ModeChangeAuditRecord {
  id: string;
  workspaceId: string;
  previousMode: 'strict' | 'audit';
  newMode: 'strict' | 'audit';
  actor: string;
  actorRole: OperatorRole;
  reason: string;
  timestamp: string;
}

export interface IntegrationRecord {
  id: string;
  workspaceId: string;
  name: string;
  category:
    | 'AI Model Providers'
    | 'Agent Frameworks'
    | 'MCP Servers'
    | 'External APIs'
    | 'Databases'
    | 'Email Services'
    | 'File Systems';
  protocol: string;
  governedToolsCount: number;
  status: 'Demo Connected' | 'Setup Required' | 'Error';
  endpoint: string;
  lastHandshake: string;
  icon: string;
  colorClass: string;
}

export interface WorkspaceSettingsRecord {
  workspaceName: string;
  projectId: string;
  environment: string;
  runtimeGatewayUrl: string;
  deploymentRegion: string;
  createdOn: string;
  enforcementMode: 'strict' | 'audit';
  requireDualApproval: boolean;
  retentionDaysHot: number;
  retentionDaysArchive: number;
  sessionTimeoutMinutes: number;
  mfaRequired: boolean;
  notifications: {
    newThreat: boolean;
    operationBlocked: boolean;
    approvalRequired: boolean;
    policyChanged: boolean;
    integrationDisconnected: boolean;
  };
  preferences: {
    timezone: string;
    tableDensity: string;
    highContrast: boolean;
    reducedMotion: boolean;
  };
}

export interface SimulatorScenario {
  id: string;
  drillCode: string;
  title: string;
  shortDesc: string;
  description: string;
  expectedDecision: Decision;
  agentId: string;
  agentDisplay: string;
  agentRole: string;
  riskLabel: string;
  riskColor: string;
  riskSummary: string;
  toolName: string;
  operation: string;
  displayToolCall: string;
  arguments: Record<string, unknown>;
  instructionContext: string;
  relevantRules: string[];
}
