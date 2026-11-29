import crypto from 'node:crypto';

export class EncryptionConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncryptionConfigError';
  }
}

export class PayloadDecryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PayloadDecryptionError';
  }
}

export interface EncryptedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  keyId: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

/**
 * Recursively sorts object keys for deterministic canonical hashing and idempotency matching.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalJsonStringify(item)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  return (
    '{' +
    sortedKeys
      .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
      .join(',') +
    '}'
  );
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function hmacSha256Hex(secret: string, input: string): string {
  return crypto.createHmac('sha256', secret).update(input, 'utf8').digest('hex');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateSecureToken(prefix = ''): string {
  const randomPart = crypto.randomBytes(32).toString('base64url');
  return prefix ? `${prefix}${randomPart}` : randomPart;
}

/**
 * Hashes a user password using Node's built-in scrypt with a random 16-byte salt.
 * Output format: scrypt$<N>$<r>$<p>$<saltHex>$<hashHex>
 */
export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const N = 16384;
  const r = 8;
  const p = 1;
  const derived = crypto.scryptSync(password, salt, 64, { N, r, p }).toString('hex');
  return `scrypt$${N}$${r}$${p}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function parseEncryptionKey(rawKey: string | undefined): Buffer {
  if (!rawKey || !rawKey.trim()) {
    throw new EncryptionConfigError(
      'TOOLFENCE_ENCRYPTION_KEY is not configured; refusing plaintext fallback for sensitive payloads.'
    );
  }
  const trimmed = rawKey.trim();
  let keyBuf: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    keyBuf = Buffer.from(trimmed, 'hex');
  } else {
    keyBuf = Buffer.from(trimmed, 'base64');
  }
  if (keyBuf.length !== 32) {
    throw new EncryptionConfigError(
      'TOOLFENCE_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex characters or 44-char base64).'
    );
  }
  return keyBuf;
}

export function resolveRuntimeEncryptionKey(options?: { allowEphemeralDev?: boolean }): {
  key: Buffer;
  keyId: string;
  ephemeral: boolean;
} {
  const envKey = process.env.TOOLFENCE_ENCRYPTION_KEY;
  if (envKey && envKey.trim()) {
    const key = parseEncryptionKey(envKey);
    return {
      key,
      keyId: sha256Hex(key.toString('hex')).slice(0, 12),
      ephemeral: false,
    };
  }
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd && options?.allowEphemeralDev) {
    const key = crypto.randomBytes(32);
    return {
      key,
      keyId: sha256Hex(key.toString('hex')).slice(0, 12),
      ephemeral: true,
    };
  }
  throw new EncryptionConfigError(
    'TOOLFENCE_ENCRYPTION_KEY must be provided in production or strict encryption mode.'
  );
}

export function encryptSensitivePayload(
  plaintext: string,
  key: Buffer,
  aadContext: string
): string {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new EncryptionConfigError('Valid 32-byte AES-256-GCM encryption key is required.');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'aes-256-gcm',
    keyId: sha256Hex(key.toString('hex')).slice(0, 12),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
  return JSON.stringify(envelope);
}

export function decryptSensitivePayload(
  envelopeJson: string,
  key: Buffer,
  aadContext: string
): string {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new EncryptionConfigError('Valid 32-byte AES-256-GCM decryption key is required.');
  }
  let parsed: EncryptedEnvelope;
  try {
    parsed = JSON.parse(envelopeJson) as EncryptedEnvelope;
  } catch {
    throw new PayloadDecryptionError('Encrypted payload envelope is malformed or not valid JSON.');
  }
  if (
    !parsed ||
    parsed.v !== 1 ||
    parsed.alg !== 'aes-256-gcm' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.tag !== 'string' ||
    typeof parsed.ciphertext !== 'string'
  ) {
    throw new PayloadDecryptionError('Encrypted payload envelope is missing required AES-256-GCM fields.');
  }

  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(parsed.iv, 'base64')
    );
    decipher.setAAD(Buffer.from(aadContext, 'utf8'));
    decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw new PayloadDecryptionError(
      'Failed to decrypt or authenticate sensitive payload (wrong key, tampered ciphertext, or AAD mismatch).'
    );
  }
}
