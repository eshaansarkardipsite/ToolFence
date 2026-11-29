import React, { useMemo, useState } from 'react';
import { SafeImage } from '../components/StatusBadges';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { IntegrationRecord } from '../types/toolfence';

const CATEGORIES = [
  'all',
  'AI Model Providers',
  'Agent Frameworks',
  'MCP Servers',
  'External APIs',
  'Databases',
  'Email Services',
  'File Systems',
] as const;

export function AlliedAgentsIntegrationsPage() {
  const { agents, integrations, tools, showToast, refreshAll } = useToolFence();
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'AI Model Providers' as IntegrationRecord['category'],
    protocol: 'HTTPS / REST',
    endpoint: 'https://sandbox-outpost.toolfence.local/v1',
  });

  const filteredIntegrations = useMemo(() => {
    if (activeCategory === 'all') return integrations;
    return integrations.filter((i) => i.category === activeCategory);
  }, [integrations, activeCategory]);

  const stats = useMemo(() => {
    const connected = integrations.filter((i) => i.status === 'Demo Connected').length;
    const blockedSum = agents.reduce((acc, a) => acc + a.blockedCount, 0);
    const totalGovernedSlots = integrations.reduce((acc, i) => acc + i.governedToolsCount, 0);
    return {
      agentsCount: agents.length,
      governedCount: Math.max(tools.length, totalGovernedSlots),
      connectedLabel: `${connected} / ${integrations.length}`,
      blockedActions: blockedSum,
    };
  }, [agents, integrations, tools]);

  const handleCreateIntegration = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await toolFenceApi.createIntegration(form);
      await refreshAll();
      setModalOpen(false);
      setForm({
        name: '',
        category: 'AI Model Providers',
        protocol: 'HTTPS / REST',
        endpoint: 'https://sandbox-outpost.toolfence.local/v1',
      });
      showToast(`Outpost "${res.item.name}" connected in DEMO MODE.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create integration.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestConnection = async (id: string) => {
    setTestingId(id);
    try {
      const res = await toolFenceApi.testIntegration(id);
      await refreshAll();
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Connection test failed.', 'error');
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="flex flex-col w-full gap-space-xl">
      {/* Header & Command Bar */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-lg pt-space-md">
        <div className="flex flex-col gap-space-xs max-w-3xl">
          <div className="flex items-center gap-space-sm">
            <span className="font-label-caps text-label-caps text-gold-deep uppercase tracking-widest">
              08 // KINGDOM CONNECTIONS
            </span>
            <span className="inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm shadow-sm">
              <span className="material-symbols-outlined text-[14px] icon-filled">science</span>
              DEMO MODE
            </span>
          </div>
          <h1 className="font-headline-xl text-headline-xl text-text-primary">
            Allied Agents &amp; Kingdom Connections
          </h1>
          <p className="font-body-md text-body-md text-text-secondary">
            Manage the agents, frameworks and external services connected to your security gateway.
          </p>
        </div>
        <div className="flex items-center gap-space-md shrink-0">
          <button
            className="inline-flex items-center gap-space-xs px-space-lg py-space-sm rounded-xl bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-headline-sm text-headline-sm uppercase tracking-wide shadow-[0_4px_0_#996018,0_6px_12px_rgba(41,23,13,0.18)] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all cursor-pointer"
            onClick={() => setModalOpen(true)}
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">add_circle</span>
            <span>+ Add Integration</span>
          </button>
        </div>
      </section>

      {/* Gateway Telemetry Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-wood-medium text-gold-light flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">smart_toy</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
              {stats.agentsCount}
            </div>
            <div className="font-label-sm text-label-sm text-text-muted uppercase mt-space-xxs truncate">
              Allied Agents
            </div>
          </div>
        </div>

        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-grass-deep text-on-primary flex items-center justify-center shadow-[0_3px_0_#29170D] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">construction</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
              {stats.governedCount}
            </div>
            <div className="font-label-sm text-label-sm text-text-muted uppercase mt-space-xxs truncate">
              Governed Tools
            </div>
          </div>
        </div>

        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-shield-blue text-on-tertiary flex items-center justify-center shadow-[0_3px_0_#23527F] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">hub</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
              {stats.connectedLabel}
            </div>
            <div className="font-label-sm text-label-sm text-text-muted uppercase mt-space-xxs leading-tight">
              Outposts Connected
            </div>
          </div>
        </div>

        <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] flex items-center gap-space-md">
          <div className="w-12 h-12 rounded-xl bg-status-blocked text-on-error flex items-center justify-center shadow-[0_3px_0_#7D1F12] shrink-0">
            <span className="material-symbols-outlined text-[26px] icon-filled">gpp_bad</span>
          </div>
          <div className="min-w-0">
            <div className="font-headline-lg text-headline-lg text-status-blocked leading-none">
              {stats.blockedActions}
            </div>
            <div className="font-label-sm text-label-sm text-text-muted uppercase mt-space-xxs truncate">
              Blocked Action
            </div>
          </div>
        </div>
      </section>

      {/* Section 01: Allied Agents */}
      <section className="flex flex-col gap-space-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-space-sm">
            <span className="font-label-caps text-label-caps text-gold-deep uppercase">
              01 // ACTIVE GARRISON
            </span>
            <h2 className="font-headline-lg text-headline-lg text-text-primary">Allied Agents</h2>
          </div>
          <span className="font-label-sm text-label-sm text-text-muted uppercase">[DEMO DATA]</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter">
          {agents.map((agent) => {
            const isGuarded = agent.status === 'Guarded' || agent.status === 'Suspended';
            return (
              <article
                key={agent.id}
                className="bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_8px_16px_rgba(41,23,13,0.12)] overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-1"
              >
                <div>
                  <div className="bg-wood-medium text-surface-cream px-space-md py-space-sm flex items-center justify-between">
                    <div className="flex items-center gap-space-xs min-w-0">
                      <span className="material-symbols-outlined text-gold-light text-[20px]">
                        {agent.icon || 'smart_toy'}
                      </span>
                      <span className="font-code-sm text-code-sm text-gold-light truncate">
                        {agent.framework}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-sm text-label-sm shrink-0 ${
                        isGuarded
                          ? 'bg-status-review-bg text-status-review'
                          : 'bg-status-allowed-bg text-status-allowed'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px] icon-filled">
                        {isGuarded ? 'shield' : 'verified_user'}
                      </span>
                      {agent.status}
                    </span>
                  </div>
                  <div className="p-space-md flex flex-col gap-space-sm">
                    <div className="flex items-center gap-space-sm">
                      <SafeImage
                        src={agent.avatarUrl}
                        alt={agent.name}
                        fallbackIcon={agent.icon || 'smart_toy'}
                        className="w-12 h-12 rounded-lg object-cover shrink-0 shadow-sm"
                      />
                      <div className="min-w-0">
                        <h3 className="font-headline-sm text-headline-sm text-text-primary truncate">
                          {agent.name}
                        </h3>
                        <p className="font-body-sm text-body-sm text-text-secondary truncate">
                          {agent.roleScope}
                        </p>
                      </div>
                    </div>
                    <div className="bg-surface-parchment rounded-lg p-space-sm flex flex-col gap-space-xxs">
                      <span className="font-label-sm text-label-sm text-text-muted uppercase">
                        Assigned Tools
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {agent.assignedTools.map((toolName) => {
                          const isHighRiskTool = toolName === 'delete_file';
                          return (
                            <span
                              key={toolName}
                              className={`px-2 py-0.5 rounded font-code-sm text-code-sm shadow-sm ${
                                isHighRiskTool
                                  ? 'bg-status-blocked-bg text-status-blocked'
                                  : 'bg-surface-cream text-text-primary'
                              }`}
                            >
                              {toolName}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="px-space-md py-space-sm bg-surface-parchment/60 flex items-center justify-between">
                  <span className="font-body-sm text-body-sm text-text-muted">
                    Last activity: <strong className="text-text-primary">{agent.lastActivity}</strong>
                  </span>
                  {agent.blockedCount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm">
                      <span className="material-symbols-outlined text-[13px] icon-filled">block</span>
                      {agent.blockedCount} Blocked
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-status-allowed">
                      <span className="w-2 h-2 rounded-full bg-status-allowed" />
                      Healthy
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 02: Integration Categories & Outpost Cards */}
      <section className="flex flex-col gap-space-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm">
          <div className="flex items-center gap-space-sm">
            <span className="font-label-caps text-label-caps text-gold-deep uppercase">
              02 // KINGDOM OUTPOSTS
            </span>
            <h2 className="font-headline-lg text-headline-lg text-text-primary">
              Connected Services &amp; Protocols
            </h2>
          </div>
          <div className="inline-flex items-center gap-space-xs px-space-sm py-space-xxs rounded-lg bg-surface-parchment text-text-secondary font-body-sm text-body-sm">
            <span className="material-symbols-outlined text-[16px] text-wood-medium">lock</span>
            <span>No real API credentials exposed in demo mode</span>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-space-xs">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-space-md py-space-xs rounded-full font-label-sm text-label-sm uppercase cursor-pointer transition-all ${
                  active
                    ? 'bg-wood-dark text-gold-light shadow-[0_3px_0_#29170D]'
                    : 'bg-surface-parchment text-text-secondary hover:bg-surface-cream'
                }`}
              >
                {cat === 'all' ? 'All Outposts' : cat}
              </button>
            );
          })}
        </div>

        {/* Outpost Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter">
          {filteredIntegrations.map((item) => {
            const isConnected = item.status === 'Demo Connected';
            return (
              <article
                key={item.id}
                className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] flex flex-col justify-between gap-space-md"
              >
                <div className="flex items-start justify-between gap-space-sm">
                  <div className="flex items-center gap-space-sm min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl ${
                        item.colorClass || 'bg-wood-dark text-gold-light'
                      } flex items-center justify-center shrink-0 shadow-[0_3px_0_#29170D]`}
                    >
                      <span className="material-symbols-outlined text-[22px]">
                        {item.icon || 'hub'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-headline-sm text-headline-sm text-text-primary truncate">
                        {item.name}
                      </h3>
                      <span className="font-label-sm text-label-sm text-text-muted uppercase">
                        {item.category}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-sm text-label-sm shrink-0 ${
                      isConnected
                        ? 'bg-status-allowed-bg text-status-allowed'
                        : 'bg-status-review-bg text-status-review'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px] icon-filled">
                      {isConnected ? 'check_circle' : 'hourglass_top'}
                    </span>
                    {item.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-space-sm bg-surface-parchment rounded-lg p-space-sm">
                  <div>
                    <div className="font-label-sm text-label-sm text-text-muted uppercase">
                      Protocol
                    </div>
                    <div className="font-code-sm text-code-sm text-text-primary">{item.protocol}</div>
                  </div>
                  <div>
                    <div className="font-label-sm text-label-sm text-text-muted uppercase">
                      Governed Tools
                    </div>
                    <div className="font-headline-sm text-headline-sm text-text-primary">
                      {item.governedToolsCount} {item.governedToolsCount === 1 ? 'Tool' : 'Tools'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-space-xs pt-space-xxs">
                  <div className="flex items-center gap-1.5 text-text-secondary font-body-sm text-body-sm min-w-0">
                    <span className="material-symbols-outlined text-[16px] text-wood-medium shrink-0">
                      vpn_key_off
                    </span>
                    <span className="truncate">No real API credentials exposed</span>
                  </div>
                  <button
                    type="button"
                    disabled={testingId === item.id}
                    onClick={() => handleTestConnection(item.id)}
                    className="px-space-sm py-1 rounded-lg bg-surface-parchment hover:bg-wood-medium hover:text-gold-light text-wood-dark font-label-sm text-label-sm uppercase shrink-0 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {testingId === item.id ? 'Testing...' : 'Test Connection'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Add Integration Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-wood-shadow/60 backdrop-blur-sm p-space-md">
          <form
            onSubmit={handleCreateIntegration}
            className="bg-surface-cream rounded-xl shadow-[0_12px_32px_rgba(41,23,13,0.45)] w-full max-w-lg overflow-hidden"
          >
            <div className="bg-wood-dark text-gold-light px-space-lg py-space-md flex items-center justify-between">
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined">add_moderator</span>
                <h3 className="font-headline-md text-headline-md">Connect New Outpost</h3>
              </div>
              <button
                className="text-surface-cream/80 hover:text-surface-cream cursor-pointer"
                onClick={() => setModalOpen(false)}
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg flex flex-col gap-space-md">
              <p className="font-body-sm text-body-sm text-text-secondary">
                Register a new AI model provider, MCP server, or external API behind the ToolFence
                runtime gate. Demo mode uses simulated credentials.
              </p>
              <div className="flex flex-col gap-space-xxs">
                <label className="font-label-sm text-label-sm text-text-primary uppercase">
                  Outpost Name
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="bg-surface-parchment rounded-lg px-space-sm py-space-xs font-body-md text-body-md text-text-primary placeholder:text-text-muted shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                  placeholder="e.g., Anthropic Claude Gateway"
                  type="text"
                />
              </div>
              <div className="grid grid-cols-2 gap-space-sm">
                <div className="flex flex-col gap-space-xxs">
                  <label className="font-label-sm text-label-sm text-text-primary uppercase">
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        category: e.target.value as IntegrationRecord['category'],
                      }))
                    }
                    className="bg-surface-parchment rounded-lg px-space-sm py-space-xs font-body-sm text-body-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                  >
                    <option value="AI Model Providers">AI Model Providers</option>
                    <option value="Agent Frameworks">Agent Frameworks</option>
                    <option value="MCP Servers">MCP Servers</option>
                    <option value="External APIs">External APIs</option>
                    <option value="Databases">Databases</option>
                    <option value="Email Services">Email Services</option>
                    <option value="File Systems">File Systems</option>
                  </select>
                </div>
                <div className="flex flex-col gap-space-xxs">
                  <label className="font-label-sm text-label-sm text-text-primary uppercase">
                    Protocol
                  </label>
                  <input
                    value={form.protocol}
                    onChange={(e) => setForm((p) => ({ ...p, protocol: e.target.value }))}
                    className="bg-surface-parchment rounded-lg px-space-sm py-space-xs font-code-sm text-code-sm text-text-primary shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
                    type="text"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-space-sm pt-space-sm">
                <button
                  className="px-space-md py-space-xs rounded-lg bg-surface-parchment text-text-primary font-headline-sm text-headline-sm cursor-pointer"
                  onClick={() => setModalOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  disabled={submitting}
                  className="px-space-lg py-space-xs rounded-lg bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-headline-sm text-headline-sm shadow-[0_3px_0_#29170D] active:translate-y-[2px] cursor-pointer disabled:opacity-60"
                  type="submit"
                >
                  {submitting ? 'Saving...' : 'Save Outpost'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
