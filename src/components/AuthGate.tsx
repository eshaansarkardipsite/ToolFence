import React, { useState } from 'react';
import { useToolFence } from '../context/ToolFenceContext';

export function AuthGate() {
  const { authState, bootstrapCommander, login } = useToolFence();
  const isBootstrap = authState === 'needs_bootstrap';

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (isBootstrap) {
      if (password.length < 12) {
        setFormError('Commander passphrase must be at least 12 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passphrases do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isBootstrap) {
        await bootstrapCommander({
          username: username.trim(),
          displayName: displayName.trim(),
          email: email.trim(),
          password,
        });
      } else {
        await login({
          username: username.trim(),
          password,
        });
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-parchment flex flex-col items-center justify-center p-space-md sm:p-space-xl">
      <div className="w-full max-w-md bg-surface-cream rounded-2xl shadow-[0_12px_32px_rgba(41,23,13,0.22),0_4px_0_#D9C49A] border border-border-parchment overflow-hidden">
        {/* Wood Crest Header */}
        <div className="bg-wood-dark px-space-xl py-space-lg text-surface-cream flex flex-col items-center text-center border-b-4 border-gold-trim">
          <div className="w-14 h-14 rounded-xl bg-gold-trim flex items-center justify-center shadow-[0_3px_0_#29170D] p-2 mb-space-sm">
            <img
              src="/assets/toolfence-crest_fae4fcf9.svg"
              alt="ToolFence Crest"
              className="w-full h-full object-contain"
            />
          </div>
          <img
            src="/assets/toolfence-wordmark-light_db7bbe34.svg"
            alt="ToolFence"
            className="h-7 mb-space-xs"
          />
          <p className="font-label-sm text-label-sm text-gold-light tracking-wider uppercase">
            Guard Your AI Village • Every Action Needs Permission
          </p>
        </div>

        <div className="p-space-xl">
          <div className="mb-space-lg">
            <div className="inline-flex items-center gap-1.5 px-space-sm py-0.5 rounded-full bg-surface-parchment text-wood-dark font-label-sm text-label-sm uppercase mb-space-xs">
              <span aria-hidden="true" className="material-symbols-outlined text-[15px] icon-filled text-grass-deep">
                {isBootstrap ? 'crown' : 'shield_lock'}
              </span>
              <span>{isBootstrap ? 'First-Run Citadel Claim' : 'Commander & Operator Sign-In'}</span>
            </div>
            <h1 className="font-headline-lg text-headline-lg text-text-primary">
              {isBootstrap ? 'Claim Iron Keep Command' : 'Enter Iron Keep'}
            </h1>
            <p className="font-body-sm text-body-sm text-text-secondary mt-space-xxs">
              {isBootstrap
                ? 'No operator accounts exist yet. Create the initial Commander credential to unlock the security gateway console.'
                : 'Authenticate with your operator credentials. Session cookies are HttpOnly and bound to your workspace role.'}
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-space-md rounded-xl bg-status-blocked-bg text-status-blocked px-space-md py-space-sm flex items-start gap-space-xs border border-status-blocked/30"
            >
              <span className="material-symbols-outlined text-[18px] icon-filled shrink-0 mt-0.5">
                gpp_bad
              </span>
              <span className="font-body-sm text-body-sm font-bold">{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-space-md">
            <div>
              <label
                htmlFor="auth-username"
                className="block font-label-caps text-label-caps text-text-secondary uppercase mb-1"
              >
                {isBootstrap ? 'Commander Username' : 'Username or Email'}
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isBootstrap ? 'commander' : 'commander or commander@ironkeep.local'}
                className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner border border-border-parchment focus:outline-none focus:ring-2 focus:ring-gold-trim"
              />
            </div>

            {isBootstrap && (
              <>
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block font-label-caps text-label-caps text-text-secondary uppercase mb-1"
                  >
                    Display Name
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Commander Aldric Vance"
                    className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner border border-border-parchment focus:outline-none focus:ring-2 focus:ring-gold-trim"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block font-label-caps text-label-caps text-text-secondary uppercase mb-1"
                  >
                    Commander Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="commander@ironkeep.local"
                    className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner border border-border-parchment focus:outline-none focus:ring-2 focus:ring-gold-trim"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block font-label-caps text-label-caps text-text-secondary uppercase mb-1"
              >
                Passphrase {isBootstrap && '(Min 12 characters)'}
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={isBootstrap ? 'new-password' : 'current-password'}
                required
                minLength={isBootstrap ? 12 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner border border-border-parchment focus:outline-none focus:ring-2 focus:ring-gold-trim"
              />
            </div>

            {isBootstrap && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block font-label-caps text-label-caps text-text-secondary uppercase mb-1"
                >
                  Confirm Passphrase
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-space-md py-space-sm rounded-lg bg-surface-parchment text-text-primary font-body-md text-body-md shadow-inner border border-border-parchment focus:outline-none focus:ring-2 focus:ring-gold-trim"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-space-sm px-space-lg rounded-xl bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps uppercase shadow-[0_4px_0_#1b3d00] hover:brightness-105 active:translate-y-0.5 transition-all flex items-center justify-center gap-space-xs cursor-pointer disabled:opacity-60"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                {isBootstrap ? 'verified_user' : 'login'}
              </span>
              <span>
                {submitting
                  ? 'Verifying Credentials...'
                  : isBootstrap
                  ? 'Initialize Commander & Enter'
                  : 'Sign In to Iron Keep'}
              </span>
            </button>
          </form>
        </div>

        <div className="bg-surface-parchment/80 px-space-xl py-space-sm border-t border-border-parchment flex items-center justify-between text-text-muted font-code-sm text-code-sm">
          <span>Iron Keep — Demo Village</span>
          <span>Scrypt + HttpOnly Session</span>
        </div>
      </div>
    </div>
  );
}
