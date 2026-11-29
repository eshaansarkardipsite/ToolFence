import React, { useMemo, useState } from 'react';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { ToolRecord } from '../types/toolfence';

function riskBadge(risk: string) {
  if (risk === 'Critical' || risk === 'High') {
    return (
      <span className="inline-flex items-center gap-1 px-space-xs py-space-xxs rounded-full bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm">
        {risk}
      </span>
    );
  }
  if (risk === 'Medium') {
    return (
      <span className="inline-flex items-center gap-1 px-space-xs py-space-xxs rounded-full bg-status-review-bg text-status-review font-label-sm text-label-sm">
        {risk}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-space-xs py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
      {risk}
    </span>
  );
}

function permBadge(perm: string) {
  if (perm === 'Approval Required') {
    return (
      <span className="inline-flex items-center gap-1 px-space-xs py-space-xxs rounded-full bg-status-review-bg text-status-review font-label-sm text-label-sm">
        {perm}
      </span>
    );
  }
  if (perm === 'Restricted' || perm === 'Disabled') {
    return (
      <span className="inline-flex items-center gap-1 px-space-xs py-space-xxs rounded-full bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm">
        {perm}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-space-xs py-space-xxs rounded-full bg-surface-parchment text-text-primary font-label-sm text-label-sm">
      {perm}
    </span>
  );
}

export function RoyalArmoryPage() {
  const { tools, auditEvents, showToast, refreshAll } = useToolFence();
  const [search, setSearch] = useState('');
  const [permFilter, setPermFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [selectedToolName, setSelectedToolName] = useState<string>('send_email');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [newTool, setNewTool] = useState({
    name: '',
    description: '',
    protocol: 'MCP / JSON-RPC',
    connectedAgent: 'Operations Agent',
    permission: 'Restricted' as ToolRecord['permission'],
    risk: 'Medium' as ToolRecord['risk'],
    allowedArgs: 'target_id, payload',
    permissionScope: 'custom:governed_tool',
  });

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tools.filter((t) => {
      const matchSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.connectedAgent.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q);
      const matchPerm = permFilter === 'all' || t.permission === permFilter;
      const matchRisk = riskFilter === 'all' || t.risk === riskFilter;
      return matchSearch && matchPerm && matchRisk;
    });
  }, [tools, search, permFilter, riskFilter]);

  const selectedTool = useMemo(
    () => tools.find((t) => t.name === selectedToolName) || tools[0] || null,
    [tools, selectedToolName]
  );

  const toolAuditEvents = useMemo(() => {
    if (!selectedTool) return [];
    return auditEvents
      .filter((e) => e.tool.toLowerCase().includes(selectedTool.name.toLowerCase()))
      .slice(0, 3);
  }, [auditEvents, selectedTool]);

  const inventoryStats = useMemo(() => {
    const registered = tools.length;
    const governed = tools.filter((t) => t.governed).length;
    const restricted = tools.filter(
      (t) => t.permission === 'Restricted' || t.risk === 'Critical'
    ).length;
    const approvalReq = tools.filter((t) => t.permission === 'Approval Required').length;
    return { registered, governed, restricted, approvalReq };
  }, [tools]);

  const handleToggleDanger = async () => {
    if (!selectedTool) return;
    try {
      const next = !selectedTool.allowUnvettedExternal;
      await toolFenceApi.updateTool(selectedTool.id, { allowUnvettedExternal: next });
      await refreshAll();
      showToast(
        `${selectedTool.name}: Allow Unvetted External ${next ? 'ENABLED (High Risk)' : 'DISABLED (Protected)'}.`,
        next ? 'error' : 'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update tool setting.', 'error');
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await toolFenceApi.createTool(newTool);
      await refreshAll();
      setSelectedToolName(res.item.name);
      setDrawerOpen(true);
      setRegisterOpen(false);
      setNewTool({
        name: '',
        description: '',
        protocol: 'MCP / JSON-RPC',
        connectedAgent: 'Operations Agent',
        permission: 'Restricted',
        risk: 'Medium',
        allowedArgs: 'target_id, payload',
        permissionScope: 'custom:governed_tool',
      });
      showToast(`Registered tool "${res.item.name}" in Royal Armory.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to register tool.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col w-full gap-space-lg">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md pt-space-md">
        <div>
          <div className="flex items-center gap-space-xs mb-space-xxs">
            <span className="font-label-caps text-label-caps text-wood-medium uppercase">
              INFRASTRUCTURE
            </span>
            <span className="text-text-muted">/</span>
            <span className="font-label-caps text-label-caps text-gold-deep uppercase">
              TOOL REGISTRY
            </span>
          </div>
          <h1 className="font-headline-xl text-headline-xl text-text-primary leading-none">
            The Royal Armory
          </h1>
          <p className="font-body-md text-body-md text-text-secondary mt-space-xs">
            Every tool connected to your AI agents, registered and governed.
          </p>
        </div>
        <div className="flex items-center gap-space-sm">
          <button
            className="px-space-lg py-space-sm rounded-xl bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-headline-sm text-headline-sm uppercase tracking-wide shadow-[inset_0_2px_0_rgba(255,255,255,0.4),0_4px_0_#996018,0_6px_12px_rgba(41,23,13,0.2)] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center gap-space-xs cursor-pointer"
            onClick={() => setRegisterOpen(true)}
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">add_circle</span>
            <span>+ Register Tool</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="flex flex-col gap-space-xs">
        <div className="flex items-center justify-between">
          <span className="font-label-caps text-label-caps text-text-secondary uppercase">
            ARMORY INVENTORY
          </span>
          <span className="px-space-xs py-space-xxs rounded-full bg-surface-parchment text-wood-medium font-label-sm text-label-sm shadow-sm">
            DEMO DATA
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-wood-medium text-gold-light flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
              <span className="material-symbols-outlined text-[24px]">swords</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
                {inventoryStats.registered}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
                REGISTERED TOOLS
              </div>
            </div>
          </div>

          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-grass-deep text-on-primary flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
              <span className="material-symbols-outlined text-[24px]">verified_user</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-status-allowed leading-none">
                {inventoryStats.governed}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
                GOVERNED TOOLS
              </div>
            </div>
          </div>

          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-status-blocked text-on-error flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
              <span className="material-symbols-outlined text-[24px]">gpp_maybe</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-status-blocked leading-none">
                {inventoryStats.restricted}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
                RESTRICTED TOOLS
              </div>
            </div>
          </div>

          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-gold-trim text-wood-dark flex items-center justify-center shadow-[0_3px_0_#996018] shrink-0">
              <span className="material-symbols-outlined text-[24px]">gavel</span>
            </div>
            <div className="min-w-0">
              <div className="font-headline-lg text-headline-lg text-status-review leading-none">
                {inventoryStats.approvalReq}
              </div>
              <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs truncate">
                APPROVAL REQUIRED
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-space-md">
        <div className="relative flex-1 min-w-0">
          <span className="material-symbols-outlined text-[20px] text-text-muted absolute left-space-sm top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            className="w-full pl-10 pr-space-md py-space-xs rounded-lg bg-surface-parchment shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] font-body-sm text-body-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:bg-surface-cream transition-colors"
            placeholder="Search tools by name, agent, or description..."
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-space-sm">
          <div className="flex items-center gap-space-xs">
            <label className="font-label-sm text-label-sm text-text-secondary uppercase" htmlFor="permFilter">
              Permission:
            </label>
            <select
              className="px-space-sm py-space-xs rounded-lg bg-surface-parchment shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] font-body-sm text-body-sm text-text-primary focus:outline-none cursor-pointer"
              id="permFilter"
              value={permFilter}
              onChange={(e) => setPermFilter(e.target.value)}
            >
              <option value="all">All Levels</option>
              <option value="Read-only">Read-only</option>
              <option value="Write">Write</option>
              <option value="Restricted">Restricted</option>
              <option value="Approval Required">Approval Required</option>
              <option value="Disabled">Disabled</option>
            </select>
          </div>
          <div className="flex items-center gap-space-xs">
            <label className="font-label-sm text-label-sm text-text-secondary uppercase" htmlFor="riskFilter">
              Risk:
            </label>
            <select
              className="px-space-sm py-space-xs rounded-lg bg-surface-parchment shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] font-body-sm text-body-sm text-text-primary focus:outline-none cursor-pointer"
              id="riskFilter"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
            >
              <option value="all">All Risks</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Content Split: Registry Table + Right-Side Tool Detail Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter items-start">
        <div
          className={`${
            drawerOpen && selectedTool ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-parchment">
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Tool Name
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Connected Agent
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Permission
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Allowed Args
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Risk
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Last Exec
                  </th>
                  <th className="px-space-md py-space-sm font-label-caps text-label-caps text-text-secondary uppercase">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="font-body-sm text-body-sm text-text-primary">
                {filteredTools.map((t) => {
                  const isSelected = selectedTool?.name === t.name && drawerOpen;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => {
                        setSelectedToolName(t.name);
                        setDrawerOpen(true);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-surface-parchment' : 'hover:bg-surface-parchment/60'
                      }`}
                    >
                      <td className="px-space-md py-space-sm">
                        <div className="font-code-sm text-code-sm text-text-primary font-bold">
                          {t.name}
                        </div>
                        <div className="font-body-sm text-body-sm text-text-muted line-clamp-1 max-w-[200px]">
                          {t.description}
                        </div>
                      </td>
                      <td className="px-space-md py-space-sm font-body-sm text-body-sm text-text-primary">
                        {t.connectedAgent}
                      </td>
                      <td className="px-space-md py-space-sm">{permBadge(t.permission)}</td>
                      <td className="px-space-md py-space-sm font-code-sm text-code-sm text-text-secondary">
                        {t.allowedArgs}
                      </td>
                      <td className="px-space-md py-space-sm">{riskBadge(t.risk)}</td>
                      <td className="px-space-md py-space-sm font-code-sm text-code-sm text-text-muted">
                        {t.lastExec}
                      </td>
                      <td className="px-space-md py-space-sm">
                        <span className="inline-flex items-center gap-1 text-status-allowed font-label-sm text-label-sm">
                          <span className="w-2 h-2 rounded-full bg-status-allowed" />
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredTools.length === 0 && (
            <div className="p-space-2xl text-center">
              <span className="material-symbols-outlined text-[36px] text-text-muted mb-space-xs">
                search_off
              </span>
              <p className="font-body-md text-body-md text-text-secondary">
                No tools match your current filter criteria.
              </p>
            </div>
          )}
        </div>

        {/* Right-Side Tool Detail Drawer */}
        {drawerOpen && selectedTool && (
          <aside className="xl:col-span-4 bg-surface-cream rounded-xl shadow-[0_6px_0_#29170D,0_12px_24px_rgba(41,23,13,0.22)] overflow-hidden flex flex-col">
            <div className="bg-wood-medium text-surface-cream px-space-md py-space-md flex items-center justify-between shadow-[inset_0_1px_0_rgba(255,230,139,0.3)]">
              <div className="flex items-center gap-space-sm min-w-0">
                <div className="w-9 h-9 rounded-lg bg-gold-trim text-wood-dark flex items-center justify-center shadow-[0_2px_0_#29170D] shrink-0">
                  <span className="material-symbols-outlined text-[20px]">mail_lock</span>
                </div>
                <div className="min-w-0">
                  <div className="font-code-md text-code-md text-gold-light font-bold truncate">
                    {selectedTool.name}
                  </div>
                  <div className="font-label-sm text-label-sm text-surface-cream/80 truncate">
                    {selectedTool.connectedAgent}
                  </div>
                </div>
              </div>
              <button
                aria-label="Close drawer"
                className="text-surface-cream/80 hover:text-surface-cream p-space-xxs rounded-lg hover:bg-wood-light transition-colors cursor-pointer"
                onClick={() => setDrawerOpen(false)}
                type="button"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="p-space-md flex flex-col gap-space-md">
              <div className="flex flex-wrap items-center gap-space-xs">
                {riskBadge(`${selectedTool.risk} Risk`)}
                {permBadge(selectedTool.permission)}
              </div>

              <p className="font-body-sm text-body-sm text-text-secondary">
                {selectedTool.description}
              </p>

              {/* Execution Statistics + Inline SVG Sparkline */}
              <div className="bg-surface-parchment rounded-xl p-space-sm">
                <div className="flex items-center justify-between mb-space-xs">
                  <span className="font-label-caps text-label-caps text-text-secondary uppercase">
                    Execution Stats (24h)
                  </span>
                  <span className="font-code-sm text-code-sm text-text-primary font-bold">
                    {selectedTool.calls24h.toLocaleString()} calls
                  </span>
                </div>
                <div className="flex items-end justify-between gap-space-md">
                  <div className="flex gap-space-md">
                    <div>
                      <div className="font-headline-sm text-headline-sm text-status-allowed">
                        {selectedTool.allowed24h.toLocaleString()}
                      </div>
                      <div className="font-label-sm text-label-sm text-text-muted">Allowed</div>
                    </div>
                    <div>
                      <div className="font-headline-sm text-headline-sm text-status-review">
                        {selectedTool.pending24h.toLocaleString()}
                      </div>
                      <div className="font-label-sm text-label-sm text-text-muted">Pending</div>
                    </div>
                    <div>
                      <div className="font-headline-sm text-headline-sm text-status-blocked">
                        {selectedTool.blocked24h.toLocaleString()}
                      </div>
                      <div className="font-label-sm text-label-sm text-text-muted">Blocked</div>
                    </div>
                  </div>
                  <svg aria-hidden="true" className="w-24 h-7 text-grass-deep" fill="none" viewBox="0 0 100 28">
                    <path
                      d="M2 22 L16 18 L30 20 L44 10 L58 14 L72 6 L86 11 L98 4"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2.5"
                    />
                  </svg>
                </div>
              </div>

              {/* Input Schema */}
              <div>
                <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                  Input Schema
                </div>
                <pre className="bg-wood-dark text-gold-light p-space-sm rounded-xl font-code-sm text-code-sm overflow-x-auto leading-relaxed">
                  {JSON.stringify(selectedTool.inputSchema, null, 2)}
                </pre>
              </div>

              {/* Permission Scope & Associated Policies */}
              <div className="grid grid-cols-1 gap-space-sm">
                <div>
                  <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                    Permission Scope
                  </div>
                  <div className="bg-surface-parchment px-space-sm py-space-xs rounded-lg font-code-sm text-code-sm text-text-primary">
                    {selectedTool.permissionScope}
                  </div>
                </div>
                <div>
                  <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                    Associated Policies
                  </div>
                  <div className="flex flex-wrap gap-space-xs">
                    {selectedTool.associatedPolicies.map((p) => (
                      <span
                        key={p}
                        className="px-space-sm py-space-xxs rounded-lg bg-wood-medium text-gold-light font-code-sm text-code-sm"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recent Activity */}
              <div>
                <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xxs">
                  Recent Activity
                </div>
                <div className="space-y-space-xxs">
                  {toolAuditEvents.length > 0 ? (
                    toolAuditEvents.map((ev) => (
                      <div
                        key={ev.eventId}
                        className="flex items-center justify-between bg-surface-parchment px-space-sm py-space-xxs rounded-lg font-code-sm text-code-sm"
                      >
                        <span className="text-text-primary truncate">
                          {ev.timestamp} — {ev.agent}
                        </span>
                        <span
                          className={`font-bold ${
                            ev.decision === 'Allowed'
                              ? 'text-status-allowed'
                              : ev.decision === 'Blocked'
                              ? 'text-status-blocked'
                              : 'text-status-review'
                          }`}
                        >
                          {ev.decision.toUpperCase()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="bg-surface-parchment px-space-sm py-space-xs rounded-lg font-body-sm text-body-sm text-text-muted">
                      No recent War Log traces matched `{selectedTool.name}` yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Danger Zone */}
              <div className="bg-status-blocked-bg rounded-xl p-space-sm flex flex-col gap-space-xs">
                <div className="flex items-start gap-space-xs">
                  <span className="material-symbols-outlined text-[18px] text-status-blocked shrink-0 mt-0.5">
                    warning
                  </span>
                  <p className="font-body-sm text-body-sm text-status-blocked">
                    <strong>Danger Zone:</strong> Bypassing approval or enabling unrestricted write/external access exposes the village to data exfiltration.
                  </p>
                </div>
                <div className="flex items-center justify-between pt-space-xxs">
                  <span className="font-label-sm text-label-sm text-text-primary uppercase">
                    Allow Unvetted External
                  </span>
                  <button
                    aria-pressed={selectedTool.allowUnvettedExternal}
                    className={`w-11 h-6 rounded-full relative transition-colors cursor-pointer ${
                      selectedTool.allowUnvettedExternal ? 'bg-status-blocked' : 'bg-stone-medium'
                    }`}
                    onClick={handleToggleDanger}
                    type="button"
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-surface-cream absolute left-1 top-1 transition-transform ${
                        selectedTool.allowUnvettedExternal ? 'translate-x-5' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Register Tool Modal */}
      {registerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-wood-shadow/60 backdrop-blur-sm p-space-md">
          <form
            onSubmit={handleRegisterSubmit}
            className="bg-surface-cream rounded-xl shadow-[0_12px_32px_rgba(41,23,13,0.45)] w-full max-w-lg overflow-hidden"
          >
            <div className="bg-wood-dark text-gold-light px-space-lg py-space-md flex items-center justify-between">
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined">swords</span>
                <h3 className="font-headline-md text-headline-md">Register Governed Tool</h3>
              </div>
              <button
                className="text-surface-cream/80 hover:text-surface-cream cursor-pointer"
                onClick={() => setRegisterOpen(false)}
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg flex flex-col gap-space-md">
              <div>
                <label className="font-label-sm text-label-sm text-text-primary uppercase">
                  Tool Name (snake_case)
                </label>
                <input
                  required
                  value={newTool.name}
                  onChange={(e) => setNewTool((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., export_audit_scroll"
                  className="mt-1 w-full bg-surface-parchment rounded-lg px-space-sm py-space-xs font-code-sm text-code-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                />
              </div>
              <div>
                <label className="font-label-sm text-label-sm text-text-primary uppercase">
                  Description
                </label>
                <textarea
                  required
                  rows={2}
                  value={newTool.description}
                  onChange={(e) => setNewTool((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe allowed behavior and sandbox boundaries..."
                  className="mt-1 w-full bg-surface-parchment rounded-lg px-space-sm py-space-xs font-body-sm text-body-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-space-sm">
                <div>
                  <label className="font-label-sm text-label-sm text-text-primary uppercase">
                    Connected Agent
                  </label>
                  <select
                    value={newTool.connectedAgent}
                    onChange={(e) => setNewTool((p) => ({ ...p, connectedAgent: e.target.value }))}
                    className="mt-1 w-full bg-surface-parchment rounded-lg px-space-sm py-space-xs font-body-sm text-body-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                  >
                    <option>Research Assistant</option>
                    <option>Support Assistant</option>
                    <option>Operations Agent</option>
                    <option>Data Analyst</option>
                  </select>
                </div>
                <div>
                  <label className="font-label-sm text-label-sm text-text-primary uppercase">
                    Permission Level
                  </label>
                  <select
                    value={newTool.permission}
                    onChange={(e) =>
                      setNewTool((p) => ({
                        ...p,
                        permission: e.target.value as ToolRecord['permission'],
                      }))
                    }
                    className="mt-1 w-full bg-surface-parchment rounded-lg px-space-sm py-space-xs font-body-sm text-body-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                  >
                    <option value="Read-only">Read-only</option>
                    <option value="Write">Write</option>
                    <option value="Restricted">Restricted</option>
                    <option value="Approval Required">Approval Required</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-space-sm">
                <div>
                  <label className="font-label-sm text-label-sm text-text-primary uppercase">
                    Risk Classification
                  </label>
                  <select
                    value={newTool.risk}
                    onChange={(e) =>
                      setNewTool((p) => ({ ...p, risk: e.target.value as ToolRecord['risk'] }))
                    }
                    className="mt-1 w-full bg-surface-parchment rounded-lg px-space-sm py-space-xs font-body-sm text-body-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="font-label-sm text-label-sm text-text-primary uppercase">
                    Allowed Args
                  </label>
                  <input
                    value={newTool.allowedArgs}
                    onChange={(e) => setNewTool((p) => ({ ...p, allowedArgs: e.target.value }))}
                    className="mt-1 w-full bg-surface-parchment rounded-lg px-space-sm py-space-xs font-code-sm text-code-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-space-sm pt-space-sm">
                <button
                  type="button"
                  onClick={() => setRegisterOpen(false)}
                  className="px-space-md py-space-xs rounded-lg bg-surface-parchment text-text-primary font-headline-sm text-headline-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-space-lg py-space-xs rounded-lg bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-headline-sm text-headline-sm shadow-[0_3px_0_#29170D] active:translate-y-[2px] cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Registering...' : 'Register Tool'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
