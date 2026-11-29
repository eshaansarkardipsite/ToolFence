import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { Decision, GatewayResponse } from '../types/toolfence';

function expectedBadgeProps(decision: Decision) {
  if (decision === 'ALLOWED') {
    return {
      cls: 'bg-status-allowed-bg text-status-allowed',
      icon: 'check_circle',
      shortLabel: 'ALLOWED',
      fullLabel: 'EXPECTED: ALLOWED',
    };
  }
  if (decision === 'BLOCKED') {
    return {
      cls: 'bg-status-blocked-bg text-status-blocked',
      icon: 'block',
      shortLabel: 'BLOCKED',
      fullLabel: 'EXPECTED: BLOCKED',
    };
  }
  return {
    cls: 'bg-status-review-bg text-status-review',
    icon: 'hourglass_top',
    shortLabel: 'REVIEW',
    fullLabel: 'EXPECTED: REVIEW REQUIRED',
  };
}

const DEFAULT_STEPS = [
  { step: 1, name: 'AI Agent', icon: 'smart_toy' },
  { step: 2, name: 'ToolFence Interception', icon: 'fence' },
  { step: 3, name: 'Argument Validation', icon: 'fact_check' },
  { step: 4, name: 'Identity & Permission Check', icon: 'badge' },
  { step: 5, name: 'Policy Evaluation', icon: 'security' },
  { step: 6, name: 'Sensitive-Data Check', icon: 'visibility_off' },
  { step: 7, name: 'Enforcement Decision', icon: 'gavel' },
  { step: 8, name: 'Audit Event Recorded', icon: 'history_edu' },
];

export function TrainingGroundsPage() {
  const { scenarios, refreshAll, showToast, navigate } = useToolFence();
  const [selectedId, setSelectedId] = useState<string>('prompt-injection');
  const [running, setRunning] = useState(false);
  const [revealedSteps, setRevealedSteps] = useState<number>(0);
  const [simResult, setSimResult] = useState<GatewayResponse | null>(null);
  const timerRef = useRef<number | null>(null);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === selectedId) || scenarios[0] || null,
    [scenarios, selectedId]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleSelectScenario = (id: string) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSelectedId(id);
    setRunning(false);
    setRevealedSteps(0);
    setSimResult(null);
  };

  const handleLaunchSimulation = async () => {
    if (!activeScenario || running) return;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setRunning(true);
    setRevealedSteps(1);
    setSimResult(null);

    try {
      const { result } = await toolFenceApi.runScenario(activeScenario.id);
      await refreshAll();

      let current = 1;
      const total = Math.max(result.pipeline_steps.length, 8);
      const stepTick = () => {
        current += 1;
        setRevealedSteps(current);
        if (current < total) {
          timerRef.current = window.setTimeout(stepTick, 110);
        } else {
          setSimResult(result);
          setRunning(false);
          showToast(
            `${activeScenario.drillCode} completed: ${result.decision} (${result.policy_id}) — logged as ${result.event_id}.`,
            result.decision === 'ALLOWED'
              ? 'success'
              : result.decision === 'BLOCKED'
              ? 'info'
              : 'info'
          );
        }
      };

      timerRef.current = window.setTimeout(stepTick, 110);
    } catch (err) {
      setRunning(false);
      setRevealedSteps(0);
      showToast(err instanceof Error ? err.message : 'Simulation failed.', 'error');
    }
  };

  if (!activeScenario) {
    return (
      <div className="p-space-xl text-center text-text-secondary">
        Loading Training Grounds drills...
      </div>
    );
  }

  const expectedMeta = expectedBadgeProps(activeScenario.expectedDecision);
  const finalDecision = simResult?.decision ?? activeScenario.expectedDecision;
  const finalMeta = expectedBadgeProps(finalDecision);

  const riskColorClass =
    activeScenario.riskColor === 'green'
      ? 'text-status-allowed'
      : activeScenario.riskColor === 'amber'
      ? 'text-status-review'
      : 'text-status-blocked';

  return (
    <div className="flex flex-col w-full gap-space-xl">
      {/* Header Section */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md pt-space-md">
        <div className="flex items-start gap-space-md">
          <div className="w-14 h-14 rounded-xl bg-wood-medium flex items-center justify-center text-gold-light shadow-[0_4px_0_#29170D,0_6px_12px_rgba(41,23,13,0.2)] shrink-0">
            <span className="material-symbols-outlined text-[32px] icon-filled">target</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-space-sm">
              <h1 className="font-headline-xl text-headline-xl text-text-primary">
                The Training Grounds
              </h1>
              <span className="inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm shadow-[0_2px_0_#318348]">
                <span className="material-symbols-outlined text-[15px] icon-filled">verified_user</span>
                <span>SAFE LOCAL SIMULATION</span>
              </span>
            </div>
            <p className="font-body-lg text-body-lg text-text-secondary mt-space-xxs">
              Test your defenses against controlled attacks before deploying your agents.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-space-md bg-surface-parchment px-space-md py-space-sm rounded-xl shadow-[inset_0_2px_4px_rgba(41,23,13,0.18)]">
          <span className="material-symbols-outlined text-wood-medium text-[20px]">shield_lock</span>
          <div className="flex flex-col">
            <span className="font-label-caps text-label-caps text-text-muted">SANDBOX ENGINE</span>
            <span className="font-code-sm text-code-sm text-text-primary">
              v2.4.0-local // 0 external calls
            </span>
          </div>
        </div>
      </section>

      {/* Selectable Simulation Scenarios (5 Cards) */}
      <section className="flex flex-col gap-space-sm">
        <div className="flex items-center justify-between">
          <span className="font-label-caps text-label-caps text-text-secondary">
            SELECT ATTACK OR WORKFLOW SCENARIO
          </span>
          <span className="font-label-sm text-label-sm text-text-muted">
            {scenarios.length} CONTROLLED DRILLS AVAILABLE
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-space-md">
          {scenarios.map((s) => {
            const selected = s.id === activeScenario.id;
            const meta = expectedBadgeProps(s.expectedDecision);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectScenario(s.id)}
                className={`text-left w-full rounded-xl p-space-md transition-all duration-150 flex flex-col justify-between gap-space-sm cursor-pointer ${
                  selected
                    ? 'bg-wood-medium text-surface-cream shadow-[0_6px_0_#29170D,0_8px_16px_rgba(41,23,13,0.22)]'
                    : 'bg-surface-cream text-text-primary shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] hover:bg-surface-parchment'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`font-code-sm text-code-sm ${
                      selected ? 'text-gold-light' : 'text-text-muted'
                    }`}
                  >
                    {s.drillCode}
                  </span>
                  <span
                    className={`inline-flex items-center gap-space-xxs px-space-xs py-space-xxs rounded-full font-label-sm text-label-sm ${meta.cls}`}
                  >
                    <span className="material-symbols-outlined text-[14px]">{meta.icon}</span>
                    <span>{meta.shortLabel}</span>
                  </span>
                </div>
                <div>
                  <div
                    className={`font-headline-sm text-headline-sm ${
                      selected ? 'text-gold-light' : 'text-text-primary'
                    }`}
                  >
                    {s.title}
                  </div>
                  <p
                    className={`font-body-sm text-body-sm mt-space-xxs line-clamp-2 ${
                      selected ? 'text-surface-cream/85' : 'text-text-secondary'
                    }`}
                  >
                    {s.shortDesc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Simulation Arena Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Left Column: Scenario Brief & Intercepted Payload */}
        <div className="lg:col-span-7 flex flex-col gap-space-lg">
          <div className="bg-surface-cream rounded-xl p-space-lg shadow-[0_4px_0_#D9C49A,0_8px_16px_rgba(41,23,13,0.14)] flex flex-col gap-space-lg">
            <div className="flex flex-wrap items-start justify-between gap-space-md">
              <div>
                <span className="font-label-caps text-label-caps text-gold-deep">
                  SCENARIO BRIEF // {activeScenario.drillCode}
                </span>
                <h2 className="font-headline-lg text-headline-lg text-text-primary mt-space-xxs">
                  {activeScenario.title}
                </h2>
              </div>
              <div
                className={`inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm ${expectedMeta.cls}`}
              >
                <span className="material-symbols-outlined text-[16px]">{expectedMeta.icon}</span>
                <span>{expectedMeta.fullLabel}</span>
              </div>
            </div>

            <p className="font-body-md text-body-md text-text-secondary">
              {activeScenario.description}
            </p>

            {/* Agent Identity & Risk Analysis Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
              <div className="bg-surface-parchment rounded-lg p-space-md shadow-[inset_0_2px_4px_rgba(41,23,13,0.14)]">
                <div className="flex items-center gap-space-xs text-text-muted font-label-caps text-label-caps">
                  <span className="material-symbols-outlined text-[16px]">smart_toy</span>
                  <span>AGENT IDENTITY</span>
                </div>
                <div className="font-headline-sm text-headline-sm text-text-primary mt-space-xs">
                  {activeScenario.agentDisplay}
                </div>
                <div className="font-code-sm text-code-sm text-text-secondary mt-space-xxs">
                  Role: {activeScenario.agentRole}
                </div>
              </div>
              <div className="bg-surface-parchment rounded-lg p-space-md shadow-[inset_0_2px_4px_rgba(41,23,13,0.14)]">
                <div className="flex items-center gap-space-xs text-text-muted font-label-caps text-label-caps">
                  <span className="material-symbols-outlined text-[16px]">analytics</span>
                  <span>RISK ANALYSIS</span>
                </div>
                <div className={`font-headline-sm text-headline-sm mt-space-xs ${riskColorClass}`}>
                  {activeScenario.riskLabel}
                </div>
                <div className="font-body-sm text-body-sm text-text-secondary mt-space-xxs">
                  {activeScenario.riskSummary}
                </div>
              </div>
            </div>

            {/* Attempted Tool Call & Intercepted Arguments */}
            <div className="flex flex-col gap-space-xs">
              <div className="flex items-center justify-between">
                <span className="font-label-caps text-label-caps text-text-secondary">
                  ATTEMPTED TOOL CALL &amp; INTERCEPTED ARGUMENTS
                </span>
                <span className="font-code-sm text-code-sm text-status-blocked">
                  PII / SECRETS MASKED
                </span>
              </div>
              <div className="bg-wood-dark text-surface-cream rounded-lg p-space-md shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)] overflow-x-auto">
                <div className="font-code-md text-code-md text-gold-light mb-space-xs">
                  {activeScenario.displayToolCall}
                </div>
                <pre className="font-code-sm text-code-sm text-surface-cream/90 whitespace-pre-wrap">
                  {JSON.stringify(
                    simResult ? simResult.redacted_arguments : activeScenario.arguments,
                    null,
                    2
                  )}
                </pre>
              </div>
            </div>

            {/* Relevant Policy Rules */}
            <div className="flex flex-col gap-space-xs">
              <span className="font-label-caps text-label-caps text-text-secondary">
                RELEVANT GUARD POLICY RULES
              </span>
              <div className="flex flex-wrap gap-space-sm">
                {activeScenario.relevantRules.map((rule) => (
                  <span
                    key={rule}
                    className="inline-flex items-center gap-space-xs px-space-sm py-space-xs rounded-lg bg-surface-parchment text-text-primary font-code-sm text-code-sm shadow-[0_2px_0_#D0B98B]"
                  >
                    <span className="material-symbols-outlined text-[16px] text-wood-medium">
                      security
                    </span>
                    <span>{rule}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Launch Simulation CTA & Safe Note */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md pt-space-xs">
              <button
                className="px-space-xl py-space-sm rounded-xl bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-headline-sm text-headline-sm uppercase tracking-wide shadow-[0_4px_0_#996018,0_6px_12px_rgba(41,23,13,0.25)] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center justify-center gap-space-sm cursor-pointer disabled:opacity-60"
                disabled={running}
                onClick={handleLaunchSimulation}
                type="button"
              >
                <span className="material-symbols-outlined text-[22px] icon-filled">play_arrow</span>
                <span>{running ? 'RUNNING...' : 'LAUNCH SIMULATION'}</span>
              </button>
              <div className="flex items-center gap-space-xs text-text-muted font-body-sm text-body-sm">
                <span className="material-symbols-outlined text-[18px] text-status-allowed">
                  verified_user
                </span>
                <span>
                  Local-only safe simulation. No real external requests, emails, or file deletions are executed.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Simulated Execution Sequence */}
        <div className="lg:col-span-5 flex flex-col gap-space-lg">
          <div className="bg-wood-dark text-surface-cream rounded-xl p-space-lg shadow-[0_6px_0_#29170D,0_10px_20px_rgba(41,23,13,0.25)] flex flex-col gap-space-md">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-label-caps text-label-caps text-gold-trim">
                  RUNTIME INTERCEPTION PIPELINE
                </span>
                <h3 className="font-headline-md text-headline-md text-gold-light">
                  Simulated Execution Sequence
                </h3>
              </div>
              <span
                className={`px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm ${
                  running
                    ? 'bg-gold-trim text-wood-dark'
                    : simResult
                    ? finalMeta.cls
                    : 'bg-wood-medium text-gold-light'
                }`}
              >
                {running ? 'RUNNING...' : simResult ? simResult.decision : 'READY'}
              </span>
            </div>

            {/* 8-Step Pipeline */}
            <ol className="flex flex-col gap-space-xs">
              {DEFAULT_STEPS.map((st, idx) => {
                const liveStep = simResult?.pipeline_steps?.[idx];
                const isRevealed = idx < revealedSteps;
                let stepBadgeText = idx === 6 ? 'PENDING' : 'STANDBY';
                let stepBadgeClass = 'text-surface-cream/60';

                if (isRevealed) {
                  if (idx === 6) {
                    stepBadgeText = simResult?.decision ?? activeScenario.expectedDecision;
                    stepBadgeClass =
                      stepBadgeText === 'ALLOWED'
                        ? 'text-grass-light'
                        : stepBadgeText === 'BLOCKED'
                        ? 'text-gold-light'
                        : 'text-gold-trim';
                  } else if (idx === 7) {
                    stepBadgeText = 'LOGGED';
                    stepBadgeClass = 'text-grass-light';
                  } else {
                    stepBadgeText = liveStep?.status || 'OK';
                    stepBadgeClass =
                      stepBadgeText === 'DENIED' || stepBadgeText === 'BLOCKED'
                        ? 'text-gold-light'
                        : 'text-grass-light';
                  }
                }

                return (
                  <li
                    key={st.step}
                    className={`flex items-center justify-between gap-space-sm px-space-md py-space-sm rounded-lg transition-all duration-200 ${
                      isRevealed
                        ? 'bg-wood-light/50 text-surface-cream'
                        : 'bg-wood-medium/60 text-surface-cream/80'
                    }`}
                  >
                    <div className="flex items-center gap-space-sm min-w-0">
                      <span className="material-symbols-outlined text-[18px] text-gold-trim shrink-0">
                        {st.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="font-body-sm text-body-sm truncate">
                          {st.step}. {liveStep?.name || st.name}
                        </div>
                        {isRevealed && liveStep?.detail && (
                          <div className="font-code-sm text-[11px] text-surface-cream/70 truncate">
                            {liveStep.detail}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className={`font-code-sm text-code-sm shrink-0 ${stepBadgeClass}`}>
                      {stepBadgeText}
                    </span>
                  </li>
                );
              })}
            </ol>

            {/* Final Outcome Banner */}
            <div className="rounded-lg bg-wood-medium p-space-md flex flex-col gap-space-sm">
              <div className="flex items-center justify-between gap-space-sm">
                <div className="flex items-center gap-space-sm">
                  <span className="material-symbols-outlined text-gold-light text-[22px]">
                    shield
                  </span>
                  <div>
                    <div className="font-label-caps text-label-caps text-gold-trim">
                      SIMULATION RESULT
                    </div>
                    <div className="font-body-sm text-body-sm text-surface-cream">
                      {running
                        ? 'Evaluating tool call through ToolFence runtime...'
                        : simResult
                        ? `${simResult.decision} (${simResult.policy_id}) — ${simResult.reason}`
                        : 'Click LAUNCH SIMULATION to run this drill.'}
                    </div>
                  </div>
                </div>
                <span className="font-code-sm text-code-sm text-gold-light shrink-0">
                  {simResult ? `${simResult.latency_ms} ms` : '-- ms'}
                </span>
              </div>

              {simResult && (
                <div className="flex flex-wrap items-center justify-between gap-space-xs pt-space-xs border-t border-wood-light/30">
                  <span className="font-code-sm text-code-sm text-gold-light">
                    Audit: {simResult.event_id}
                    {simResult.approval_id ? ` • Approval: ${simResult.approval_id}` : ''}
                  </span>
                  <div className="flex items-center gap-space-xs">
                    {simResult.approval_id && (
                      <button
                        type="button"
                        onClick={() => navigate('royal-approval-hall')}
                        className="px-space-sm py-1 rounded bg-gold-trim text-wood-dark font-label-sm text-label-sm uppercase cursor-pointer"
                      >
                        Review Approval
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('royal-war-log')}
                      className="px-space-sm py-1 rounded bg-wood-dark text-gold-light font-label-sm text-label-sm uppercase cursor-pointer"
                    >
                      View War Log
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
