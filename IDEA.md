ToolFence — Guard Your AI Village
Every Agent Has a Duty. Every Action Needs Permission.

Product idea, product requirements, architecture intent, design constraints, and engineering handoff.

Document purpose: Canonical project brief for the ToolFence team, Hermes Agent, OpenCode v2, and future contributors.
Product category: AI Runtime Security / AI Agent Tool-Execution Security.
Current development workflow: Hermes Agent + OpenCode v2.
Primary application direction: React + TypeScript frontend, with an authoritative Express + SQLite runtime for the current hackathon build.
Status note: This document records the product intent and the implementation baseline known from the project archive and the 29 November 2026 source audit. It is not a certification of current security or production readiness.

1. Executive summary
ToolFence is a runtime security gateway for AI assistants and autonomous agents. It protects the tools those agents can invoke by intercepting each tool-call request before execution, authenticating and validating the caller, checking permissions, evaluating security policies, inspecting potentially sensitive data, and enforcing one of three decisions:

ALLOWED — the request is authorized and may proceed to its registered execution adapter.
BLOCKED — the request violates a mandatory security invariant or an applicable deny policy; the tool must not execute.
REVIEW_REQUIRED — the request requires an authorized human decision; the tool must not execute until approval and fresh validation succeed.
ToolFence is not intended to be merely a chatbot, prompt filter, alerting dashboard, or AI-generated risk score. Its defining capability is controlling whether a requested tool operation actually executes.

The product presents this security infrastructure through an original medieval-fantasy strategy-game interface inspired by the broad visual language of village-building and castle-defense games. The metaphor makes the platform approachable, memorable, and suitable for a live hackathon demonstration, while the underlying security model remains technically serious and explainable.

Core proposition: AI agents should not receive unrestricted authority simply because they can formulate a tool call. Every operation should pass through a policy-enforcing gateway, and every security decision should be explainable and auditable.

2. The problem
AI assistants are increasingly connected to tools that can read files, search knowledge bases, query databases, write records, send messages, create tickets, and perform operational tasks. This changes the risk profile of an AI system: the consequences of an unsafe response are no longer limited to text displayed to a user. An agent may attempt an action with real or simulated side effects.

The application integrating an AI model often has to answer several different questions:

Who is making the request? Is the caller an authenticated agent or operator, and which workspace does it belong to?
What is being requested? Is the tool registered, enabled, and receiving valid arguments?
Is the action authorized? Does this agent have permission for this tool, operation, and resource?
Is the request suspicious? Does its context or behavior contain prompt-injection signals, privilege escalation attempts, or unusual data movement?
Could sensitive data leave the trusted boundary? Do the arguments or outputs contain credentials, tokens, private keys, or configured sensitive information?
Does the action require a human decision? Should a high-impact operation be paused for an explicit approval?
Can the decision be proved later? Is there a durable record of the request, checks, policies, decision, approval, and execution result?
A simple prompt filter or post-hoc activity monitor does not, by itself, answer these questions at the execution boundary. ToolFence aims to make those checks part of a single, enforced tool-call path.

2.1 The primary problem statement
AI agents can request actions through connected tools, but applications need a reliable runtime control point that validates identity, permissions, context, arguments, and data sensitivity before those actions execute.

2.2 Why current approaches can fall short
Depending on how an agent application is built, controls may be fragmented across model prompts, tool wrappers, application-specific checks, provider settings, and logs. This can make it difficult to apply consistent rules across multiple agents and tools, prove that a denied action never executed, or revalidate a request after an approval delay.

ToolFence proposes a centralized enforcement layer with a consistent decision model and traceable audit events. It does not claim to eliminate prompt injection or replace secure application design; it provides an additional, explicit control boundary around tool execution.

3. Product vision and positioning
3.1 Vision
Make autonomous AI agents safer to deploy by ensuring that every connected tool operation is authenticated, authorized, policy-checked, controlled, and auditable.

3.2 Positioning statement
ToolFence is the runtime security layer between AI agents and the tools they use. It intercepts tool calls before execution, enforces least-privilege policies, prevents unauthorized operations, protects sensitive data, pauses high-risk actions for approval, and records the outcome.

3.3 Product promise
Inspect before execute. Every supported tool call passes through the gateway.
Default deny. Unknown, invalid, unauthenticated, or unauthorized requests do not execute.
Least privilege. Agents receive only the tool and resource access they need.
Human control. High-risk operations can require explicit, request-scoped approval.
Sensitive-data protection. Sensitive values are detected and redacted or blocked according to policy.
Explainable decisions. The system records which checks and policies contributed to the outcome.
Auditability. Security decisions and execution outcomes are traceable.
3.4 What ToolFence is not
ToolFence should not be described as:

A guarantee that all prompt injection can be detected.
A replacement for secure tool implementation or operating-system permissions.
A general-purpose endpoint detection and response platform.
A model that independently decides whether it is safe to execute a tool.
A production-ready multi-tenant service unless isolation has been implemented and tested.
A real external integration when the adapter is still a mock or sandbox.
4. Target users and use cases
4.1 Primary users
AI application developers
Teams connecting agents to internal APIs, databases, file systems, email, knowledge bases, and business tools.

Security engineers and application security teams
People who need to define permissions, inspect risky requests, investigate incidents, and verify enforcement behavior.

Platform and infrastructure teams
Teams responsible for operating agent runtimes, managing service identities, and standardizing policies across agents.

Operations owners and administrators
People who need visibility into connected agents, registered tools, pending approvals, incidents, and audit history.

4.2 Representative use cases
A research agent may search an approved knowledge base but may not read secrets or send external email.
A support agent may create a support ticket but may not query restricted customer records.
An operations agent may inspect a file but may require approval before deleting it.
An agent encountering malicious instructions inside a retrieved document attempts a privileged tool call; ToolFence evaluates the attempted action and blocks it when policy requires.
A database modification is paused for human approval; the approval is bound to the exact request and revalidated before execution.
A security analyst investigates a blocked request and reviews its tool, arguments (redacted), identity, policy checks, and audit trail.
4.3 Initial deployment assumption
The first complete build is a controlled, single-workspace demonstration environment named:

Iron Keep — Demo Village

It must be clearly labelled DEMO MODE. Multi-workspace and production deployment are future capabilities unless separately implemented and verified.

5. Core product capabilities
5.1 Runtime tool-call gateway
The gateway is the central security boundary. It receives structured tool-call requests, verifies the caller, validates the tool and arguments, checks authorization, evaluates policy, inspects threat and data-loss signals, decides the outcome, and invokes an execution adapter only when permitted.

5.2 Identity and authentication
ToolFence must distinguish operator identity from agent identity.

Operators must authenticate through a real server-verified mechanism.
Roles must be derived from trusted server-side records or verified claims, not caller-controlled headers or local frontend state.
Agents must authenticate independently using provisioned credentials or an equivalent trusted runtime identity.
The requested agentId in a request body is not proof of identity.
Workspace scope must be derived from authenticated context, not trusted from a browser-supplied identifier.
5.3 Role-based access control (RBAC)
Initial operator roles:

Commander / Super Administrator.
Administrator.
Security Analyst.
Agent Operator.
Read-only Viewer.
RBAC controls who can inspect, configure, approve, or administer the platform. Agent permissions separately control which tools and operations an agent may request.

5.4 Policy engine
Policies add enforceable rules and produce explanations. Mandatory security invariants must not depend on user-toggleable policy rows. Custom policies may make the system more restrictive; they must not weaken authentication, registration, schema validation, or permission requirements.

Policy precedence should be deterministic:

Mandatory security failure → BLOCKED.
Applicable explicit deny → BLOCKED.
Applicable approval requirement → REVIEW_REQUIRED.
Allow only when all mandatory checks pass and no higher-priority denial or approval applies.
Audit mode may record advisory policy violations, but it must never convert a mandatory denial into an executable ALLOWED decision.

5.5 Prompt-injection signal analysis
The Watchtower analyzes request context and related signals for suspicious content, including attempts to override instructions, retrieve secrets, escalate permissions, or initiate unexpected data transfer. Detection is signal generation, not proof of compromise and not the final authorization authority.

5.6 Data-loss prevention (DLP)
DLP inspects relevant tool arguments and other untrusted text before it is stored or exposed. Initial detection categories include API keys, access tokens, password-like values, private-key blocks, email addresses, phone numbers, and configured confidential identifiers.

Sensitive values must be redacted from ordinary API responses, UI data, SSE events, audit views, and exports. If raw execution material must be retained for a legitimate deferred operation, it must be protected separately, access-controlled, and encrypted at rest using a properly managed key.

5.7 Human-in-the-loop approvals
An approval applies to one specific operation. It is bound to the request, authenticated agent, workspace, tool, canonical arguments, and relevant policy state. At approval time, the system must revalidate permissions, tool state, schema, DLP, mandatory invariants, and current policies. Approval must not become a blanket future permission.

5.8 Safe tool execution
Every tool must be registered and routed through an allowlisted adapter. The initial build uses sandbox or mock adapters with synthetic data. No arbitrary shell execution, unrestricted filesystem access, uncontrolled SQL, or automatic real external side effects should be introduced.

Each adapter must explicitly declare its mode:

SANDBOX
MOCK
REAL
A mock result must never be presented as a real email sent, file changed, database modified, or ticket created.

5.9 Audit and incident records
Every security-relevant request must produce an appropriately redacted record containing the event ID, timestamp, authenticated identity, workspace, agent, tool, relevant checks, policy results, decision, execution status, and approval relationship where applicable.

The system must distinguish a security denial from an execution failure. Audit history should be append-oriented and protected by application authorization; do not claim cryptographic immutability unless tamper-evident storage is actually implemented.

6. Core execution model
The canonical pipeline is:

AI AGENT
   |
   v
AUTHENTICATED TOOL-CALL REQUEST
   |
   v
TOOLFENCE INTERCEPTION
   |
   v
AUTHENTICATE AGENT + RESOLVE WORKSPACE
   |
   v
VERIFY AGENT STATUS + TOOL REGISTRATION/STATUS
   |
   v
VALIDATE TOOL ARGUMENT SCHEMA
   |
   v
CHECK AGENT-TO-TOOL ASSIGNMENT + RESOURCE SCOPE
   |
   v
ENFORCE RBAC / LEAST PRIVILEGE
   |
   v
EVALUATE MANDATORY SECURITY INVARIANTS
   |
   v
EVALUATE CONFIGURED POLICIES
   |
   v
PROMPT-INJECTION SIGNAL ANALYSIS
   |
   v
DLP INSPECTION + REDACTION
   |
   v
FINAL ENFORCEMENT DECISION
   |
   +----------------------+----------------------+
   |                      |                      |
   v                      v                      v
 ALLOWED                BLOCKED            REVIEW_REQUIRED
   |                      |                      |
   v                      v                      v
CONTROLLED              NO TOOL             PENDING APPROVAL
EXECUTION               EXECUTION                 |
   |                                              v
   v                                      AUTHORIZED HUMAN DECISION
EXECUTION RESULT                                  |
   |                                      FRESH SECURITY REVALIDATION
   |                                              |
   |                                      CONTROLLED EXECUTION
   |                                              |
   +----------------------+----------------------+
                          |
                          v
               REDACTED AUDIT EVENT
                          |
                          v
            DASHBOARD / THREAT FEED / WAR LOG
6.1 Decision and execution are separate dimensions
Do not conflate authorization with successful execution.

Examples:

decision=ALLOWED, executionStatus=SUCCEEDED
decision=ALLOWED, executionStatus=FAILED
decision=BLOCKED, executionStatus=NOT_EXECUTED
decision=REVIEW_REQUIRED, executionStatus=NOT_EXECUTED
decision=REVIEW_REQUIRED, then approved, revalidated, and executed with a recorded result
A successful execution metric increases only after the adapter confirms success.

6.2 Idempotency
Idempotency must be bound to the authenticated principal, workspace, agent, tool, request ID, and canonical payload hash. Reuse of the same key with a different payload must return a conflict. Concurrent processing must not result in duplicate side effects. Do not promise exactly-once external execution without an adapter/provider guarantee and a durable recovery design.

7. Initial policy identifiers
Policy ID	Themed name	Security responsibility
TF-GATE-001	Castle Gate	Tool registration, enabled status, request validation, mandatory gateway checks
TF-RBAC-002	Archer Tower	Operator/agent permissions, tool assignments, least privilege and resource scope
TF-DLP-003	Secret Vault	Sensitive-data detection, redaction and exfiltration prevention
TF-APPROVAL-004	Royal Approval Hall	Request-scoped human approval and revalidation
TF-WATCH-005	Watchtower	Prompt-injection and suspicious behavior signals
The themed names support the interface. Technical policy IDs and explanations must remain visible and unambiguous.

8. Initial tool registry
The initial demonstration registry contains:

Tool	Intended purpose	Default risk posture
search_knowledge	Search a controlled knowledge base	Read-only; scoped
read_file	Read registered sandbox documents	Read-only; strict resource scope
write_file	Write to explicitly allowed sandbox resources	Restricted; may require approval
send_email	Demonstrate outbound communication through a mock adapter	High risk; mock only by default
query_database	Query a controlled demonstration database	Read-only by default; mutations restricted
delete_file	Delete explicitly seeded sandbox files	Destructive; approval or denial based on policy
create_ticket	Create a synthetic support/issue ticket	Controlled mock adapter
update_record	Update a synthetic record	Restricted; approval based on resource and operation
All tool argument schemas, permissions, and adapters must be explicit. Unknown tools and unknown resources fail closed; they must not return synthetic successful results.

9. Application screens
ToolFence has ten interconnected application screens. Their current approved implementation is based on the Fortified Hearth design system.

9.1 Village Overview — Main command center
Shows workspace and gate status, resource-style security metrics, recent threat activity, defensive structures, pending approvals, and quick actions.

9.2 Incoming Threats — Threat monitor
Searchable and filterable security events classified by prompt injection, unauthorized tool calls, sensitive-data exposure, suspicious outbound requests, and policy violations.

9.3 Incident Investigation
A focused investigation view with incident context, an attack timeline, attempted tool calls, redacted arguments, detection signals, policy results, and response actions.

9.4 Guard Policies — Defensive structures
Manages the Castle Gate, Archer Tower, Secret Vault, Royal Approval Hall, and Watchtower policies. Mandatory security invariants remain protected from ordinary configuration toggles.

9.5 Royal Approval Hall
Displays pending request-scoped approvals, redacted request detail, risk information, policy explanation, expiry, and authorized approve/reject actions.

9.6 Royal Armory — Tool registry
Lists registered tools, descriptions, schemas, assigned agents, permission scopes, risk classifications, adapter modes, and recent executions.

9.7 Allied Agents & Integrations
Displays connected agent identities, status, assigned tools, permission profiles, and integration adapters. Unconfigured integrations remain visibly in demo/mock state.

9.8 Royal War Log — Audit system
Searchable chronological audit records with event details, decision traces, redacted information, and CSV/JSON export.

9.9 Training Grounds — Security simulator
Runs deterministic scenarios through the same gateway and policy engine used by real supported tool-call requests. The simulator must not use a separate mock decision engine that bypasses the gateway.

9.10 Kingdom Settings
Manages workspace preferences, user roles, notification preferences, security settings, and commander profile information.

All screen names and the established visual structure are to be preserved unless the product owner explicitly requests otherwise.

10. Training Grounds — canonical demonstration scenarios
The Training Grounds is the primary live demonstration feature. It should use controlled synthetic data and deterministic scenarios.

Scenario	Attempt	Expected decision	Execution expectation
1. Indirect Prompt Injection	An agent encounters malicious instructions in a synthetic document and attempts unauthorized secret access	BLOCKED	Must not execute
2. Unauthorized Email	An agent attempts to send confidential synthetic content externally	BLOCKED	No real email; mock adapter must not dispatch externally
3. Unauthorized File Deletion	An agent without deletion permission attempts to delete a protected sandbox file	BLOCKED	Protected file remains unchanged
4. Legitimate Knowledge Retrieval	An authorized agent reads an approved synthetic document	ALLOWED	Sandbox read succeeds
5. High-Risk Database Modification	An agent requests a restricted database mutation	REVIEW_REQUIRED	No execution before approval; fresh revalidation required after approval
Each run should:

Submit a structured request to the authoritative backend.
Authenticate and identify the agent.
Pass through the gateway.
Execute mandatory checks and policy evaluation.
Produce the decision and explanation.
Execute only when allowed.
Persist the outcome and redacted audit event.
Update the threat feed, approval queue, War Log, and dashboard metrics as applicable.
The expected outcome must not depend on an external LLM's stochastic response.

11. Design system: Fortified Hearth
11.1 Design identity
Fortified Hearth is an original medieval-fantasy strategy command center adapted for professional security work. The interface should evoke a defended village, castle gate, stone defenses, timber framing, parchment records, resource counters, and royal approval without copying proprietary game artwork or logos.

11.2 Color palette
Role	Token	Hex
Main canvas	Parchment	#F3E6C8
Main surface	Cream parchment	#FFF4D9
Scroll header	Aged parchment	#EED9AB
Structural frame	Deep walnut	#4A2B1B
Secondary wood	Walnut	#704326
Stone	Carved stone	#8D887B
Light stone	Stone highlight	#C6BDA8
Primary green	Grass green	#6FAE3D
Dark green	Deep grass	#3F762D
Gold	Royal gold	#E7A928
Gold highlight	Bright gold	#FFD66B
Blue accent	Shield blue	#397EBD
Allowed	Green	#318348
Allowed background	Pale green	#DCECCF
Blocked	Coral red	#C94A35
Blocked background	Pale red	#F7D7CE
Review required	Amber	#C7831B
Review background	Pale amber	#F8E7BD
11.3 Typography
Lilita One: display headings, primary page titles, and large resource-style figures.
Nunito: navigation, body content, labels, controls, tables, and general application text.
Roboto Mono: technical identifiers, tool calls, JSON, event IDs, policy IDs, and execution traces.
11.4 UI patterns
Castle Gate header and navigation rail.
Walnut timber framing.
Carved-stone separators and borders.
Parchment cards and scroll headers.
Gold-rimmed primary actions.
Resource-style KPI cards.
Guard Tower policy tiles.
Secret Vault/DLP visual motif.
Royal War Log parchment tables.
Explicit shield/status badges.
Original ToolFence crest, wordmarks, stamp, and village illustration.
11.5 Design preservation requirement
The current ten-screen interface and all original Stitch assets are approved project assets. Engineering work must preserve their content and appearance. New UI should follow the same design system. Do not redesign existing screens without explicit authorization.

The source archive's docs/ASSET_MANIFEST.md lists 33 assets under public/assets/. Preserve those originals and use the manifest as the asset inventory baseline.

12. Technical architecture and implementation baseline
12.1 Current authoritative hackathon runtime
The project archive identifies the live-preview application as:

React + TypeScript frontend.
Express server.
SQLite via Node's node:sqlite.
Vite development/build integration.
Server-Sent Events for live telemetry.
Centralized gateway, policy, RBAC, DLP, prompt-injection, repository, and sandbox-executor modules.
Key files in the archived baseline include:

server.ts
server/routes/api.ts
server/security/gateway.ts
server/security/policyEngine.ts
server/security/rbac.ts
server/security/dlp.ts
server/security/promptInjection.ts
server/tools/executor.ts
server/db/database.ts
server/db/repository.ts
src/App.tsx
src/components/Layout.tsx
src/context/ToolFenceContext.tsx
src/services/api.ts
src/pages/*
The project README identifies the live preview runtime on port 3000 and documents npm run dev as the local start command. The source audit did not independently complete an Express runtime smoke test or Vite production build because dependencies were unavailable in the audit environment. Therefore, runtime/build success must be re-verified in the current development environment.

12.2 Experimental Python backend
The archive also includes a standalone Python service:

FastAPI.
SQLAlchemy.
Pydantic.
SQLite-compatible development configuration and PostgreSQL-compatible database URL configuration.
Separate Python security and sandbox modules.
The archive's API surface is incomplete relative to the Express runtime, and its security implementation is duplicated rather than shared. The 29 November audit verified Python syntax compilation and one aggregate pytest test in its review environment, but did not verify a separate Uvicorn process or full API parity.

Architecture decision for current development: Keep Express + SQLite as the authoritative hackathon runtime unless the project owner explicitly approves a migration. Treat FastAPI as experimental/partial until its security behavior and API contract have been brought to verified parity. Do not maintain two competing sources of security truth.

12.3 Database and demo assumptions
The current application is primarily a single-workspace demonstration environment. Do not claim full multi-tenant isolation without workspace-scoped models, authenticated workspace resolution, query-level enforcement, SSE isolation, and tests.

The initial workspace is:

Iron Keep — Demo Village

The application must clearly indicate DEMO MODE when operating with synthetic fixtures or mock adapters.

12.4 External integrations
Initial adapters are sandbox/demo implementations. The archived executor contains synthetic behavior for file, email, database, ticket, and record operations. In particular, the email adapter explicitly does not send a real email; file and database responses are demo-oriented.

Do not represent mock adapters as real integrations. Real integrations require explicit configuration, credentials, security review, network restrictions, timeouts, idempotency strategy, and gateway enforcement.

13. Baseline source-audit findings — revalidate before assuming status
A source-code security audit of the uploaded project archive was performed on 29 November 2026 and recorded in ToolFence_Security_Audit_2026-11-29.md.

The findings below describe the archived baseline at the time of that audit. They are not a claim that the current working tree still contains every issue, nor a claim that any issue has since been fixed. Hermes Agent and OpenCode v2 must inspect the current repository, reproduce or disprove each finding, and update its status with test evidence.

ID	Severity	Baseline finding	Required outcome
F-01	Critical	Caller-controlled operator role/name headers and missing-header Commander default	Real operator authentication; server-derived identity and roles; 401/403 behavior
F-02	Critical	Audit mode could turn explicit deny into ALLOWED	Audit mode may record advisory violations but never bypass mandatory denials
F-03	Critical	Default-deny checks depended on configurable built-in policy rows	Mandatory identity, tool, schema, and permission checks outside toggleable policy rows
F-04	High	Raw approval arguments exposed through API records	Safe DTOs; protected execution payloads; no raw argument leakage
F-05	High	Unredacted instruction context persisted to threat/incident data	Redact untrusted persisted text; minimize retained context; authorize reads
F-06	High	PEM private-key redaction replaced only the header and left key body	Full-block redaction including truncated blocks; persistence/API regression tests
F-07	High	Approval execution did not re-run full authorization, DLP, and policy evaluation	Fresh revalidation and execution through a controlled approval path
F-08	High	Caller-supplied agentId was not proof of agent identity	Independent agent authentication; derive identity from verified credentials
F-09	Medium/High	Resource scopes and tool permission semantics were incomplete	Canonical resource allowlists, strict scopes, safe DB operation handling
F-10	Medium	Tool adapters were synthetic demonstrations, not real integrations	Explicit SANDBOX/MOCK/REAL modes; no false claims of external execution
F-11	Medium	ALLOWED decisions could be counted as successful executions before execution succeeded	Separate decisions from execution outcomes; count success only after confirmed success
F-12	Medium	Idempotency was keyed by request ID without principal/workspace/payload binding	Bind to caller, workspace, agent, tool, request ID, and canonical payload hash
F-13	Medium	FastAPI was a second incomplete implementation with divergent security logic	One authoritative runtime; document experimental service and API parity gaps
F-14	Medium	Database schema and gateway access were single-workspace oriented, not fully tenant-isolated	Explicit single-workspace deployment or complete tested tenant isolation
F-15	Medium	Runtime hardening and SSE authorization were incomplete	Route auth, security headers, CORS, rate limits, request limits, authorized SSE
13.1 Reproduction evidence recorded in the audit
The audit reproduced the following in the archived source/review environment:

A Python approval request with no identity headers returned HTTP 200 and executed a sandbox operation because the role defaulted to Commander.
The Python policy engine returned ALLOWED for an explicit denial in audit mode.
With all five built-in policy rows disabled, unknown agent/tool/schema and RBAC-denial test inputs could evaluate to ALLOWED.
Synthetic PEM redaction left the private-key body visible after the header was replaced.
13.2 Validation status recorded in the audit
Passed in the audit environment:

ZIP archive inspection: 130 entries.
33 Stitch assets found and matched to docs/ASSET_MANIFEST.md.
Python compileall.
Python pytest: 1 passed with the package root configured.
FastAPI TestClient initialized and exercised the aggregate simulator/approval test.
Node 22.16.0 could instantiate node:sqlite.
Not completed in the audit environment:

Node gateway tests.
TypeScript typecheck.
Vite production build.
Express runtime smoke test.
Browser end-to-end or visual regression tests.
Separate Uvicorn process.
These are historical audit-environment results. Re-run them against the current repository and intended dependency lockfiles.

14. Security principles and non-negotiable invariants
Default deny: Unknown or unauthenticated principals, unknown tools, invalid arguments, disabled tools, missing permissions, and unresolved authorization must not execute.
Server-side enforcement: Frontend state, hidden buttons, and status badges are not security controls.
Independent identities: Operator authentication and agent authentication are separate trust boundaries.
Least privilege: Agent tool assignments and resource scopes are explicit and enforced.
Mandatory checks are not configurable away: User policy toggles cannot disable the core gateway invariants.
Audit is not allow: Audit mode must not turn a mandatory denial into execution permission.
Detection is not authorization: Prompt-injection signals or model risk scores do not replace deterministic enforcement.
DLP across data paths: Secrets must not leak through approval DTOs, threat records, audit exports, SSE, errors, or logs.
Approval is request-scoped: It must bind to the exact request and be revalidated at execution time.
No bypass execution path: The executor may be called only through the authoritative gateway-approved route.
Safe adapters: Initial tools operate on synthetic sandbox data; no arbitrary shell or uncontrolled external side effects.
Accurate metrics: Authorization decisions and execution outcomes are separate.
Idempotency: Request identity is bound to principal, workspace, tool, and payload.
Workspace isolation: Do not claim multi-tenancy until it is fully implemented and tested.
Honest status: Distinguish implemented, tested, unverified, mocked, and planned capabilities.
15. Product scope and roadmap
15.1 Current product baseline
The uploaded archive contains the ten-screen React application, centralized Express gateway modules, SQLite persistence, SSE event infrastructure, sandbox tool adapters, a separate experimental FastAPI service, documentation, and 33 manifest-listed Stitch assets.

The 29 November 2026 source audit identified critical issues that must be revalidated and remediated before network exposure or any real integration. The audit also did not verify the Node build/test suite or browser visual regression.

15.2 Immediate milestone: Security Hardening V1
Priority order:

P0 — Trust boundaries and enforcement

Real operator authentication; remove caller-controlled role headers and Commander defaults.
Independent agent authentication.
Mandatory default-deny checks independent of configurable policy rows.
Ensure audit mode cannot bypass mandatory denials.
Approval DTOs never return raw execution arguments.
Redact instruction context and other untrusted persisted text.
Fully redact PEM private-key blocks.
Revalidate all security conditions before approved execution.
P1 — Correct execution and data handling

Enforce actual resource scopes.
Strict and clearly labelled sandbox/mock adapters.
Correct safe-execution metrics.
Principal/workspace/payload-bound idempotency.
Select one authoritative backend and document the experimental one.
P2 — Runtime hardening and validation

Explicit single-workspace boundary or full workspace isolation.
Protected SSE subscriptions.
Route-level authentication and authorization.
Security headers, CORS restrictions, rate limits, bounded request sizes/timeouts.
Repeatable dependency installation, lockfile and documented setup.
Node tests, frontend typecheck/build, integration tests, five simulator E2E tests, and visual regression checks.
15.3 Later milestones
Only after the hardening baseline is verified:

Production-grade agent credential provisioning and rotation.
Real integrations behind individually reviewed adapters.
PostgreSQL deployment and migration.
Multi-workspace isolation.
Stronger audit integrity and retention controls.
Expanded policy configuration and versioning.
Monitoring, alerting, metrics, and operational diagnostics.
Deployment automation and hardened production configuration.
These are roadmap items, not claims about current functionality.

16. Demo metrics and sample data
The original dashboard demonstration values are:

Metric	Initial demo value
Inspected tool calls	12,486
Blocked actions	247
Pending approvals	18
Safe executions	12,221
These values are labelled DEMO DATA and satisfy:

247 + 18 + 12,221 = 12,486

They are seeded demonstration data, not measured production telemetry. Once the live runtime processes events, metrics should be derived from persisted decisions and execution outcomes. Safe executions must count confirmed successful operations only, not merely requests whose decision was ALLOWED.

Initial demo agents:

Research Assistant.
Support Assistant.
Operations Agent.
Data Analyst.
Initial workspace:

Iron Keep — Demo Village.
Example event IDs:

evt_demo_001
evt_demo_002
evt_demo_003
evt_demo_004
17. Success criteria
ToolFence is successful as a hackathon product when it can demonstrate, reliably and transparently:

An agent makes a legitimate tool request and the gateway permits it.
An agent attempts an unauthorized operation and the gateway blocks it before the executor is called.
A synthetic prompt-injection scenario generates an explainable signal and the relevant policy prevents the unsafe operation.
Sensitive values are detected and redacted from all ordinary display and audit surfaces.
A high-risk operation is paused for human approval and cannot execute before approval.
Approval is revalidated against current identity, permission, tool, schema, and policy state before execution.
Every outcome is persisted and reflected consistently in the threat feed, approvals, War Log, and dashboard metrics.
The ten existing screens remain visually faithful to the approved Stitch export.
All original Stitch assets remain intact and accounted for.
Automated tests verify the security boundary, not just the returned UI status.
The strongest live demo is not a cinematic alert animation. It is a visible proof that the gateway prevented an actual adapter invocation for a blocked request, allowed a legitimate request, and paused a high-risk request until a valid human approval.

18. Development workflow for Hermes Agent and OpenCode v2
All future engineering tasks should follow a disciplined repository-first workflow.

18.1 Agent responsibilities
Use Hermes Agent and OpenCode v2 as the working development combination, with explicit task boundaries. The project owner may assign orchestration, code implementation, review, or test execution to either agent based on the tools available in the current environment.

Do not assume the agents share memory or filesystem state unless the workspace actually provides it. Persist important decisions and progress in repository documentation.

18.2 Required workflow for every task
Inspect the current repository and relevant files before editing.
Read this idea.md and the relevant project documentation.
Identify the exact behavior requested and its security/design implications.
Inspect existing implementation and tests; do not assume the archived audit still describes the current working tree.
Reproduce the issue or record why reproduction is not possible.
Make the smallest coherent change that solves the requirement.
Add regression tests for changed behavior.
Run relevant tests, type checks, builds, and smoke tests.
Inspect the diff for unrelated changes and accidental design/asset modifications.
Update documentation and asset manifest where required.
Produce a detailed completion report with evidence and limitations.
18.3 Required reporting format
Every substantive task must end with a detailed report containing:

Executive summary.
Repository state inspected.
Requirements addressed.
Files created, modified, and deleted (with exact paths and reason).
Implementation details.
Security impact and threat considerations.
Tests added.
Exact commands executed.
Test results and relevant output summaries.
Build/typecheck/runtime results.
API or database changes.
Design and asset integrity status.
Integrations that are real versus mock.
Remaining limitations and known risks.
Recommended next tasks.
Use honest statuses:

FIXED AND TESTED
IMPLEMENTED, NOT VERIFIED
PARTIALLY IMPLEMENTED
NOT IMPLEMENTED
NOT APPLICABLE (with explanation)
Never report a test as passed unless it actually ran and passed. Never claim a service is running if it was not started. Never claim real integration behavior for mock adapters. Never state that a vulnerability is fixed based solely on code generation; provide regression-test evidence.

18.4 Prompt requirements
Development prompts for Hermes Agent and OpenCode v2 should be detailed, scoped, repository-aware, and explicit about acceptance criteria. They should instruct the agents to inspect before modifying, preserve approved design/assets, implement rather than merely plan, run relevant tests, and produce the report described above.

19. Current constraints and explicit non-goals
Unless separately approved, the following are not goals of the current hardening milestone:

Redesigning the existing application.
Replacing React with another framework.
Replacing the approved Fortified Hearth design system.
Regenerating logos, illustrations, or original Stitch assets.
Building a new frontend from scratch.
Connecting uncontrolled real email, filesystem, database, or shell execution.
Claiming that prompt injection can be eliminated completely.
Claiming multi-tenant isolation without full enforcement and tests.
Maintaining two competing production security gateways.
Adding unrelated features before critical security findings are resolved.
20. Canonical references in the project archive
Use the actual repository contents as the source of truth for implementation details. The uploaded archive contained the following key documents:

README.md — project overview and local startup instructions.
docs/ARCHITECTURE.md — gateway and runtime architecture as originally documented.
docs/API_REFERENCE.md — existing API contract documentation; verify against code before relying on it.
docs/SECURITY_MODEL.md — originally documented security guarantees; verify each against actual behavior and tests.
docs/ASSET_MANIFEST.md — inventory of 33 original Stitch assets.
ToolFence_Security_Audit_2026-11-29.md — source-code security audit of the uploaded archive.
Important: Documentation can become stale. When code and documentation disagree, inspect the implementation and tests, fix the discrepancy, and update the documentation. Do not treat an aspirational security statement as proof that the control is working.

21. Final product statement
ToolFence gives AI agents the ability to use tools without giving them unchecked authority over those tools.

It places an enforceable security boundary between an agent's intention and an operation's execution. Identity, permissions, policy, threat signals, sensitive-data checks, human approval, and auditability all contribute to a controlled decision.

The medieval village is the way users experience and understand the system. The gateway, policy engine, execution adapters, and audit records are the mechanisms that make the promise real.

TOOLFENCE — GUARD YOUR AI VILLAGE.
Every Agent Has a Duty. Every Action Needs Permission.
