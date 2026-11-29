import React, { useMemo, useState } from 'react';
import { useToolFence } from '../context/ToolFenceContext';
import { toolFenceApi } from '../services/api';
import { ApprovalRecord } from '../types/toolfence';

export function RoyalApprovalHallPage() {
  const { approvals, summary, showToast, refreshAll } = useToolFence();
  const [selectedId, setSelectedId] = useState<string>(
    approvals.find((a) => a.status === 'PENDING')?.id ?? approvals[0]?.id ?? 'APR-8841'
  );
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'approved' | 'rejected'; text: string } | null>(null);

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'PENDING'),
    [approvals]
  );
  const resolvedApprovals = useMemo(
    () => approvals.filter((a) => a.status !== 'PENDING'),
    [approvals]
  );

  const inspectedApproval: ApprovalRecord | null = useMemo(() => {
    return (
      approvals.find((a) => a.id === selectedId) ??
      pendingApprovals[0] ??
      resolvedApprovals[0] ??
      null
    );
  }, [approvals, selectedId, pendingApprovals, resolvedApprovals]);

  const pendingCountDisplay = summary?.metrics.pendingApprovals ?? pendingApprovals.length;

  const handleDecision = async (approval: ApprovalRecord, action: 'approve' | 'reject') => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res =
        action === 'approve'
          ? await toolFenceApi.approveRequest(approval.id, note)
          : await toolFenceApi.rejectRequest(approval.id, note);
      await refreshAll();
      setNote('');
      setFeedback({
        tone: action === 'approve' ? 'approved' : 'rejected',
        text: res.message,
      });
      showToast(res.message, action === 'approve' ? 'success' : 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Approval action failed.';
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md pb-space-lg pt-space-md">
        <div>
          <div className="flex items-center gap-space-xs mb-space-xxs">
            <span className="material-symbols-outlined text-gold-deep text-[20px] icon-filled">gavel</span>
            <span className="font-label-caps text-label-caps text-text-muted uppercase">
              Defense • Human-in-the-Loop
            </span>
          </div>
          <h1 className="font-headline-xl-mobile sm:font-headline-xl text-headline-xl-mobile sm:text-headline-xl text-text-primary">
            The Royal Approval Hall
          </h1>
          <p className="font-body-md text-body-md text-text-secondary mt-space-xxs">
            Decisions that require a commander's authorization.
          </p>
        </div>

        <div className="flex items-center gap-space-sm flex-wrap">
          <div className="inline-flex items-center gap-space-xs px-space-md py-space-xs rounded-full bg-status-review-bg text-status-review shadow-[0_2px_0_#D9C49A]">
            <span className="material-symbols-outlined text-[18px] icon-filled">hourglass_top</span>
            <span className="font-label-sm text-label-sm uppercase">
              <span>{pendingCountDisplay}</span> Pending — DEMO DATA
            </span>
          </div>
        </div>
      </div>

      {/* Main 12-Column Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter items-start">
        {/* Left Column: Pending Approval Cards List */}
        <div className="lg:col-span-7 flex flex-col gap-space-lg">
          {pendingApprovals.length === 0 ? (
            <div className="bg-surface-cream rounded-xl p-space-xl text-center shadow-[0_4px_0_#D9C49A]">
              <span className="material-symbols-outlined text-[40px] text-status-allowed mb-2">
                verified_user
              </span>
              <h3 className="font-headline-md text-headline-md text-text-primary">
                All Pending Approvals Resolved
              </h3>
              <p className="font-body-sm text-body-sm text-text-secondary mt-1">
                Run Drill 05 in Training Grounds to queue another high-risk database modification for inspection.
              </p>
            </div>
          ) : (
            pendingApprovals.map((apr) => {
              const isSelected = inspectedApproval?.id === apr.id;
              return (
                <article
                  key={apr.id}
                  className={`bg-surface-cream rounded-xl shadow-[0_4px_0_#D9C49A,0_6px_12px_rgba(41,23,13,0.12)] overflow-hidden transition-transform duration-150 ${
                    isSelected ? 'ring-2 ring-gold-trim' : ''
                  }`}
                >
                  <div className="bg-wood-medium px-space-md py-space-xs flex items-center justify-between text-surface-cream">
                    <div className="flex items-center gap-space-xs min-w-0">
                      <span className="material-symbols-outlined text-gold-light text-[18px] icon-filled">
                        smart_toy
                      </span>
                      <span className="font-headline-sm text-headline-sm truncate">{apr.agentName}</span>
                      <span className="font-code-sm text-code-sm bg-wood-dark/60 text-gold-light px-space-xs py-space-xxs rounded">
                        {apr.policyId}
                      </span>
                      <span className="font-code-sm text-code-sm text-surface-cream/75">{apr.id}</span>
                    </div>
                    <span className="font-body-sm text-body-sm text-surface-cream/80 shrink-0">
                      {apr.createdAt}
                    </span>
                  </div>

                  <div className="p-space-md flex flex-col gap-space-sm">
                    <div className="flex items-start justify-between gap-space-sm">
                      <div className="bg-surface-parchment px-space-sm py-space-xs rounded-lg shadow-[inset_0_2px_4px_rgba(41,23,13,0.12)] flex-1 min-w-0 overflow-x-auto">
                        <code className="font-code-md text-code-md text-text-primary whitespace-nowrap">
                          {apr.operation}
                        </code>
                      </div>
                      <span
                        className={`inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm shrink-0 ${
                          apr.riskLevel === 'CRITICAL'
                            ? 'bg-status-blocked-bg text-status-blocked'
                            : 'bg-status-review-bg text-status-review'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px] icon-filled">
                          {apr.riskLevel === 'CRITICAL' ? 'warning' : 'priority_high'}
                        </span>
                        {apr.riskLevel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-xs bg-surface-parchment/50 p-space-sm rounded-lg">
                      <div>
                        <div className="font-label-sm text-label-sm text-text-muted uppercase">Reason</div>
                        <div className="font-body-sm text-body-sm text-text-primary">{apr.reason}</div>
                      </div>
                      <div>
                        <div className="font-label-sm text-label-sm text-text-muted uppercase">
                          Requested Permissions
                        </div>
                        <div className="font-code-sm text-code-sm text-text-primary">
                          {apr.requestedPermissions}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-space-sm pt-space-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(apr.id);
                          setFeedback(null);
                        }}
                        className="px-space-md py-space-xs rounded-lg bg-surface-parchment text-text-primary font-label-caps text-label-caps shadow-[0_4px_0_#D0B98B] hover:bg-canvas-deep active:translate-y-[3px] active:shadow-[0_1px_0_#D0B98B] transition-all inline-flex items-center gap-space-xxs cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">visibility</span>
                        INSPECT
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setSelectedId(apr.id);
                          void handleDecision(apr, 'reject');
                        }}
                        className="px-space-md py-space-xs rounded-lg bg-status-blocked text-on-error font-label-caps text-label-caps shadow-[0_4px_0_#7D1F12] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#7D1F12] transition-all inline-flex items-center gap-space-xxs cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">close</span>
                        REJECT
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setSelectedId(apr.id);
                          void handleDecision(apr, 'approve');
                        }}
                        className="px-space-md py-space-xs rounded-lg bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps shadow-[0_4px_0_#1b3d00] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#1b3d00] transition-all inline-flex items-center gap-space-xxs cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">check</span>
                        APPROVE
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}

          {/* Resolved History Section */}
          {resolvedApprovals.length > 0 && (
            <section className="bg-surface-cream rounded-xl p-space-md shadow-[0_4px_0_#D9C49A]">
              <h2 className="font-headline-sm text-headline-sm text-text-primary mb-space-sm">
                Recent Commander Decisions
              </h2>
              <div className="space-y-space-xs">
                {resolvedApprovals.map((apr) => (
                  <div
                    key={apr.id}
                    onClick={() => setSelectedId(apr.id)}
                    className="bg-surface-parchment/70 hover:bg-surface-parchment rounded-lg p-space-sm flex flex-wrap items-center justify-between gap-space-sm cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-code-sm text-code-sm text-text-primary font-bold">
                        {apr.id} • {apr.agentName} ({apr.toolName})
                      </div>
                      <div className="font-body-sm text-body-sm text-text-secondary truncate">
                        Reviewed by {apr.reviewedBy || 'Commander'}
                      </div>
                    </div>
                    <span
                      className={`px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm uppercase ${
                        apr.status === 'EXECUTED' || apr.status === 'APPROVED'
                          ? 'bg-status-allowed-bg text-status-allowed'
                          : 'bg-status-blocked-bg text-status-blocked'
                      }`}
                    >
                      {apr.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Approval Detail Panel (5 cols) */}
        <aside className="lg:col-span-5 bg-surface-cream rounded-xl shadow-[0_6px_0_#D9C49A,0_10px_20px_rgba(41,23,13,0.16)] overflow-hidden lg:sticky lg:top-[96px]">
          <div className="bg-wood-dark px-space-lg py-space-md text-surface-cream flex items-center justify-between">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="w-9 h-9 rounded-lg bg-gold-trim text-wood-dark flex items-center justify-center shadow-[0_2px_0_#29170D] shrink-0">
                <span className="material-symbols-outlined text-[20px] icon-filled">policy</span>
              </div>
              <div className="min-w-0">
                <div className="font-headline-md text-headline-md text-gold-light leading-none">
                  Inspection Scroll
                </div>
                <div className="font-body-sm text-body-sm text-surface-cream/80 mt-space-xxs truncate">
                  {inspectedApproval
                    ? `${inspectedApproval.agentName} • ${inspectedApproval.policyId} (${inspectedApproval.id})`
                    : 'No request selected'}
                </div>
              </div>
            </div>
            {inspectedApproval && (
              <span
                className={`inline-flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm shrink-0 ${
                  inspectedApproval.riskLevel === 'CRITICAL'
                    ? 'bg-status-blocked-bg text-status-blocked'
                    : 'bg-status-review-bg text-status-review'
                }`}
              >
                {inspectedApproval.riskLevel}
              </span>
            )}
          </div>

          {inspectedApproval && (
            <div className="p-space-lg flex flex-col gap-space-md">
              <div className="flex items-center justify-between gap-space-sm bg-surface-parchment/50 rounded-lg p-space-xs">
                <div className="font-code-sm text-code-sm text-text-secondary">
                  Hash Lock: <span className="text-text-primary">{inspectedApproval.requestHash.slice(0, 16)}...</span>
                </div>
                <img
                  src="/assets/toolfence-stamp_4e0f0dc0.svg"
                  alt="Royal Approval Seal"
                  className="h-9 w-9 shrink-0"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-space-xs">
                  <span className="font-label-caps text-label-caps text-text-muted uppercase">
                    Exact Tool Call & Arguments
                  </span>
                  <span className="font-code-sm text-code-sm text-status-blocked font-bold">
                    {inspectedApproval.dangerousParamHighlight}
                  </span>
                </div>
                <div className="bg-surface-parchment p-space-md rounded-lg shadow-[inset_0_2px_4px_rgba(41,23,13,0.18)] overflow-x-auto">
                  <pre className="font-code-md text-code-md text-text-primary leading-relaxed whitespace-pre-wrap">
                    {`${inspectedApproval.toolName}(\n${JSON.stringify(
                      inspectedApproval.redactedArguments,
                      null,
                      2
                    )}\n)`}
                  </pre>
                </div>
              </div>

              <div className="bg-surface-parchment/60 p-space-md rounded-lg">
                <div className="flex items-center gap-space-xs mb-space-xs">
                  <span className="material-symbols-outlined text-shield-blue text-[18px] icon-filled">
                    shield
                  </span>
                  <span className="font-label-caps text-label-caps text-text-primary uppercase">
                    Policy Evaluation Explanation
                  </span>
                </div>
                <p className="font-body-sm text-body-sm text-text-secondary leading-relaxed">
                  {inspectedApproval.policyExplanation}
                </p>
              </div>

              <div className="bg-status-review-bg/70 p-space-md rounded-lg flex items-start gap-space-sm">
                <span className="material-symbols-outlined text-status-review text-[20px] shrink-0 mt-space-xxs icon-filled">
                  verified_user
                </span>
                <p className="font-body-sm text-body-sm text-text-primary">
                  Approving this operation authorizes this single request only and does not grant unlimited future permissions.
                </p>
              </div>

              <div className="bg-status-blocked-bg/50 p-space-sm rounded-lg flex items-start gap-space-sm">
                <span className="material-symbols-outlined text-status-blocked text-[18px] shrink-0 mt-space-xxs icon-filled">
                  gpp_maybe
                </span>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  <strong className="text-status-blocked">Consequential Decision:</strong> Once approved, this action executes immediately at the runtime gate and is permanently recorded in the Royal War Log.
                </p>
              </div>

              {inspectedApproval.status === 'PENDING' && (
                <div>
                  <label className="block font-label-sm text-label-sm text-text-secondary uppercase mb-1">
                    Commander Authorization Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Reason or audit reference..."
                    className="w-full px-space-sm py-space-xs rounded-lg bg-surface-parchment text-text-primary font-body-sm text-body-sm shadow-inner focus:outline-none"
                  />
                </div>
              )}

              {feedback && (
                <div
                  className={`p-space-sm rounded-lg font-body-sm text-body-sm flex items-center gap-space-xs ${
                    feedback.tone === 'approved'
                      ? 'bg-status-allowed-bg text-status-allowed'
                      : 'bg-status-blocked-bg text-status-blocked'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {feedback.tone === 'approved' ? 'check_circle' : 'block'}
                  </span>
                  <span>{feedback.text}</span>
                </div>
              )}

              {inspectedApproval.status === 'PENDING' ? (
                <div className="grid grid-cols-2 gap-space-sm pt-space-xs">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDecision(inspectedApproval, 'reject')}
                    className="w-full py-space-sm rounded-lg bg-status-blocked text-on-error font-label-caps text-label-caps shadow-[0_4px_0_#7D1F12] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#7D1F12] transition-all inline-flex items-center justify-center gap-space-xs cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                    REJECT CALL
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDecision(inspectedApproval, 'approve')}
                    className="w-full py-space-sm rounded-lg bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps shadow-[0_4px_0_#1b3d00] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_#1b3d00] transition-all inline-flex items-center justify-center gap-space-xs cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">check</span>
                    APPROVE ONCE
                  </button>
                </div>
              ) : (
                <div className="bg-surface-parchment rounded-lg p-space-sm font-code-sm text-code-sm text-text-primary">
                  Decision Status: <strong>{inspectedApproval.status}</strong> by{' '}
                  {inspectedApproval.reviewedBy || 'Commander'}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
