import crypto from 'node:crypto';
import { ToolFenceRepository } from '../db/repository';
import { DEFAULT_WORKSPACE_ID } from '../db/seed';
import {
  AgentRecord,
  OperatorRole,
  PublicAgentCredential,
  PublicOperator,
  SessionRecord,
  UserRecord,
} from '../types';
import {
  generateSecureToken,
  hashPassword,
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualStr,
  verifyPassword,
} from './crypto';
import { isValidOperatorRole } from './rbac';

export const SESSION_COOKIE_NAME = 'tf_session';

export interface AuthenticatedOperator {
  user: PublicOperator;
  session: SessionRecord;
}

export interface AuthenticatedAgent {
  agent: AgentRecord;
  credentialId: string;
  keyPrefix: string;
  workspaceId: string;
}

export function resolveSessionSecret(): string {
  const fromEnv = process.env.TOOLFENCE_SESSION_SECRET;
  if (fromEnv && fromEnv.trim().length >= 16) {
    return fromEnv.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'TOOLFENCE_SESSION_SECRET (min 16 chars) must be configured in production.'
    );
  }
  // Ephemeral in-memory fallback for non-production preview/tests
  return ephemeralDevSessionSecret;
}

const ephemeralDevSessionSecret = crypto.randomBytes(32).toString('hex');

export function signSessionCookieValue(rawToken: string, secret: string): string {
  const sig = hmacSha256Hex(secret, rawToken);
  return `${rawToken}.${sig}`;
}

export function verifySignedSessionCookie(
  cookieVal: string | undefined,
  secret: string
): string | null {
  if (!cookieVal) return null;
  const dotIdx = cookieVal.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const rawToken = cookieVal.slice(0, dotIdx);
  const sig = cookieVal.slice(dotIdx + 1);
  if (!rawToken || !sig) return null;
  const expected = hmacSha256Hex(secret, rawToken);
  if (!timingSafeEqualStr(sig, expected)) {
    return null;
  }
  return rawToken;
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number
  ) {}

  public consume(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, timestamps);
      return { allowed: false, retryAfterSeconds };
    }
    timestamps.push(now);
    this.buckets.set(key, timestamps);
    if (this.buckets.size > 2000) {
      for (const [k, list] of this.buckets.entries()) {
        if (list.every((t) => t <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  // ==================== MULTI-WORKSPACE WORKSPACE CONTEXT ====================
  // V1.2: Workspace-scoped membership model. These methods derive the
  // effective role and workspace context from the authenticated session.

  public resolveActiveWorkspace(
    session: SessionRecord,
    memberships: Array<Record<string, unknown>>
  ): { workspaceId: string; role: string } | null {
    // Find the ACTIVE membership for this session
    const active = memberships.find(
      (m) => m.status === 'ACTIVE'
    );
    if (!active) {
      return null;
    }
    // Session workspace must match the membership's workspace
    const sessionWs = String(session.workspaceId);
    const memWs = String(active.workspace_id);
    if (sessionWs !== memWs) {
      return null;
    }
    const role = String(active.role);
    if (!this.isValidOperatorRole(role)) {
      return null;
    }
    return { workspaceId: memWs, role };
  }

  public switchWorkspace(
    sessionId: string,
    newWorkspaceId: string,
    userId: string
  ): { ok: boolean; status: number; error?: string } {
    // 1. Fetch current session
    const session = this.repo.getSessionById(sessionId);
    if (!session) {
      return { ok: false, status: 404, error: 'Session not found.' };
    }
    // 2. Fetch memberships for the user
    const memberships = this.repo.listMembershipsForUser(session.userId);
    // 3. Resolve active workspace from membership
    return this.resolveActiveWorkspace(session, memberships)
      ? { ok: true, status: 200 }
      : { ok: false, status: 403, error: 'No active workspace membership.' };
  }

  public getEffectiveRole(
    user_id: string,
    workspaceId: string
  ): { role: string; status: string } | null {
    const membership = this.repo.getUserRoleInWorkspace(user_id, workspaceId);
    if (!membership || membership.status !== 'ACTIVE') {
      return null;
    }
    return membership;
  }

  public isValidOperatorRole(role: string): boolean {
    const validRoles = [
      'Commander', 'Administrator', 'Security Analyst',
      'Agent Operator', 'Read-only Viewer'
    ];
    return validRoles.includes(role);
  }
}

  // This append is needed because the module close is implied by the file end
  // No extra closing brace needed - the final "}" was the class close
export class AuthService {
  private readonly sessionSecret: string;

  constructor(private readonly repo: ToolFenceRepository, sessionSecret?: string) {
    this.sessionSecret = sessionSecret ?? resolveSessionSecret();
  }

  public needsBootstrap(): boolean {
    return this.repo.countUsers() === 0;
  }

  public bootstrapCommander(params: {
    username: string;
    displayName: string;
    email: string;
    password: string;
  }): { ok: boolean; status: number; error?: string; operator?: PublicOperator } {
    if (this.repo.countUsers() > 0) {
      return {
        ok: false,
        status: 409,
        error: 'Initial Commander account has already been claimed. Please sign in.',
      };
    }

    const username = params.username.trim().toLowerCase();
    const displayName = params.displayName.trim();
    const email = params.email.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return {
        ok: false,
        status: 400,
        error: 'Username must be 3-32 characters (letters, numbers, _, ., -).',
      };
    }
    if (displayName.length < 2) {
      return { ok: false, status: 400, error: 'Display name is required.' };
    }
    if (!email.includes('@')) {
      return { ok: false, status: 400, error: 'Valid email address is required.' };
    }
    if (params.password.length < 12) {
      return {
        ok: false,
        status: 400,
        error: 'Commander passphrase must be at least 12 characters.',
      };
    }

    const user: UserRecord = {
      id: `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      username,
      displayName,
      email,
      role: 'Commander',
      workspaceId: DEFAULT_WORKSPACE_ID,
      passwordHash: hashPassword(params.password),
      active: true,
      createdAt: new Date().toISOString(),
    };
    const created = this.repo.createUser(user);
    return { ok: true, status: 201, operator: created };
  }

  public createOperatorAccount(params: {
    username: string;
    displayName: string;
    email: string;
    password: string;
    role: OperatorRole;
    workspaceId: string;
  }): { ok: boolean; status: number; error?: string; operator?: PublicOperator } {
    if (!isValidOperatorRole(params.role)) {
      return { ok: false, status: 400, error: 'Unrecognized operator role.' };
    }
    const username = params.username.trim().toLowerCase();
    const email = params.email.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return { ok: false, status: 400, error: 'Invalid username format.' };
    }
    if (!email.includes('@')) {
      return { ok: false, status: 400, error: 'Valid email is required.' };
    }
    if (params.password.length < 10) {
      return { ok: false, status: 400, error: 'Password must be at least 10 characters.' };
    }
    if (
      this.repo.getUserByUsernameOrEmail(username) ||
      this.repo.getUserByUsernameOrEmail(email)
    ) {
      return { ok: false, status: 409, error: 'Operator username or email already exists.' };
    }

    const user: UserRecord = {
      id: `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      username,
      displayName: params.displayName.trim() || username,
      email,
      role: params.role,
      workspaceId: params.workspaceId,
      passwordHash: hashPassword(params.password),
      active: true,
      createdAt: new Date().toISOString(),
    };
    const created = this.repo.createUser(user);
    return { ok: true, status: 201, operator: created };
  }

  public login(
    loginIdentifier: string,
    password: string
  ): {
    ok: boolean;
    status: number;
    error?: string;
    operator?: PublicOperator;
    session?: SessionRecord;
    signedCookieValue?: string;
    bearerToken?: string;
  } {
    if (!loginIdentifier || !password) {
      return { ok: false, status: 400, error: 'Username/email and password are required.' };
    }
    const user = this.repo.getUserByUsernameOrEmail(loginIdentifier);
    if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
      return { ok: false, status: 401, error: 'Invalid operator credentials.' };
    }

    const settings = this.repo.getSettings(user.workspaceId);
    const ttlMinutes = Math.max(5, Number(settings.sessionTimeoutMinutes || 30));
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

    const rawToken = generateSecureToken('tfs_');
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = generateSecureToken('csrf_');
    const session: SessionRecord = {
      id: `sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      tokenHash,
      userId: user.id,
      workspaceId: user.workspaceId,
      csrfToken,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      lastSeenAt: now.toISOString(),
    };
    this.repo.createSession(session);
    this.repo.updateUserLastLogin(user.id, now.toISOString());

    const signedCookieValue = signSessionCookieValue(rawToken, this.sessionSecret);
    return {
      ok: true,
      status: 200,
      operator: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        email: user.email,
        role: user.role,
        workspaceId: user.workspaceId,
        active: user.active,
        createdAt: user.createdAt,
        lastLoginAt: now.toISOString(),
      },
      session,
      signedCookieValue,
      bearerToken: signedCookieValue,
    };
  }

  public authenticateOperator(params: {
    cookieHeader?: string;
    authHeader?: string;
  }): {
    ok: boolean;
    authMethod?: 'cookie' | 'bearer';
    operator?: AuthenticatedOperator;
    error?: string;
  } {
    let signedToken: string | undefined;
    let authMethod: 'cookie' | 'bearer' | undefined;

    if (params.authHeader && params.authHeader.startsWith('Bearer ')) {
      signedToken = params.authHeader.slice('Bearer '.length).trim();
      authMethod = 'bearer';
    } else {
      const cookies = parseCookieHeader(params.cookieHeader);
      if (cookies[SESSION_COOKIE_NAME]) {
        signedToken = cookies[SESSION_COOKIE_NAME];
        authMethod = 'cookie';
      }
    }

    if (!signedToken || !authMethod) {
      return { ok: false, error: 'Authentication required. Please sign in.' };
    }

    const rawToken = verifySignedSessionCookie(signedToken, this.sessionSecret);
    if (!rawToken) {
      return { ok: false, error: 'Invalid session signature.' };
    }

    const tokenHash = sha256Hex(rawToken);
    const session = this.repo.getSessionByTokenHash(tokenHash);
    if (!session) {
      return { ok: false, error: 'Session not found or expired.' };
    }
    if (session.revokedAt) {
      return { ok: false, error: 'Session has been revoked.' };
    }
    if (Date.now() > Date.parse(session.expiresAt)) {
      this.repo.revokeSession(session.id);
      return { ok: false, error: 'Session expired. Please sign in again.' };
    }

    const user = this.repo.getUserById(session.userId);
    if (!user || !user.active || user.workspaceId !== session.workspaceId) {
      return { ok: false, error: 'Operator account inactive or mismatched workspace.' };
    }

    // Slide idle session expiration forward within configured session timeout
    const settings = this.repo.getSettings(user.workspaceId);
    const ttlMinutes = Math.max(5, Number(settings.sessionTimeoutMinutes || 30));
    const nowIso = new Date().toISOString();
    const newExp = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
    this.repo.touchSession(session.id, nowIso, newExp);

    return {
      ok: true,
      authMethod,
      operator: {
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          email: user.email,
          role: user.role,
          workspaceId: user.workspaceId,
          active: user.active,
          createdAt: user.createdAt,
          lastLoginAt: user.lastLoginAt,
        },
        session,
      },
    };
  }

  public logout(sessionId: string): void {
    this.repo.revokeSession(sessionId);
  }

  // ==================== AGENT CREDENTIALS ====================

  public issueAgentCredential(params: {
    agentId: string;
    workspaceId: string;
    label?: string;
    revokePrevious?: boolean;
  }): {
    ok: boolean;
    status: number;
    error?: string;
    credential?: PublicAgentCredential;
    rawSecret?: string;
  } {
    const agent = this.repo.getAgent(params.agentId, params.workspaceId);
    if (!agent) {
      return {
        ok: false,
        status: 404,
        error: `Agent "${params.agentId}" not found in workspace "${params.workspaceId}".`,
      };
    }

    if (params.revokePrevious) {
      this.repo.revokeAgentCredentials(params.workspaceId, agent.id);
    }

    const rawSecret = generateSecureToken('tfa_');
    const keyHash = sha256Hex(rawSecret);
    const keyPrefix = rawSecret.slice(0, 12);
    const now = new Date().toISOString();
    const credential = this.repo.createAgentCredential({
      id: `cred_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      agentId: agent.id,
      workspaceId: params.workspaceId,
      label: params.label?.trim() || `${agent.name} Gateway Key`,
      keyPrefix,
      keyHash,
      status: 'ACTIVE',
      createdAt: now,
    });

    return {
      ok: true,
      status: 201,
      credential,
      rawSecret,
    };
  }

  public authenticateAgent(rawKey: string | undefined): {
    ok: boolean;
    status: number;
    error?: string;
    authenticatedAgent?: AuthenticatedAgent;
  } {
    if (!rawKey || !rawKey.trim()) {
      return {
        ok: false,
        status: 401,
        error: 'Missing agent credential header (x-agent-key).',
      };
    }

    const trimmed = rawKey.trim();
    const keyHash = sha256Hex(trimmed);
    const cred = this.repo.getAgentCredentialByHash(keyHash);
    if (!cred) {
      return { ok: false, status: 401, error: 'Invalid agent credential.' };
    }
    if (cred.status !== 'ACTIVE' || cred.revokedAt) {
      return { ok: false, status: 401, error: 'Agent credential has been revoked.' };
    }

    const agent = this.repo.getAgent(cred.agentId, cred.workspaceId);
    if (!agent) {
      return {
        ok: false,
        status: 401,
        error: 'Credential bound to unknown agent or workspace.',
      };
    }
    if (agent.status === 'Suspended') {
      return {
        ok: false,
        status: 403,
        error: `Agent "${agent.name}" is suspended.`,
      };
    }

    this.repo.touchAgentCredentialUsed(cred.id);
    return {
      ok: true,
      status: 200,
      authenticatedAgent: {
        agent,
        credentialId: cred.id,
        keyPrefix: cred.keyPrefix,
        workspaceId: cred.workspaceId,
      },
    };
  }
}
