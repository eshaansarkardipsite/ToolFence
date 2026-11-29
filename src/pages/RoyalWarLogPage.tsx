import React, { useMemo, useState } from 'react';
import { DecisionPill } from '../components/StatusBadges';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';

export function RoyalWarLogPage() {
  const { auditEvents, summary, agents, showToast } = useToolFence();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [agentFilter, setAgentFilter] = useState('ALL');
  const [decisionFilter, setDecisionFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);

  const metrics = summary?.metrics;
  const inspected = metrics?.inspectedCalls ?? 12486;
  const safe = metrics?.safeExecutions ?? 12221;
  const blocked = metrics?.blockedActions ?? 247;
  const pending = metrics?.pendingApprovals ?? 18;
  const totalBase = Math.max(inspected, 1);

  const uniqueAgents = useMemo(() => {
    const set = new Set<string>();
    agents.forEach((a) => set.add(a.name));
    auditEvents.forEach((e) => set.add(e.agent));
    return Array.from(set).sort();
  }, [agents, auditEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = auditEvents.filter((e) => {
      const matchQuery =
        !q ||
        e.eventId.toLowerCase().includes(q) ||
        e.tool.toLowerCase().includes(q) ||
        e.agent.toLowerCase().includes(q) ||
        e.operation.toLowerCase().includes(q);
      const matchType = typeFilter === 'ALL' || e.eventType === typeFilter;
      const matchAgent = agentFilter === 'ALL' || e.agent === agentFilter;
      const matchDecision = decisionFilter === 'ALL' || e.decision === decisionFilter;
      return matchQuery && matchType && matchAgent && matchDecision;
    });

    return [...list].sort((a, b) =>
      sortOrder === 'newest' ? b.epoch - a.epoch : a.epoch - b.epoch
    );
  }, [auditEvents, searchQuery, typeFilter, agentFilter, decisionFilter, sortOrder]);

  const activeEvent = useMemo(
    () =>
      filteredEvents.find((e) => e.eventId === selectedEventId) ||
      auditEvents.find((e) => e.eventId === selectedEventId) ||
      filteredEvents[0] ||
      auditEvents[0] ||
      null,
    [filteredEvents, auditEvents, selectedEventId]
  );

  const handleExport = async (format: 'csv' | 'json') => {
    setExporting(format);
    try {
      await toolFenceApi.exportAudit(format);
      showToast(`Exported Royal War Log (${format.toUpperCase()}).`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md mb-space-xl pt-space-md">
        <div className="flex flex-col gap-space-xs">
          <div className="flex flex-wrap items-center gap-space-sm">
            <h1 className="font-headline-xl text-headline-xl text-text-primary tracking-tight">
              The Royal War Log
            </h1>
            <span className="inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm shadow-[0_2px_0_#996018]">
              <span className="material-symbols-outlined text-[14px] icon-filled">science</span>
              <span>DEMO DATA</span>
            </span>
          </div>
          <p className="font-body-md text-body-md text-text-secondary">
            A complete and traceable history of security decisions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-space-sm">
          <button
            className="inline-flex items-center gap-space-xs px-space-md py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-caps text-label-caps shadow-[0_4px_0_#996018] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all cursor-pointer disabled:opacity-60"
            disabled={exporting !== null}
            onClick={() => handleExport('csv')}
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            <span>{exporting === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
          </button>
          <button
            className="inline-flex items-center gap-space-xs px-space-md py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-caps text-label-caps shadow-[0_4px_0_#996018] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all cursor-pointer disabled:opacity-60"
            disabled={exporting !== null}
            onClick={() => handleExport('json')}
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">data_object</span>
            <span>{exporting === 'json' ? 'Exporting...' : 'Export JSON'}</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter mb-space-xl">
        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
          <div className="flex items-center gap-space-sm min-w-0">
            <div className="w-11 h-11 rounded-xl bg-wood-medium text-gold-light flex items-center justify-center shrink-0 shadow-[0_3px_0_#29170D]">
              <span className="material-symbols-outlined text-[22px] icon-filled">history_edu</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
                {inspected.toLocaleString()}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                Total Recorded Events
              </div>
            </div>
          </div>
          <svg aria-hidden="true" className="w-12 h-7 text-wood-light shrink-0" fill="none" viewBox="0 0 64 32">
            <path
              d="M2 26 L12 22 L22 24 L32 14 L42 16 L52 8 L62 10"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.5"
            />
          </svg>
        </div>

        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
          <div className="flex items-center gap-space-sm min-w-0">
            <div className="w-11 h-11 rounded-xl bg-status-allowed-bg text-status-allowed flex items-center justify-center shrink-0 shadow-[0_3px_0_#318348]">
              <span className="material-symbols-outlined text-[22px] icon-filled">verified_user</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-status-allowed leading-none">
                {safe.toLocaleString()}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                Allowed Actions
              </div>
            </div>
          </div>
          <span className="font-code-sm text-code-sm text-status-allowed bg-status-allowed-bg px-space-xs py-space-xxs rounded-full shrink-0">
            {((safe / totalBase) * 100).toFixed(1)}%
          </span>
        </div>

        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
          <div className="flex items-center gap-space-sm min-w-0">
            <div className="w-11 h-11 rounded-xl bg-status-blocked-bg text-status-blocked flex items-center justify-center shrink-0 shadow-[0_3px_0_#C94A35]">
              <span className="material-symbols-outlined text-[22px] icon-filled">gpp_bad</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-status-blocked leading-none">
                {blocked.toLocaleString()}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                Blocked Actions
              </div>
            </div>
          </div>
          <span className="font-code-sm text-code-sm text-status-blocked bg-status-blocked-bg px-space-xs py-space-xxs rounded-full shrink-0">
            {((blocked / totalBase) * 100).toFixed(1)}%
          </span>
        </div>

        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
          <div className="flex items-center gap-space-sm min-w-0">
            <div className="w-11 h-11 rounded-xl bg-status-review-bg text-status-review flex items-center justify-center shrink-0 shadow-[0_3px_0_#C7831B]">
              <span className="material-symbols-outlined text-[22px] icon-filled">hourglass_top</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-status-review leading-none">
                {pending.toLocaleString()}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                Pending Approvals
              </div>
            </div>
          </div>
          <span className="font-code-sm text-code-sm text-status-review bg-status-review-bg px-space-xs py-space-xxs rounded-full shrink-0">
            {((pending / totalBase) * 100).toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="bg-surface-parchment rounded-xl p-space-md shadow-[inset_0_2px_4px_rgba(41,23,13,0.2)] mb-space-lg">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-space-sm">
          <div className="relative">
            <span className="material-symbols-outlined text-[18px] text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              className="w-full pl-9 pr-3 py-space-xs rounded-lg bg-surface-cream text-text-primary placeholder:text-text-muted font-body-sm text-body-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] focus:outline-none"
              placeholder="Search Event ID or tool..."
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div>
            <select
              className="w-full px-3 py-space-xs rounded-lg bg-surface-cream text-text-primary font-body-sm text-body-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] focus:outline-none"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="ALL">All Event Types</option>
              <option value="Tool Invocation">Tool Invocation</option>
              <option value="DLP Inspection">DLP Inspection</option>
              <option value="Gate Policy">Gate Policy</option>
              <option value="Approval Request">Approval Request</option>
              <option value="Incident Update">Incident Update</option>
            </select>
          </div>
          <div>
            <select
              className="w-full px-3 py-space-xs rounded-lg bg-surface-cream text-text-primary font-body-sm text-body-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] focus:outline-none"
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
            >
              <option value="ALL">All Agents</option>
              {uniqueAgents.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          </div>
          <div>
            <select
              className="w-full px-3 py-space-xs rounded-lg bg-surface-cream text-text-primary font-body-sm text-body-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] focus:outline-none"
              value={decisionFilter}
              onChange={(e) => setDecisionFilter(e.target.value)}
            >
              <option value="ALL">All Decisions</option>
              <option value="Allowed">Allowed</option>
              <option value="Blocked">Blocked</option>
              <option value="Review Required">Review Required</option>
            </select>
          </div>
          <div>
            <select
              className="w-full px-3 py-space-xs rounded-lg bg-surface-cream text-text-primary font-body-sm text-body-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] focus:outline-none"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Content Grid: Parchment Table + Side Audit Event Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter items-start">
        <div className="xl:col-span-8 bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden">
          <div className="px-space-md py-space-sm bg-wood-dark text-surface-cream flex items-center justify-between">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-[18px] text-gold-light">
                cloud_download
              </span>
              <span className="font-headline-sm text-headline-sm">Parchment Chronicles</span>
            </div>
            <span className="font-code-sm text-code-sm text-gold-light">
              Showing {filteredEvents.length} of {auditEvents.length} recorded entries
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-parchment text-text-secondary font-label-caps text-label-caps">
                  <th className="py-space-sm px-space-md whitespace-nowrap">Timestamp</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Event ID</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Agent</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Tool</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Operation</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Policy Evaluated</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Decision</th>
                  <th className="py-space-sm px-space-md whitespace-nowrap">Execution Status</th>
                </tr>
              </thead>
              <tbody className="font-body-sm text-body-sm text-text-primary">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-space-xl text-center text-text-muted font-body-md">
                      No audit records match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((evt) => {
                    const isSelected = activeEvent?.eventId === evt.eventId;
                    return (
                      <tr
                        key={evt.eventId}
                        onClick={() => setSelectedEventId(evt.eventId)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-surface-parchment' : 'hover:bg-surface-parchment/60'
                        }`}
                      >
                        <td className="py-space-sm px-space-md font-code-sm text-code-sm text-text-secondary whitespace-nowrap">
                          {evt.timestamp}
                        </td>
                        <td className="py-space-sm px-space-md font-code-sm text-code-sm text-wood-dark whitespace-nowrap">
                          {evt.eventId}
                        </td>
                        <td className="py-space-sm px-space-md whitespace-nowrap">{evt.agent}</td>
                        <td className="py-space-sm px-space-md font-code-sm text-code-sm whitespace-nowrap">
                          {evt.tool}
                        </td>
                        <td className="py-space-sm px-space-md whitespace-nowrap">{evt.operation}</td>
                        <td className="py-space-sm px-space-md font-code-sm text-code-sm text-wood-medium whitespace-nowrap">
                          {evt.policy}
                        </td>
                        <td className="py-space-sm px-space-md whitespace-nowrap">
                          <DecisionPill decision={evt.decision} />
                        </td>
                        <td className="py-space-sm px-space-md text-text-secondary whitespace-nowrap">
                          {evt.executionStatus}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Side Audit Event Detail Panel */}
        <aside className="xl:col-span-4 bg-surface-cream rounded-xl shadow-[0_6px_0_#29170D,0_8px_16px_rgba(41,23,13,0.2)] overflow-hidden xl:sticky xl:top-[96px]">
          <div className="bg-wood-medium text-surface-cream px-space-md py-space-sm flex items-center justify-between">
            <div className="flex items-center gap-space-xs">
              <span className="material-symbols-outlined text-[20px] text-gold-light icon-filled">
                policy
              </span>
              <span className="font-headline-sm text-headline-sm">Audit Event Inspector</span>
            </div>
            <span className="font-code-sm text-code-sm bg-wood-dark text-gold-light px-space-xs py-space-xxs rounded">
              {activeEvent?.eventId || 'NONE'}
            </span>
          </div>
          <div className="bg-status-review-bg px-space-md py-space-xs flex items-center gap-space-xs text-status-review">
            <span className="material-symbols-outlined text-[16px] icon-filled">info</span>
            <span className="font-label-sm text-label-sm uppercase">
              {activeEvent?.isDemo
                ? 'Recorded Demo Event — Simulated Sandbox Trace'
                : 'Gateway Trace — Redacted Payload'}
            </span>
          </div>

          {activeEvent ? (
            <div className="p-space-md space-y-space-md">
              <div className="grid grid-cols-2 gap-space-sm">
                <div className="bg-surface-parchment rounded-lg p-space-xs">
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Unique Event ID
                  </div>
                  <div className="font-code-sm text-code-sm text-text-primary mt-space-xxs break-all">
                    {activeEvent.eventId}
                  </div>
                </div>
                <div className="bg-surface-parchment rounded-lg p-space-xs">
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Event Timestamp
                  </div>
                  <div className="font-code-sm text-code-sm text-text-primary mt-space-xxs">
                    {activeEvent.timestamp}
                  </div>
                </div>
              </div>

              <div className="space-y-space-xs">
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-text-muted uppercase">
                    Final Decision
                  </span>
                  <DecisionPill decision={activeEvent.decision} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-label-sm text-label-sm text-text-muted uppercase">
                    Execution Outcome
                  </span>
                  <span className="font-body-sm text-body-sm text-text-primary">
                    {activeEvent.executionStatus}
                  </span>
                </div>
              </div>

              <div className="bg-surface-parchment rounded-lg p-space-sm space-y-space-xs">
                <div>
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Agent Identity &amp; Origin
                  </div>
                  <div className="font-body-sm text-body-sm text-text-primary">
                    {activeEvent.agent}
                  </div>
                  <div className="font-code-sm text-code-sm text-text-secondary">
                    {activeEvent.origin}
                  </div>
                </div>
                <div>
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Tool Name &amp; Policy
                  </div>
                  <div className="font-code-sm text-code-sm text-text-primary">
                    {activeEvent.tool} &bull;{' '}
                    <span className="text-wood-medium">{activeEvent.policy}</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="font-label-sm text-label-sm text-text-muted uppercase mb-space-xxs">
                  Redacted Arguments
                </div>
                <pre className="bg-wood-dark text-gold-light font-code-sm text-code-sm p-space-sm rounded-lg overflow-x-auto whitespace-pre-wrap break-all">
                  {activeEvent.redactedArgs}
                </pre>
              </div>

              <div className="space-y-space-xs">
                <div>
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Permission Checks
                  </div>
                  <div className="font-body-sm text-body-sm text-text-primary">
                    {activeEvent.permissionChecks}
                  </div>
                </div>
                <div>
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    DLP Scan Results
                  </div>
                  <div className="font-body-sm text-body-sm text-text-primary">
                    {activeEvent.dlpResults}
                  </div>
                </div>
                <div>
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Detection Signals
                  </div>
                  <div className="font-code-sm text-code-sm text-status-blocked">
                    {activeEvent.detectionSignals}
                  </div>
                </div>
                <div>
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Trace Summary
                  </div>
                  <div className="font-body-sm text-body-sm text-text-secondary">
                    {activeEvent.outcome}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-space-lg text-center text-text-muted font-body-sm">
              Select a war log entry to inspect its trace.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
