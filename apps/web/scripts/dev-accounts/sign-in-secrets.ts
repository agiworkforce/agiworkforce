import { createHmac } from 'node:crypto';

/**
 * A test account's password and authenticator secret, worked out from the development
 * instance's own Clerk key. Whoever can seed the accounts can read them with `list`,
 * nobody has to keep them, and none is written in the repository.
 */

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASSWORD_LENGTH = 20;
const TOTP_STEP_MS = 30_000;
const TOTP_SECRET_BYTES = 20;

function derive(clerkSecretKey: string, name: string, purpose: string): Buffer {
  return createHmac('sha256', clerkSecretKey).update(`agi-dev-account:${purpose}:${name}`).digest();
}

export function devAccountPassword(clerkSecretKey: string, name: string): string {
  return derive(clerkSecretKey, name, 'password').toString('hex').slice(0, PASSWORD_LENGTH);
}

function base32Encode(bytes: Buffer): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((group) => BASE32[Number.parseInt(group.padEnd(5, '0'), 2)])
    .join('');
}

export function devAccountTotpSecret(clerkSecretKey: string, name: string): string {
  return base32Encode(derive(clerkSecretKey, name, 'totp').subarray(0, TOTP_SECRET_BYTES));
}

function base32Decode(secret: string): Buffer {
  const clean = secret.replace(/=+$/u, '').replace(/\s+/gu, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error('The TOTP secret is not base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 with the authenticator defaults: SHA-1, 30-second steps, six digits. */
export function totpCode(secret: string, nowMs = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(nowMs / TOTP_STEP_MS)));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}
