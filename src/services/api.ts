import {
  AgentRecord,
  ApprovalRecord,
  AuditEventRecord,
  AuthStatusResponse,
  DashboardSummaryResponse,
  GatewayResponse,
  IncidentRecord,
  IntegrationRecord,
  OperatorRole,
  PolicyRecord,
  PublicAgentCredential,
  PublicOperator,
  SimulatorScenario,
  ThreatEventRecord,
  ToolRecord,
  WorkspaceSettingsRecord,
} from '../types/toolfence';

/**
 * In-memory CSRF token paired with the HttpOnly `tf_session` cookie.
 * Never persisted to localStorage/sessionStorage.
 */
let memoryCsrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  memoryCsrfToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };

  if (MUTATING_METHODS.has(method) && memoryCsrfToken) {
    headers['X-CSRF-Token'] = memoryCsrfToken;
  }

  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });

  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      memoryCsrfToken = null;
      unauthorizedHandler?.();
    }
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }

  return data as T;
}

export const toolFenceApi = {
  // Authentication & Operator Sessions
  getAuthStatus: () => apiFetch<AuthStatusResponse>('/api/auth/status'),
  bootstrapCommander: async (payload: {
    username: string;
    displayName: string;
    email: string;
    password: string;
  }) => {
    const res = await apiFetch<{ operator: PublicOperator; csrfToken: string }>(
      '/api/auth/bootstrap-commander',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    memoryCsrfToken = res.csrfToken;
    return res;
  },
  login: async (payload: { username: string; password: string }) => {
    const res = await apiFetch<{ operator: PublicOperator; csrfToken: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    memoryCsrfToken = res.csrfToken;
    return res;
  },
  logout: async () => {
    try {
      await apiFetch<{ ok: boolean; message: string }>('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } finally {
      memoryCsrfToken = null;
    }
  },
  getMe: async () => {
    const res = await apiFetch<{ operator: PublicOperator; csrfToken: string }>('/api/auth/me');
    memoryCsrfToken = res.csrfToken;
    return res;
  },
  listOperators: () => apiFetch<{ items: PublicOperator[] }>('/api/operators'),
  createOperator: (payload: {
    username: string;
    displayName: string;
    email: string;
    password: string;
    role: OperatorRole;
  }) =>
    apiFetch<{ item: PublicOperator }>('/api/operators', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Agent Credentials
  listAgentCredentials: (agentId: string) =>
    apiFetch<{ items: PublicAgentCredential[] }>(
      `/api/agents/${encodeURIComponent(agentId)}/credentials`
    ),
  rotateAgentCredential: (agentId: string, payload?: { label?: string; revokePrevious?: boolean }) =>
    apiFetch<{ credential: PublicAgentCredential; rawSecret: string }>(
      `/api/agents/${encodeURIComponent(agentId)}/credentials/rotate`,
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }
    ),
  revokeAgentCredentials: (agentId: string, credentialId?: string) =>
    apiFetch<{ revokedCount: number }>(
      `/api/agents/${encodeURIComponent(agentId)}/credentials/revoke`,
      {
        method: 'POST',
        body: JSON.stringify(credentialId ? { credentialId } : {}),
      }
    ),

  // Gateway & Console Data
  getDashboardSummary: () => apiFetch<DashboardSummaryResponse>('/api/dashboard/summary'),
  getActivity: () => apiFetch<{ items: ThreatEventRecord[] }>('/api/activity'),
  getThreats: () => apiFetch<{ items: ThreatEventRecord[] }>('/api/threats'),
  getIncidents: () => apiFetch<{ items: IncidentRecord[] }>('/api/incidents'),
  updateIncidentStatus: (id: string, status: IncidentRecord['status']) =>
    apiFetch<{ item: IncidentRecord }>(`/api/incidents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getPolicies: () => apiFetch<{ items: PolicyRecord[] }>('/api/policies'),
  createPolicy: (payload: Partial<PolicyRecord>) =>
    apiFetch<{ item: PolicyRecord }>('/api/policies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePolicy: (id: string, patch: Partial<PolicyRecord>) =>
    apiFetch<{ item: PolicyRecord }>(`/api/policies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getTools: () => apiFetch<{ items: ToolRecord[] }>('/api/tools'),
  createTool: (payload: Partial<ToolRecord>) =>
    apiFetch<{ item: ToolRecord }>('/api/tools', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTool: (id: string, patch: Partial<ToolRecord>) =>
    apiFetch<{ item: ToolRecord }>(`/api/tools/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getAgents: () => apiFetch<{ items: AgentRecord[] }>('/api/agents'),
  updateAgent: (id: string, patch: Partial<AgentRecord>) =>
    apiFetch<{ item: AgentRecord }>(`/api/agents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getIntegrations: () => apiFetch<{ items: IntegrationRecord[] }>('/api/integrations'),
  createIntegration: (payload: Partial<IntegrationRecord>) =>
    apiFetch<{ item: IntegrationRecord }>('/api/integrations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testIntegration: (id: string) =>
    apiFetch<{ item: IntegrationRecord; message: string }>(
      `/api/integrations/${encodeURIComponent(id)}/test`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  getApprovals: (status = 'ALL') =>
    apiFetch<{ items: ApprovalRecord[] }>(`/api/approvals?status=${encodeURIComponent(status)}`),
  approveRequest: (id: string, note = '') =>
    apiFetch<{ message: string; item: ApprovalRecord }>(
      `/api/approvals/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: JSON.stringify({ note }) }
    ),
  rejectRequest: (id: string, note = '') =>
    apiFetch<{ message: string; item: ApprovalRecord }>(
      `/api/approvals/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: JSON.stringify({ note }) }
    ),
  getAuditEvents: () => apiFetch<{ items: AuditEventRecord[] }>('/api/audit'),
  exportAudit: async (format: 'csv' | 'json') => {
    const res = await fetch(`/api/audit/export?format=${format}`, {
      credentials: 'include',
    });
    if (!res.ok) {
      if (res.status === 401) {
        memoryCsrfToken = null;
        unauthorizedHandler?.();
      }
      let message = 'Failed to export audit records.';
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) message = body.error;
      } catch {
        // Ignore parse fallback
      }
      throw new Error(message);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = format === 'csv' ? 'toolfence-royal-war-log.csv' : 'toolfence-royal-war-log.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  getScenarios: () => apiFetch<{ items: SimulatorScenario[] }>('/api/simulator/scenarios'),
  runScenario: (scenarioId: string) =>
    apiFetch<{ scenario: SimulatorScenario; result: GatewayResponse }>('/api/simulator/run', {
      method: 'POST',
      body: JSON.stringify({ scenarioId }),
    }),
  getSettings: () => apiFetch<{ settings: WorkspaceSettingsRecord }>('/api/settings'),
  updateSettings: (patch: Partial<WorkspaceSettingsRecord> & { modeChangeReason?: string }) =>
    apiFetch<{ settings: WorkspaceSettingsRecord }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getOpenApiDocs: () => apiFetch<Record<string, unknown>>('/api/docs'),
};
