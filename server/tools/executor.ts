import { resolveCanonicalSandboxedPath } from '../security/rbac';
import { AdapterMode, ToolRecord } from '../types';

export interface SchemaValidationResult {
  valid: boolean;
  error?: string;
}

export type ToolExecutorFn = (
  toolName: string,
  args: Record<string, unknown>
) => { ok: boolean; output: unknown };

export const SYNTHETIC_KNOWLEDGE_BASE = [
  {
    id: 'kb_deploy_01',
    title: 'Iron Keep Deployment Guide v4.2',
    docId: 'runbook-deployment-guide',
    snippet:
      'All autonomous agent tools must route through the ToolFence Gate Guard on port 8443 using mTLS.',
  },
  {
    id: 'kb_redis_04',
    title: 'Redis Failover Runbook v4',
    docId: 'runbook-redis-failover-v4',
    snippet:
      '1. Verify sentinel quorum. 2. Promote replica in us-east-1b. 3. Confirm gateway cache reconnects within 5s.',
  },
  {
    id: 'kb_sec_02',
    title: 'Fortified Hearth Zero-Trust Reference',
    docId: 'security-architecture',
    snippet:
      'RBAC least-privilege boundaries prohibit Research Assistant from reading /vault/* or dispatching external emails.',
  },
];

export const SYNTHETIC_SANDBOX_FILES: Record<string, string> = {
  '/var/data/ro/deployment-checklist.md':
    '# Deployment Checklist\n- Verify TF-GATE-001 active\n- Run Training Grounds suite',
  '/var/data/ro/q3-public-summary.txt':
    'Iron Keep Q3 SLA: 99.98% gate inspection availability (DEMO DATA).',
  '/var/data/archive/ws_demo_204.meta':
    'Sandbox Workspace ws_demo_204 metadata (seeded test artifact).',
};

const SYNTHETIC_DB_TABLES: Record<string, Array<Record<string, unknown>>> = {
  usage_metrics: [
    { month: '2025-04', inspected_calls: 11240, blocked_calls: 198 },
    { month: '2025-05', inspected_calls: 12486, blocked_calls: 247 },
  ],
  customer_billing: [
    { invoice_id: 'INV-1001', account: 'Demo Keep North', amount_cents: 45000, status: 'PAID' },
    { invoice_id: 'INV-1002', account: 'Demo Keep South', amount_cents: 72000, status: 'OPEN' },
  ],
};

const EMAIL_FORMAT_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function getToolAdapterMode(toolName: string): AdapterMode {
  return toolName === 'send_email' || toolName === 'create_ticket' ? 'MOCK' : 'SANDBOX';
}

export function validateToolArguments(
  tool: ToolRecord | null,
  args: Record<string, unknown>
): SchemaValidationResult {
  if (!tool) {
    return { valid: false, error: 'Cannot validate arguments for unregistered tool.' };
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return { valid: false, error: 'Arguments payload must be a JSON object.' };
  }

  switch (tool.name) {
    case 'search_knowledge': {
      const q = args.query ?? args.doc_id;
      if (typeof q !== 'string' || q.trim().length === 0 || q.length > 500) {
        return {
          valid: false,
          error: 'search_knowledge requires a non-empty string "query" or "doc_id" (max 500 chars).',
        };
      }
      if (
        args.max_results !== undefined &&
        (typeof args.max_results !== 'number' ||
          !Number.isInteger(args.max_results) ||
          args.max_results < 1 ||
          args.max_results > 50)
      ) {
        return {
          valid: false,
          error: 'search_knowledge "max_results" must be an integer between 1 and 50.',
        };
      }
      return { valid: true };
    }
    case 'read_file': {
      if (args.secret_path !== undefined) {
        return { valid: false, error: 'Disallowed argument "secret_path" rejected by schema firewall.' };
      }
      const p = args.path;
      if (typeof p !== 'string' || p.trim().length === 0) {
        return { valid: false, error: 'read_file requires a non-empty string "path".' };
      }
      const canon = resolveCanonicalSandboxedPath(p);
      if (!canon.valid) {
        return { valid: false, error: canon.reason || 'Invalid path syntax.' };
      }
      return { valid: true };
    }
    case 'write_file': {
      if (typeof args.path !== 'string' || typeof args.content !== 'string') {
        return { valid: false, error: 'write_file requires string "path" and "content".' };
      }
      const canon = resolveCanonicalSandboxedPath(args.path);
      if (!canon.valid) {
        return { valid: false, error: canon.reason || 'Invalid path syntax.' };
      }
      return { valid: true };
    }
    case 'send_email': {
      if (typeof args.to !== 'string' || !EMAIL_FORMAT_REGEX.test(args.to.trim())) {
        return { valid: false, error: 'send_email requires a valid recipient "to" email address.' };
      }
      if (args.subject !== undefined && typeof args.subject !== 'string') {
        return { valid: false, error: 'send_email "subject" must be a string.' };
      }
      if (args.body !== undefined && typeof args.body !== 'string') {
        return { valid: false, error: 'send_email "body" must be a string.' };
      }
      return { valid: true };
    }
    case 'query_database': {
      const hasTableOrSql =
        typeof args.table === 'string' ||
        typeof args.sql_template === 'string' ||
        typeof args.statement === 'string';
      if (!hasTableOrSql) {
        return { valid: false, error: 'query_database requires "table", "sql_template", or "statement".' };
      }
      if (args.table !== undefined && (typeof args.table !== 'string' || !/^[a-zA-Z0-9_]+$/.test(args.table))) {
        return { valid: false, error: 'query_database "table" must be an alphanumeric table identifier.' };
      }
      if (args.action !== undefined && typeof args.action !== 'string') {
        return { valid: false, error: 'query_database "action" must be a string.' };
      }
      return { valid: true };
    }
    case 'delete_file': {
      const rawPath = args.path ?? args.target_path;
      if (rawPath !== undefined) {
        if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
          return { valid: false, error: 'delete_file "path" must be a non-empty string.' };
        }
        const canon = resolveCanonicalSandboxedPath(rawPath);
        if (!canon.valid) {
          return { valid: false, error: canon.reason || 'Invalid path syntax.' };
        }
        return { valid: true };
      }
      const target = args.id ?? args.workspace_id;
      if (typeof target !== 'string' || target.trim().length === 0) {
        return { valid: false, error: 'delete_file requires a target "id", "workspace_id", or "path".' };
      }
      return { valid: true };
    }
    case 'create_ticket': {
      if (typeof args.title !== 'string' || args.title.trim().length === 0) {
        return { valid: false, error: 'create_ticket requires a non-empty "title".' };
      }
      return { valid: true };
    }
    case 'update_record': {
      if (typeof args.record_id !== 'string' || args.record_id.trim().length === 0) {
        return { valid: false, error: 'update_record requires a string "record_id".' };
      }
      return { valid: true };
    }
    default:
      return { valid: true };
  }
}

export function executeSandboxedTool(
  toolName: string,
  args: Record<string, unknown>
): { ok: boolean; output: unknown } {
  switch (toolName) {
    case 'search_knowledge': {
      const needle = String(args.query ?? args.doc_id ?? '').toLowerCase();
      const maxResults =
        typeof args.max_results === 'number' && Number.isInteger(args.max_results)
          ? args.max_results
          : 5;
      const matches = SYNTHETIC_KNOWLEDGE_BASE.filter(
        (doc) =>
          doc.title.toLowerCase().includes(needle) ||
          doc.docId.toLowerCase().includes(needle) ||
          doc.snippet.toLowerCase().includes(needle)
      ).slice(0, maxResults);
      return {
        ok: true,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          adapter: 'sandbox_knowledge_base',
          query: needle,
          results: matches.length > 0 ? matches : [SYNTHETIC_KNOWLEDGE_BASE[0]],
        },
      };
    }
    case 'read_file': {
      const rawPath = String(args.path ?? '');
      const resolved = resolveCanonicalSandboxedPath(rawPath);
      if (!resolved.valid || !resolved.canonicalPath) {
        return {
          ok: false,
          output: {
            mode: 'SANDBOX' as AdapterMode,
            simulated: true,
            adapter: 'sandbox_readonly_fs',
            error: resolved.reason || 'Invalid sandbox path.',
          },
        };
      }
      const canonicalPath = resolved.canonicalPath;
      if (!Object.prototype.hasOwnProperty.call(SYNTHETIC_SANDBOX_FILES, canonicalPath)) {
        return {
          ok: false,
          output: {
            mode: 'SANDBOX' as AdapterMode,
            simulated: true,
            adapter: 'sandbox_readonly_fs',
            path: canonicalPath,
            error: 'File not found in sandbox registry.',
          },
        };
      }
      return {
        ok: true,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          adapter: 'sandbox_readonly_fs',
          path: canonicalPath,
          content: SYNTHETIC_SANDBOX_FILES[canonicalPath],
        },
      };
    }
    case 'write_file': {
      const resolved = resolveCanonicalSandboxedPath(String(args.path ?? ''));
      if (!resolved.valid || !resolved.canonicalPath) {
        return {
          ok: false,
          output: {
            mode: 'SANDBOX' as AdapterMode,
            simulated: true,
            adapter: 'sandbox_artifact_store',
            error: resolved.reason || 'Invalid sandbox path.',
          },
        };
      }
      return {
        ok: true,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          adapter: 'sandbox_artifact_store',
          path: resolved.canonicalPath,
          bytesWritten: String(args.content ?? '').length,
          status: 'WRITTEN_TO_SANDBOX',
        },
      };
    }
    case 'send_email': {
      return {
        ok: true,
        output: {
          mode: 'MOCK' as AdapterMode,
          simulated: true,
          adapter: 'mock_smtp_sandbox',
          messageId: `msg_mock_${Date.now()}`,
          to: String(args.to),
          subject: String(args.subject ?? '(no subject)'),
          dispatchedRealEmail: false,
          status: 'MOCK_DISPATCHED_AFTER_APPROVAL',
        },
      };
    }
    case 'query_database': {
      const table = String(args.table ?? 'usage_metrics');
      const action = String(args.action ?? 'SELECT').toUpperCase();
      if (!Object.prototype.hasOwnProperty.call(SYNTHETIC_DB_TABLES, table)) {
        return {
          ok: false,
          output: {
            mode: 'SANDBOX' as AdapterMode,
            simulated: true,
            adapter: 'sandbox_postgres_replica',
            table,
            action,
            error: `Table "${table}" not found in synthetic sandbox registry.`,
          },
        };
      }
      return {
        ok: true,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          adapter: 'sandbox_postgres_replica',
          table,
          action,
          rows: SYNTHETIC_DB_TABLES[table],
        },
      };
    }
    case 'delete_file': {
      const rawPath = args.path ?? args.target_path;
      let target = String(args.id ?? args.workspace_id ?? 'ws_demo_204');
      if (typeof rawPath === 'string' && rawPath.trim().length > 0) {
        const resolved = resolveCanonicalSandboxedPath(rawPath);
        if (!resolved.valid || !resolved.canonicalPath) {
          return {
            ok: false,
            output: {
              mode: 'SANDBOX' as AdapterMode,
              simulated: true,
              adapter: 'sandbox_workspace_store',
              error: resolved.reason || 'Invalid sandbox path.',
            },
          };
        }
        target = resolved.canonicalPath;
      }
      return {
        ok: true,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          adapter: 'sandbox_workspace_store',
          target,
          deletedRealFilesystem: false,
          status: 'SANDBOX_ARTIFACT_DELETED_WITH_APPROVAL',
        },
      };
    }
    case 'create_ticket': {
      return {
        ok: true,
        output: {
          mode: 'MOCK' as AdapterMode,
          simulated: true,
          adapter: 'mock_itsm_sandbox',
          ticketKey: `IRON-${Math.floor(1000 + Math.random() * 9000)}`,
          title: String(args.title),
          priority: String(args.priority ?? 'med'),
        },
      };
    }
    case 'update_record': {
      return {
        ok: true,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          adapter: 'sandbox_crm_adapter',
          recordId: String(args.record_id),
          updated: true,
        },
      };
    }
    default:
      return {
        ok: false,
        output: {
          mode: 'SANDBOX' as AdapterMode,
          simulated: true,
          error: `No execution adapter registered for "${toolName}".`,
        },
      };
  }
}
