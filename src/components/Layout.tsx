import React, { useState } from 'react';
import { useToolFence } from '../context/ToolFenceContext';
import { ScreenId } from '../types/toolfence';

interface NavSection {
  title: string;
  items: Array<{ id: ScreenId; label: string; icon: string }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Command Center',
    items: [{ id: 'village-overview', label: 'Village Overview', icon: 'castle' }],
  },
  {
    title: 'Defense',
    items: [
      { id: 'incoming-threats', label: 'Incoming Threats', icon: 'gpp_maybe' },
      { id: 'incident-investigation', label: 'Incident Investigation', icon: 'policy' },
      { id: 'guard-policies', label: 'Guard Policies', icon: 'security' },
      { id: 'royal-approval-hall', label: 'Royal Approval Hall', icon: 'gavel' },
    ],
  },
  {
    title: 'Infrastructure',
    items: [
      { id: 'royal-armory', label: 'Royal Armory', icon: 'swords' },
      { id: 'allied-agents-integrations', label: 'Allied Agents & Integrations', icon: 'hub' },
    ],
  },
  {
    title: 'Intelligence',
    items: [
      { id: 'royal-war-log', label: 'Royal War Log', icon: 'history_edu' },
      { id: 'training-grounds', label: 'Training Grounds', icon: 'target' },
    ],
  },
  {
    title: 'Kingdom',
    items: [{ id: 'settings', label: 'Settings', icon: 'settings' }],
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    screen,
    navigate,
    summary,
    threats,
    approvals,
    operatorRole,
    currentOperator,
    logout,
    toast,
    dismissToast,
    settings,
  } = useToolFence();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const pendingApprovals = approvals.filter((a) => a.status === 'PENDING');
  const blockedRecent = threats.filter((t) => t.decision === 'Blocked').slice(0, 3);
  const enforcementStrict = (settings?.enforcementMode ?? 'strict') === 'strict';
  const highContrast = settings?.preferences?.highContrast ?? false;
  const reducedMotion = settings?.preferences?.reducedMotion ?? false;

  const handleNavClick = (id: ScreenId) => {
    navigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div
      className={`min-h-screen bg-canvas-parchment font-body-md text-text-primary ${
        highContrast ? 'contrast-110' : ''
      } ${reducedMotion ? '[&_*]:!transition-none [&_*]:!animate-none' : ''}`}
    >
      {/* Mobile drawer backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-wood-shadow/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed Left Sidebar (250px desktop, drawer mobile) */}
      <aside
        className={`fixed left-0 top-0 h-full w-[250px] bg-wood-dark text-surface-cream z-50 flex flex-col py-space-lg overflow-y-auto transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-space-md mb-space-lg flex items-center justify-between gap-space-sm">
          <button
            type="button"
            onClick={() => handleNavClick('village-overview')}
            className="flex items-center gap-space-sm text-left"
          >
            <div className="w-10 h-10 rounded-lg bg-gold-trim flex items-center justify-center text-wood-dark shadow-[0_2px_0_#29170D] shrink-0 overflow-hidden p-1">
              <img
                src="/assets/toolfence-crest_fae4fcf9.svg"
                alt="ToolFence Crest"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="font-headline-md text-headline-md text-gold-light leading-none">
                ToolFence
              </div>
              <div className="font-label-sm text-label-sm text-gold-trim tracking-wider mt-space-xxs">
                GUARD YOUR AI VILLAGE
              </div>
            </div>
          </button>
          <button
            type="button"
            className="lg:hidden text-surface-cream/80 hover:text-gold-light"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Stronghold Selector */}
        <div className="px-space-md mb-space-lg relative">
          <button
            className="w-full bg-wood-medium hover:bg-wood-light text-surface-cream px-space-sm py-space-xs rounded-lg flex items-center justify-between transition-colors cursor-pointer"
            type="button"
            onClick={() => setWorkspaceOpen((v) => !v)}
          >
            <span className="font-body-sm text-body-sm truncate">
              {settings?.workspaceName || summary?.metrics.workspaceName || 'Iron Keep — Demo Village'}
            </span>
            <span className="material-symbols-outlined text-[18px] text-gold-light">expand_more</span>
          </button>
          {workspaceOpen && (
            <div className="absolute left-space-md right-space-md top-full mt-1 bg-wood-medium rounded-lg shadow-xl border border-gold-trim/30 p-space-xs z-50">
              <div className="px-space-xs py-1 font-label-sm text-label-sm text-gold-light">
                Active Village (DEMO MODE)
              </div>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceOpen(false);
                  handleNavClick('settings');
                }}
                className="w-full text-left px-space-xs py-1.5 rounded hover:bg-wood-light font-body-sm text-body-sm text-surface-cream flex items-center justify-between"
              >
                <span>Stronghold Settings</span>
                <span className="material-symbols-outlined text-[16px] text-gold-light">settings</span>
              </button>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-space-sm space-y-space-lg">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              <div className="px-space-xs mb-space-xxs font-label-caps text-label-caps text-gold-trim/80 uppercase">
                {section.title}
              </div>
              <div className="space-y-space-xxs">
                {section.items.map((item) => {
                  const isActive = screen === item.id;
                  const showBadge = item.id === 'royal-approval-hall' && pendingApprovals.length > 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-space-xs rounded-lg transition-colors text-left cursor-pointer ${
                        isActive
                          ? 'bg-grass-deep text-on-primary font-bold'
                          : 'font-body-sm text-[13px] text-surface-cream/85 hover:bg-wood-medium hover:text-surface-cream'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
                          {item.icon}
                        </span>
                        <span className="leading-snug">{item.label}</span>
                      </span>
                      {showBadge && (
                        <span className="px-1.5 py-0.5 rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm shrink-0">
                          {pendingApprovals.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom brand stamp */}
        <div className="px-space-md pt-space-md mt-space-md border-t border-wood-medium/60 flex items-center justify-between text-surface-cream/60">
          <span className="font-code-sm text-code-sm">GATE v2.4.1</span>
          <span className="font-label-sm text-label-sm text-gold-trim">{operatorRole}</span>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="lg:pl-[250px]">
        {/* Fixed Top Header Bar */}
        <header className="fixed top-0 left-0 lg:left-[250px] right-0 h-[76px] bg-wood-medium/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.08)] z-40 px-4 lg:px-margin flex items-center justify-between gap-space-sm">
          <div className="flex items-center gap-space-sm min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-wood-dark/60 text-gold-light hover:bg-wood-dark"
              aria-label="Open navigation menu"
            >
              <span className="material-symbols-outlined text-[22px]">menu</span>
            </button>
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <img
                src="/assets/toolfence-crest_fae4fcf9.svg"
                alt="ToolFence"
                className="w-7 h-7"
              />
              <span className="font-headline-md text-gold-light truncate">ToolFence</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-space-md relative">
            <div
              className={`hidden sm:flex items-center gap-space-xxs px-space-sm py-space-xxs rounded-full font-label-sm text-label-sm ${
                enforcementStrict
                  ? 'bg-status-allowed-bg text-status-allowed'
                  : 'bg-status-review-bg text-status-review'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">verified_user</span>
              <span>{enforcementStrict ? 'GATE GUARD ACTIVE' : 'AUDIT MODE ONLY'}</span>
            </div>

            <div className="hidden md:block px-space-sm py-space-xxs rounded-full bg-gold-light text-wood-dark font-label-sm text-label-sm">
              DEMO ENVIRONMENT
            </div>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                aria-label="Notifications"
                className="relative text-surface-cream/85 hover:text-surface-cream transition-colors p-1.5 rounded-lg hover:bg-wood-dark/40 cursor-pointer"
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
              >
                <span className="material-symbols-outlined text-[22px]">notifications</span>
                {pendingApprovals.length + blockedRecent.length > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-gold-light" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-surface-cream rounded-xl shadow-[0_10px_28px_rgba(41,23,13,0.35)] border border-border-parchment overflow-hidden z-50">
                  <div className="bg-wood-dark px-space-md py-space-sm flex items-center justify-between text-gold-light">
                    <span className="font-headline-sm text-headline-sm">Watchtower Alerts</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-surface-cream/70 hover:text-gold-light"
                    >
                      <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                  </div>
                  <div className="p-space-sm space-y-2 max-h-72 overflow-y-auto">
                    {pendingApprovals.slice(0, 2).map((apr) => (
                      <button
                        key={apr.id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('royal-approval-hall');
                        }}
                        className="w-full text-left p-2 rounded-lg bg-status-review-bg/70 hover:bg-status-review-bg transition-colors"
                      >
                        <div className="font-label-sm text-label-sm text-status-review uppercase">
                          Pending Approval • {apr.id}
                        </div>
                        <div className="font-body-sm text-body-sm text-text-primary truncate">
                          {apr.agentName}: {apr.operation}
                        </div>
                      </button>
                    ))}
                    {blockedRecent.map((th) => (
                      <button
                        key={th.eventId}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('incoming-threats');
                        }}
                        className="w-full text-left p-2 rounded-lg bg-status-blocked-bg/70 hover:bg-status-blocked-bg transition-colors"
                      >
                        <div className="font-label-sm text-label-sm text-status-blocked uppercase">
                          Blocked • {th.eventId}
                        </div>
                        <div className="font-body-sm text-body-sm text-text-primary truncate">
                          {th.agent}: {th.attemptedTool}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Help & Architecture Modal Trigger */}
            <button
              aria-label="Help"
              className="text-surface-cream/85 hover:text-surface-cream transition-colors p-1.5 rounded-lg hover:bg-wood-dark/40 cursor-pointer"
              type="button"
              onClick={() => {
                setHelpOpen(true);
                setNotifOpen(false);
                setProfileOpen(false);
              }}
            >
              <span className="material-symbols-outlined text-[22px]">help</span>
            </button>

            {/* Profile & Authenticated Operator Menu */}
            <div className="relative">
              <button
                type="button"
                aria-label="Operator Account Menu"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-1.5 rounded-full bg-primary px-2 py-1 text-on-primary hover:brightness-110 transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">person</span>
                <span className="hidden sm:inline font-label-sm text-label-sm pr-1">
                  {operatorRole}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-surface-cream rounded-xl shadow-[0_10px_28px_rgba(41,23,13,0.35)] border border-border-parchment overflow-hidden z-50">
                  <div className="bg-wood-dark px-space-md py-space-sm text-surface-cream">
                    <div className="font-headline-sm text-headline-sm text-gold-light truncate">
                      {currentOperator?.displayName || 'Authenticated Operator'}
                    </div>
                    <div className="font-code-sm text-code-sm text-surface-cream/75 truncate">
                      {currentOperator?.email || currentOperator?.username || 'ironkeep.local'}
                    </div>
                  </div>
                  <div className="p-space-sm space-y-space-sm">
                    <div className="bg-surface-parchment rounded-lg p-space-xs space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-text-muted font-label-sm uppercase">Session Role</span>
                        <span className="font-label-sm text-grass-deep uppercase">{operatorRole}</span>
                      </div>
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-text-muted font-label-sm uppercase">Workspace</span>
                        <span className="font-code-sm text-text-primary">
                          {currentOperator?.workspaceId || 'ws_iron_keep'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('settings');
                      }}
                      className="w-full text-left px-space-sm py-1.5 rounded-lg font-body-sm text-body-sm text-text-primary hover:bg-surface-parchment flex items-center justify-between cursor-pointer"
                    >
                      <span>Kingdom Settings</span>
                      <span className="material-symbols-outlined text-[16px]">settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                      }}
                      className="w-full text-left px-space-sm py-1.5 rounded-lg bg-status-blocked-bg text-status-blocked hover:brightness-95 font-label-sm text-label-sm uppercase flex items-center justify-between cursor-pointer"
                    >
                      <span>Sign Out</span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="relative pt-[76px] w-full px-4 sm:px-margin pb-24 lg:pb-space-2xl bg-canvas-parchment min-h-screen">
          {/* Global Toast */}
          {toast && (
            <div
              role="status"
              className={`fixed top-[88px] right-4 sm:right-6 z-50 max-w-md rounded-xl px-space-md py-space-sm shadow-2xl flex items-center justify-between gap-space-md border ${
                toast.tone === 'error'
                  ? 'bg-status-blocked-bg text-status-blocked border-status-blocked'
                  : toast.tone === 'info'
                  ? 'bg-wood-dark text-gold-light border-gold-trim'
                  : 'bg-status-allowed-bg text-status-allowed border-status-allowed'
              }`}
            >
              <div className="flex items-center gap-space-xs">
                <span className="material-symbols-outlined text-[20px] icon-filled">
                  {toast.tone === 'error'
                    ? 'gpp_bad'
                    : toast.tone === 'info'
                    ? 'info'
                    : 'check_circle'}
                </span>
                <span className="font-body-sm text-body-sm font-bold">{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={dismissToast}
                className="hover:opacity-75"
                aria-label="Dismiss notification"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          )}

          {children}
        </main>

        {/* Mobile Sticky Bottom Quick Bar (<= 15% height) */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 h-14 bg-wood-dark text-surface-cream border-t border-gold-trim/30 z-40 grid grid-cols-5"
        >
          {[
            { id: 'village-overview' as ScreenId, icon: 'castle', label: 'Village' },
            { id: 'incoming-threats' as ScreenId, icon: 'gpp_maybe', label: 'Threats' },
            { id: 'guard-policies' as ScreenId, icon: 'security', label: 'Policies' },
            { id: 'royal-approval-hall' as ScreenId, icon: 'gavel', label: 'Approvals' },
            { id: 'training-grounds' as ScreenId, icon: 'target', label: 'Drills' },
          ].map((item) => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold ${
                  active ? 'text-gold-light bg-grass-deep/80' : 'text-surface-cream/80'
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Help & Architecture Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 bg-wood-dark/70 backdrop-blur-xs flex items-center justify-center p-space-md">
          <div className="bg-surface-cream rounded-xl max-w-xl w-full shadow-2xl overflow-hidden">
            <div className="bg-wood-dark px-space-lg py-space-md flex items-center justify-between text-gold-light">
              <div className="flex items-center gap-space-sm">
                <img
                  src="/assets/toolfence-crest_fae4fcf9.svg"
                  alt="ToolFence Crest"
                  className="w-7 h-7"
                />
                <span className="font-headline-md text-headline-md">
                  ToolFence Runtime Security Gateway
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="text-surface-cream/80 hover:text-gold-light"
                aria-label="Close help modal"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="p-space-lg space-y-space-md">
              <div className="flex items-center justify-between bg-surface-parchment rounded-lg p-space-md">
                <img
                  src="/assets/toolfence-wordmark_26624ebb.svg"
                  alt="ToolFence Wordmark"
                  className="h-7"
                />
                <span className="px-space-sm py-1 rounded-full bg-status-allowed-bg text-status-allowed font-label-sm text-label-sm">
                  DEMO MODE
                </span>
              </div>
              <p className="font-body-sm text-body-sm text-text-secondary">
                Every AI agent tool call is intercepted before execution and evaluated sequentially
                across Identity Validation, Schema Validation, RBAC (`TF-RBAC-002`), DLP Inspection
                (`TF-DLP-003`), Prompt Injection Watchtower (`TF-WATCH-005`), and Royal Approval
                (`TF-APPROVAL-004`).
              </p>
              <div className="bg-wood-dark text-gold-light rounded-lg p-space-sm font-code-sm text-code-sm">
                <div>Gateway Endpoint: POST /api/gateway/intercept</div>
                <div>Simulator Endpoint: POST /api/simulator/run</div>
                <div>OpenAPI Schema: GET /api/docs</div>
              </div>
              <div className="flex items-center justify-end gap-space-sm">
                <button
                  type="button"
                  onClick={() => {
                    setHelpOpen(false);
                    navigate('training-grounds');
                  }}
                  className="px-space-md py-space-xs rounded-lg bg-grass-deep text-on-primary font-label-sm text-label-sm uppercase"
                >
                  Open Training Grounds
                </button>
                <button
                  type="button"
                  onClick={() => setHelpOpen(false)}
                  className="px-space-md py-space-xs rounded-lg bg-gradient-to-b from-gold-light to-gold-trim text-wood-dark font-label-sm text-label-sm uppercase shadow-[0_3px_0_#996018]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
