import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setCsrfToken, setUnauthorizedHandler, toolFenceApi } from '../services/api';
import {
  AgentRecord,
  ApprovalRecord,
  AuditEventRecord,
  DashboardSummaryResponse,
  IncidentRecord,
  IntegrationRecord,
  OperatorRole,
  PolicyRecord,
  PublicOperator,
  ScreenId,
  SimulatorScenario,
  ThreatEventRecord,
  ToolRecord,
  WorkspaceSettingsRecord,
} from '../types/toolfence';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export type AuthState = 'loading' | 'needs_bootstrap' | 'unauthenticated' | 'authenticated';

interface ToolFenceContextValue {
  authState: AuthState;
  currentOperator: PublicOperator | null;
  bootstrapCommander: (payload: {
    username: string;
    displayName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  login: (payload: { username: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  screen: ScreenId;
  selectedIncidentId: string;
  navigate: (screen: ScreenId, incidentId?: string) => void;
  loading: boolean;
  error: string | null;
  summary: DashboardSummaryResponse | null;
  threats: ThreatEventRecord[];
  incidents: IncidentRecord[];
  policies: PolicyRecord[];
  tools: ToolRecord[];
  agents: AgentRecord[];
  integrations: IntegrationRecord[];
  approvals: ApprovalRecord[];
  auditEvents: AuditEventRecord[];
  scenarios: SimulatorScenario[];
  settings: WorkspaceSettingsRecord | null;
  operatorRole: OperatorRole;
  toast: ToastState | null;
  dismissToast: () => void;
  showToast: (message: string, tone?: ToastState['tone']) => void;
  refreshAll: () => Promise<void>;
}

const ToolFenceContext = createContext<ToolFenceContextValue | null>(null);

export function ToolFenceProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [currentOperator, setCurrentOperator] = useState<PublicOperator | null>(null);
  const [screen, setScreen] = useState<ScreenId>('village-overview');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('evt_demo_001');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [threats, setThreats] = useState<ThreatEventRecord[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [tools, setTools] = useState<ToolRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [scenarios, setScenarios] = useState<SimulatorScenario[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettingsRecord | null>(null);

  const operatorRole: OperatorRole = currentOperator?.role ?? 'Read-only Viewer';

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4800);
    return () => clearTimeout(timer);
  }, [toast]);

  const clearDomainState = useCallback(() => {
    setSummary(null);
    setThreats([]);
    setIncidents([]);
    setPolicies([]);
    setTools([]);
    setAgents([]);
    setIntegrations([]);
    setApprovals([]);
    setAuditEvents([]);
    setScenarios([]);
    setSettings(null);
    setError(null);
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        summaryRes,
        threatsRes,
        incidentsRes,
        policiesRes,
        toolsRes,
        agentsRes,
        integrationsRes,
        approvalsRes,
        auditRes,
        scenariosRes,
        settingsRes,
      ] = await Promise.all([
        toolFenceApi.getDashboardSummary(),
        toolFenceApi.getThreats(),
        toolFenceApi.getIncidents(),
        toolFenceApi.getPolicies(),
        toolFenceApi.getTools(),
        toolFenceApi.getAgents(),
        toolFenceApi.getIntegrations(),
        toolFenceApi.getApprovals('ALL'),
        toolFenceApi.getAuditEvents(),
        toolFenceApi.getScenarios(),
        toolFenceApi.getSettings(),
      ]);

      setSummary(summaryRes);
      setThreats(threatsRes.items);
      setIncidents(incidentsRes.items);
      setPolicies(policiesRes.items);
      setTools(toolsRes.items);
      setAgents(agentsRes.items);
      setIntegrations(integrationsRes.items);
      setApprovals(approvalsRes.items);
      setAuditEvents(auditRes.items);
      setScenarios(scenariosRes.items);
      setSettings(settingsRes.settings);
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to synchronize with ToolFence gateway.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Register unauthorized 401 handler so expired/revoked sessions immediately return to AuthGate & tear down SSE
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCsrfToken(null);
      setCurrentOperator(null);
      setAuthState('unauthenticated');
      clearDomainState();
      setLoading(false);
    });
    return () => setUnauthorizedHandler(null);
  }, [clearDomainState]);

  // Initial auth/session check on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await toolFenceApi.getAuthStatus();
        if (cancelled) return;
        if (!status.initialized) {
          setCsrfToken(null);
          setCurrentOperator(null);
          setAuthState('needs_bootstrap');
          setLoading(false);
          return;
        }
        if (!status.authenticated || !status.operator) {
          setCsrfToken(null);
          setCurrentOperator(null);
          setAuthState('unauthenticated');
          setLoading(false);
          return;
        }
        setCsrfToken(status.csrfToken);
        setCurrentOperator(status.operator);
        setAuthState('authenticated');
        await refreshAll();
      } catch (err) {
        if (cancelled) return;
        setAuthState('unauthenticated');
        setError(err instanceof Error ? err.message : 'Unable to check authentication status.');
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshAll]);

  // SSE stream opens ONLY while authenticated, and automatically closes on logout or 401
  useEffect(() => {
    if (authState !== 'authenticated') {
      return;
    }
    const es = new EventSource('/api/stream', { withCredentials: true });
    const onUpdate = () => {
      void refreshAll();
    };
    es.addEventListener('gateway_decision', onUpdate);
    es.addEventListener('approval_updated', onUpdate);
    es.onerror = () => {
      // Verify session status if SSE disconnects unexpectedly
      void toolFenceApi.getAuthStatus().then((st) => {
        if (!st.authenticated) {
          setCsrfToken(null);
          setCurrentOperator(null);
          setAuthState(st.initialized ? 'unauthenticated' : 'needs_bootstrap');
          clearDomainState();
        }
      }).catch(() => {
        // Ignore transient network check errors
      });
    };
    return () => {
      es.removeEventListener('gateway_decision', onUpdate);
      es.removeEventListener('approval_updated', onUpdate);
      es.close();
    };
  }, [authState, refreshAll, clearDomainState]);

  const bootstrapCommander = useCallback(
    async (payload: {
      username: string;
      displayName: string;
      email: string;
      password: string;
    }) => {
      const res = await toolFenceApi.bootstrapCommander(payload);
      setCurrentOperator(res.operator);
      setAuthState('authenticated');
      await refreshAll();
      showToast(`${res.operator.displayName} initialized. Welcome to Iron Keep.`, 'success');
    },
    [refreshAll, showToast]
  );

  const login = useCallback(
    async (payload: { username: string; password: string }) => {
      const res = await toolFenceApi.login(payload);
      setCurrentOperator(res.operator);
      setAuthState('authenticated');
      await refreshAll();
      showToast(`Signed in as ${res.operator.displayName} (${res.operator.role}).`, 'success');
    },
    [refreshAll, showToast]
  );

  const logout = useCallback(async () => {
    await toolFenceApi.logout();
    setCurrentOperator(null);
    setAuthState('unauthenticated');
    clearDomainState();
    setLoading(false);
    setScreen('village-overview');
    showToast('Signed out cleanly. Session and live telemetry stream closed.', 'info');
  }, [clearDomainState, showToast]);

  const navigate = useCallback((nextScreen: ScreenId, incidentId?: string) => {
    if (incidentId) {
      setSelectedIncidentId(incidentId);
    }
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <ToolFenceContext.Provider
      value={{
        authState,
        currentOperator,
        bootstrapCommander,
        login,
        logout,
        screen,
        selectedIncidentId,
        navigate,
        loading,
        error,
        summary,
        threats,
        incidents,
        policies,
        tools,
        agents,
        integrations,
        approvals,
        auditEvents,
        scenarios,
        settings,
        operatorRole,
        toast,
        dismissToast,
        showToast,
        refreshAll,
      }}
    >
      {children}
    </ToolFenceContext.Provider>
  );
}

export function useToolFence(): ToolFenceContextValue {
  const ctx = useContext(ToolFenceContext);
  if (!ctx) {
    throw new Error('useToolFence must be used inside ToolFenceProvider');
  }
  return ctx;
}
