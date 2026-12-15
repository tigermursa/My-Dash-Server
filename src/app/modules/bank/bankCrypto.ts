import crypto from 'crypto';

/**
 * Bank account-number protection (server-side only).
 *
 * - Encryption: AES-256-GCM with a random 12-byte IV per value.
 *   Stored format: `iv.tag.ciphertext` (each base64url).
 * - Duplicate detection: HMAC-SHA256 blind index of the normalized
 *   number, so plaintext is never stored or compared in the clear.
 * - Key: `BANK_DATA_ENCRYPTION_KEY` env — 32 bytes as 64 hex chars
 *   (preferred) or 44-char base64. Generate with:
 *     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 *   Back the key up securely outside the repo/DB; losing it makes stored
 *   account numbers unrecoverable (balances/history are unaffected).
 * - If the key is missing/invalid, callers must fail closed (503) —
 *   plaintext storage is never used as a fallback.
 * - The full account number is never returned by any API; only the
 *   stored last-4 mask is exposed. Keys never leave the server.
 */

const KEY_ENV = 'BANK_DATA_ENCRYPTION_KEY';
const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;

export const getBankEncryptionKey = (): Buffer | null => {
  const raw = process.env[KEY_ENV]?.trim();
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  try {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length === 32) return buf;
  } catch {
    /* fall through */
  }
  return null;
};

export const isBankEncryptionConfigured = (): boolean =>
  getBankEncryptionKey() !== null;

/** Normalize for hashing/display: digits and letters only, uppercased. */
export const normalizeAccountNumber = (value: string): string =>
  value.replace(/[\s-]/g, '').toUpperCase();

export const encryptAccountNumber = (key: Buffer, normalized: string): string => {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(normalized, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
};

export const decryptAccountNumber = (key: Buffer, stored: string): string | null => {
  try {
    const [ivB64, tagB64, dataB64] = stored.split('.');
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = crypto.createDecipheriv(
      ALGO,
      key,
      Buffer.from(ivB64, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
};

/** HMAC blind index for duplicate detection without storing plaintext. */
export const hashAccountNumber = (key: Buffer, normalized: string): string =>
  crypto.createHmac('sha256', key).update(normalized, 'utf8').digest('hex');

export const last4Of = (normalized: string): string =>
  normalized.slice(-4);
