import React, { useEffect, useState } from 'react';
import { SafeImage } from '../components/StatusBadges';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { OperatorRole, WorkspaceSettingsRecord } from '../types/toolfence';

type SettingsTab = 'workspace' | 'members' | 'notifications' | 'security' | 'preferences';

const COMMANDER_AVATAR =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuDQRhjIxqN-67k0o96Bi9UOLul6YpSjXmcpwyqF7M9xBx9c8xrhm3Cc9flFmISlcLDFcERilqpJG1W8wMW92gz2YYt1zEBMiJoZ7MePoaGhw7rkcvqzBeQJN3Xenq733-TlpllVnQEjsFDqWB9K4daY1iHPxPc3D5tWJCM2yr6Pl6RIBkXROkb0WCXUx0x2FUyjSmi2MZ7nO-ta6jVcH2eb12lJ6eHga9WeLVFQu2O3';

const KINGDOM_ROLES: Array<{
  role: OperatorRole;
  icon: string;
  iconColor: string;
  initials: string;
  badgeBg: string;
  member: string;
  email: string;
  summary: string;
  assigned: number;
}> = [
  {
    role: 'Commander',
    icon: 'crown',
    iconColor: 'text-gold-deep',
    initials: 'AV',
    badgeBg: 'bg-wood-dark text-gold-light',
    member: 'Aldric Vance',
    email: 'aldric@ironkeep.io',
    summary:
      'Full sovereignty: workspace billing, gateway enforcement, role assignment, and final royal approval override.',
    assigned: 1,
  },
  {
    role: 'Administrator',
    icon: 'admin_panel_settings',
    iconColor: 'text-shield-blue',
    initials: 'EL',
    badgeBg: 'bg-shield-blue text-on-tertiary',
    member: 'Elena Locke',
    email: 'elena@ironkeep.io',
    summary:
      'Manage Guard Policies, configure integrations in Royal Armory, and adjust notification channels.',
    assigned: 3,
  },
  {
    role: 'Security Analyst',
    icon: 'policy',
    iconColor: 'text-elixir-purple',
    initials: 'MK',
    badgeBg: 'bg-elixir-purple text-on-primary',
    member: 'Marcus Kael',
    email: 'marcus@ironkeep.io',
    summary:
      'Investigate Incoming Threats, inspect Royal War Log, approve/deny queued tool calls in Approval Hall.',
    assigned: 5,
  },
  {
    role: 'Agent Operator',
    icon: 'smart_toy',
    iconColor: 'text-grass-deep',
    initials: 'SR',
    badgeBg: 'bg-grass-deep text-on-primary',
    member: 'Sora Lin',
    email: 'sora@ironkeep.io',
    summary:
      'Register Allied Agents, run simulations in Training Grounds, and view own agent telemetry.',
    assigned: 8,
  },
  {
    role: 'Read-only Viewer',
    icon: 'visibility',
    iconColor: 'text-stone-medium',
    initials: 'AU',
    badgeBg: 'bg-stone-medium text-on-primary',
    member: 'External Auditor',
    email: 'audit@ironkeep.io',
    summary: 'Read-only access to Village Overview, Royal War Log, and compliance export scrolls.',
    assigned: 2,
  },
];

export function KingdomSettingsPage() {
  const { settings, policies, operatorRole, currentOperator, refreshAll, showToast } =
    useToolFence();
  const [activeTab, setActiveTab] = useState<SettingsTab>('workspace');
  const [draft, setDraft] = useState<WorkspaceSettingsRecord | null>(settings);
  const [saving, setSaving] = useState(false);
  const [localBanner, setLocalBanner] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setDraft(settings);
    }
  }, [settings]);

  const handleSave = async (customMsg?: string) => {
    if (!draft) return;
    setSaving(true);
    try {
      const { settings: saved } = await toolFenceApi.updateSettings(draft);
      setDraft(saved);
      await refreshAll();
      const msg = customMsg || 'All Kingdom Settings saved and synchronized with Gate Guard.';
      setLocalBanner(msg);
      showToast(msg, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save Kingdom Settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!draft) {
    return (
      <div className="p-space-xl text-center text-text-secondary">Loading Kingdom Settings...</div>
    );
  }

  const activePoliciesCount = policies.filter((p) => p.enabled).length;

  return (
    <div className="flex flex-col w-full">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md mb-space-xl pt-space-md">
        <div>
          <div className="flex items-center gap-space-xs mb-space-xxs">
            <span className="px-space-xs py-space-xxs rounded-full bg-wood-dark text-gold-light font-label-sm text-label-sm uppercase">
              Kingdom Administration
            </span>
            <span className="font-code-sm text-code-sm text-text-muted">IRON-KEEP-01</span>
          </div>
          <h1 className="font-headline-xl text-headline-xl text-text-primary">Kingdom Settings</h1>
          <p className="font-body-md text-body-md text-text-secondary mt-space-xxs">
            Configure your workspace, commander roles, notifications, and gateway enforcement.
          </p>
        </div>
        <div className="flex items-center gap-space-sm">
          <div className="px-space-sm py-space-xs rounded-lg bg-surface-parchment flex items-center gap-space-xs shadow-sm">
            <span className="material-symbols-outlined text-[18px] text-status-allowed icon-filled">
              verified_user
            </span>
            <span className="font-label-sm text-label-sm text-text-primary">
              GATE GUARD: {draft.enforcementMode === 'strict' ? 'STRICT' : 'AUDIT ONLY'}
            </span>
          </div>
          <button
            className="px-space-lg py-space-sm rounded-xl bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps shadow-md hover:brightness-105 active:translate-y-0.5 transition-all flex items-center gap-space-xs cursor-pointer disabled:opacity-60"
            disabled={saving}
            onClick={() => handleSave()}
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">save</span>
            <span>{saving ? 'Saving...' : 'Save All Changes'}</span>
          </button>
        </div>
      </div>

      {/* Inline Banner Confirmation */}
      {localBanner && (
        <div className="mb-space-lg px-space-md py-space-sm rounded-xl bg-status-allowed-bg text-status-allowed shadow-md flex items-center justify-between">
          <div className="flex items-center gap-space-sm">
            <span className="material-symbols-outlined text-[20px] icon-filled">check_circle</span>
            <span className="font-body-sm text-body-sm">{localBanner}</span>
          </div>
          <button
            className="text-status-allowed hover:opacity-75 cursor-pointer"
            onClick={() => setLocalBanner(null)}
            type="button"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {/* Tactile Timber Tab Navigation */}
      <div
        aria-label="Kingdom Settings Sections"
        className="bg-wood-dark p-space-xs rounded-xl shadow-md mb-space-xl flex flex-wrap gap-space-xs"
        role="tablist"
      >
        {[
          { id: 'workspace' as SettingsTab, icon: 'castle', label: 'Workspace' },
          { id: 'members' as SettingsTab, icon: 'groups', label: 'Members & Roles' },
          { id: 'notifications' as SettingsTab, icon: 'notifications_active', label: 'Notifications' },
          { id: 'security' as SettingsTab, icon: 'shield_lock', label: 'Security Config' },
          { id: 'preferences' as SettingsTab, icon: 'sim_card_download', label: 'User Preferences' },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              role="tab"
              type="button"
              className={`flex-1 min-w-[140px] px-space-md py-space-sm rounded-lg font-label-caps text-label-caps flex items-center justify-center gap-space-xs transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark shadow-sm'
                  : 'text-surface-cream/85 hover:bg-wood-medium hover:text-surface-cream'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: WORKSPACE */}
      {activeTab === 'workspace' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter">
          <div className="lg:col-span-8 bg-surface-cream rounded-xl p-space-xl shadow-md flex flex-col gap-space-lg">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline-md text-headline-md text-text-primary">
                  Stronghold Identity
                </h2>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Primary workspace metadata and runtime environment designation.
                </p>
              </div>
              <span className="px-space-sm py-space-xxs rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm">
                {draft.environment}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
              <div className="flex flex-col gap-space-xs">
                <label
                  className="font-label-caps text-label-caps text-text-secondary uppercase"
                  htmlFor="workspace-name"
                >
                  Workspace Name
                </label>
                <input
                  className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner focus:outline-none"
                  id="workspace-name"
                  type="text"
                  value={draft.workspaceName}
                  onChange={(e) => setDraft({ ...draft, workspaceName: e.target.value })}
                />
                <span className="font-body-sm text-body-sm text-text-muted">
                  Displayed in the top stronghold selector and audit scrolls.
                </span>
              </div>

              <div className="flex flex-col gap-space-xs">
                <span className="font-label-caps text-label-caps text-text-secondary uppercase">
                  Environment
                </span>
                <div className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment flex items-center justify-between shadow-inner">
                  <span className="font-body-md text-body-md text-text-primary">
                    {draft.environment}
                  </span>
                  <span className="px-space-xs py-space-xxs rounded-full bg-status-review-bg text-status-review font-label-sm text-label-sm">
                    SANDBOXED
                  </span>
                </div>
                <span className="font-body-sm text-body-sm text-text-muted">
                  Simulated agent traffic with pre-configured guard policies.
                </span>
              </div>
            </div>

            <div className="bg-surface-parchment rounded-xl p-space-lg flex flex-col gap-space-md">
              <div className="font-label-caps text-label-caps text-text-secondary uppercase">
                Project &amp; Gateway Info
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                <div className="bg-surface-cream rounded-lg p-space-md">
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Project ID
                  </div>
                  <div className="font-code-md text-code-md text-text-primary mt-space-xxs">
                    {draft.projectId}
                  </div>
                </div>
                <div className="bg-surface-cream rounded-lg p-space-md">
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Runtime Gateway
                  </div>
                  <div className="font-code-md text-code-md text-text-primary mt-space-xxs break-all">
                    {draft.runtimeGatewayUrl}
                  </div>
                </div>
                <div className="bg-surface-cream rounded-lg p-space-md">
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Deployment Region
                  </div>
                  <div className="font-body-md text-body-md text-text-primary mt-space-xxs">
                    {draft.deploymentRegion}
                  </div>
                </div>
                <div className="bg-surface-cream rounded-lg p-space-md">
                  <div className="font-label-sm text-label-sm text-text-muted uppercase">
                    Created On
                  </div>
                  <div className="font-code-md text-code-md text-text-primary mt-space-xxs">
                    {draft.createdOn}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-space-xs">
              <button
                className="px-space-xl py-space-sm rounded-xl bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps shadow-md hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer"
                onClick={() => handleSave(`Workspace settings saved for ${draft.workspaceName}.`)}
                type="button"
              >
                Save Workspace
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-gutter">
            <div className="bg-wood-medium text-surface-cream rounded-xl p-space-lg shadow-md flex flex-col gap-space-md">
              <div className="flex items-center gap-space-sm">
                <div className="w-12 h-12 rounded-xl bg-gold-trim text-wood-dark flex items-center justify-center shadow-sm">
                  <span className="material-symbols-outlined text-[28px]">fort</span>
                </div>
                <div>
                  <div className="font-headline-sm text-headline-sm text-gold-light">
                    Iron Keep Citadel
                  </div>
                  <div className="font-body-sm text-body-sm text-surface-cream/80">
                    Tier: Enterprise Fortress
                  </div>
                </div>
              </div>
              <SafeImage
                src="/assets/village-outpost_becd200b.png"
                fallbackImgSrc="/assets/village-outpost_becd200b.png"
                alt="Iron Keep Citadel"
                className="w-full h-40 object-cover rounded-lg shadow-sm"
              />
              <div className="bg-wood-dark rounded-lg p-space-md flex items-center justify-between">
                <div>
                  <div className="font-label-sm text-label-sm text-gold-trim uppercase">
                    Active Guard Towers
                  </div>
                  <div className="font-headline-lg text-headline-lg text-surface-cream">
                    {activePoliciesCount} / {policies.length}
                  </div>
                </div>
                <span className="px-space-sm py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
                  GATE ONLINE
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: MEMBERS & ROLES */}
      {activeTab === 'members' && (
        <section className="flex flex-col gap-gutter">
          <div className="bg-surface-cream rounded-xl p-space-xl shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md mb-space-lg">
              <div>
                <h2 className="font-headline-md text-headline-md text-text-primary">
                  Kingdom Roles &amp; Garrison
                </h2>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Role-based access control governing policy authoring, incident triage, and royal approvals.
                </p>
              </div>
              <button
                className="px-space-md py-space-sm rounded-xl bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-caps text-label-caps shadow-sm hover:brightness-105 active:translate-y-0.5 transition-all flex items-center gap-space-xs self-start cursor-pointer"
                onClick={() => {
                  const msg = 'Invite scroll dispatched to new garrison member (DEMO MODE).';
                  setLocalBanner(msg);
                  showToast(msg, 'info');
                }}
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                <span>Invite Member</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl bg-surface-parchment p-space-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-text-secondary font-label-caps text-label-caps uppercase">
                    <th className="py-space-sm px-space-md">Kingdom Role</th>
                    <th className="py-space-sm px-space-md">Member Examples</th>
                    <th className="py-space-sm px-space-md">Permission Summary</th>
                    <th className="py-space-sm px-space-md text-right">Session Status</th>
                  </tr>
                </thead>
                <tbody className="font-body-sm text-body-sm text-text-primary">
                  {KINGDOM_ROLES.map((item, idx) => {
                    const isCurrent = operatorRole === item.role;
                    return (
                      <tr
                        key={item.role}
                        className={`${
                          idx % 2 === 0 ? 'bg-surface-cream' : 'bg-surface-parchment'
                        } hover:bg-surface-container-low transition-colors`}
                      >
                        <td className="py-space-md px-space-md rounded-l-lg">
                          <div className="flex items-center gap-space-xs">
                            <span
                              className={`material-symbols-outlined text-[20px] icon-filled ${item.iconColor}`}
                            >
                              {item.icon}
                            </span>
                            <span className="font-headline-sm text-headline-sm">{item.role}</span>
                          </div>
                        </td>
                        <td className="py-space-md px-space-md">
                          <div className="flex items-center gap-space-xs">
                            <span
                              className={`w-7 h-7 rounded-full ${item.badgeBg} font-label-sm text-label-sm flex items-center justify-center`}
                            >
                              {item.initials}
                            </span>
                            <span>
                              {item.member}{' '}
                              <span className="text-text-muted font-code-sm text-code-sm">
                                ({item.email})
                              </span>
                            </span>
                          </div>
                        </td>
                        <td className="py-space-md px-space-md text-text-secondary">
                          {item.summary}
                        </td>
                        <td className="py-space-md px-space-md rounded-r-lg text-right">
                          <span
                            className={`inline-block px-space-sm py-1 rounded-lg font-label-sm text-label-sm uppercase ${
                              isCurrent
                                ? 'bg-grass-deep text-on-primary'
                                : 'bg-surface-parchment text-text-secondary'
                            }`}
                          >
                            {isCurrent ? 'Current Session' : `RBAC Tier (${item.assigned})`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter">
          <div className="lg:col-span-8 bg-surface-cream rounded-xl p-space-xl shadow-md flex flex-col gap-space-md">
            <div>
              <h2 className="font-headline-md text-headline-md text-text-primary">
                Watchtower Alerts &amp; Notifications
              </h2>
              <p className="font-body-sm text-body-sm text-text-secondary">
                Choose which runtime events dispatch immediate alerts to your command channels.
              </p>
            </div>
            <div className="flex flex-col gap-space-sm mt-space-xs">
              {[
                {
                  key: 'newThreat' as const,
                  icon: 'gpp_maybe',
                  badgeCls: 'bg-status-blocked-bg text-status-blocked',
                  title: 'New threat detected',
                  desc: 'Alert immediately when an incoming tool call matches a high-severity threat signature.',
                },
                {
                  key: 'operationBlocked' as const,
                  icon: 'block',
                  badgeCls: 'bg-status-blocked-bg text-status-blocked',
                  title: 'Operation blocked',
                  desc: 'Notify when the Gate Guard intercepts and denies an unauthorized agent action.',
                },
                {
                  key: 'approvalRequired' as const,
                  icon: 'gavel',
                  badgeCls: 'bg-status-review-bg text-status-review',
                  title: 'Approval required',
                  desc: 'Ping Royal Approval Hall reviewers when a sensitive tool call awaits human sign-off.',
                },
                {
                  key: 'policyChanged' as const,
                  icon: 'security',
                  badgeCls: 'bg-gold-light text-wood-dark',
                  title: 'Policy changed',
                  desc: 'Broadcast an audit notice whenever a Guard Policy is created, modified, or disabled.',
                },
                {
                  key: 'integrationDisconnected' as const,
                  icon: 'link_off',
                  badgeCls: 'bg-status-review-bg text-status-review',
                  title: 'Integration disconnected',
                  desc: 'Alert platform leads if an Allied Agent or MCP server loses heartbeat connectivity.',
                },
              ].map((item) => {
                const enabled = draft.notifications[item.key];
                return (
                  <div
                    key={item.key}
                    className="bg-surface-parchment rounded-xl p-space-md flex items-center justify-between gap-space-md"
                  >
                    <div className="flex items-center gap-space-sm">
                      <div
                        className={`w-10 h-10 rounded-lg ${item.badgeCls} flex items-center justify-center shrink-0`}
                      >
                        <span className="material-symbols-outlined text-[22px]">{item.icon}</span>
                      </div>
                      <div>
                        <div className="font-headline-sm text-headline-sm text-text-primary">
                          {item.title}
                        </div>
                        <div className="font-body-sm text-body-sm text-text-secondary">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                    <button
                      aria-checked={enabled}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            [item.key]: !enabled,
                          },
                        })
                      }
                      className={`w-14 h-8 rounded-full p-1 transition-colors flex items-center shadow-inner cursor-pointer shrink-0 ${
                        enabled ? 'bg-grass-vibrant justify-end' : 'bg-stone-light justify-start'
                      }`}
                      role="switch"
                      type="button"
                    >
                      <span className="w-6 h-6 rounded-full bg-surface-cream shadow-sm transition-transform" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 bg-wood-dark text-surface-cream rounded-xl p-space-lg shadow-md flex flex-col gap-space-md h-fit">
            <div className="font-headline-md text-headline-md text-gold-light">
              Dispatch Channels
            </div>
            <p className="font-body-sm text-body-sm text-surface-cream/80">
              Active endpoints receiving Iron Keep watchtower alerts.
            </p>
            <div className="bg-wood-medium rounded-lg p-space-md flex items-center justify-between">
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-gold-light">tag</span>
                <div>
                  <div className="font-body-md text-body-md">#sec-ironkeep-alerts</div>
                  <div className="font-label-sm text-label-sm text-surface-cream/70">
                    Slack Webhook (Demo)
                  </div>
                </div>
              </div>
              <span className="px-space-xs py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
                ACTIVE
              </span>
            </div>
            <div className="bg-wood-medium rounded-lg p-space-md flex items-center justify-between">
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-gold-light">mail</span>
                <div>
                  <div className="font-body-md text-body-md">soc@ironkeep.io</div>
                  <div className="font-label-sm text-label-sm text-surface-cream/70">
                    Email Digest (Demo)
                  </div>
                </div>
              </div>
              <span className="px-space-xs py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
                ACTIVE
              </span>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: SECURITY CONFIGURATION */}
      {activeTab === 'security' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter">
          <div className="bg-surface-cream rounded-xl p-space-xl shadow-md flex flex-col gap-space-md">
            <div className="flex items-center gap-space-sm">
              <span className="material-symbols-outlined text-[24px] text-grass-deep">
                shield_lock
              </span>
              <h2 className="font-headline-md text-headline-md text-text-primary">
                Default Enforcement Mode
              </h2>
            </div>
            <p className="font-body-sm text-body-sm text-text-secondary">
              Controls how the ToolFence Gate Guard handles unvetted or policy-matching tool calls.
            </p>
            <div className="flex flex-col gap-space-sm">
              <label className="bg-surface-parchment rounded-xl p-space-md flex items-start gap-space-sm cursor-pointer">
                <input
                  checked={draft.enforcementMode === 'strict'}
                  onChange={() => setDraft({ ...draft, enforcementMode: 'strict' })}
                  className="mt-1 accent-grass-deep"
                  name="enforcement"
                  type="radio"
                />
                <div>
                  <div className="font-headline-sm text-headline-sm text-text-primary flex items-center gap-space-xs">
                    <span>Strict Pre-Execution Gate</span>
                    <span className="px-space-xs py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
                      RECOMMENDED
                    </span>
                  </div>
                  <div className="font-body-sm text-body-sm text-text-secondary mt-space-xxs">
                    Every tool call is inspected synchronously before execution. Denied calls are blocked at the gate.
                  </div>
                </div>
              </label>
              <label className="bg-surface-parchment rounded-xl p-space-md flex items-start gap-space-sm cursor-pointer">
                <input
                  checked={draft.enforcementMode === 'audit'}
                  onChange={() => setDraft({ ...draft, enforcementMode: 'audit' })}
                  className="mt-1 accent-grass-deep"
                  name="enforcement"
                  type="radio"
                />
                <div>
                  <div className="font-headline-sm text-headline-sm text-text-primary">
                    Audit &amp; Monitor Only
                  </div>
                  <div className="font-body-sm text-body-sm text-text-secondary mt-space-xxs">
                    Log advisory policy violations to the Royal War Log without blocking advisory rules; mandatory Gate, RBAC, DLP, and high-risk approval controls remain enforced.
                  </div>
                </div>
              </label>
            </div>
          </div>

          <div className="bg-surface-cream rounded-xl p-space-xl shadow-md flex flex-col gap-space-lg">
            <div>
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-[24px] text-gold-deep">gavel</span>
                <h2 className="font-headline-md text-headline-md text-text-primary">
                  Global Approval &amp; Retention
                </h2>
              </div>
              <p className="font-body-sm text-body-sm text-text-secondary mt-space-xxs">
                Baseline approval gates, audit scroll retention, and commander session rules.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
              <div className="bg-surface-parchment rounded-xl p-space-md">
                <div className="font-label-caps text-label-caps text-text-secondary uppercase">
                  Global Approval
                </div>
                <div className="font-body-md text-body-md text-text-primary mt-space-xs">
                  Require human approval for destructive SQL &amp; outbound actions
                </div>
              </div>
              <div className="bg-surface-parchment rounded-xl p-space-md">
                <div className="font-label-caps text-label-caps text-text-secondary uppercase">
                  Logging Retention
                </div>
                <div className="font-body-md text-body-md text-text-primary mt-space-xs">
                  {draft.retentionDaysHot} Days Hot / {draft.retentionDaysArchive} Days Archive
                </div>
              </div>
              <div className="bg-surface-parchment rounded-xl p-space-md">
                <div className="font-label-caps text-label-caps text-text-secondary uppercase">
                  Session Timeout
                </div>
                <div className="font-code-md text-code-md text-text-primary mt-space-xs">
                  {draft.sessionTimeoutMinutes} Minutes Idle
                </div>
              </div>
              <div className="bg-surface-parchment rounded-xl p-space-md">
                <div className="font-label-caps text-label-caps text-text-secondary uppercase">
                  MFA Enforcement
                </div>
                <div className="font-body-md text-status-allowed mt-space-xs">
                  {draft.mfaRequired ? 'Hardware Key / TOTP Required' : 'Optional'}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 5: USER PREFERENCES */}
      {activeTab === 'preferences' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter">
          <div className="lg:col-span-5 bg-wood-dark text-surface-cream rounded-xl p-space-xl shadow-md flex flex-col gap-space-lg">
            <div className="flex items-center gap-space-md">
              <SafeImage
                src={COMMANDER_AVATAR}
                alt={currentOperator?.displayName || 'Operator'}
                fallbackLabel={(currentOperator?.displayName || 'OP').slice(0, 2).toUpperCase()}
                className="w-20 h-20 rounded-xl object-cover shadow-md shrink-0"
              />
              <div>
                <span className="px-space-xs py-space-xxs rounded-full bg-gold-trim text-wood-dark font-label-sm text-label-sm uppercase">
                  {operatorRole}
                </span>
                <h2 className="font-headline-lg text-headline-lg text-gold-light mt-space-xxs">
                  {currentOperator?.displayName || 'Authenticated Operator'}
                </h2>
                <div className="font-code-sm text-code-sm text-surface-cream/80">
                  {currentOperator?.email || 'operator@ironkeep.local'}
                </div>
              </div>
            </div>
            <div className="bg-wood-medium rounded-xl p-space-md grid grid-cols-2 gap-space-md">
              <div>
                <div className="font-label-sm text-label-sm text-gold-trim uppercase">
                  Approvals Signed
                </div>
                <div className="font-headline-md text-headline-md text-surface-cream">148</div>
              </div>
              <div>
                <div className="font-label-sm text-label-sm text-gold-trim uppercase">
                  Policies Authored
                </div>
                <div className="font-headline-md text-headline-md text-surface-cream">
                  {policies.length}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-surface-cream rounded-xl p-space-xl shadow-md flex flex-col gap-space-lg">
            <h2 className="font-headline-md text-headline-md text-text-primary">
              Display &amp; Accessibility
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
              <div className="flex flex-col gap-space-xs">
                <label
                  className="font-label-caps text-label-caps text-text-secondary uppercase"
                  htmlFor="pref-timezone"
                >
                  Time Zone
                </label>
                <select
                  className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner focus:outline-none"
                  id="pref-timezone"
                  value={draft.preferences.timezone}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      preferences: { ...draft.preferences, timezone: e.target.value },
                    })
                  }
                >
                  <option value="UTC (Coordinated Universal Time)">
                    UTC (Coordinated Universal Time)
                  </option>
                  <option value="America/New_York (EST/EDT)">America/New_York (EST/EDT)</option>
                  <option value="Europe/London (GMT/BST)">Europe/London (GMT/BST)</option>
                  <option value="Asia/Tokyo (JST)">Asia/Tokyo (JST)</option>
                </select>
              </div>
              <div className="flex flex-col gap-space-xs">
                <label
                  className="font-label-caps text-label-caps text-text-secondary uppercase"
                  htmlFor="pref-density"
                >
                  Table Density
                </label>
                <select
                  className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner focus:outline-none"
                  id="pref-density"
                  value={draft.preferences.tableDensity}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      preferences: { ...draft.preferences, tableDensity: e.target.value },
                    })
                  }
                >
                  <option value="Comfortable (Standard Parchment)">
                    Comfortable (Standard Parchment)
                  </option>
                  <option value="Compact (High-Density Audit)">
                    Compact (High-Density Audit)
                  </option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-space-sm">
              <div className="bg-surface-parchment rounded-xl p-space-md flex items-center justify-between">
                <div>
                  <div className="font-headline-sm text-headline-sm text-text-primary">
                    High Contrast Mode
                  </div>
                  <div className="font-body-sm text-body-sm text-text-secondary">
                    Increase contrast on parchment text and status badges.
                  </div>
                </div>
                <button
                  aria-checked={draft.preferences.highContrast}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      preferences: {
                        ...draft.preferences,
                        highContrast: !draft.preferences.highContrast,
                      },
                    })
                  }
                  className={`w-14 h-8 rounded-full p-1 transition-colors flex items-center shadow-inner cursor-pointer ${
                    draft.preferences.highContrast
                      ? 'bg-grass-vibrant justify-end'
                      : 'bg-stone-light justify-start'
                  }`}
                  role="switch"
                  type="button"
                >
                  <span className="w-6 h-6 rounded-full bg-surface-cream shadow-sm transition-transform" />
                </button>
              </div>

              <div className="bg-surface-parchment rounded-xl p-space-md flex items-center justify-between">
                <div>
                  <div className="font-headline-sm text-headline-sm text-text-primary">
                    Reduced Motion
                  </div>
                  <div className="font-body-sm text-body-sm text-text-secondary">
                    Minimize button press transitions and drawer animations.
                  </div>
                </div>
                <button
                  aria-checked={draft.preferences.reducedMotion}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      preferences: {
                        ...draft.preferences,
                        reducedMotion: !draft.preferences.reducedMotion,
                      },
                    })
                  }
                  className={`w-14 h-8 rounded-full p-1 transition-colors flex items-center shadow-inner cursor-pointer ${
                    draft.preferences.reducedMotion
                      ? 'bg-grass-vibrant justify-end'
                      : 'bg-stone-light justify-start'
                  }`}
                  role="switch"
                  type="button"
                >
                  <span className="w-6 h-6 rounded-full bg-surface-cream shadow-sm transition-transform" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
