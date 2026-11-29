import React, { useMemo, useState } from 'react';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { PolicyAction, PolicyRecord, RiskLevel } from '../types/toolfence';

const POLICY_ICONS: Record<string, string> = {
  'TF-GATE-001': 'fort',
  'TF-RBAC-002': 'castle',
  'TF-DLP-003': 'enhanced_encryption',
  'TF-APPROVAL-004': 'gavel',
  'TF-WATCH-005': 'visibility',
};

export function GuardPoliciesPage() {
  const { policies, showToast, refreshAll } = useToolFence();
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'paused' | 'draft'>('all');
  const [search, setSearch] = useState('');
  const [editingPolicy, setEditingPolicy] = useState<PolicyRecord | null>(null);
  const [historyPolicy, setHistoryPolicy] = useState<PolicyRecord | null>(null);
  const [confirmDisablePolicy, setConfirmDisablePolicy] = useState<PolicyRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [newForm, setNewForm] = useState({
    id: '',
    name: '',
    description: '',
    scope: 'All Agents & Registered Tools',
    enforcement: 'DENY' as PolicyAction,
    severity: 'HIGH' as RiskLevel,
    priority: 10,
  });

  const [editForm, setEditForm] = useState({
    name: '',
    description: '',
    scope: '',
    enforcement: 'DENY' as PolicyAction,
    severity: 'HIGH' as RiskLevel,
    priority: 1,
  });

  const counts = useMemo(
    () => ({
      all: policies.length,
      active: policies.filter((p) => p.status === 'active').length,
      paused: policies.filter((p) => p.status === 'paused').length,
      draft: policies.filter((p) => p.status === 'draft').length,
    }),
    [policies]
  );

  const visiblePolicies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return policies.filter((p) => {
      const matchesTab = filterTab === 'all' || p.status === filterTab;
      const matchesSearch =
        !q ||
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });
  }, [policies, filterTab, search]);

  const executeToggle = async (policy: PolicyRecord, nextEnabled: boolean) => {
    try {
      await toolFenceApi.updatePolicy(policy.id, {
        enabled: nextEnabled,
        status: nextEnabled ? 'active' : 'paused',
      });
      await refreshAll();
      showToast(
        `Policy ${policy.id} ${nextEnabled ? 'enabled' : 'paused'} and recorded in Royal War Log.`,
        nextEnabled ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to toggle policy.', 'error');
    }
  };

  const handleToggleClick = (policy: PolicyRecord) => {
    const nextEnabled = !policy.enabled;
    if (!nextEnabled && policy.severity === 'CRITICAL') {
      setConfirmDisablePolicy(policy);
      return;
    }
    void executeToggle(policy, nextEnabled);
  };

  const openEdit = (policy: PolicyRecord) => {
    setEditForm({
      name: policy.name,
      description: policy.description,
      scope: policy.scope,
      enforcement: policy.enforcement,
      severity: policy.severity,
      priority: policy.priority,
    });
    setEditingPolicy(policy);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPolicy) return;
    try {
      await toolFenceApi.updatePolicy(editingPolicy.id, editForm);
      await refreshAll();
      setEditingPolicy(null);
      showToast(`Policy ${editingPolicy.id} saved cleanly.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save policy.', 'error');
    }
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await toolFenceApi.createPolicy(newForm);
      await refreshAll();
      setCreateOpen(false);
      setNewForm({
        id: '',
        name: '',
        description: '',
        scope: 'All Agents & Registered Tools',
        enforcement: 'DENY',
        severity: 'HIGH',
        priority: 10,
      });
      showToast(`Created guard policy ${res.item.id}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create policy.', 'error');
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Top Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-space-md pb-space-lg pt-space-md">
        <div className="flex flex-col gap-space-xs">
          <div className="flex flex-wrap items-center gap-space-sm">
            <h1 className="font-headline-xl-mobile sm:font-headline-xl text-headline-xl-mobile sm:text-headline-xl text-text-primary">
              Your Defensive Structures
            </h1>
            <span className="px-space-sm py-space-xxs rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm shadow-sm">
              DEMO CONFIGURATION
            </span>
          </div>
          <p className="font-body-lg text-body-lg text-text-secondary">
            Build and manage the rules protecting your village.
          </p>
        </div>
        <div className="flex items-center gap-space-sm">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-space-lg py-space-sm rounded-xl bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-caps text-label-caps shadow-[0_4px_0_#996018,0_6px_12px_rgba(41,23,13,0.18)] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">add_circle</span>
            <span>+ Create New Policy</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.1)] mb-space-xl flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div className="flex flex-wrap items-center gap-space-xs">
          {(
            [
              { id: 'all', label: `All Rules (${counts.all})` },
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'paused', label: `Paused (${counts.paused})` },
              { id: 'draft', label: `Draft (${counts.draft})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`px-space-md py-space-xs rounded-full font-label-caps text-label-caps transition-all cursor-pointer ${
                filterTab === tab.id
                  ? 'bg-wood-dark text-gold-light shadow-sm'
                  : 'bg-surface-parchment text-text-secondary hover:bg-canvas-deep'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-80">
          <span className="material-symbols-outlined text-[20px] text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rule name or ID (e.g. TF-DLP-003)"
            aria-label="Search policies"
            className="w-full pl-10 pr-space-md py-space-xs rounded-xl bg-surface-parchment text-text-primary placeholder:text-text-muted font-body-sm text-body-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.15)] focus:outline-none"
          />
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter items-start">
        <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-gutter">
          {visiblePolicies.map((policy) => {
            const isFullWidth = policy.id === 'TF-WATCH-005';
            const icon = POLICY_ICONS[policy.id] || 'security';
            return (
              <article
                key={policy.id}
                className={`${
                  isFullWidth ? 'md:col-span-2' : ''
                } bg-surface-cream rounded-xl overflow-hidden shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex flex-col justify-between transition-transform hover:-translate-y-0.5`}
              >
                <div>
                  <div className="bg-wood-medium px-space-md py-space-sm flex items-center justify-between gap-space-xs">
                    <div className="flex items-center gap-space-sm min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-wood-dark flex items-center justify-center text-gold-light shadow-sm shrink-0">
                        <span className="material-symbols-outlined text-[20px] icon-filled">
                          {icon}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-code-sm text-code-sm text-gold-light">{policy.id}</div>
                        <h2 className="font-headline-sm text-headline-sm text-surface-cream truncate">
                          {policy.name}
                        </h2>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={policy.enabled}
                      aria-label={`Toggle ${policy.id}`}
                      onClick={() => handleToggleClick(policy)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors shadow-inner ${
                        policy.enabled ? 'bg-grass-vibrant' : 'bg-stone-medium'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-surface-cream shadow-md transition-transform ${
                          policy.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-space-md flex flex-col gap-space-sm">
                    <p className="font-body-sm text-body-sm text-text-secondary">
                      {policy.description}
                    </p>

                    {policy.advisoryNote && (
                      <div className="bg-status-review-bg rounded-lg p-space-sm flex items-start gap-space-xs">
                        <span className="material-symbols-outlined text-[18px] text-status-review shrink-0 mt-0.5">
                          info
                        </span>
                        <p className="font-body-sm text-body-sm text-text-primary">
                          <strong>Security Signal Notice:</strong>{' '}
                          {policy.advisoryNote.replace('Security Signal Notice:', '').trim()}
                        </p>
                      </div>
                    )}

                    <div
                      className={`bg-surface-parchment rounded-lg p-space-sm ${
                        isFullWidth
                          ? 'grid grid-cols-1 sm:grid-cols-3 gap-space-sm'
                          : 'flex flex-col gap-space-xs'
                      }`}
                    >
                      <div className={isFullWidth ? 'flex flex-col gap-space-xxs' : 'flex items-center justify-between gap-space-xs'}>
                        <span className="font-label-sm text-label-sm text-text-muted uppercase">Scope</span>
                        <span className="font-body-sm text-body-sm text-text-primary">{policy.scope}</span>
                      </div>
                      <div className={isFullWidth ? 'flex flex-col gap-space-xxs' : 'flex items-center justify-between gap-space-xs'}>
                        <span className="font-label-sm text-label-sm text-text-muted uppercase">Enforcement</span>
                        <div>
                          {policy.enforcement === 'DENY' ? (
                            <span className="inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm">
                              <span className="material-symbols-outlined text-[14px]">block</span>
                              <span>Deny</span>
                            </span>
                          ) : policy.enforcement === 'ALLOW' ? (
                            <span className="inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
                              <span className="material-symbols-outlined text-[14px]">verified_user</span>
                              <span>Allow / Deny</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full bg-status-review-bg text-status-review font-label-sm text-label-sm">
                              <span className="material-symbols-outlined text-[14px]">hourglass_top</span>
                              <span>Require Approval</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className={isFullWidth ? 'flex flex-col gap-space-xxs' : 'flex items-center justify-between gap-space-xs'}>
                        <span className="font-label-sm text-label-sm text-text-muted uppercase">Severity</span>
                        <div>
                          <span
                            className={`px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm ${
                              policy.severity === 'CRITICAL'
                                ? 'bg-status-blocked text-on-error'
                                : policy.severity === 'HIGH'
                                ? 'bg-status-review text-on-primary'
                                : 'bg-shield-blue text-on-tertiary'
                            }`}
                          >
                            {policy.severity}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-space-md pb-space-md pt-space-xs flex items-center justify-between gap-space-sm">
                  <span className="font-code-sm text-code-sm text-text-muted">
                    Updated {policy.updatedAt}
                    {!policy.enabled && !policy.updatedAt.includes('Paused') ? ' • Paused' : ''}
                  </span>
                  <div className="flex items-center gap-space-xs">
                    <button
                      type="button"
                      onClick={() => setHistoryPolicy(policy)}
                      className="px-space-sm py-space-xxs rounded-lg bg-surface-parchment hover:bg-canvas-deep text-text-primary font-label-sm text-label-sm transition-colors flex items-center gap-space-xxs cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">history</span>
                      <span>History</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(policy)}
                      className="px-space-sm py-space-xxs rounded-lg bg-wood-dark hover:bg-wood-light text-gold-light font-label-sm text-label-sm transition-colors flex items-center gap-space-xxs cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">edit</span>
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Right 4 Columns: Rule Evaluation Order Panel */}
        <aside className="xl:col-span-4 bg-wood-dark text-surface-cream rounded-xl p-space-lg shadow-[0_6px_0_#29170D,0_8px_16px_rgba(41,23,13,0.25)] flex flex-col gap-space-md">
          <div className="flex items-center justify-between gap-space-sm">
            <div>
              <div className="font-label-caps text-label-caps text-gold-trim uppercase">Runtime Pipeline</div>
              <h2 className="font-headline-md text-headline-md text-gold-light">Rule Evaluation Order</h2>
            </div>
            <div className="w-10 h-10 rounded-lg bg-wood-medium flex items-center justify-center text-gold-light">
              <span className="material-symbols-outlined text-[22px]">account_tree</span>
            </div>
          </div>
          <p className="font-body-sm text-body-sm text-surface-cream/80">
            Every incoming AI tool call is inspected sequentially through these five defensive checkpoints before reaching execution.
          </p>
          <div className="flex flex-col gap-space-xs">
            {[
              {
                num: 1,
                title: 'Identity',
                desc: 'Verify agent, user, and role credentials (TF-RBAC-002).',
              },
              {
                num: 2,
                title: 'Scope',
                desc: 'Confirm registered tool & least-privilege arguments (TF-GATE-001).',
              },
              {
                num: 3,
                title: 'Data Checks',
                desc: 'Scan for secrets, tokens, and PII (TF-DLP-003).',
              },
              {
                num: 4,
                title: 'Risk / Approval',
                desc: 'Check injection signals & human sign-off (TF-APPROVAL-004).',
              },
            ].map((step) => (
              <React.Fragment key={step.num}>
                <div className="bg-wood-medium rounded-xl p-space-sm flex items-start gap-space-sm">
                  <div className="w-7 h-7 rounded-full bg-gold-trim text-wood-dark font-label-caps text-label-caps flex items-center justify-center shrink-0">
                    {step.num}
                  </div>
                  <div className="min-w-0">
                    <div className="font-headline-sm text-headline-sm text-gold-light">{step.title}</div>
                    <div className="font-body-sm text-body-sm text-surface-cream/85">{step.desc}</div>
                  </div>
                </div>
                <div className="flex justify-center text-gold-trim/70">
                  <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                </div>
              </React.Fragment>
            ))}

            <div className="bg-grass-deep rounded-xl p-space-sm flex items-start gap-space-sm">
              <div className="w-7 h-7 rounded-full bg-gold-light text-wood-dark font-label-caps text-label-caps flex items-center justify-center shrink-0">
                5
              </div>
              <div className="min-w-0">
                <div className="font-headline-sm text-headline-sm text-on-primary">Enforcement</div>
                <div className="font-body-sm text-body-sm text-on-primary/90">
                  Execute Allow, Deny, or Hold for Royal Approval.
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm Disabling CRITICAL Policy Modal */}
      {confirmDisablePolicy && (
        <div className="fixed inset-0 z-50 bg-wood-dark/70 backdrop-blur-xs flex items-center justify-center p-space-md">
          <div className="bg-surface-cream rounded-xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="bg-status-blocked px-space-lg py-space-md text-on-error flex items-center gap-space-sm">
              <span className="material-symbols-outlined">warning</span>
              <h3 className="font-headline-md text-headline-md">Pause Critical Security Gate?</h3>
            </div>
            <div className="p-space-lg space-y-space-md">
              <p className="font-body-md text-body-md text-text-primary">
                Disabling <strong>{confirmDisablePolicy.id}</strong> weakens Castle Gate protection for all agents. Are you sure you want to pause it?
              </p>
              <div className="flex justify-end gap-space-sm">
                <button
                  type="button"
                  onClick={() => setConfirmDisablePolicy(null)}
                  className="px-space-md py-space-xs rounded-lg bg-surface-parchment text-text-primary font-label-sm text-label-sm uppercase cursor-pointer"
                >
                  Keep Active
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = confirmDisablePolicy;
                    setConfirmDisablePolicy(null);
                    void executeToggle(target, false);
                  }}
                  className="px-space-md py-space-xs rounded-lg bg-status-blocked text-on-error font-label-sm text-label-sm uppercase cursor-pointer"
                >
                  Confirm Pause
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyPolicy && (
        <div className="fixed inset-0 z-50 bg-wood-dark/70 backdrop-blur-xs flex items-center justify-center p-space-md">
          <div className="bg-surface-cream rounded-xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="bg-wood-dark px-space-lg py-space-md flex items-center justify-between text-gold-light">
              <span className="font-headline-md text-headline-md">
                {historyPolicy.id} Revision Chronicle
              </span>
              <button type="button" onClick={() => setHistoryPolicy(null)} className="text-surface-cream cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg space-y-space-sm max-h-96 overflow-y-auto">
              {historyPolicy.revisions.map((rev) => (
                <div key={rev.version} className="bg-surface-parchment rounded-lg p-space-md">
                  <div className="flex items-center justify-between font-code-sm text-code-sm text-wood-dark">
                    <span>v{rev.version} • {rev.updatedBy}</span>
                    <span>{rev.updatedAt}</span>
                  </div>
                  <p className="font-body-sm text-body-sm text-text-primary mt-1">{rev.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Policy Modal */}
      {editingPolicy && (
        <div className="fixed inset-0 z-50 bg-wood-dark/70 backdrop-blur-xs flex items-center justify-center p-space-md">
          <form
            onSubmit={handleSaveEdit}
            className="bg-surface-cream rounded-xl max-w-lg w-full shadow-2xl overflow-hidden"
          >
            <div className="bg-wood-dark px-space-lg py-space-md flex items-center justify-between text-gold-light">
              <span className="font-headline-md text-headline-md">Edit {editingPolicy.id}</span>
              <button type="button" onClick={() => setEditingPolicy(null)} className="text-surface-cream cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg space-y-space-md">
              <div>
                <label className="block font-label-sm text-label-sm uppercase mb-1">Policy Name</label>
                <input
                  required
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm uppercase mb-1">Description</label>
                <textarea
                  required
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-space-sm">
                <div>
                  <label className="block font-label-sm text-label-sm uppercase mb-1">Enforcement</label>
                  <select
                    value={editForm.enforcement}
                    onChange={(e) => setEditForm((f) => ({ ...f, enforcement: e.target.value as PolicyAction }))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                  >
                    <option value="DENY">DENY</option>
                    <option value="REQUIRE_APPROVAL">REQUIRE_APPROVAL</option>
                    <option value="ALLOW">ALLOW</option>
                  </select>
                </div>
                <div>
                  <label className="block font-label-sm text-label-sm uppercase mb-1">Severity</label>
                  <select
                    value={editForm.severity}
                    onChange={(e) => setEditForm((f) => ({ ...f, severity: e.target.value as RiskLevel }))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-space-sm pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPolicy(null)}
                  className="px-space-md py-space-xs rounded-lg bg-surface-parchment text-text-primary font-label-sm text-label-sm uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-space-lg py-space-xs rounded-lg bg-grass-deep text-on-primary font-label-sm text-label-sm uppercase cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Create Policy Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-wood-dark/70 backdrop-blur-xs flex items-center justify-center p-space-md">
          <form
            onSubmit={handleCreatePolicy}
            className="bg-surface-cream rounded-xl max-w-lg w-full shadow-2xl overflow-hidden"
          >
            <div className="bg-wood-dark px-space-lg py-space-md flex items-center justify-between text-gold-light">
              <span className="font-headline-md text-headline-md">Create Guard Policy</span>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-surface-cream cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg space-y-space-md">
              <div>
                <label className="block font-label-sm text-label-sm uppercase mb-1">Policy ID (optional)</label>
                <input
                  type="text"
                  placeholder="e.g., TF-CUSTOM-101"
                  value={newForm.id}
                  onChange={(e) => setNewForm((f) => ({ ...f, id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary font-code-sm"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm uppercase mb-1">Policy Name</label>
                <input
                  required
                  type="text"
                  placeholder="e.g., Egress Guard — Restrict External Webhooks"
                  value={newForm.name}
                  onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm uppercase mb-1">Description</label>
                <textarea
                  required
                  rows={2}
                  value={newForm.description}
                  onChange={(e) => setNewForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-space-sm">
                <div>
                  <label className="block font-label-sm text-label-sm uppercase mb-1">Enforcement</label>
                  <select
                    value={newForm.enforcement}
                    onChange={(e) => setNewForm((f) => ({ ...f, enforcement: e.target.value as PolicyAction }))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                  >
                    <option value="DENY">DENY</option>
                    <option value="REQUIRE_APPROVAL">REQUIRE_APPROVAL</option>
                    <option value="ALLOW">ALLOW</option>
                  </select>
                </div>
                <div>
                  <label className="block font-label-sm text-label-sm uppercase mb-1">Severity</label>
                  <select
                    value={newForm.severity}
                    onChange={(e) => setNewForm((f) => ({ ...f, severity: e.target.value as RiskLevel }))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-parchment text-text-primary"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-space-sm pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-space-md py-space-xs rounded-lg bg-surface-parchment text-text-primary font-label-sm text-label-sm uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-space-lg py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-sm text-label-sm uppercase shadow-[0_3px_0_#996018] cursor-pointer"
                >
                  Create Policy
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
