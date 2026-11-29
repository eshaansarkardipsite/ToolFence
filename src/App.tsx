import React from 'react';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { ToolFenceProvider, useToolFence } from './context/ToolFenceContext';
import { AlliedAgentsIntegrationsPage } from './pages/AlliedAgentsIntegrationsPage';
import { GuardPoliciesPage } from './pages/GuardPoliciesPage';
import { IncidentInvestigationPage } from './pages/IncidentInvestigationPage';
import { IncomingThreatsPage } from './pages/IncomingThreatsPage';
import { KingdomSettingsPage } from './pages/KingdomSettingsPage';
import { RoyalApprovalHallPage } from './pages/RoyalApprovalHallPage';
import { RoyalArmoryPage } from './pages/RoyalArmoryPage';
import { RoyalWarLogPage } from './pages/RoyalWarLogPage';
import { TrainingGroundsPage } from './pages/TrainingGroundsPage';
import { VillageOverviewPage } from './pages/VillageOverviewPage';
import { LandingPage } from './pages/LandingPage';

function ScreenRouter() {
  const { screen, loading, error, refreshAll } = useToolFence();

  if (loading) {
    return (
      <div className="py-space-3xl flex flex-col items-center justify-center gap-space-md text-center">
        <div className="w-14 h-14 rounded-xl bg-wood-dark text-gold-light flex items-center justify-center shadow-[0_4px_0_#29170D] animate-pulse">
          <span className="material-symbols-outlined text-[28px]">shield</span>
        </div>
        <div>
          <h2 className="font-headline-md text-headline-md text-text-primary">
            Inspecting Iron Keep Citadel...
          </h2>
          <p className="font-body-sm text-body-sm text-text-secondary">
            Connecting to the ToolFence Runtime Security Gateway.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="mt-space-md rounded-xl bg-status-blocked-bg text-status-blocked px-space-md py-space-sm flex items-center justify-between gap-space-md shadow-sm">
          <div className="flex items-center gap-space-xs">
            <span className="material-symbols-outlined text-[20px] icon-filled">gpp_bad</span>
            <span className="font-body-sm text-body-sm font-bold">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="px-space-sm py-1 rounded-lg bg-status-blocked text-on-error font-label-sm text-label-sm uppercase cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {screen === 'village-overview' && <VillageOverviewPage />}
      {screen === 'incoming-threats' && <IncomingThreatsPage />}
      {screen === 'incident-investigation' && <IncidentInvestigationPage />}
      {screen === 'guard-policies' && <GuardPoliciesPage />}
      {screen === 'royal-approval-hall' && <RoyalApprovalHallPage />}
      {screen === 'royal-armory' && <RoyalArmoryPage />}
      {screen === 'allied-agents-integrations' && <AlliedAgentsIntegrationsPage />}
      {screen === 'royal-war-log' && <RoyalWarLogPage />}
      {screen === 'training-grounds' && <TrainingGroundsPage />}
      {screen === 'settings' && <KingdomSettingsPage />}
    </>
  );
}

function AuthenticatedShell() {
  const { authState } = useToolFence();

  if (authState === 'loading') {
    return (
      <div className="min-h-screen bg-canvas-parchment flex flex-col items-center justify-center gap-space-md text-center p-space-lg">
        <div className="w-14 h-14 rounded-xl bg-wood-dark text-gold-light flex items-center justify-center shadow-[0_4px_0_#29170D] animate-pulse">
          <span className="material-symbols-outlined text-[28px]">shield</span>
        </div>
        <div>
          <h2 className="font-headline-md text-headline-md text-text-primary">
            Verifying Citadel Session...
          </h2>
          <p className="font-body-sm text-body-sm text-text-secondary">
            Checking Iron Keep runtime authentication state.
          </p>
        </div>
      </div>
    );
  }

  if (authState === 'needs_bootstrap' || authState === 'unauthenticated') {
    return <AuthGate />;
  }

  return (
    <Layout>
      <ScreenRouter />
    </Layout>
  );
}

export default function App() {
  const { authState, loading } = useToolFence();

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas-parchment flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 rounded-xl bg-wood-dark text-gold-light flex items-center justify-center shadow-[0_4px_0_#29170D] animate-pulse">
            <span className="material-symbols-outlined text-[28px]">shield</span>
          </div>
          <h1 className="mt-space-md font-headline-lg text-text-primary">ToolFence</h1>
          <p className="text-body-sm text-text-secondary">Loading...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated users see the public landing page
  if (authState !== 'authenticated') {
    return <LandingPage />;
  }

  // Authenticated users see the application
  return <AuthenticatedShell />;
}
