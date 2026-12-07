import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';

import type { NextRequest } from 'next/server';
import { logger } from '@/lib/logger';
import { getClientIpForRateLimit } from '@/lib/rate-limit';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeEquals(provided: string, expected: string): boolean {
  return timingSafeEqual(digest(provided), digest(expected));
}

const FAILURE_WINDOW_MS = 60_000;
const MAX_FAILURES_PER_WINDOW = 10;
const MIN_CRON_SECRET_LENGTH = 32;
const failuresByClient = new Map<string, { count: number; windowStart: number }>();
let weakSecretWarned = false;

/**
 * The leftmost x-forwarded-for entry is whatever the caller wrote, so a caller
 * brute forcing CRON_SECRET could spend a fresh throttle window per guess
 * simply by changing it. The trusted-proxy-aware resolution is the one the rate
 * limiter uses, and it is the same question.
 */
function clientKey(request: Pick<Request, 'headers'>): string {
  return getClientIpForRateLimit(request as NextRequest);
}

function isThrottled(key: string, now: number): boolean {
  const entry = failuresByClient.get(key);
  if (!entry) return false;
  if (now - entry.windowStart > FAILURE_WINDOW_MS) {
    failuresByClient.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES_PER_WINDOW;
}

function recordFailure(key: string, now: number): void {
  if (failuresByClient.size > 10_000) {
    for (const [existing, entry] of failuresByClient) {
      if (now - entry.windowStart > FAILURE_WINDOW_MS) failuresByClient.delete(existing);
    }
  }
  const entry = failuresByClient.get(key);
  if (!entry || now - entry.windowStart > FAILURE_WINDOW_MS) {
    failuresByClient.set(key, { count: 1, windowStart: now });
    return;
  }
  entry.count += 1;
}

export function resetCronAuthThrottleForTests(): void {
  failuresByClient.clear();
  weakSecretWarned = false;
}

export function verifyCronRequest(request: Pick<Request, 'headers'>): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env['CRON_SECRET'];

  if (cronSecret) {
    if (cronSecret.length < MIN_CRON_SECRET_LENGTH && !weakSecretWarned) {
      weakSecretWarned = true;
      logger.warn(
        { length: cronSecret.length, minimum: MIN_CRON_SECRET_LENGTH },
        'CRON_SECRET is shorter than the recommended minimum; rotate it to a longer random value',
      );
    }
    const key = clientKey(request);
    const now = Date.now();
    if (isThrottled(key, now)) {
      logger.warn({ client: key }, 'cron auth throttled · too many failed secrets from one client');
      return false;
    }
    const accepted = constantTimeEquals(authHeader ?? '', `Bearer ${cronSecret}`);
    if (accepted) failuresByClient.delete(key);
    else recordFailure(key, now);
    return accepted;
  }

  // No secret means no caller can be told apart from any other: the server
  // cannot see the peer address, and the Host header is the client's to write.
  // Local runs set CRON_SECRET like every other environment.
  logger.error(
    { nodeEnv: process.env['NODE_ENV'], vercelEnv: process.env['VERCEL_ENV'] },
    'CRON_SECRET not set · denying request',
  );
  return false;
}
