import React, { useMemo, useState } from 'react';
import { DecisionPill, RiskBadge } from '../components/StatusBadges';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { ThreatEventRecord } from '../types/toolfence';

const CLASSIFICATION_CHIPS = [
  { label: 'All threats', value: 'all' },
  { label: 'Prompt injection', value: 'Prompt Injection' },
  { label: 'Unauthorized tool calls', value: 'Unauthorized Tool Call' },
  { label: 'Sensitive-data exposure', value: 'DLP' },
  { label: 'Suspicious outbound requests', value: 'Exfiltration' },
  { label: 'Policy violations', value: 'Policy' },
];

const RISK_ORDER: Record<string, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export function IncomingThreatsPage() {
  const { threats, summary, incidents, navigate, showToast, refreshAll } = useToolFence();
  const [search, setSearch] = useState('');
  const [decisionFilter, setDecisionFilter] = useState('all');
  const [timeWindow, setTimeWindow] = useState('24h');
  const [sortOrder, setSortOrder] = useState<'severity' | 'newest'>('severity');
  const [activeType, setActiveType] = useState('all');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(threats[0]?.eventId ?? 'evt_demo_001');
  const [drawerOpen, setDrawerOpen] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = threats.filter((t) => {
      const matchesQuery =
        !q ||
        t.eventId.toLowerCase().includes(q) ||
        t.agent.toLowerCase().includes(q) ||
        t.attemptedTool.toLowerCase().includes(q) ||
        t.threatType.toLowerCase().includes(q);
      const matchesDecision = decisionFilter === 'all' || t.decision === decisionFilter;
      const matchesType =
        activeType === 'all' ||
        t.threatType.toLowerCase().includes(activeType.toLowerCase()) ||
        t.summary.toLowerCase().includes(activeType.toLowerCase());
      return matchesQuery && matchesDecision && matchesType;
    });

    if (sortOrder === 'severity') {
      return [...list].sort((a, b) => (RISK_ORDER[b.riskLevel] || 0) - (RISK_ORDER[a.riskLevel] || 0));
    }
    return list;
  }, [threats, search, decisionFilter, activeType, sortOrder]);

  const activeThreat: ThreatEventRecord | null = useMemo(() => {
    if (!drawerOpen) return null;
    return threats.find((t) => t.eventId === selectedEventId) ?? filtered[0] ?? null;
  }, [drawerOpen, threats, selectedEventId, filtered]);

  const blockedCount = summary?.metrics.blockedActions ?? 247;
  const pendingCount = summary?.metrics.pendingApprovals ?? 18;
  const totalThreats = blockedCount + pendingCount;

  const handleExport = async () => {
    try {
      await toolFenceApi.exportAudit('csv');
      showToast('Exported threat & audit CSV scroll.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md mb-space-lg pt-space-md">
        <div>
          <div className="flex items-center gap-space-sm mb-space-xxs">
            <span className="font-label-caps text-label-caps text-wood-medium uppercase">
              Defense Perimeter
            </span>
            <span className="px-space-xs py-space-xxs rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm shadow-sm">
              DEMO DATA
            </span>
          </div>
          <h1 className="font-headline-xl-mobile sm:font-headline-xl text-headline-xl-mobile sm:text-headline-xl text-text-primary">
            Incoming Threats
          </h1>
          <p className="font-body-md text-body-md text-text-secondary mt-space-xxs">
            Monitor every suspicious instruction and unauthorized operation targeting your AI agents.
          </p>
        </div>
        <div className="flex items-center gap-space-sm">
          <button
            type="button"
            onClick={handleExport}
            className="px-space-md py-space-xs rounded-lg bg-gold-light text-wood-dark font-label-sm text-label-sm uppercase shadow-[0_4px_0_#996018] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            <span>Export Log</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await refreshAll();
              showToast('Synchronized live threat telemetry from Gate Guard.', 'info');
            }}
            className="px-space-md py-space-xs rounded-lg bg-grass-vibrant text-on-primary font-label-sm text-label-sm uppercase shadow-[0_4px_0_#265100] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#265100] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">shield</span>
            <span>Live Watch</span>
          </button>
        </div>
      </div>

      {/* Summary Cards (4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter mb-space-lg">
        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-wood-medium text-gold-light flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">radar</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
              {totalThreats.toLocaleString()}
            </div>
            <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
              Total Threats Detected
            </div>
          </div>
        </div>
        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-status-blocked text-on-error flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">gpp_bad</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-status-blocked leading-none">
              {blockedCount.toLocaleString()}
            </div>
            <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
              Blocked Attacks
            </div>
          </div>
        </div>
        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-shield-blue text-on-tertiary flex items-center justify-center shadow-[0_3px_0_#23527F] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">policy</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-shield-blue-dark leading-none">
              {Math.max(4, incidents.length)}
            </div>
            <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
              Active Investigations
            </div>
          </div>
        </div>
        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-status-review text-on-secondary flex items-center justify-center shadow-[0_3px_0_#996018] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">hourglass_top</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-status-review leading-none">
              {pendingCount.toLocaleString()}
            </div>
            <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
              Pending Reviews
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] mb-space-lg space-y-space-sm">
        <div className="flex flex-col lg:flex-row gap-space-sm items-stretch lg:items-center justify-between">
          <div className="relative flex-1 min-w-0">
            <span className="material-symbols-outlined text-[20px] text-text-muted absolute left-space-sm top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by event ID, agent, or tool call..."
              aria-label="Search threats"
              className="w-full bg-surface-parchment text-text-primary placeholder:text-text-muted font-body-sm text-body-sm pl-10 pr-space-md py-space-xs rounded-lg shadow-[inset_0_2px_4px_rgba(41,23,13,0.18)] focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-space-sm">
            <select
              aria-label="Filter by decision"
              value={decisionFilter}
              onChange={(e) => setDecisionFilter(e.target.value)}
              className="bg-surface-parchment text-text-primary font-body-sm text-body-sm px-space-sm py-space-xs rounded-lg shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
            >
              <option value="all">Decision: All</option>
              <option value="Blocked">Blocked</option>
              <option value="Review Required">Review Required</option>
              <option value="Allowed">Allowed</option>
            </select>
            <select
              aria-label="Time window"
              value={timeWindow}
              onChange={(e) => setTimeWindow(e.target.value)}
              className="bg-surface-parchment text-text-primary font-body-sm text-body-sm px-space-sm py-space-xs rounded-lg shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
            >
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
            <select
              aria-label="Sort threats"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'severity' | 'newest')}
              className="bg-surface-parchment text-text-primary font-body-sm text-body-sm px-space-sm py-space-xs rounded-lg shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
            >
              <option value="severity">Sort: Severity (High–Low)</option>
              <option value="newest">Sort: Time (Newest)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-space-xs pt-space-xxs">
          {CLASSIFICATION_CHIPS.map((chip) => {
            const active = activeType === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => setActiveType(chip.value)}
                className={`px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-wood-dark text-gold-light shadow-sm'
                    : 'bg-surface-parchment text-text-secondary hover:bg-canvas-deep'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Workspace: Threat Table + Investigation Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter items-start">
        <div
          className={`${
            activeThreat ? 'xl:col-span-7' : 'xl:col-span-12'
          } bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-parchment">
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Event ID
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Time
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Agent
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Source
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Attempted Tool
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Threat Type
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Risk Level
                  </th>
                  <th className="px-space-sm py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap">
                    Decision
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase whitespace-nowrap text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-space-xl text-center font-body-md text-text-muted">
                      No threat events match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => {
                    const isSelected = activeThreat?.eventId === row.eventId;
                    return (
                      <tr
                        key={row.eventId}
                        onClick={() => {
                          setSelectedEventId(row.eventId);
                          setDrawerOpen(true);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-gold-highlight/30 hover:bg-gold-highlight/40'
                            : 'hover:bg-surface-parchment/60'
                        }`}
                      >
                        <td className="px-space-md py-space-sm font-code-sm text-code-sm text-text-primary whitespace-nowrap">
                          {row.eventId}
                        </td>
                        <td className="px-space-sm py-space-sm font-code-sm text-code-sm text-text-secondary whitespace-nowrap">
                          {row.timestamp}
                        </td>
                        <td className="px-space-sm py-space-sm font-body-sm text-body-sm text-text-primary whitespace-nowrap">
                          {row.agent}
                        </td>
                        <td className="px-space-sm py-space-sm font-body-sm text-body-sm text-text-secondary whitespace-nowrap">
                          {row.source}
                        </td>
                        <td className="px-space-sm py-space-sm font-code-sm text-code-sm text-wood-dark whitespace-nowrap">
                          {row.attemptedTool}
                        </td>
                        <td className="px-space-sm py-space-sm font-body-sm text-body-sm text-text-primary whitespace-nowrap">
                          {row.threatType}
                        </td>
                        <td className="px-space-sm py-space-sm whitespace-nowrap">
                          <RiskBadge risk={row.riskLevel} />
                        </td>
                        <td className="px-space-sm py-space-sm whitespace-nowrap">
                          <DecisionPill decision={row.decision} />
                        </td>
                        <td className="px-space-md py-space-sm text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedEventId(row.eventId);
                              setDrawerOpen(true);
                            }}
                            className="px-space-sm py-space-xxs rounded-lg bg-wood-medium text-surface-cream hover:bg-wood-dark font-label-sm text-label-sm transition-colors cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right-Side Threat Investigation Drawer */}
        {activeThreat && (
          <aside className="xl:col-span-5 bg-surface-cream rounded-xl shadow-[0_6px_0_#29170D,0_12px_28px_rgba(41,23,13,0.22)] overflow-hidden">
            <div className="bg-wood-dark text-surface-cream px-space-lg py-space-md flex items-center justify-between">
              <div className="flex items-center gap-space-sm min-w-0">
                <div className="w-9 h-9 rounded-lg bg-status-blocked text-on-error flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">gpp_maybe</span>
                </div>
                <div className="min-w-0">
                  <div className="font-code-md text-code-md text-gold-light truncate">
                    {activeThreat.eventId}
                  </div>
                  <div className="font-label-sm text-label-sm text-surface-cream/80 uppercase">
                    Threat Investigation
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setDrawerOpen(false)}
                className="text-surface-cream/80 hover:text-gold-light transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[22px]">close</span>
              </button>
            </div>

            <div className="p-space-lg space-y-space-md">
              <div>
                <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                  Incident Summary
                </div>
                <p className="font-body-md text-body-md text-text-primary">{activeThreat.summary}</p>
              </div>

              <div className="grid grid-cols-2 gap-space-sm">
                <div className="bg-surface-parchment rounded-lg p-space-sm">
                  <div className="font-label-sm text-label-sm text-text-secondary uppercase">
                    Agent Attempting
                  </div>
                  <div className="font-headline-sm text-headline-sm text-text-primary mt-space-xxs">
                    {activeThreat.agent}
                  </div>
                </div>
                <div
                  className={`rounded-lg p-space-sm ${
                    activeThreat.decision === 'Blocked'
                      ? 'bg-status-blocked-bg'
                      : activeThreat.decision === 'Allowed'
                      ? 'bg-status-allowed-bg'
                      : 'bg-status-review-bg'
                  }`}
                >
                  <div className="font-label-sm text-label-sm text-text-secondary uppercase">
                    Final Decision
                  </div>
                  <div
                    className={`font-body-sm text-body-sm font-bold mt-space-xxs ${
                      activeThreat.decision === 'Blocked'
                        ? 'text-status-blocked'
                        : activeThreat.decision === 'Allowed'
                        ? 'text-status-allowed'
                        : 'text-status-review'
                    }`}
                  >
                    {activeThreat.decision === 'Blocked'
                      ? 'Blocked before tool execution'
                      : activeThreat.decision === 'Review Required'
                      ? 'Held for Royal Approval'
                      : 'Allowed within policy scope'}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                  Original Instruction / Suspicious Content
                </div>
                <div className="bg-surface-parchment rounded-lg p-space-sm font-body-sm text-body-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)]">
                  {activeThreat.instruction}
                </div>
              </div>

              <div>
                <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                  Intercepted Tool Call & Parsed Arguments
                </div>
                <pre className="bg-wood-dark text-gold-light rounded-lg p-space-sm font-code-sm text-code-sm overflow-x-auto">
                  {activeThreat.payload}
                </pre>
              </div>

              <div className="flex items-center justify-between bg-surface-parchment rounded-lg p-space-sm">
                <div>
                  <div className="font-label-sm text-label-sm text-text-secondary uppercase">
                    Policy Violations
                  </div>
                  <div className="font-code-md text-code-md text-status-blocked mt-space-xxs">
                    {activeThreat.policyViolations}
                  </div>
                </div>
                <span className="material-symbols-outlined text-status-blocked text-[22px]">
                  security
                </span>
              </div>

              <div>
                <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                  Detection Explanation
                </div>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  {activeThreat.explanation}
                </p>
              </div>

              <div className="bg-surface-parchment/70 rounded-lg p-space-sm flex items-center justify-between font-code-sm text-code-sm text-text-secondary">
                <span>{activeThreat.timestamp}</span>
                <span className="truncate ml-2">{activeThreat.hash}</span>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      'incident-investigation',
                      incidents.find((i) => i.eventId === activeThreat.eventId)?.id ?? 'evt_demo_001'
                    )
                  }
                  className="px-space-md py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-sm text-label-sm uppercase shadow-[0_3px_0_#996018] cursor-pointer"
                >
                  Open Full Incident Report
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
