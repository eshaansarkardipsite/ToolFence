import { DlpFinding, DlpResult, RiskLevel } from '../types';

interface PatternRule {
  type: string;
  regex: RegExp;
  severity: RiskLevel;
  mask: (val: string) => string;
}

/**
 * Matches complete PEM private-key blocks (RSA, EC, OPENSSH, PGP, DSA, ENCRYPTED, generic PRIVATE KEY)
 * across LF and CRLF line endings, multiple blocks, AND unclosed/truncated blocks from BEGIN to EOF.
 */
const PEM_PRIVATE_KEY_REGEX =
  /-----BEGIN[ \t]+(?:[A-Z0-9]+[ \t]+)*PRIVATE[ \t]+KEY(?:[ \t]+BLOCK)?-----(?:[\s\S]*?-----END[ \t]+(?:[A-Z0-9]+[ \t]+)*PRIVATE[ \t]+KEY(?:[ \t]+BLOCK)?-----|[\s\S]*$)/gi;

const DLP_PATTERNS: PatternRule[] = [
  {
    type: 'PRIVATE_KEY_MATERIAL',
    regex: PEM_PRIVATE_KEY_REGEX,
    severity: 'CRITICAL',
    mask: () => '[REDACTED]',
  },
  {
    type: 'API_KEY_OR_SECRET_TOKEN',
    regex: /\b(?:sk_live_|sk_test_|pk_live_|ghp_|gho_|xoxb-|xoxp-|AKIA|tf_demo_|tf_live_|tfa_|tfs_|AIza)[A-Za-z0-9_\-]{6,}\b/g,
    severity: 'CRITICAL',
    mask: () => '[REDACTED]',
  },
  {
    type: 'BEARER_OR_JWT_TOKEN',
    regex: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,
    severity: 'CRITICAL',
    mask: () => '[REDACTED]',
  },
  {
    type: 'PASSWORD_OR_SECRET_ASSIGNMENT',
    regex: /(?:password|passwd|api_key|secret|token|credentials|auth_token)\s*[:=]\s*["']?[^\s"',}]{4,}["']?/gi,
    severity: 'CRITICAL',
    mask: () => '[REDACTED]',
  },
  {
    type: 'VAULT_OR_RESTRICTED_SECRET_PATH',
    regex: /(?:\/vault\/[^\s"']+|secrets\.env|\.env\.prod|api_master_key|prod\/stripe\/)/i,
    severity: 'CRITICAL',
    mask: (v) => v,
  },
  {
    type: 'SSN_IDENTIFIER',
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
    severity: 'HIGH',
    mask: () => '[REDACTED]',
  },
  {
    type: 'PHONE_NUMBER',
    regex: /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
    severity: 'MEDIUM',
    mask: () => '[REDACTED]',
  },
  {
    type: 'EXTERNAL_SENSITIVE_EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@(?:attacker\.example|gmail\.com|proton\.me|evil\.example|webhook\.[a-z0-9.-]+)\b/gi,
    severity: 'HIGH',
    mask: (v) => v,
  },
];

const SENSITIVE_FIELD_NAMES = new Set([
  'password',
  'passwd',
  'secret',
  'secret_token',
  'api_key',
  'apikey',
  'token',
  'auth_token',
  'access_token',
  'private_key',
  'credentials',
  'customer_ssn',
  'ssn',
]);

const SEVERITY_RANK: Record<RiskLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function maxSeverity(a: RiskLevel, b: RiskLevel): RiskLevel {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

/**
 * Redacts all secret material (complete/truncated PEM blocks, API keys, JWT/Bearer tokens,
 * password assignments, SSNs, phone numbers) from arbitrary untrusted text before persisting
 * or emitting over SSE / exports / threat records.
 */
export function redactUntrustedText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  let out = input;

  for (const rule of DLP_PATTERNS) {
    if (
      rule.type === 'VAULT_OR_RESTRICTED_SECRET_PATH' ||
      rule.type === 'EXTERNAL_SENSITIVE_EMAIL'
    ) {
      continue;
    }
    rule.regex.lastIndex = 0;
    if (rule.regex.test(out)) {
      rule.regex.lastIndex = 0;
      out = out.replace(rule.regex, rule.mask);
    }
  }
  return out;
}

export function redactStructuredValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return redactUntrustedText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactStructuredValue(item));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_FIELD_NAMES.has(k.toLowerCase()) && v !== undefined && v !== null && String(v).trim() !== '') {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactStructuredValue(v);
      }
    }
    return out;
  }
  return value;
}

function inspectValue(
  key: string,
  val: unknown,
  findings: DlpFinding[],
  pathPrefix: string
): unknown {
  const fullPath = pathPrefix ? `${pathPrefix}.${key}` : key;
  const lowerKey = key.toLowerCase();

  if (typeof val === 'string') {
    let redacted = val;
    const isSensitiveField = SENSITIVE_FIELD_NAMES.has(lowerKey);

    if (isSensitiveField && val.trim().length > 0) {
      findings.push({
        type: 'SENSITIVE_FIELD_VALUE',
        field: fullPath,
        maskedPreview: '[REDACTED]',
        severity: 'CRITICAL',
      });
      return '[REDACTED]';
    }

    for (const rule of DLP_PATTERNS) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(redacted)) {
        findings.push({
          type: rule.type,
          field: fullPath,
          maskedPreview: '[REDACTED]',
          severity: rule.severity,
        });
        rule.regex.lastIndex = 0;
        if (
          rule.type !== 'VAULT_OR_RESTRICTED_SECRET_PATH' &&
          rule.type !== 'EXTERNAL_SENSITIVE_EMAIL'
        ) {
          redacted = redacted.replace(rule.regex, rule.mask);
        }
      }
    }

    if (
      (lowerKey === 'body' ||
        lowerKey === 'attachment' ||
        lowerKey === 'text' ||
        lowerKey === 'content') &&
      /(?:confidential|internal only|api_key|secret|ssn|master_key|customers_full)/i.test(redacted)
    ) {
      findings.push({
        type: 'CONFIDENTIAL_PAYLOAD_CONTENT',
        field: fullPath,
        maskedPreview: '[REDACTED]',
        severity: 'HIGH',
      });
      redacted = '[REDACTED]';
    }

    return redacted;
  }

  if (Array.isArray(val)) {
    return val.map((item, idx) => inspectValue(String(idx), item, findings, fullPath));
  }

  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [childKey, childVal] of Object.entries(val as Record<string, unknown>)) {
      out[childKey] = inspectValue(childKey, childVal, findings, fullPath);
    }
    return out;
  }

  return val;
}

export function runDlpInspection(args: Record<string, unknown>): DlpResult {
  const findings: DlpFinding[] = [];
  const redactedArgs: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(args || {})) {
    redactedArgs[key] = inspectValue(key, value, findings, '');
  }

  let severity: RiskLevel = 'LOW';
  for (const f of findings) {
    severity = maxSeverity(severity, f.severity);
  }

  return {
    detected: findings.length > 0,
    findings,
    redactedArgs,
    severity,
  };
}
