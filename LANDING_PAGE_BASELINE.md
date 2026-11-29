# LANDING_PAGE_BASELINE.md

## 1. Current Repository State

- **Project root:** `/c/Eshaan/VIT/Clash of Commits/toolfence-—-guard-your-ai-village`
- **Git repository:** NOT initialized (`.git` directory absent)
- **Git log:** N/A — no version control
- **Node modules:** Present (`node_modules/`)
- **Build artifacts:** `dist/` directory exists
- **Temporary files:** `tmp-test-mig.cjs` (should be cleaned up)

---

## 2. Project Architecture

### Frontend (Production Runtime)
- **Framework:** React 19 + TypeScript
- **Build tool:** Vite 8
- **CSS:** Tailwind CSS 4 (via `@tailwindcss/vite`)
- **State management:** Custom `ToolFenceContext` + React hooks
- **Component library:** Custom (no third-party UI library)
- **Design tokens:** Tailwind CSS custom properties (`@theme` in `src/index.css`)
- **Iconography:** Material Symbols (outlined + filled variants)
- **Assets:** SVG icons in `public/assets/`

### Backend (Production Runtime)
- **Framework:** Express 4
- **Database:** SQLite (`node:sqlite` / `DatabaseSync`)
- **ORM/DB Access:** Custom `ToolFenceDatabase` class in `server/db/database.ts`
- **API Router:** `server/routes/api.ts` via `createApiRouter`
- **Security:**
  - `server/security/auth.ts` — Operator authentication & session management
  - `server/security/gateway.ts` — Security gateway & enforcement
  - `server/security/rbac.ts` — Role-based access control
  - `server/security/policyEngine.ts` — Policy evaluation
  - `server/security/dlp.ts` — Data loss prevention
  - `server/security/harden.test.ts` — Security regression tests
  - `server/security/crypto.ts` — Encryption & hashing
  - `server/security/session.ts` — Session management
  - `server/security/hardening.test.ts` — Backup tests

### Application Routes (Existing)
| Route | Purpose |
|---|---|
| `/` | Alias to landing page (redirects to `/app` or landing) |
| `/app` | Authenticated application entry (protected by `AuthGate`) |
| `/login` | Login page (from `pages/login.tsx`) |
| `/dashboard` | Redirects to `/app` |
| `/api/*` | All API routes handled by `createApiRouter` |

---

## 3. Existing Application Screens (10)

1. **Village Overview** — Main village dashboard (`VillageOverviewPage`)
2. **Incoming Threats** — Threat event list (`IncomingThreatsPage`)
3. **Incident Investigation** — Threat/incident detail (`IncidentInvestigationPage`)
4. **Guard Policies** — Policy management (`GuardPoliciesPage`)
5. **Royal Approval Hall** — Approval queue (`RoyalApprovalHallPage`)
6. **Royal Armory** — Tool/agent management (`RoyalArmoryPage`)
7. **Allied Agents & Integrations** — Integrations (`AlliedAgentsIntegrationsPage`)
8. **Royal War Log** — Execution history (`RoyalWarLogPage`)
9. **Training Grounds** — Training scenarios (`TrainingGroundsPage`)
10. **Kingdom Settings** — Workspace/settings (`KingdomSettingsPage`)

---

## 4. Design System

### Palette (Tailwind CSS custom properties)
| Role | Color |
|---|---|
| Parchment | `#F3E6C8` |
| Cream | `#FFF4D9` |
| Aged parchment | `#EED9AB` |
| Walnut | `#4A2B1B`, `#704326` |
| Stone | `#8D887B`, `#C6BDA8` |
| Grass green | `#6FAE3D`, `#3F762D` |
| Gold | `#E7A928`, `#FFD66B`, `#FFE58B` |
| Shield blue | `#397EBD` |

### Status Colors
| Status | Color |
|---|---|
| Allowed | `#318348` / `#DCECCF` |
| Blocked | `#C94A35` / `#F7D7CE` |
| Review required | `#C7831B` / `#F8E7BD` |

### Typography
- Display: **Lilita One** (serif)
- Body: **Nunito** (sans-serif)
- Mono: **Roboto Mono**

### Assets
- **33 Stitch AI assets** in `public/assets/` (must be checked for Google references)
- **Icon usage:** Material Symbols (outlined + filled variants)

---

## 5. Existing Functionality

- **Runtime security gateway** intercepts agent tool calls before execution
- **Authentication:** Express session-based, `HttpOnly` cookies
- **RBAC:** Role-based access control at membership level
- **Policy engine:** Evaluates permissions and restrictions
- **DLP:** Data loss prevention on sensitive data
- **Approvals:** Human-in-the-loop approval workflow
- **Audit logging:** Persistent audit trail
- **Metrics:** Execution counters
- **Idempotency:** Request deduplication
- **SSE:** Server-sent events for real-time updates

---

## 6. Build Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start development server (Vite + Express) |
| `npm run start` | Start production (Vite in dev mode) |
| `npm run build` | Vite production build |
| `npm run lint` | TypeScript type check (`tsc --noEmit`) |
| `npm test` | Full test suite (`tsx --test server/**/*.test.ts`) |

---

## 7. Existing Failures

- **No recent successful test run verified** — previous V1.2 work was interrupted
- The `server/db/migrations/002_multi_workspace.sql` migration file exists
- The `server/db/migrations/003_workspace_schema_enhancements.sql` contains TypeScript `DO:` blocks (NOT valid SQLite SQL) — this is **incomplete and broken**
- The `server/db/database.ts` migration system was added but untested

---

## 8. Proposed Integration Strategy

### Route Architecture
| Route | Handler |
|---|---|
| `/` | Serve public landing page (`/src/pages/LandingPage.tsx` via Vite dev, or static `dist/index.html` in prod) |
| `/app` | Existing application entry (works as-is) |
| `/login` | Login page (works as-is) |
| `/dashboard` | Redirects to `/app` |
| `/api/*` | All API routes (works as-is) |

### Frontend Integration
- Add a new top-level route in `src/App.tsx` for the landing page
- The landing page is a public React component with no authentication required
- The existing `AuthenticatedShell` handles `/app` and all other routes
- The navigation and layout components from `Layout.tsx` can be reused for the landing page header

### Asset Cleanup
- Remove `public/assets/` directory (contains `aistudio/` asset references)
- Clean up `tmp-test-mig.cjs` (temporary test artifact)

---

## 9. Deployment Limitations

- No `render.yaml` exists
- No `.env` file published (only `.env.example`)
- No persistent SQLite storage configuration for production
- The `package.json` has no `render.yaml` or deployment configuration

---

## 10. New Task Prerequisites

1. ✅ Create `PREVIOUS_TASK_HANDOVER.md` — DONE
2. ✅ Document baseline state in `LANDING_PAGE_BASELINE.md`
3. Build landing page components
4. Integrate routes
5. Clean up unwanted references
6. Production build verification
7. GitHub publication
8. Render deployment

---

## 11. Key Files for Modification

| File | Action |
|---|---|
| `src/App.tsx` | Add landing page route |
| `src/pages/LandingPage.tsx` | Create new landing page component |
| `src/components/Layout.tsx` | Add landing page header/nav |
| `public/assets/` | Remove `aistudio/` asset references (Google Stitch AI) |
| `server.ts` | No changes needed (already handles prod build) |
| `package.json` | No changes needed |
| `.gitignore` | No changes needed |
| `README.md` | Update with landing page info |

---

## 12. Notes

- The previous V1.2 multi-workspace implementation was interrupted
- The `server/db/migrations/002_multi_workspace.sql` and `003_workspace_schema_enhancements.sql` exist but are unverified
- The `server/db/database.ts` has a migration system added but not tested
- The `003_workspace_schema_enhancements.sql` contains TypeScript `DO:` blocks, which are NOT valid SQLite SQL
- The `public/assets/` directory contains Google Stitch AI references that must be removed per the new task instructions
- The `tmp-test-mig.cjs` file should be cleaned up

---
