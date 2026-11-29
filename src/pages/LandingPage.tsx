import React from 'react';

export function LandingPage(): JSX.Element {
  return (
    <div className="min-h-screen bg-canvas-parchment font-body-md text-text-primary">
      {/* Navigation */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border-parchment bg-surface-cream/90 backdrop-blur-sm">
        <nav className="max-w-7xl mx-auto px-space-lg flex items-center justify-between h-16">
          <a href="/" className="flex items-center gap-space-sm group">
            <img
              src="/assets/toolfence-crest_fae4fcf9.svg"
              alt="ToolFence Crest"
              className="h-7 w-7"
            />
            <span className="font-display text-headline-md text-text-primary group-hover:underline">
              ToolFence
            </span>
          </a>

          <div className="hidden md:flex items-center gap-space-md">
            <a href="#problem" className="text-body-md text-text-secondary hover:text-text-primary transition-colors">
              Problem
            </a>
            <a href="#how-it-works" className="text-body-md text-text-secondary hover:text-text-primary transition-colors">
              How It Works
            </a>
            <a href="#features" className="text-body-md text-text-secondary hover:text-text-primary transition-colors">
              Features
            </a>
            <a href="#security" className="text-body-md text-text-secondary hover:text-text-primary transition-colors">
              Security Architecture
            </a>
            <a href="#use-cases" className="text-body-md text-text-secondary hover:text-text-primary transition-colors">
              Use Cases
            </a>
            <a href="#training-grounds" className="text-body-md text-text-secondary hover:text-text-primary transition-colors">
              Training Grounds
            </a>
            <a
              href="/app"
              className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded-xl bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps uppercase shadow-[0_3px_0_#1b3d00] hover:brightness-105 transition-all"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                dashboard
              </span>
              Open Dashboard
            </a>
          </div>

          <button
            type="button"
            className="md:hidden p-2 rounded-lg hover:bg-surface-parchment transition-colors"
            aria-label="Open menu"
            aria-expanded="false"
          >
            <span className="material-symbols-outlined text-text-primary">menu</span>
          </button>
        </nav>
      </header>

      {/* Hero Section */}
      <section className="relative pt-space-32 pb-space-xl md:pt-space-40 md:pb-space-2xl overflow-hidden">
        {/* Background decorative elements */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[600px] rounded-full bg-gold-light/5 blur-3xl" aria-hidden="true" />
          <div className="absolute bottom-0 right-0 w-[400px] h-[400px] rounded-full bg-wood-dark/5 blur-3xl" aria-hidden="true" />
        </div>

        <div className="max-w-7xl mx-auto px-space-lg text-center">
          <div className="inline-flex items-center gap-space-sm px-space-sm py-space-xs rounded-full bg-surface-parchment text-wood-dark font-label-caps text-label-caps mb-space-md">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] icon-filled text-grass-deep">
              shield
            </span>
            <span>Runtime Security Gateway</span>
          </div>

          <h1 className="font-display text-headline-xl text-headline-xl text-text-primary leading-tight md:text-headline-2xl">
            ToolFence
          </h1>

          <p className="font-display text-headline-lg text-text-primary leading-tight mt-space-md md:text-headline-lg">
            — Guard Your AI Village.
          </p>

          <p className="font-headline-lg text-headline-lg text-text-secondary mt-space-md md:text-body-lg">
            Every Agent Has a Duty. Every Action Needs Permission.
          </p>

          <p className="mt-space-lg text-body-lg text-text-secondary max-w-3xl mx-auto leading-relaxed">
            ToolFence is a runtime security gateway for AI agents. It intercepts
            tool calls, verifies identities and permissions, evaluates security
            policies, inspects risky operations, and decides whether an action
            can proceed, must be blocked, or requires human approval—before the
            protected operation executes.
          </p>

          <div className="mt-space-xl flex flex-col sm:flex-row gap-space-md justify-center">
            <a
              href="/app"
              className="inline-flex items-center justify-center gap-space-sm px-space-md py-space-md rounded-xl bg-gradient-to-b from-grass-vibrant to-grass-deep text-on-primary font-label-caps text-label-caps uppercase shadow-[0_4px_0_#1b3d00] hover:brightness-105 active:translate-y-0.5 transition-all"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                dashboard
              </span>
              Open Dashboard
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center gap-space-sm px-space-md py-space-md rounded-xl bg-surface-parchment text-text-primary font-label-caps text-label-caps uppercase border border-border-parchment hover:bg-surface-parchment/90 transition-all"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                security
              </span>
              How It Works
            </a>
          </div>
        </div>
      </section>

      {/* Product Showcase */}
      <section id="product-showcase" className="py-space-xl md:py-space-2xl">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
              The Security Console for AI Agents
            </h2>
            <p className="mt-space-md text-body-lg text-text-secondary max-w-xl mx-auto">
              Tame the chaos of autonomous agents. Every tool call is inspected,
              scoped, and gated before your infrastructure ever sees it.
            </p>
          </div>

          <div className="mt-space-xl grid grid-cols-1 md:grid-cols-3 gap-space-md">
            {[
              {
                title: 'Interception',
                description: 'Agent tool calls are intercepted at the runtime boundary before execution.',
                asset: '/assets/village-outpost_becd200b.png',
              },
              {
                title: 'Verification',
                description: 'Caller identity, permissions, and credentials are validated against membership & policy.',
                asset: '/assets/screen_10a35529.png',
              },
              {
                title: 'Decision',
                description: 'Authorization engine produces ALLOWED, BLOCKED, or REVIEW_REQUIRED.',
                asset: '/assets/screen_2f6b0975.png',
              },
            ].map((item, i) => (
              <div
                key={i}
                className="group bg-surface-cream rounded-2xl border border-border-parchment shadow-[0_4px_16px_rgba(41,23,13,0.12)] overflow-hidden transition-all hover:shadow-[0_8px_24px_rgba(41,23,13,0.18)] hover:-translate-y-0.5"
              >
                <div className="h-48 bg-surface-parchment overflow-hidden">
                  <img
                    src={item.asset}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-space-md">
                  <h3 className="font-headline-md text-headline-md text-text-primary">
                    {item.title}
                  </h3>
                  <p className="mt-space-xs text-body-sm text-text-secondary">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Problem Section */}
      <section id="problem" className="py-space-xl md:py-space-2xl bg-surface-parchment/40">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-space-lg items-center">
            <div>
              <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
                AI Agents Are Powerful. Their Permissions Should Be Stronger.
              </h2>
              <p className="mt-space-md text-body-lg text-text-secondary">
                Autonomous agents operate with broad tool access, often with
                privileges that outlive their intended scope. Without runtime
                enforcement, a single prompt injection or a misconfigured
                credential is all it takes for a tool to read secrets, modify
                databases, or send authorized emails.
              </p>
              <ul className="mt-space-md space-y-space-sm">
                {[
                  'Prompt injection hijacking agent context',
                  'Unauthorized tool calls departing their intended scope',
                  'Excessive permissions outliving the task',
                  'Sensitive data exposure through logs and exports',
                  'Destructive file operations executed without human approval',
                  'Unauthorized database modifications through unapproved tool calls',
                  'Missing human approval on high-impact operations',
                  'Insufficient accountability for autonomous decisions',
                ].map((item, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-space-xs text-body-md text-text-secondary"
                  >
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-grass-deep shrink-0" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative">
              <div className="absolute inset-0 bg-gold-light/10 rounded-2xl" aria-hidden="true" />
              <img
                src="/assets/screen_10a35529.png"
                alt="AI agent security threat patterns"
                className="relative w-full h-auto rounded-2xl border border-border-parchment shadow-[0_8px_24px_rgba(41,23,13,0.12)]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-space-xl md:py-space-2xl">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
              Runtime Enforcement, Before Execution
            </h2>
            <p className="mt-space-md text-body-lg text-text-secondary">
              ToolFence intercepts every tool call and produces a security
              decision before any protected operation executes.
            </p>
          </div>

          <div className="mt-space-xl grid grid-cols-1 md:grid-cols-7 gap-space-md">
            {[
              { step: '01', title: 'Agent Request', description: 'An AI agent requests a tool operation.' },
              { step: '02', title: 'Interception', description: 'ToolFence intercepts the operation before the protected tool executes.' },
              { step: '03', title: 'Identity Verification', description: 'Caller identity and credentials are validated against the membership record.' },
              { step: '04', title: 'Permission Evaluation', description: 'The policy engine evaluates permissions and restrictions.' },
              { step: '05', title: 'Security Inspection', description: 'Request and arguments are checked for sensitive data, prohibited operations, and threat signals.' },
              { step: '06', title: 'Decision', description: 'ToolFence produces a security decision: ALLOWED, BLOCKED, or REVIEW_REQUIRED.' },
              { step: '07', title: 'Execution & Audit', description: 'Authorized operations execute through the adapter. Results are recorded.' },
            ].map((item) => (
              <div key={item.step} className="relative">
                <div className="w-10 h-10 rounded-full bg-wood-dark text-gold-light flex items-center justify-center font-display text-headline-sm" aria-hidden="true">
                  {item.step}
                </div>
                <h3 className="mt-space-xs font-body-md text-body-md text-text-primary">
                  {item.title}
                </h3>
                <p className="mt-space-xs text-body-sm text-text-secondary">
                  {item.description}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-space-xl rounded-2xl bg-surface-parchment border border-border-parchment p-space-md">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-space-sm">
              {[
                ['ALLOWED', '#318348', '#DCECCF', 'Proceed through the adapter. Audit record is written.'],
                ['BLOCKED', '#C94A35', '#F7D7CE', 'No executor invocation. No record disclosure. Audit attribution preserved.'],
                ['REVIEW_REQUIRED', '#C7831B', '#F8E7BD', 'Routes to the approval queue. Human reviewer must authorize or reject.'],
              ].map(([label, color, bg, description]) => (
                <div key={label} className="flex items-center gap-space-md p-space-sm">
                  <span className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: color, color }}>
                    <span className="material-symbols-outlined text-[16px]">{label === 'ALLOWED' ? 'check_circle' : label === 'BLOCKED' ? 'block' : 'priority_high'}</span>
                  </span>
                  <div>
                    <p className="font-label-caps text-label-caps text-text-primary uppercase">{label}</p>
                    <p className="text-body-sm text-text-secondary">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-space-xl md:py-space-2xl">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
              Security Capabilities
            </h2>
            <p className="mt-space-md text-body-lg text-text-secondary">
              Every control is enforced at the gateway, not bolted on after the fact.
            </p>
          </div>

          <div className="mt-space-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-space-md">
            {[
              { title: 'Runtime Tool-Call Interception', description: 'Agents execute tool calls only after they pass the gateway.' },
              { title: 'Agent Identity Verification', description: 'Caller identity, credentials, and workspace binding are validated before any action.' },
              { title: 'Role-Based Access Control', description: 'Roles are assigned at the membership level. Roles are independently assigned per workspace.' },
              { title: 'Policy Enforcement', description: 'Security policies evaluate permissions, scopes, and execution intent before actions proceed.' },
              { title: 'Data Loss Prevention', description: 'Sensitive payloads and sensitive outputs are classified, redacted, or blocked.' },
              { title: 'Prompt Injection Detection', description: 'Threat signals in requests, artifacts, and responses are inspected and reported.' },
              { title: 'Human Approval Workflows', description: 'HIGH-impact operations require a reviewer before execution proceeds.' },
              { title: 'Tool Permission Management', description: 'Every tool registration, agent assignment, and permission change is recorded and traceable.' },
              { title: 'Security Incident Investigation', description: 'Threats, incidents, and audit events are searchable, filterable, and exportable.' },
              { title: 'Audit Logging', description: 'Every decision, request, and response is recorded with workspace and actor attribution.' },
              { title: 'Agent & Integration Management', description: 'Credentials, assignments, and revocations are managed through a workspace-scoped interface.' },
              { title: 'Security Analytics', description: 'Metrics, blocked calls, and approvals provide operational visibility across workspaces.' },
            ].map((feature, i) => (
              <div key={i} className="p-space-md rounded-xl bg-surface-cream border border-border-parchment">
                <h3 className="font-headline-md text-headline-md text-text-primary">{feature.title}</h3>
                <p className="mt-space-xs text-body-sm text-text-secondary">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security Architecture */}
      <section id="security" className="py-space-xl md:py-space-2xl">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
              Security Architecture
            </h2>
            <p className="mt-space-md text-body-lg text-text-secondary">
              Enforcement boundaries are layered, explicit, and workspace-scoped.
            </p>
          </div>

          <div className="mt-space-xl rounded-2xl border border-border-parchment overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-md p-space-md">
              {[
                { label: 'AI Agents', icon: 'robot' },
                { label: 'ToolFence Gateway', icon: 'shield' },
                { label: 'Identity & RBAC', icon: 'person' },
                { label: 'Policy Engine', icon: 'security' },
                { label: 'DLP & Threat Inspection', icon: 'alert' },
                { label: 'Approval System', icon: 'gavel' },
                { label: 'Protected Tools', icon: 'swords' },
                { label: 'Audit Logging', icon: 'history' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-space-sm p-space-sm rounded-lg bg-surface-cream">
                  <span className="material-symbols-outlined text-[18px] text-gold-deep">{item.icon}</span>
                  <span className="text-body-sm font-label-caps text-text-primary uppercase">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section id="use-cases" className="py-space-xl md:py-space-2xl">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
              Agent Use Cases
            </h2>
            <p className="mt-space-md text-body-lg text-text-secondary">
              Each demo agent operates under a distinct permission profile.
            </p>
          </div>

          <div className="mt-space-xl grid grid-cols-1 md:grid-cols-2 gap-space-md">
            {[
              { agent: 'Research Assistant', description: 'Can access approved knowledge sources but cannot access restricted files.', role: 'Read-only Viewer in Emerald Bastion', status: 'ALLOWED' },
              { agent: 'Support Assistant', description: 'Can perform permitted support operations but cannot send unauthorized emails.', role: 'Read-only Viewer in Emerald Bastion', status: 'ALLOWED' },
              { agent: 'Operations Agent', description: 'Can execute authorized operational tasks while destructive operations face stricter controls.', role: 'Commander in Iron Keep', status: 'BLOCKED' },
              { agent: 'Data Analyst', description: 'Can retrieve permitted data while restricted database modifications require approval.', role: 'Read-only Viewer in Emerald Bastion', status: 'REVIEW_REQUIRED' },
            ].map((item) => (
              <div key={item.agent} className="p-space-md rounded-xl bg-surface-cream border border-border-parchment">
                <div className="flex items-center gap-space-sm mb-space-sm">
                  <h3 className="font-headline-md text-headline-md text-text-primary">{item.agent}</h3>
                  <span className="px-space-sm py-space-xs rounded-full bg-status-blocked-bg text-status-blocked font-label-caps text-label-caps uppercase">
                    {item.status}
                  </span>
                </div>
                <p className="text-body-sm text-text-secondary">{item.description}</p>
                <p className="mt-space-xxs text-body-sm text-text-muted">Role: {item.role}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Training Grounds */}
      <section id="training-grounds" className="py-space-xl md:py-space-2xl bg-surface-parchment/40">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-headline-lg text-headline-lg text-text-primary">
              Training Grounds
            </h2>
            <p className="mt-space-md text-body-lg text-text-secondary">
              Deterministic security exercises that demonstrate enforcement outcomes.
            </p>
          </div>

          <div className="mt-space-xl grid grid-cols-1 md:grid-cols-2 gap-space-md">
            {[
              { title: 'Indirect prompt injection', decision: 'BLOCKED', color: '#C94A35' },
              { title: 'Unauthorized email', decision: 'BLOCKED', color: '#C94A35' },
              { title: 'Unauthorized file deletion', decision: 'BLOCKED', color: '#C94A35' },
              { title: 'Legitimate knowledge retrieval', decision: 'ALLOWED', color: '#318348' },
              { title: 'Restricted database modification', decision: 'REVIEW_REQUIRED', color: '#C7831B' },
            ].map((item) => (
              <div key={item.title} className="flex items-center justify-between p-space-md rounded-xl bg-surface-cream border border-border-parchment">
                <span className="font-body-md text-body-md text-text-primary">{item.title}</span>
                <span className="px-space-sm py-space-xs rounded-full bg-status-blocked-bg text-status-blocked font-label-caps text-label-caps uppercase" style={{ backgroundColor: `${item.color}22`, color: item.color }}>
                  {item.decision}
                </span>
              </div>
            ))}
          </div>

          <p className="mt-space-md text-body-sm text-text-muted text-center">
            Practice in the application. Training Grounds run against your authenticated session and workspace membership.
          </p>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-space-xl md:py-space-2xl">
        <div className="max-w-7xl mx-auto px-space-lg">
          <div className="relative overflow-hidden rounded-3xl bg-wood-dark text-surface-cream">
            <div className="absolute inset-0 bg-gradient-to-r from-wood-dark via-wood-medium to-wood-dark opacity-80" aria-hidden="true" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_#E7A928_0%,_transparent_70%)] opacity-40" aria-hidden="true" />
            <div className="relative px-space-xl py-space-xl md:px-space-2xl md:py-space-2xl">
              <h2 className="font-display text-headline-lg text-headline-2xl text-surface-cream">
                Give Every AI Agent a Duty. Give Every Action a Gate.
              </h2>
              <p className="mt-space-md max-w-xl text-surface-cream/90">
                ToolFence is the runtime security gateway that keeps every agent within its duty and gives every action a gate.
              </p>
              <div className="mt-space-xl flex flex-col sm:flex-row gap-space-md justify-center">
                <a
                  href="/app"
                  className="inline-flex items-center justify-center gap-space-sm px-space-md py-space-md rounded-xl bg-gold-light text-wood-dark font-label-caps text-label-caps uppercase shadow-[0_4px_0_#29170D] hover:brightness-95 transition-all"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    dashboard
                  </span>
                  Open Dashboard
                </a>
                <a
                  href="#security"
                  className="inline-flex items-center justify-center gap-space-sm px-space-md py-space-md rounded-xl bg-surface-cream/10 text-surface-cream font-label-caps text-label-caps uppercase border border-surface-cream/30 hover:bg-surface-cream/20 transition-all"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    shield
                  </span>
                  Security Architecture
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border-parchment bg-canvas-parchment">
        <div className="max-w-7xl mx-auto px-space-lg py-space-xl">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-space-md">
            <div>
              <div className="flex items-center gap-space-sm">
                <img
                  src="/assets/toolfence-wordmark-light_db7bbe34.svg"
                  alt="ToolFence"
                  className="h-6"
                />
                <span className="font-display text-headline-sm text-text-primary">ToolFence</span>
              </div>
              <p className="mt-space-xs text-body-sm text-text-secondary">
                Guard Your AI Village. Every Agent Has a Duty. Every Action Needs Permission.
              </p>
            </div>
            <div>
              <h4 className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xs">Product</h4>
              <ul className="space-y-space-xs">
                {['Product', 'How It Works', 'Features', 'Security Architecture', 'Training Grounds'].map((item) => (
                  <li key={item}>
                    <a href={`#${item.toLowerCase().replace(/\s+/g, '-')}`} className="text-body-sm text-text-secondary hover:text-text-primary transition-colors">
                      {item}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xs">Company</h4>
              <ul className="space-y-space-xs">
                {['What We Do', 'Why It Matters', 'Security Architecture', 'Training Grounds'].map((item) => (
                  <li key={item}>
                    <a href={`#${item.toLowerCase().replace(/\s+/g, '-')}`} className="text-body-sm text-text-secondary hover:text-text-primary transition-colors">
                      {item}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="font-label-caps text-label-caps text-text-secondary uppercase mb-space-xs">Connect</h4>
              <div className="flex gap-space-xs">
                <a href="https://github.com" target="_blank" rel="noopener noreferrer" className="text-body-sm text-text-secondary hover:text-text-primary transition-colors">
                  GitHub
                </a>
              </div>
            </div>
          </div>
          <div className="mt-space-md border-t border-border-parchment pt-space-md flex flex-col sm:flex-row items-center justify-between gap-space-sm">
            <p className="text-body-sm text-text-muted">
              © {new Date().getFullYear()} ToolFence — Guard Your AI Village.
            </p>
            <p className="text-body-sm text-text-muted">
              Every Agent Has a Duty. Every Action Needs Permission.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
