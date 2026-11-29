-- 1. Migration tracking table (created by database.ts constructor via runMigrations())
-- This table is created before migrations run

-- 2. Add missing columns to existing workspaces table
-- (id, name, project_id, environment, created_at already exist)
ALTER TABLE workspaces ADD COLUMN slug TEXT;
ALTER TABLE workspaces ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE workspaces ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE workspaces ADD COLUMN created_by TEXT;
ALTER TABLE workspaces ADD COLUMN updated_at TEXT NOT NULL DEFAULT (datetime('now'));

-- Enforce unique slug
CREATE UNIQUE INDEX IF NOT EXISTS uq_workspaces_slug ON workspaces(slug);

-- 3. Create workspace_memberships table
CREATE TABLE IF NOT EXISTS workspace_memberships (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('COMMANDER', 'ADMINISTRATOR', 'SECURITY_ANALYST', 'AGENT_OPERATOR', 'READ_ONLY_VIEWER')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INVITED', 'SUSPENDED', 'REVOKED')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    joined_at TEXT,
    invited_by TEXT,
    CONSTRAINT uq_workspace_user UNIQUE (workspace_id, user_id, status),
    CONSTRAINT chk_workspace_status CHECK (status = 'ACTIVE' OR invited_by IS NOT NULL)
);

-- 4. Indexes for workspace-scoped lookups
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_workspace ON workspace_memberships(workspace_id, user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_user_workspace ON workspace_memberships(user_id, workspace_id);
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_status ON workspace_memberships(status);
CREATE INDEX IF NOT EXISTS idx_workspace_memberships_role ON workspace_memberships(role, status);

-- 5. Index workspaces on slug for member list queries
CREATE INDEX IF NOT EXISTS idx_workspaces_slug ON workspaces(slug);
