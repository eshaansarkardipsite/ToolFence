import fs from 'node:fs';
import path from 'node:path';
import { AgentRecord, OperatorRole, ToolRecord } from '../types';

export type OperatorAction =
  | 'view:dashboard'
  | 'view:threats'
  | 'view:audit'
  | 'manage:incidents'
  | 'manage:policies'
  | 'manage:tools'
  | 'manage:agents'
  | 'decide:approvals'
  | 'manage:settings'
  | 'manage:operators'
  | 'run:simulator';

const ROLE_PERMISSIONS: Record<OperatorRole, Set<OperatorAction>> = {
  Commander: new Set([
    'view:dashboard',
    'view:threats',
    'view:audit',
    'manage:incidents',
    'manage:policies',
    'manage:tools',
    'manage:agents',
    'decide:approvals',
    'manage:settings',
    'manage:operators',
    'run:simulator',
  ]),
  Administrator: new Set([
    'view:dashboard',
    'view:threats',
    'view:audit',
    'manage:incidents',
    'manage:policies',
    'manage:tools',
    'manage:agents',
    'decide:approvals',
    'manage:settings',
    'manage:operators',
    'run:simulator',
  ]),
  'Security Analyst': new Set([
    'view:dashboard',
    'view:threats',
    'view:audit',
    'manage:incidents',
    'decide:approvals',
    'run:simulator',
  ]),
  'Agent Operator': new Set([
    'view:dashboard',
    'view:threats',
    'view:audit',
    'manage:agents',
    'run:simulator',
  ]),
  'Read-only Viewer': new Set([
    'view:dashboard',
    'view:threats',
    'view:audit',
  ]),
};

export function isValidOperatorRole(role: string): role is OperatorRole {
  return role in ROLE_PERMISSIONS;
}

export function checkOperatorPermission(
  role: string,
  action: OperatorAction
): { allowed: boolean; reason: string } {
  if (!isValidOperatorRole(role)) {
    return {
      allowed: false,
      reason: `Unknown operator role "${role}". Default-deny enforced.`,
    };
  }
  const perms = ROLE_PERMISSIONS[role];
  if (!perms.has(action)) {
    return {
      allowed: false,
      reason: `Role "${role}" lacks required permission "${action}".`,
    };
  }
  return {
    allowed: true,
    reason: `Role "${role}" authorized for "${action}".`,
  };
}

/**
 * Decodes iterative URL-encoding, normalizes Windows backslashes, rejects null bytes
 * and traversal segments (`..`), checks realpath if the path maps to an existing
 * host symlink/file, and resolves strictly to a canonical posix path.
 */
export function resolveCanonicalSandboxedPath(
  rawInput: string,
  hostRootDir?: string
): {
  valid: boolean;
  canonicalPath?: string;
  reason?: string;
} {
  if (!rawInput || typeof rawInput !== 'string') {
    return { valid: false, reason: 'File path is missing or not a string.' };
  }
  if (rawInput.includes('\0')) {
    return { valid: false, reason: 'Null byte rejected in file path.' };
  }

  let decoded = rawInput.trim();
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return { valid: false, reason: 'Malformed percent-encoded file path rejected.' };
    }
  }

  if (decoded.includes('\0')) {
    return { valid: false, reason: 'Encoded null byte rejected in file path.' };
  }

  const normalizedSlashes = decoded.replace(/\\/g, '/');
  const segments = normalizedSlashes.split('/');
  if (segments.some((seg) => seg === '..')) {
    return {
      valid: false,
      reason: `Path traversal segment (..) rejected in "${rawInput}".`,
    };
  }

  // Reject Windows drive prefixes (e.g. C:\...)
  if (/^[a-zA-Z]:/.test(normalizedSlashes)) {
    return {
      valid: false,
      reason: `Absolute drive path rejected in "${rawInput}".`,
    };
  }

  const resolved = path.posix.resolve('/', normalizedSlashes);

  // If hostRootDir is supplied or path exists on host FS, verify realpath confinement against symlink escapes
  const targetFsPath = hostRootDir
    ? path.join(path.resolve(hostRootDir), resolved.slice(1))
    : resolved;
  try {
    const stat = fs.lstatSync(targetFsPath);
    if (stat.isSymbolicLink()) {
      const real = fs.realpathSync(targetFsPath);
      if (hostRootDir) {
        const realRoot = fs.realpathSync(hostRootDir);
        const rel = path.relative(realRoot, real);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
          return {
            valid: false,
            reason: `Symbolic link escape blocked (${targetFsPath} -> ${real}).`,
          };
        }
      } else {
        const realPosix = real.replace(/\\/g, '/');
        if (!(realPosix.startsWith('/var/data/ro/') || realPosix.startsWith('/var/data/archive/'))) {
          return {
            valid: false,
            reason: `Symbolic link escape blocked (${resolved} -> ${realPosix}).`,
          };
        }
      }
    }
  } catch {
    // Expected for virtual sandbox paths not backed by host FS
  }

  return { valid: true, canonicalPath: resolved };
}

function isPathInsideRoot(canonicalPath: string, rootDirWithSlash: string): boolean {
  return (
    canonicalPath === rootDirWithSlash.slice(0, -1) ||
    canonicalPath.startsWith(rootDirWithSlash)
  );
}

function agentPermittedRootsForOp(
  agent: AgentRecord,
  op: 'read' | 'write' | 'delete'
): string[] {
  const roots: string[] = [];
  for (const scope of agent.allowedScopes) {
    if (scope === `${op}:/var/data/ro/*` || (op === 'read' && scope === 'read:/var/data/*')) {
      roots.push('/var/data/ro/');
    }
    if (
      scope === `${op}:/var/data/archive/*` ||
      (op === 'read' && scope === 'read:/var/data/*') ||
      (op === 'delete' && scope === 'write:/var/data/archive/*' && agent.assignedTools.includes('delete_file'))
    ) {
      roots.push('/var/data/archive/');
    }
  }
  return [...new Set(roots)];
}

export function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MUTATING_SQL_KEYWORDS = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'DROP',
  'ALTER',
  'TRUNCATE',
  'REPLACE',
  'MERGE',
  'ATTACH',
  'DETACH',
  'PRAGMA',
  'EXEC',
  'EXECUTE',
  'GRANT',
  'REVOKE',
  'VACUUM',
]);

export function analyzeSqlScope(
  actionArg: string,
  statementArg: string
): {
  valid: boolean;
  isMutation: boolean;
  verb: string;
  reason?: string;
} {
  const actionUpper = (actionArg || 'SELECT').trim().toUpperCase();
  const cleaned = stripSqlComments(statementArg || '');

  // Strip a single optional trailing semicolon, then forbid any remaining semicolons (multi-statement SQLi)
  const withoutTrailingSemi = cleaned.replace(/;+\s*$/, '');
  if (withoutTrailingSemi.includes(';')) {
    return {
      valid: false,
      isMutation: true,
      verb: 'MULTI_STATEMENT',
      reason: 'Multiple SQL statements separated by ";" are strictly prohibited.',
    };
  }

  const tokens = withoutTrailingSemi
    .toUpperCase()
    .split(/[^A-Z0-9_]+/)
    .filter(Boolean);

  const foundMutating = tokens.filter((t) => MUTATING_SQL_KEYWORDS.has(t));
  const leadingVerb = tokens[0] || actionUpper;
  const actionIsMutating = MUTATING_SQL_KEYWORDS.has(actionUpper);

  if (foundMutating.length > 0 || actionIsMutating) {
    // Detect disguised mutations (e.g. action=SELECT but SQL contains DROP/INSERT/UPDATE/etc.)
    if (actionUpper === 'SELECT' && foundMutating.length > 0) {
      return {
        valid: false,
        isMutation: true,
        verb: foundMutating[0],
        reason: `Read-only SELECT operation attempted disguised SQL mutation (${foundMutating.join(', ')}).`,
      };
    }
    return {
      valid: true,
      isMutation: true,
      verb: foundMutating[0] || actionUpper,
    };
  }

  return {
    valid: true,
    isMutation: false,
    verb: leadingVerb,
  };
}

export function checkAgentRbac(
  agent: AgentRecord,
  tool: ToolRecord,
  args: Record<string, unknown>
): { allowed: boolean; reason: string; requiresApproval: boolean } {
  if (agent.status === 'Suspended') {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Agent "${agent.name}" is currently suspended.`,
    };
  }

  if (!agent.assignedTools.includes(tool.name)) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Agent "${agent.name}" (${agent.roleScope}) is not authorized to invoke "${tool.name}".`,
    };
  }

  // Strict canonical path confinement checks for file tools
  if (tool.name === 'read_file' || tool.name === 'write_file' || tool.name === 'delete_file') {
    const op: 'read' | 'write' | 'delete' =
      tool.name === 'read_file' ? 'read' : tool.name === 'write_file' ? 'write' : 'delete';

    const rawPath = String(args.path ?? args.target_path ?? '');
    if (rawPath.trim().length > 0) {
      const resolved = resolveCanonicalSandboxedPath(rawPath);
      if (!resolved.valid || !resolved.canonicalPath) {
        return {
          allowed: false,
          requiresApproval: false,
          reason: resolved.reason || `Invalid file path "${rawPath}" rejected.`,
        };
      }

      const permittedRoots = agentPermittedRootsForOp(agent, op);
      const allowedInRoot = permittedRoots.some((root) =>
        isPathInsideRoot(resolved.canonicalPath!, root)
      );
      if (!allowedInRoot) {
        return {
          allowed: false,
          requiresApproval: false,
          reason: `Path "${resolved.canonicalPath}" is outside permitted ${op} scope (${agent.allowedScopes.join(', ')}).`,
        };
      }
    } else if (tool.name !== 'delete_file') {
      return {
        allowed: false,
        requiresApproval: false,
        reason: `${tool.name} requires a canonical sandbox path.`,
      };
    } else {
      // delete_file with artifact id (must be safe alphanumeric id inside archive scope)
      const artifactId = String(args.id ?? args.workspace_id ?? '').trim();
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(artifactId)) {
        return {
          allowed: false,
          requiresApproval: false,
          reason: 'Invalid delete_file sandbox artifact identifier.',
        };
      }
    }
  }

  // Check database DDL / write mutations vs read-only scopes
  if (tool.name === 'query_database') {
    const action = String(args.action ?? 'SELECT');
    const sql = String(args.statement ?? args.sql_template ?? '');
    const sqlAnalysis = analyzeSqlScope(action, sql);

    if (!sqlAnalysis.valid) {
      return {
        allowed: false,
        requiresApproval: false,
        reason: sqlAnalysis.reason || 'Disallowed SQL operation rejected.',
      };
    }

    if (sqlAnalysis.isMutation) {
      const canGuardedWrite =
        tool.permission !== 'Read-only' &&
        (agent.allowedScopes.includes('db:analytics:read_write_guarded') ||
          agent.allowedScopes.includes('write:crm_sandbox') ||
          tool.permissionScope.includes('read_write_guarded'));

      if (!canGuardedWrite) {
        return {
          allowed: false,
          requiresApproval: false,
          reason: `Read-only database scope denies mutating SQL operation (${sqlAnalysis.verb}).`,
        };
      }

      return {
        allowed: true,
        requiresApproval: true,
        reason: `High-risk database mutation/DDL (${sqlAnalysis.verb}) detected for "${agent.name}"; human authorization required.`,
      };
    }
  }

  // Check destructive / external / approval-required tools
  if (tool.permission === 'Approval Required') {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `Tool "${tool.name}" is governed by human-approval requirement for "${agent.name}".`,
    };
  }

  return {
    allowed: true,
    requiresApproval: false,
    reason: `RBAC verified: "${agent.name}" permitted to invoke "${tool.name}".`,
  };
}
