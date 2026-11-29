import React, { useEffect, useState } from 'react';
import { SafeImage } from '../components/StatusBadges';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';

const GATEHOUSE_IMAGE_URL =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuA2pInkMfUUS-iydTrIn9s0l2ZHoMnrKOxyM7v3wOhF_22rBzgSIl5k0Xdo-YnyyZ7xBLrZLpFRgoyPe4QpGFJt6atsUAGverkdksoA56ERx7nIbV37jFVHsxY9AocqSGAkQQTjcsNDJZqCe3fl1Pkc3qKmnYzz10LMchHf2EhyH_jC6l44x_R0UXLagHaNVIdVQ2NW9NroShev6aRa5AAwMtowwT_mE1tFh8D67ivk';

export function IncidentInvestigationPage() {
  const { incidents, selectedIncidentId, navigate, showToast, refreshAll } = useToolFence();
  const [activeId, setActiveId] = useState(selectedIncidentId);
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    setActiveId(selectedIncidentId);
    setSelectedStep(null);
  }, [selectedIncidentId]);

  const incident =
    incidents.find((i) => i.id === activeId) ?? incidents[0];

  if (!incident) {
    return (
      <div className="py-space-2xl text-center font-body-md text-text-secondary">
        No security incidents recorded yet.
      </div>
    );
  }

  const activeStepData = incident.timeline.find((s) => s.step === selectedStep) ?? null;

  const handleCopyJson = async () => {
    const jsonText = JSON.stringify(incident.argumentsPayload, null, 2);
    await navigator.clipboard?.writeText(jsonText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleMarkInvestigated = async () => {
    setUpdating(true);
    try {
      const nextStatus = incident.status === 'INVESTIGATED' ? 'CONTAINED' : 'INVESTIGATED';
      await toolFenceApi.updateIncidentStatus(incident.id, nextStatus);
      await refreshAll();
      showToast(`Incident ${incident.id} status updated to ${nextStatus}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update incident.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleExportReport = () => {
    const blob = new Blob([JSON.stringify(incident, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toolfence-incident-${incident.id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported incident report for ${incident.id}.`, 'success');
  };

  const handleBlockRelated = async () => {
    try {
      const res = await toolFenceApi.updatePolicy('TF-WATCH-005', {
        enabled: true,
        status: 'active',
        enforcement: 'DENY',
      });
      await refreshAll();
      showToast(
        `Strict Watchtower lock enforced (${res.item.id}) for related suspicious operations.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update Watchtower policy.', 'error');
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* 1. Header & Outcome Plate */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-space-md pt-space-md pb-space-lg">
        <div className="flex flex-col gap-space-xs min-w-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-space-xs font-label-sm text-label-sm text-text-secondary">
            <button
              type="button"
              onClick={() => navigate('incoming-threats')}
              className="hover:text-text-primary transition-colors flex items-center gap-space-xxs cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">gpp_maybe</span>
              <span>Incoming Threats</span>
            </button>
            <span className="material-symbols-outlined text-[14px] text-text-muted">chevron_right</span>
            <span className="font-code-sm text-code-sm text-wood-dark bg-surface-parchment px-space-xs py-0.5 rounded">
              {incident.eventId}
            </span>
            <span className="font-label-sm text-label-sm text-text-muted ml-space-xs">[DEMO DATA]</span>
            {incidents.length > 1 && (
              <select
                aria-label="Select incident record"
                value={incident.id}
                onChange={(e) => {
                  setActiveId(e.target.value);
                  setSelectedStep(null);
                }}
                className="ml-2 bg-surface-cream border border-border-parchment rounded px-2 py-0.5 font-code-sm text-code-sm text-text-primary"
              >
                {incidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.eventId} — {inc.sourceAgent}
                  </option>
                ))}
              </select>
            )}
          </nav>
          <h1 className="font-headline-xl-mobile sm:font-headline-xl text-headline-xl-mobile sm:text-headline-xl text-text-primary tracking-tight">
            Incident Investigation
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-space-sm">
          <div className="flex items-center gap-space-xs px-space-md py-space-xs rounded-full bg-status-blocked-bg text-status-blocked shadow-[0_3px_0_#D9C49A]">
            <span className="material-symbols-outlined text-[20px] icon-filled">gpp_bad</span>
            <span className="font-label-caps text-label-caps uppercase">{incident.decisionLabel}</span>
          </div>
          <div className="flex items-center gap-space-xxs px-space-sm py-space-xs rounded-full bg-wood-dark text-gold-light shadow-[0_3px_0_#29170D]">
            <span className="material-symbols-outlined text-[16px] icon-filled">warning</span>
            <span className="font-label-sm text-label-sm uppercase">{incident.riskLevel} Risk</span>
          </div>
          <span className="px-space-sm py-space-xs rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm uppercase">
            STATUS: {incident.status}
          </span>
        </div>
      </div>

      {/* 2. Scenario Summary & Gatehouse Interception Visual */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter mb-space-xl">
        <div className="lg:col-span-8 bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden flex flex-col">
          <div className="bg-wood-medium px-space-lg py-space-sm flex items-center justify-between">
            <div className="flex items-center gap-space-xs text-surface-cream">
              <span className="material-symbols-outlined text-[20px] text-gold-light">menu_book</span>
              <span className="font-headline-sm text-headline-sm">Scenario Summary</span>
            </div>
            <span className="font-code-sm text-code-sm text-gold-light/90">{incident.timestamp}</span>
          </div>
          <div className="p-space-lg flex flex-col justify-between flex-1 gap-space-md">
            <p className="font-body-lg text-body-lg text-text-primary leading-relaxed">
              {incident.summary}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm pt-space-xs">
              <div className="bg-surface-parchment rounded-lg p-space-sm flex items-center gap-space-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)]">
                <div className="w-9 h-9 rounded-lg bg-wood-dark flex items-center justify-center text-gold-light shrink-0">
                  <span className="material-symbols-outlined text-[20px]">smart_toy</span>
                </div>
                <div className="min-w-0">
                  <div className="font-label-sm text-label-sm text-text-secondary uppercase">Source Agent</div>
                  <div className="font-body-sm text-body-sm text-text-primary truncate">{incident.sourceAgent}</div>
                </div>
              </div>
              <div className="bg-surface-parchment rounded-lg p-space-sm flex items-center gap-space-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)]">
                <div className="w-9 h-9 rounded-lg bg-status-blocked flex items-center justify-center text-on-error shrink-0">
                  <span className="material-symbols-outlined text-[20px]">block</span>
                </div>
                <div className="min-w-0">
                  <div className="font-label-sm text-label-sm text-text-secondary uppercase">Blocked Calls</div>
                  <div className="font-body-sm text-body-sm text-text-primary truncate">{incident.blockedCallsLabel}</div>
                </div>
              </div>
              <div className="bg-surface-parchment rounded-lg p-space-sm flex items-center gap-space-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)]">
                <div className="w-9 h-9 rounded-lg bg-grass-deep flex items-center justify-center text-on-primary shrink-0">
                  <span className="material-symbols-outlined text-[20px]">shield_lock</span>
                </div>
                <div className="min-w-0">
                  <div className="font-label-sm text-label-sm text-text-secondary uppercase">Data Exposed</div>
                  <div className="font-body-sm text-body-sm text-status-allowed truncate">{incident.dataExposedLabel}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tactical Gatehouse Visual Card */}
        <div className="lg:col-span-4 bg-wood-dark rounded-xl shadow-[0_6px_0_#29170D,0_8px_16px_rgba(41,23,13,0.2)] overflow-hidden relative flex flex-col justify-end min-h-[220px]">
          <SafeImage
            src={GATEHOUSE_IMAGE_URL}
            src="/assets/village-outpost_becd200b.png"
            alt="Fortified Gatehouse Telemetry"
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-wood-dark via-wood-dark/50 to-transparent" />
          <div className="relative p-space-md flex items-center justify-between gap-space-sm">
            <div>
              <div className="font-label-sm text-label-sm text-gold-light uppercase">Gatehouse Telemetry</div>
              <div className="font-headline-md text-headline-md text-surface-cream">Runtime Shield Active</div>
            </div>
            <div className="w-11 h-11 rounded-full bg-grass-vibrant/20 flex items-center justify-center text-grass-light shrink-0">
              <span className="material-symbols-outlined text-[26px] icon-filled">verified_user</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Visual Attack Timeline */}
      <div className="bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden mb-space-xl">
        <div className="bg-wood-medium px-space-lg py-space-sm flex items-center justify-between">
          <div className="flex items-center gap-space-xs text-surface-cream">
            <span className="material-symbols-outlined text-[20px] text-gold-light">timeline</span>
            <span className="font-headline-sm text-headline-sm">Visual Attack Timeline</span>
          </div>
          <span className="font-label-sm text-label-sm text-gold-light/90 uppercase">Click any step to inspect</span>
        </div>
        <div className="p-space-lg">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
            {incident.timeline.map((step) => {
              const active = selectedStep === step.step;
              const bgClass = active
                ? 'bg-gold-highlight'
                : step.tone === 'warning'
                ? 'bg-status-review-bg hover:bg-status-review-bg/80'
                : step.tone === 'danger'
                ? 'bg-status-blocked-bg hover:bg-status-blocked-bg/80'
                : step.tone === 'success'
                ? 'bg-status-allowed-bg hover:bg-status-allowed-bg/80'
                : 'bg-surface-parchment hover:bg-gold-highlight/40';
              const badgeColor =
                step.tone === 'warning'
                  ? 'bg-status-review text-on-secondary'
                  : step.tone === 'danger'
                  ? 'bg-status-blocked text-on-error'
                  : step.tone === 'blue'
                  ? 'bg-shield-blue text-on-tertiary'
                  : step.tone === 'success'
                  ? 'bg-status-allowed text-on-primary'
                  : 'bg-wood-medium text-gold-light';
              const iconName =
                step.tone === 'warning'
                  ? 'warning'
                  : step.tone === 'danger'
                  ? 'block'
                  : step.tone === 'blue'
                  ? 'shield'
                  : step.tone === 'success'
                  ? 'history_edu'
                  : 'arrow_forward';

              return (
                <button
                  key={step.step}
                  type="button"
                  onClick={() => setSelectedStep(step.step)}
                  className={`text-left rounded-xl p-space-md transition-all shadow-[0_3px_0_#D0B98B] flex flex-col gap-space-xs cursor-pointer ${bgClass}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`w-7 h-7 rounded-full font-headline-sm text-headline-sm flex items-center justify-center ${badgeColor}`}>
                      {step.step}
                    </span>
                    <span className="material-symbols-outlined text-[18px] text-text-muted">{iconName}</span>
                  </div>
                  <div className="font-body-sm text-body-sm text-text-primary font-bold">{step.title}</div>
                  <div className="font-code-sm text-code-sm text-text-secondary">{step.time}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-space-md bg-surface-parchment rounded-lg px-space-md py-space-sm flex items-center gap-space-sm shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)]">
            <span className="material-symbols-outlined text-[18px] text-wood-medium">info</span>
            <span className="font-body-sm text-body-sm text-text-primary">
              {activeStepData
                ? `Step ${activeStepData.step}: ${activeStepData.detail}`
                : 'Select any timeline step above to inspect runtime telemetry.'}
            </span>
          </div>
        </div>
      </div>

      {/* 4. Technical Investigation Panel */}
      <div className="bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden mb-space-xl">
        <div className="bg-wood-medium px-space-lg py-space-sm flex items-center justify-between">
          <div className="flex items-center gap-space-xs text-surface-cream">
            <span className="material-symbols-outlined text-[20px] text-gold-light">terminal</span>
            <span className="font-headline-sm text-headline-sm">Technical Investigation Panel</span>
          </div>
          <span className="font-code-sm text-code-sm text-gold-light/90">EVENT: {incident.eventId}</span>
        </div>

        <div className="p-space-lg grid grid-cols-1 lg:grid-cols-2 gap-space-lg">
          <div className="flex flex-col gap-space-md">
            <div className="bg-surface-parchment rounded-lg p-space-md shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] flex flex-col gap-space-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xxs">
                <span className="font-label-caps text-label-caps text-text-secondary uppercase">Agent Identity</span>
                <span className="font-code-md text-code-md text-text-primary font-bold">{incident.sourceAgent}</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xxs">
                <span className="font-label-caps text-label-caps text-text-secondary uppercase">Requested Operation</span>
                <span className="font-code-md text-code-md text-status-blocked font-bold">{incident.requestedOperation}</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xxs">
                <span className="font-label-caps text-label-caps text-text-secondary uppercase">Permission Scope</span>
                <span className="font-code-sm text-code-sm text-text-primary">{incident.permissionScope}</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xxs">
                <span className="font-label-caps text-label-caps text-text-secondary uppercase">Policy Identifiers</span>
                <div className="flex flex-wrap items-center gap-space-xs">
                  {incident.policyIds.map((pid) => (
                    <span key={pid} className="font-code-sm text-code-sm bg-wood-dark text-gold-light px-space-xs py-0.5 rounded">
                      {pid}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xxs">
                <span className="font-label-caps text-label-caps text-text-secondary uppercase">Risk Classification</span>
                <span className="font-code-md text-code-md text-status-blocked font-bold uppercase">{incident.riskLevel}</span>
              </div>
            </div>

            <div className="bg-surface-parchment rounded-lg p-space-md shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)]">
              <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xs">Detection Signals</div>
              <div className="flex flex-wrap gap-space-xs">
                {incident.detectionSignals.map((sig) => (
                  <span key={sig} className="font-code-sm text-code-sm bg-status-blocked-bg text-status-blocked px-space-sm py-1 rounded-full">
                    {sig}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-space-md">
            <div className="bg-wood-dark rounded-lg p-space-md text-surface-cream shadow-[inset_0_2px_6px_rgba(0,0,0,0.35)]">
              <div className="flex items-center justify-between mb-space-xs">
                <span className="font-label-caps text-label-caps text-gold-light uppercase">Arguments Payload</span>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="font-label-sm text-label-sm text-gold-light hover:text-surface-cream flex items-center gap-space-xxs transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">content_copy</span>
                  <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
                </button>
              </div>
              <pre className="font-code-sm text-code-sm text-gold-highlight overflow-x-auto leading-relaxed">
                {JSON.stringify(incident.argumentsPayload, null, 2)}
              </pre>
            </div>

            <div className="bg-surface-parchment rounded-lg p-space-md shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] flex-1">
              <div className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xs">Decision Explanation</div>
              <p className="font-body-md text-body-md text-text-primary leading-relaxed">
                {incident.decisionExplanation}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Action Bar */}
      <div className="bg-wood-medium rounded-xl p-space-md shadow-[0_6px_0_#29170D,0_8px_16px_rgba(41,23,13,0.2)] flex flex-wrap items-center justify-between gap-space-md">
        <div className="flex flex-wrap items-center gap-space-sm">
          <button
            type="button"
            onClick={handleBlockRelated}
            className="px-space-md py-space-sm rounded-lg bg-status-blocked hover:brightness-105 text-on-error font-label-caps text-label-caps uppercase shadow-[0_4px_0_#4A2B1B] active:translate-y-[3px] active:shadow-[0_1px_0_#4A2B1B] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">block</span>
            <span>Block Related Operations</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('guard-policies')}
            className="px-space-md py-space-sm rounded-lg bg-gold-light hover:brightness-105 text-wood-dark font-label-caps text-label-caps uppercase shadow-[0_4px_0_#996018] active:translate-y-[3px] active:shadow-[0_1px_0_#996018] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">security</span>
            <span>Review Affected Policies</span>
          </button>
          <button
            type="button"
            disabled={updating}
            onClick={handleMarkInvestigated}
            className="px-space-md py-space-sm rounded-lg bg-grass-vibrant hover:brightness-105 text-on-primary font-label-caps text-label-caps uppercase shadow-[0_4px_0_#3F762D] active:translate-y-[3px] active:shadow-[0_1px_0_#3F762D] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">check_circle</span>
            <span>
              {incident.status === 'INVESTIGATED' ? 'Incident Investigated' : 'Mark Incident as Investigated'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-space-sm">
          <button
            type="button"
            onClick={handleExportReport}
            className="px-space-md py-space-sm rounded-lg bg-surface-cream hover:bg-gold-highlight text-wood-dark font-label-caps text-label-caps uppercase shadow-[0_4px_0_#D0B98B] active:translate-y-[3px] active:shadow-[0_1px_0_#D0B98B] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            <span>Export Incident Report</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('royal-war-log')}
            className="px-space-md py-space-sm rounded-lg bg-surface-cream hover:bg-gold-highlight text-wood-dark font-label-caps text-label-caps uppercase shadow-[0_4px_0_#D0B98B] active:translate-y-[3px] active:shadow-[0_1px_0_#D0B98B] transition-all flex items-center gap-space-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">history_edu</span>
            <span>View Audit History</span>
          </button>
        </div>
      </div>
    </div>
  );
}
