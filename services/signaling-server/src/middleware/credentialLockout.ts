import { createHmac, randomBytes } from 'node:crypto';
import {
  AUTH_FAILURE_WINDOW_MS_DEFAULT,
  AUTH_LOCKOUT_DURATION_MS_DEFAULT,
  MAX_AUTH_FAILURES_DEFAULT,
} from '../constants.js';
import { envPositiveInteger } from '../env.js';
import { logger } from '../logger.js';

const MAX_AUTH_FAILURES = envPositiveInteger('MAX_AUTH_FAILURES', MAX_AUTH_FAILURES_DEFAULT);

const AUTH_LOCKOUT_DURATION_MS = envPositiveInteger(
  'AUTH_LOCKOUT_DURATION_MS',
  AUTH_LOCKOUT_DURATION_MS_DEFAULT,
);

const AUTH_FAILURE_WINDOW_MS = envPositiveInteger(
  'AUTH_FAILURE_WINDOW_MS',
  AUTH_FAILURE_WINDOW_MS_DEFAULT,
);

const MAX_TRACKED_ADDRESSES = 10_000;
const TRACKED_ADDRESSES_AFTER_TRIM = 5_000;

interface FailureEntry {
  failures: number;
  firstFailure: number;
  lockedUntil: number | null;
}

export type LockoutStatus = { locked: false } | { locked: true; retryAfter: number };

export interface CredentialLockout {
  status(address: string): LockoutStatus;
  /**
   * A locked address is refused before its credential is compared, except for a
   * credential already served from that address: a lockout that a correct
   * credential could pass would answer every guess, so a credential first
   * presented during a lock is refused whatever its value.
   */
  admits(address: string, credential: string | undefined): boolean;
  recordFailure(address: string): void;
  recordServed(address: string, credential: string): void;
  wasServed(address: string, credential: string | undefined): boolean;
  cleanup(): void;
}

/**
 * Failed-credential lockout per client address for one credential (the admin
 * key or the internal secret). Credentials are held only as keyed fingerprints.
 */
export function createCredentialLockout(name: string): CredentialLockout {
  const failures = new Map<string, FailureEntry>();
  const served = new Map<string, Map<string, number>>();
  const fingerprintKey = randomBytes(32);

  const fingerprint = (credential: string): string =>
    createHmac('sha256', fingerprintKey).update(credential).digest('base64');

  const status = (address: string): LockoutStatus => {
    const entry = failures.get(address);
    if (!entry?.lockedUntil) return { locked: false };
    const now = Date.now();
    if (entry.lockedUntil <= now) {
      failures.delete(address);
      return { locked: false };
    }
    return { locked: true, retryAfter: Math.ceil((entry.lockedUntil - now) / 1000) };
  };

  const wasServed = (address: string, credential: string | undefined): boolean => {
    if (!credential) return false;
    const servedAt = served.get(address)?.get(fingerprint(credential));
    return servedAt !== undefined && Date.now() - servedAt <= AUTH_FAILURE_WINDOW_MS;
  };

  return {
    status,
    wasServed,
    admits: (address, credential) => !status(address).locked || wasServed(address, credential),
    recordFailure(address) {
      const now = Date.now();
      let entry = failures.get(address);
      if (!entry || now - entry.firstFailure > AUTH_FAILURE_WINDOW_MS) {
        entry = { failures: 1, firstFailure: now, lockedUntil: null };
      } else {
        entry.failures++;
      }
      if (entry.failures >= MAX_AUTH_FAILURES && !entry.lockedUntil) {
        entry.lockedUntil = now + AUTH_LOCKOUT_DURATION_MS;
        logger.warn(
          { ip: address, failures: entry.failures, credential: name },
          'Address locked out after failed credentials',
        );
      }
      failures.set(address, entry);
    },
    recordServed(address, credential) {
      if (!status(address).locked) failures.delete(address);
      const byAddress = served.get(address) ?? new Map<string, number>();
      byAddress.set(fingerprint(credential), Date.now());
      served.set(address, byAddress);
    },
    cleanup() {
      const now = Date.now();
      for (const [address, byAddress] of served.entries()) {
        for (const [print, servedAt] of byAddress.entries()) {
          if (now - servedAt > AUTH_FAILURE_WINDOW_MS) byAddress.delete(print);
        }
        if (byAddress.size === 0) served.delete(address);
      }
      for (const [address, entry] of failures.entries()) {
        if (
          now - entry.firstFailure > AUTH_FAILURE_WINDOW_MS &&
          (!entry.lockedUntil || entry.lockedUntil <= now)
        ) {
          failures.delete(address);
        }
      }
      if (failures.size > MAX_TRACKED_ADDRESSES) {
        const oldest = [...failures.entries()]
          .sort((a, b) => a[1].firstFailure - b[1].firstFailure)
          .slice(0, failures.size - TRACKED_ADDRESSES_AFTER_TRIM);
        for (const [address] of oldest) failures.delete(address);
      }
    },
  };
}
