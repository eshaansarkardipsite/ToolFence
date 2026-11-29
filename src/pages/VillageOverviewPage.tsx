import React, { useState } from 'react';
import { DecisionPill, SafeImage } from '../components/StatusBadges';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { ThreatEventRecord } from '../types/toolfence';

export function VillageOverviewPage() {
  const { summary, threats, policies, incidents, navigate, showToast, refreshAll } = useToolFence();
  const [selectedModalEvent, setSelectedModalEvent] = useState<ThreatEventRecord | null>(null);
  const [simulating, setSimulating] = useState(false);

  const metrics = summary?.metrics;
  const inspected = metrics?.inspectedCalls ?? 12486;
  const blocked = metrics?.blockedActions ?? 247;
  const pending = metrics?.pendingApprovals ?? 18;
  const safe = metrics?.safeExecutions ?? 12221;
  const safePct = inspected > 0 ? ((safe / inspected) * 100).toFixed(1) : '97.9';

  const rbacActive = policies.find((p) => p.id === 'TF-RBAC-002')?.enabled ?? true;
  const dlpActive = policies.find((p) => p.id === 'TF-DLP-003')?.enabled ?? true;
  const gateActive = policies.find((p) => p.id === 'TF-GATE-001')?.enabled ?? true;
  const fortifiedCount = [rbacActive, dlpActive, gateActive].filter(Boolean).length;

  const recentStream = threats.slice(0, 5);
  const blockedIncidentsCount = incidents.filter((i) => i.decisionLabel.includes('BLOCKED')).length + 2;

  const handleQuickSim = async () => {
    setSimulating(true);
    try {
      const { result } = await toolFenceApi.runScenario('prompt-injection');
      await refreshAll();
      showToast(
        `Gate Simulation (${result.event_id}): ${result.decision} — ${result.reason}`,
        result.decision === 'BLOCKED' ? 'info' : 'success'
      );
      setSelectedModalEvent({
        eventId: result.event_id,
        timestamp: result.timestamp.replace('T', ' ').slice(0, 19) + ' UTC',
        agent: 'Research Assistant',
        source: 'Training Grounds Quick Drill',
        attemptedTool: 'read_file(/vault/secrets.env)',
        threatType: 'Prompt Injection',
        riskLevel: 'Critical',
        decision: 'Blocked',
        summary: result.reason,
        instruction: 'Simulated Indirect Prompt Injection drill executed via backend Security Gateway.',
        payload: JSON.stringify(result.redacted_arguments, null, 2),
        policyViolations: result.policy_id,
        explanation: result.reason,
        hash: result.event_id,
        isSimulated: true,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Simulation failed.', 'error');
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Main Welcome Hero */}
      <section className="relative w-full rounded-xl overflow-hidden shadow-xl bg-wood-dark mt-space-md mb-space-xl">
        <div className="relative w-full h-[340px]">
          <SafeImage
            src="/assets/village-outpost_becd200b.png"
            fallbackImgSrc="/assets/screen_e578de0f.png"
            alt="ToolFence Fortified Village Outpost"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-wood-dark/95 via-wood-dark/70 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-wood-dark/80 via-transparent to-transparent" />
        </div>
        <div className="absolute inset-0 flex items-center px-6 sm:px-space-xl py-space-lg">
          <div className="max-w-[580px] bg-wood-dark/90 backdrop-blur-md rounded-xl p-space-lg shadow-xl">
            <div className="flex items-center gap-space-xs mb-space-xs">
              <span className="px-space-xs py-space-xxs rounded-full bg-gold-trim text-wood-dark font-label-sm text-label-sm uppercase">
                Iron Keep Stronghold
              </span>
              <span className="font-code-sm text-code-sm text-gold-light/80">RUNTIME GATE v2.4</span>
            </div>
            <h1 className="font-headline-xl-mobile sm:font-headline-xl text-headline-xl-mobile sm:text-headline-xl text-gold-light mb-space-xs">
              Welcome to Your Village, Commander.
            </h1>
            <p className="font-body-md text-body-md text-surface-cream/90 mb-space-lg">
              Your AI agents are protected. Every tool call passes through the castle gate.
            </p>
            <div className="flex flex-wrap items-center gap-space-md">
              <button
                type="button"
                disabled={simulating}
                onClick={handleQuickSim}
                className="px-space-lg py-space-sm rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-headline-sm text-headline-sm uppercase shadow-[0_4px_0_#996018] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center gap-space-xs cursor-pointer disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[20px]">bolt</span>
                <span>{simulating ? 'Running Drill...' : 'Run Security Simulation'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('royal-war-log')}
                className="px-space-md py-space-sm rounded-lg bg-wood-medium/80 hover:bg-wood-light text-surface-cream font-body-md text-body-md transition-colors flex items-center gap-space-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px] text-gold-light">history_edu</span>
                <span>View Attack Log</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Four Resource-Style KPI Cards */}
      <section className="mb-space-xl">
        <div className="flex items-center justify-between mb-space-sm">
          <div className="flex items-center gap-space-xs">
            <span className="font-label-caps text-label-caps text-text-secondary uppercase">
              Village Defense Telemetry
            </span>
            <span className="px-space-xs py-space-xxs rounded-full bg-surface-parchment text-text-secondary font-label-sm text-label-sm">
              DEMO DATA
            </span>
          </div>
          <span className="font-code-sm text-code-sm text-text-muted">LAST 24 HOURS • UTC</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter">
          {/* KPI 1 */}
          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-11 h-11 rounded-xl bg-wood-medium flex items-center justify-center text-gold-light shadow-[0_3px_0_#29170D] shrink-0">
                <span className="material-symbols-outlined text-[24px] icon-filled">radar</span>
              </div>
              <div className="min-w-0">
                <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
                  {inspected.toLocaleString()}
                </div>
                <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                  INSPECTED TOOL CALLS
                </div>
              </div>
            </div>
            <div className="px-space-xs py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm shrink-0">
              +4.2%
            </div>
          </div>

          {/* KPI 2 */}
          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-11 h-11 rounded-xl bg-status-blocked flex items-center justify-center text-on-primary shadow-[0_3px_0_#7D1F12] shrink-0">
                <span className="material-symbols-outlined text-[24px] icon-filled">gpp_bad</span>
              </div>
              <div className="min-w-0">
                <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
                  {blocked.toLocaleString()}
                </div>
                <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                  BLOCKED ACTIONS
                </div>
              </div>
            </div>
            <div className="px-space-xs py-space-xxs rounded-full bg-status-blocked-bg text-status-blocked font-label-sm text-label-sm shrink-0">
              SHIELDED
            </div>
          </div>

          {/* KPI 3 */}
          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-11 h-11 rounded-xl bg-gold-trim flex items-center justify-center text-wood-dark shadow-[0_3px_0_#996018] shrink-0">
                <span className="material-symbols-outlined text-[24px] icon-filled">schedule</span>
              </div>
              <div className="min-w-0">
                <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
                  {pending.toLocaleString()}
                </div>
                <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                  PENDING APPROVALS
                </div>
              </div>
            </div>
            <div className="px-space-xs py-space-xxs rounded-full bg-status-review-bg text-status-review font-label-sm text-label-sm shrink-0">
              AWAITING
            </div>
          </div>

          {/* KPI 4 */}
          <div className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex items-center justify-between gap-space-xs">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-11 h-11 rounded-xl bg-grass-vibrant flex items-center justify-center text-on-primary shadow-[0_3px_0_#3F762D] shrink-0">
                <span className="material-symbols-outlined text-[24px] icon-filled">verified_user</span>
              </div>
              <div className="min-w-0">
                <div className="font-headline-lg text-headline-lg text-text-primary leading-none">
                  {safe.toLocaleString()}
                </div>
                <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-xxs leading-tight">
                  SAFE EXECUTIONS
                </div>
              </div>
            </div>
            <div className="px-space-xs py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm shrink-0">
              {safePct}%
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid: Left (8 cols) + Right Command Panel (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter items-start">
        <div className="xl:col-span-8 flex flex-col gap-space-xl">
          {/* Threat Activity Stream */}
          <section className="bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden">
            <div className="bg-wood-medium px-space-lg py-space-md flex items-center justify-between">
              <div className="flex items-center gap-space-sm">
                <span className="material-symbols-outlined text-gold-light text-[22px]">shield_locked</span>
                <h2 className="font-headline-md text-headline-md text-surface-cream">
                  Threat Activity Stream
                </h2>
              </div>
              <span className="px-space-sm py-space-xxs rounded-full bg-wood-dark text-gold-light font-label-sm text-label-sm">
                LIVE GATE FEED
              </span>
            </div>

            <div className="p-space-md space-y-space-sm">
              {recentStream.map((evt) => (
                <div
                  key={evt.eventId}
                  className="bg-surface-parchment/60 hover:bg-surface-parchment rounded-lg p-space-md transition-colors flex flex-col md:flex-row md:items-center justify-between gap-space-md"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-space-sm mb-space-xxs">
                      <span className="font-code-sm text-code-sm text-text-muted">{evt.timestamp}</span>
                      <span className="font-headline-sm text-headline-sm text-text-primary">{evt.agent}</span>
                      <span className="px-space-xs py-space-xxs rounded bg-wood-dark/10 font-code-sm text-code-sm text-wood-dark">
                        {evt.attemptedTool}
                      </span>
                      <span
                        className={`font-label-sm text-label-sm uppercase ${
                          evt.decision === 'Blocked'
                            ? 'text-status-blocked'
                            : evt.decision === 'Allowed'
                            ? 'text-status-allowed'
                            : 'text-status-review'
                        }`}
                      >
                        {evt.threatType}
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-text-secondary">{evt.summary}</p>
                  </div>
                  <div className="flex items-center gap-space-sm shrink-0">
                    <DecisionPill decision={evt.decision} />
                    <button
                      type="button"
                      onClick={() => setSelectedModalEvent(evt)}
                      className="px-space-sm py-space-xxs rounded-lg bg-surface-cream hover:bg-gold-highlight text-text-primary font-label-sm text-label-sm shadow-sm transition-colors cursor-pointer"
                    >
                      View details
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Defensive Structures Overview */}
          <section>
            <div className="flex items-center justify-between mb-space-md">
              <h2 className="font-headline-md text-headline-md text-text-primary">
                Defensive Structures Overview
              </h2>
              <span className="font-label-sm text-label-sm text-text-secondary uppercase">
                {fortifiedCount} / 3 STRUCTURES FORTIFIED
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter">
              {[
                {
                  title: 'Guard Tower — RBAC',
                  icon: 'castle',
                  active: rbacActive,
                  desc: 'Controls who can use each tool.',
                },
                {
                  title: 'Secret Vault — DLP',
                  icon: 'vpn_key',
                  active: dlpActive,
                  desc: 'Protects credentials, API keys and sensitive information.',
                },
                {
                  title: 'Castle Gate — Execution Firewall',
                  icon: 'security',
                  active: gateActive,
                  desc: 'Intercepts and evaluates every tool call before execution.',
                },
              ].map((struct) => (
                <div
                  key={struct.title}
                  className="bg-surface-cream rounded-xl overflow-hidden shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] flex flex-col"
                >
                  <div className="bg-wood-medium px-space-md py-space-sm flex items-center justify-between gap-space-xs">
                    <div className="flex items-center gap-space-xs min-w-0">
                      <span className="material-symbols-outlined text-gold-light text-[20px]">
                        {struct.icon}
                      </span>
                      <span className="font-headline-sm text-headline-sm text-surface-cream truncate">
                        {struct.title}
                      </span>
                    </div>
                    <span
                      className={`px-space-xs py-space-xxs rounded-full font-label-sm text-label-sm shrink-0 ${
                        struct.active
                          ? 'bg-status-allowed-bg text-status-allowed'
                          : 'bg-status-review-bg text-status-review'
                      }`}
                    >
                      {struct.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="p-space-md flex-1 flex flex-col justify-between gap-space-md">
                    <p className="font-body-sm text-body-sm text-text-secondary">{struct.desc}</p>
                    <button
                      type="button"
                      onClick={() => navigate('guard-policies')}
                      className="w-full py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-sm text-label-sm uppercase shadow-[0_3px_0_#996018] hover:brightness-105 active:translate-y-[2px] active:shadow-[0_1px_0_#996018] transition-all cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right-Side Command Panel */}
        <aside className="xl:col-span-4 bg-wood-dark text-surface-cream rounded-xl p-space-lg shadow-[0_6px_0_#29170D,0_8px_16px_rgba(41,23,13,0.2)] flex flex-col gap-space-lg">
          <div>
            <div className="font-label-caps text-label-caps text-gold-trim uppercase mb-space-xxs">
              Commander's Watch
            </div>
            <h2 className="font-headline-md text-headline-md text-gold-light">Security Posture</h2>
          </div>

          <div className="bg-wood-medium rounded-xl p-space-md flex items-center gap-space-md">
            <div className="w-12 h-12 rounded-xl bg-grass-vibrant flex items-center justify-center text-on-primary shadow-[0_3px_0_#3F762D] shrink-0">
              <span className="material-symbols-outlined text-[26px] icon-filled">verified_user</span>
            </div>
            <div>
              <div className="font-headline-sm text-headline-sm text-surface-cream">
                {fortifiedCount === 3 ? 'Strong — 3/3 Gates Active' : `Guarded — ${fortifiedCount}/3 Gates Active`}
              </div>
              <div className="font-body-sm text-body-sm text-gold-light/85">
                Protection Status: Enforcing
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-space-sm">
            <div className="bg-wood-medium/70 rounded-lg p-space-sm">
              <div className="font-label-sm text-label-sm text-gold-trim uppercase">Pending Approvals</div>
              <div className="font-headline-lg text-headline-lg text-gold-light mt-space-xxs">
                {pending}
              </div>
              <div className="font-body-sm text-body-sm text-surface-cream/75">Awaiting review</div>
            </div>
            <div className="bg-wood-medium/70 rounded-lg p-space-sm">
              <div className="font-label-sm text-label-sm text-gold-trim uppercase">Recent Incidents</div>
              <div className="font-headline-lg text-headline-lg text-surface-cream mt-space-xxs">
                {blockedIncidentsCount}
              </div>
              <div className="font-body-sm text-body-sm text-surface-cream/75">Blocked today</div>
            </div>
          </div>

          <div>
            <div className="font-label-caps text-label-caps text-gold-trim uppercase mb-space-sm">
              Quick Actions
            </div>
            <div className="flex flex-col gap-space-sm">
              <button
                type="button"
                onClick={() => navigate('training-grounds')}
                className="w-full py-space-sm px-space-md rounded-lg bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-headline-sm text-headline-sm uppercase shadow-[0_4px_0_#265100] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#265100] transition-all flex items-center justify-between cursor-pointer"
              >
                <span>Run Security Simulation</span>
                <span className="material-symbols-outlined text-[20px]">bolt</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('royal-approval-hall')}
                className="w-full py-space-sm px-space-md rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-headline-sm text-headline-sm uppercase shadow-[0_4px_0_#996018] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center justify-between cursor-pointer"
              >
                <span>Review Pending Approvals</span>
                <span className="material-symbols-outlined text-[20px]">gavel</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('guard-policies')}
                className="w-full py-space-sm px-space-md rounded-lg bg-wood-medium hover:bg-wood-light text-surface-cream font-body-md text-body-md transition-colors flex items-center justify-between cursor-pointer"
              >
                <span>Manage Security Policies</span>
                <span className="material-symbols-outlined text-[20px] text-gold-light">security</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('royal-war-log')}
                className="w-full py-space-sm px-space-md rounded-lg bg-wood-medium hover:bg-wood-light text-surface-cream font-body-md text-body-md transition-colors flex items-center justify-between cursor-pointer"
              >
                <span>View Audit Scroll</span>
                <span className="material-symbols-outlined text-[20px] text-gold-light">history_edu</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Interactive Gate Inspection Scroll Modal */}
      {selectedModalEvent && (
        <div className="fixed inset-0 z-50 bg-wood-dark/70 backdrop-blur-sm flex items-center justify-center p-space-md">
          <div className="bg-surface-cream rounded-xl max-w-[540px] w-full shadow-2xl overflow-hidden">
            <div className="bg-wood-medium px-space-lg py-space-md flex items-center justify-between">
              <span className="font-headline-md text-headline-md text-gold-light">
                Gate Inspection Scroll
              </span>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setSelectedModalEvent(null)}
                className="text-surface-cream hover:text-gold-light cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg space-y-space-md">
              <div className="flex items-center justify-between gap-space-sm">
                <span className="font-code-sm text-code-sm px-space-xs py-space-xxs rounded bg-surface-parchment text-wood-dark">
                  {selectedModalEvent.policyViolations}
                </span>
                <DecisionPill decision={selectedModalEvent.decision} />
              </div>
              <h3 className="font-headline-sm text-headline-sm text-text-primary">
                {selectedModalEvent.summary}
              </h3>
              <div className="bg-surface-parchment rounded-lg p-space-md space-y-space-xs">
                <div className="font-label-sm text-label-sm text-text-secondary uppercase">Agent</div>
                <div className="font-body-md text-body-md text-text-primary">
                  {selectedModalEvent.agent}
                </div>
                <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-sm">
                  Tool Invocation
                </div>
                <div className="font-code-md text-code-md text-wood-dark break-all">
                  {selectedModalEvent.attemptedTool}
                </div>
                <div className="font-label-sm text-label-sm text-text-secondary uppercase mt-space-sm">
                  Explanation
                </div>
                <div className="font-body-sm text-body-sm text-text-secondary">
                  {selectedModalEvent.explanation}
                </div>
              </div>
              <div className="flex justify-end gap-space-sm">
                <button
                  type="button"
                  onClick={() => {
                    const targetIncident = selectedModalEvent.eventId === 'evt_demo_001' ? 'evt_demo_001' : undefined;
                    setSelectedModalEvent(null);
                    navigate('incident-investigation', targetIncident);
                  }}
                  className="px-space-md py-space-xs rounded-lg bg-surface-parchment hover:bg-canvas-deep text-text-primary font-label-sm text-label-sm uppercase cursor-pointer"
                >
                  Inspect Incident
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedModalEvent(null)}
                  className="px-space-lg py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-sm text-label-sm uppercase shadow-[0_3px_0_#996018] cursor-pointer"
                >
                  Close Scroll
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
