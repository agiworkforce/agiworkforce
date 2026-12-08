import type { Request, Response, NextFunction } from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { resolveClientKey } from '../client-ip.js';
import { logger } from '../logger.js';
import { createCredentialLockout, type LockoutStatus } from './credentialLockout.js';

const ADMIN_API_KEY = process.env['ADMIN_API_KEY'];

const adminLockout = createCredentialLockout('admin_api_key');

const COMPARE_KEY = randomBytes(32);

function secureCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ha = createHmac('sha256', COMPARE_KEY).update(a).digest();
  const hb = createHmac('sha256', COMPARE_KEY).update(b).digest();
  return timingSafeEqual(ha, hb);
}

function presentedAdminKey(req: Request): string | undefined {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const xApiKey = req.headers['x-api-key'];
  return (Array.isArray(xApiKey) ? xApiKey[0] : xApiKey) || undefined;
}

export function refuseLockedOut(res: Response, status: Extract<LockoutStatus, { locked: true }>) {
  res.setHeader('Retry-After', String(status.retryAfter));
  res.status(429).json({
    error: 'TOO_MANY_AUTH_FAILURES',
    message: 'Too many authentication failures. Please try again later.',
    retryAfter: status.retryAfter,
  });
}

/**
 * True when the request presents a credential already served from its address.
 * The admin limiters give only such a caller its own bucket; anything else,
 * the valid key on first use included, is charged to the address, so the
 * limiter never compares a key and its answer reveals nothing about a guess.
 */
export function isServedAdminCaller(req: Request): boolean {
  const ip = resolveClientKey(req);
  return ip !== null && adminLockout.wasServed(ip, presentedAdminKey(req));
}

export function adminAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const ip = resolveClientKey(req);
  if (ip === null) {
    res.status(403).json({
      error: 'CLIENT_ADDRESS_UNKNOWN',
      message: 'The client address could not be established.',
    });
    return;
  }

  if (!ADMIN_API_KEY) {
    logger.warn({ ip }, 'Admin endpoint accessed but ADMIN_API_KEY not configured');
    res.status(503).json({
      error: 'ADMIN_NOT_CONFIGURED',
      message: 'Admin endpoints are not configured.',
    });
    return;
  }

  const apiKey = presentedAdminKey(req);
  const lockoutStatus = adminLockout.status(ip);
  if (lockoutStatus.locked && !adminLockout.wasServed(ip, apiKey)) {
    refuseLockedOut(res, lockoutStatus);
    return;
  }

  if (apiKey && secureCompare(apiKey, ADMIN_API_KEY)) {
    adminLockout.recordServed(ip, apiKey);
    next();
    return;
  }

  adminLockout.recordFailure(ip);
  if (!apiKey) {
    logger.warn({ ip }, 'Admin auth failed: no API key provided');
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'API key required. Use Authorization: Bearer <key> or X-API-Key header.',
    });
    return;
  }

  logger.warn({ ip }, 'Admin auth failed: invalid API key');
  res.status(401).json({
    error: 'UNAUTHORIZED',
    message: 'Invalid API key.',
  });
}

export function isAdminEnabled(): boolean {
  return Boolean(ADMIN_API_KEY);
}

export function cleanupAuthFailures(): void {
  adminLockout.cleanup();
}
