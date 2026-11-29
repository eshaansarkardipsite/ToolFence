import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export class ToolFenceDatabase {
  public readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath?: string) {
    const resolved =
      dbPath ??
      process.env.TOOLFENCE_DB_PATH ??
      path.resolve(process.cwd(), 'data/toolfence.db');
    this.dbPath = resolved;

    if (resolved !== ':memory:') {
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    // Create migration tracking table before running migrations
    this.db.exec(`CREATE TABLE IF NOT EXISTS migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );`);
    this.runMigrations();
  }

  private getColumnNames(tableName: string): Set<string> {
    const rows = this.db
      .prepare(`PRAGMA table_info(${tableName})`)
      .all() as Array<{ name: string }>;
    return new Set(rows.map((r) => String(r.name)));
  }

  private ensureColumn(tableName: string, columnName: string, definition: string): void {
    const cols = this.getColumnNames(tableName);
    if (cols.size > 0 && !cols.has(columnName)) {
      this.db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
    }
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        project_id TEXT NOT NULL,
        environment TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        last_login_at TEXT
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        csrf_token TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        revoked_at TEXT
      );

      CREATE TABLE IF NOT EXISTS agent_credentials (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        key_prefix TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        created_at TEXT NOT NULL,
        rotated_at TEXT,
        revoked_at TEXT,
        last_used_at TEXT
      );

      CREATE TABLE IF NOT EXISTS metric_counters (
        workspace_id TEXT PRIMARY KEY,
        inspected_calls INTEGER NOT NULL DEFAULT 12486,
        allowed_decisions INTEGER NOT NULL DEFAULT 12221,
        blocked_actions INTEGER NOT NULL DEFAULT 247,
        pending_approvals INTEGER NOT NULL DEFAULT 18,
        safe_executions INTEGER NOT NULL DEFAULT 12221,
        failed_executions INTEGER NOT NULL DEFAULT 0,
        rejected_approvals INTEGER NOT NULL DEFAULT 0,
        expired_approvals INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        name TEXT NOT NULL,
        framework TEXT NOT NULL,
        role_scope TEXT NOT NULL,
        status TEXT NOT NULL,
        assigned_tools_json TEXT NOT NULL,
        allowed_scopes_json TEXT NOT NULL,
        last_activity TEXT NOT NULL,
        health TEXT NOT NULL,
        blocked_count INTEGER NOT NULL DEFAULT 0,
        avatar_url TEXT NOT NULL,
        icon TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tools (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL,
        protocol TEXT NOT NULL,
        connected_agent TEXT NOT NULL,
        permission TEXT NOT NULL,
        allowed_args TEXT NOT NULL,
        risk TEXT NOT NULL,
        last_exec TEXT NOT NULL,
        status TEXT NOT NULL,
        governed INTEGER NOT NULL DEFAULT 1,
        adapter_mode TEXT NOT NULL DEFAULT 'SANDBOX',
        version INTEGER NOT NULL DEFAULT 1,
        input_schema_json TEXT NOT NULL,
        permission_scope TEXT NOT NULL,
        associated_policies_json TEXT NOT NULL,
        calls_24h INTEGER NOT NULL DEFAULT 0,
        allowed_24h INTEGER NOT NULL DEFAULT 0,
        pending_24h INTEGER NOT NULL DEFAULT 0,
        blocked_24h INTEGER NOT NULL DEFAULT 0,
        allow_unvetted_external INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS policies (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        scope TEXT NOT NULL,
        applicable_agents_json TEXT NOT NULL,
        applicable_tools_json TEXT NOT NULL,
        enforcement TEXT NOT NULL,
        severity TEXT NOT NULL,
        priority INTEGER NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        mandatory INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        advisory_note TEXT,
        revisions_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS approval_requests (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        event_id TEXT NOT NULL,
        request_id TEXT,
        request_hash TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        policy_id TEXT NOT NULL,
        policy_revision_hash TEXT NOT NULL DEFAULT '',
        tool_name TEXT NOT NULL,
        tool_version INTEGER NOT NULL DEFAULT 1,
        operation TEXT NOT NULL,
        encrypted_arguments_json TEXT NOT NULL,
        redacted_arguments_json TEXT NOT NULL,
        dangerous_param_highlight TEXT NOT NULL,
        reason TEXT NOT NULL,
        requested_permissions TEXT NOT NULL,
        risk_level TEXT NOT NULL,
        policy_explanation TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        reviewed_by TEXT,
        reviewed_at TEXT,
        review_note TEXT,
        execution_output_json TEXT
      );

      CREATE TABLE IF NOT EXISTS threat_events (
        event_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        timestamp TEXT NOT NULL,
        agent TEXT NOT NULL,
        source TEXT NOT NULL,
        attempted_tool TEXT NOT NULL,
        threat_type TEXT NOT NULL,
        risk_level TEXT NOT NULL,
        decision TEXT NOT NULL,
        summary TEXT NOT NULL,
        instruction TEXT NOT NULL,
        payload TEXT NOT NULL,
        policy_violations TEXT NOT NULL,
        explanation TEXT NOT NULL,
        hash TEXT NOT NULL,
        is_simulated INTEGER NOT NULL DEFAULT 0,
        created_epoch INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS incidents (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        event_id TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        risk_level TEXT NOT NULL,
        decision_label TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        source_agent TEXT NOT NULL,
        blocked_calls_label TEXT NOT NULL,
        data_exposed_label TEXT NOT NULL,
        summary TEXT NOT NULL,
        requested_operation TEXT NOT NULL,
        permission_scope TEXT NOT NULL,
        policy_ids_json TEXT NOT NULL,
        detection_signals_json TEXT NOT NULL,
        arguments_payload_json TEXT NOT NULL,
        decision_explanation TEXT NOT NULL,
        timeline_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        event_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        timestamp TEXT NOT NULL,
        epoch INTEGER NOT NULL,
        workspace TEXT NOT NULL,
        event_type TEXT NOT NULL,
        agent TEXT NOT NULL,
        tool TEXT NOT NULL,
        operation TEXT NOT NULL,
        policy TEXT NOT NULL,
        decision TEXT NOT NULL,
        execution_status TEXT NOT NULL,
        origin TEXT NOT NULL,
        redacted_args TEXT NOT NULL,
        permission_checks TEXT NOT NULL,
        dlp_results TEXT NOT NULL,
        detection_signals TEXT NOT NULL,
        outcome TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS mode_change_audit (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        previous_mode TEXT NOT NULL,
        new_mode TEXT NOT NULL,
        actor TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        reason TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS integrations (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        protocol TEXT NOT NULL,
        governed_tools_count INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        last_handshake TEXT NOT NULL,
        icon TEXT NOT NULL,
        color_class TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_settings (
        workspace_id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS idempotency_cache (
        composite_key TEXT PRIMARY KEY,
        principal_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        request_id TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        response_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Migrate legacy pre-hardening SQLite databases if detected
    this.ensureColumn('metric_counters', 'allowed_decisions', 'INTEGER NOT NULL DEFAULT 12221');
    this.ensureColumn('metric_counters', 'failed_executions', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('metric_counters', 'rejected_approvals', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('metric_counters', 'expired_approvals', 'INTEGER NOT NULL DEFAULT 0');

    this.ensureColumn('agents', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
    this.ensureColumn('tools', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
    this.ensureColumn('tools', 'adapter_mode', "TEXT NOT NULL DEFAULT 'SANDBOX'");
    this.ensureColumn('tools', 'version', 'INTEGER NOT NULL DEFAULT 1');
    this.ensureColumn('policies', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
    this.ensureColumn('policies', 'mandatory', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('threat_events', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
    this.ensureColumn('incidents', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
    this.ensureColumn('audit_events', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
    this.ensureColumn('integrations', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");

    // Upgrade legacy approval_requests if raw_arguments_json still exists
    const aprCols = this.getColumnNames('approval_requests');
    if (aprCols.has('raw_arguments_json')) {
      this.ensureColumn('approval_requests', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
      this.ensureColumn('approval_requests', 'request_id', 'TEXT');
      this.ensureColumn('approval_requests', 'policy_revision_hash', "TEXT NOT NULL DEFAULT ''");
      this.ensureColumn('approval_requests', 'tool_version', 'INTEGER NOT NULL DEFAULT 1');
      this.ensureColumn('approval_requests', 'encrypted_arguments_json', "TEXT NOT NULL DEFAULT ''");
      this.db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE approval_requests_new (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841',
          event_id TEXT NOT NULL,
          request_id TEXT,
          request_hash TEXT NOT NULL,
          agent_id TEXT NOT NULL,
          agent_name TEXT NOT NULL,
          policy_id TEXT NOT NULL,
          policy_revision_hash TEXT NOT NULL DEFAULT '',
          tool_name TEXT NOT NULL,
          tool_version INTEGER NOT NULL DEFAULT 1,
          operation TEXT NOT NULL,
          encrypted_arguments_json TEXT NOT NULL,
          redacted_arguments_json TEXT NOT NULL,
          dangerous_param_highlight TEXT NOT NULL,
          reason TEXT NOT NULL,
          requested_permissions TEXT NOT NULL,
          risk_level TEXT NOT NULL,
          policy_explanation TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          reviewed_by TEXT,
          reviewed_at TEXT,
          review_note TEXT,
          execution_output_json TEXT
        );
        INSERT INTO approval_requests_new (
          id, workspace_id, event_id, request_id, request_hash, agent_id, agent_name,
          policy_id, policy_revision_hash, tool_name, tool_version, operation,
          encrypted_arguments_json, redacted_arguments_json, dangerous_param_highlight,
          reason, requested_permissions, risk_level, policy_explanation, status,
          created_at, expires_at, reviewed_by, reviewed_at, review_note, execution_output_json
        )
        SELECT
          id, workspace_id, event_id, request_id, request_hash, agent_id, agent_name,
          policy_id, policy_revision_hash, tool_name, tool_version, operation,
          encrypted_arguments_json, redacted_arguments_json, dangerous_param_highlight,
          reason, requested_permissions, risk_level, policy_explanation, status,
          created_at, expires_at, reviewed_by, reviewed_at, review_note, execution_output_json
        FROM approval_requests;
        DROP TABLE approval_requests;
        ALTER TABLE approval_requests_new RENAME TO approval_requests;
        COMMIT;
      `);
    } else {
      this.ensureColumn('approval_requests', 'workspace_id', "TEXT NOT NULL DEFAULT 'tf_ws_iron_keep_841'");
      this.ensureColumn('approval_requests', 'request_id', 'TEXT');
      this.ensureColumn('approval_requests', 'policy_revision_hash', "TEXT NOT NULL DEFAULT ''");
      this.ensureColumn('approval_requests', 'tool_version', 'INTEGER NOT NULL DEFAULT 1');
      this.ensureColumn('approval_requests', 'encrypted_arguments_json', "TEXT NOT NULL DEFAULT ''");
    }

    // Upgrade legacy idempotency_cache if it lacked composite_key
    const idemCols = this.getColumnNames('idempotency_cache');
    if (idemCols.size > 0 && !idemCols.has('composite_key')) {
      this.db.exec(`
        DROP TABLE idempotency_cache;
        CREATE TABLE idempotency_cache (
          composite_key TEXT PRIMARY KEY,
          principal_id TEXT NOT NULL,
          workspace_id TEXT NOT NULL,
          agent_id TEXT NOT NULL,
          tool_name TEXT NOT NULL,
          request_id TEXT NOT NULL,
          payload_hash TEXT NOT NULL,
          status TEXT NOT NULL,
          response_json TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    }

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_audit_epoch ON audit_events(workspace_id, epoch DESC);
      CREATE INDEX IF NOT EXISTS idx_threat_epoch ON threat_events(workspace_id, created_epoch DESC);
      CREATE INDEX IF NOT EXISTS idx_approvals_status ON approval_requests(workspace_id, status);
      CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_agent_creds_hash ON agent_credentials(key_hash);
      CREATE INDEX IF NOT EXISTS idx_agent_creds_agent ON agent_credentials(workspace_id, agent_id);
    `);
  }

  public close(): void {
    this.db.close();
  }

  /**
   * V1.2 Multi-Workspace Migration Engine
   * Runs pending migrations in order, transactional where SQLite permits.
   * Uses a dedicated migrations table to track applied versions.
   */
  private runMigrations(): void {
    console.error('[MIGRATIONS] runMigrations called');
    const db = this.db;
    const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
    const migrationFiles: string[] = [];
    const migrationNames: string[] = [];
    const statementStack: string[] = [];

    // Find all migration files
    try {
      const entries = fs.readdirSync(migrationsDir);
      for (const entry of entries) {
        if (entry.endsWith('.sql') && !entry.startsWith('.')) {
          migrationFiles.push(entry);
        }
      }
    } catch (err: any) {
      if (err.code !== 'ENOENT') {
        console.error('Database migration error:', err.message);
      }
      return;
    }

    migrationFiles.sort();

    // Get applied migrations
    const appliedRows = this.db.prepare(
      'SELECT name FROM migrations ORDER BY id ASC'
    ).all() as Array<{ name: string }>;
    const appliedSet = new Set((appliedRows as any[]).map((r) => r.name as string));

    // Find pending migrations
    const pendingFiles = migrationFiles.filter((f) => !appliedSet.has(f));
    if (pendingFiles.length === 0) {
      return;
    }

    // Read and parse each migration file into individual statements
    // SQLite doesn't have a built-in SQL statement splitter, so we use a simple
    // bracket/paren-aware parser that handles multi-line statements like CREATE TABLE
    for (const file of pendingFiles) {
      const filePath = path.join(migrationsDir, file);
      console.error('[MIGRATIONS_DEBUG] Reading migration file:', file);
      let sql: string;
      try {
        sql = fs.readFileSync(filePath, 'utf-8');
      } catch (err: any) {
        console.error(`Failed to read migration ${file}:`, err.message);
        throw err;
      }

      // Parse SQL into individual statements, respecting string literals, comments, parentheses, brackets, braces
      const rawStatements = this.splitSqlStatements(sql);
      for (const stmt of rawStatements) {
        const trimmed = stmt.trim();
        if (trimmed.length === 0 || trimmed.startsWith('--') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
          continue;
        }
        statementStack.push(trimmed);
      }
      migrationNames.push(file);
    }

    if (statementStack.length === 0) {
      return;
    }

    // Execute all statements in a transaction
    try {
      this.db.exec('BEGIN IMMEDIATE;');
      for (const stmt of statementStack) {
        this.db.exec(stmt + ';');
      }
      this.db.exec('COMMIT;');

      // Record applied migrations
      const insert = this.db.prepare(
        'INSERT OR IGNORE INTO migrations (id, name) VALUES (?, ?)'
      );
      for (const name of migrationNames) {
        insert.run(name, name);
      }
      console.error('[MIGRATIONS_DEBUG] Migration recording complete');
    } catch (err: any) {
      this.db.exec('ROLLBACK;');
      console.error('Database migration failed, rolling back:', err.message);
      throw err;
    }
  }

  /**
   * Split a SQL string into individual statements.
   * Handles multi-line statements like CREATE TABLE that span multiple lines.
   * Ignores single-line comments (-- ...) and multi-line comments.
   */
  private splitSqlStatements(sql: string): string[] {
    const statements: string[] = [];
    let current = '';
    let inString: string | null = null;
    let inComment = false;
    let parenDepth = 0;
    let parenDepthStart = 0;

    for (let i = 0; i < sql.length; i++) {
      const ch = sql[i];
      const next = sql[i + 1];

      // Handle multi-line comments
      if (!inString && !inComment && ch === '/' && next === '*') {
        inComment = true;
        i++;
        continue;
      }
      if (inComment && ch === '*' && next === '/') {
        inComment = false;
        i++;
        continue;
      }
      if (inComment) {
        continue;
      }

      // Handle single-line comments
      if (!inString && !inComment && ch === '-' && next === '-') {
        // Skip rest of line
        while (i < sql.length && sql[i] !== '\n') {
          i++;
        }
        continue;
      }

      // Handle string literals
      if (!inComment && (ch === "'" || ch === '"')) {
        if (inString === ch) {
          inString = null;
        } else if (!inString) {
          inString = ch;
        }
        current += ch;
        continue;
      }

      // Track parentheses depth
      if (inString) {
        current += ch;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        current += ch;
        if (parenDepth === 1) {
          parenDepthStart = i;
        }
        continue;
      }
      if (ch === ')') {
        parenDepth--;
        current += ch;
        continue;
      }

      // Semicolon ends a statement when at depth 0
      if (ch === ';' && parenDepth === 0) {
        statements.push(current);
        current = '';
        continue;
      }

      // Check for -- comment at statement start (outside strings/comments)
      if (ch === '-' && next === '-' && parenDepth === 0 && current.trimStart().length === 0) {
        // Skip rest of line
        while (i < sql.length && sql[i] !== '\n') {
          i++;
        }
        continue;
      }

      current += ch;
    }

    // Don't forget the last statement
    if (current.trim().length > 0) {
      statements.push(current);
    }

    return statements;
  }
}
