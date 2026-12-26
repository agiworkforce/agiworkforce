import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type NextServerModule = typeof import('next/server');
type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type AppealsModule = typeof import('@/lib/support/tickets/appeals');

/**
 * The two forms a locked-out person sends without a session. The answer says "received"
 * only for a request that is stored, takes the same time whoever it names, and leaves the
 * emails for afterwards.
 */
const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  submitSignedOutAppeal: vi.fn(),
  submitAccountRecoveryRequest: vi.fn(),
  dispatchAfterResponse: vi.fn(),
  recordAuditEvent: vi.fn(async () => undefined),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: mocks.after,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ getSuspendedAccountUser: mocks.getSuspendedAccountUser }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/security/bot-challenge', () => ({
  requireHumanCaller: vi.fn(async () => undefined),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/support/notifications/after-response', () => ({
  dispatchSupportNotificationsAfterResponse: mocks.dispatchAfterResponse,
}));
vi.mock('@/lib/support/tickets/appeals', async (importOriginal) => ({
  ...(await importOriginal<AppealsModule>()),
  submitSignedOutAppeal: mocks.submitSignedOutAppeal,
}));
vi.mock('@/lib/support/tickets/recovery', () => ({
  submitAccountRecoveryRequest: mocks.submitAccountRecoveryRequest,
}));

import { createError } from '@/lib/errors';
import { POST as APPEAL } from '../appeal/route';
import { POST as RECOVERY } from '../recovery/route';
import { STEADY_ANSWER_MS } from '../steady-answer';

function post(path: string, body: unknown): NextRequest {
  return new NextRequest(`https://agiworkforce.com${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const APPEAL_BODY = { email: 'owner@example.com', message: 'Please review my suspension.' };
const RECOVERY_BODY = {
  accountEmail: 'owner@example.com',
  contactEmail: 'me@example.net',
  lost: 'password',
  details: 'The reset email never arrives.',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSuspendedAccountUser.mockRejectedValue(createError.unauthorized());
});

describe.each([
  {
    form: 'appeal',
    send: () => APPEAL(post('/api/support/appeal', APPEAL_BODY)),
    store: mocks.submitSignedOutAppeal,
    stored: { userId: 'user_1', ticketId: 'case-1', sendReceipt: vi.fn(async () => undefined) },
  },
  {
    form: 'recovery request',
    send: () => RECOVERY(post('/api/support/recovery', RECOVERY_BODY)),
    store: mocks.submitAccountRecoveryRequest,
    stored: vi.fn(async () => undefined),
  },
])('a signed-out $form', ({ send, store, stored }) => {
  it('answers received only after it is stored, then alerts the team', async () => {
    store.mockResolvedValue(stored);
    const response = await send();
    expect(response.status).toBe(202);
    expect(store).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchAfterResponse).toHaveBeenCalledTimes(1);
  });

  it('says so when it could not be stored, instead of losing it behind a 202', async () => {
    store.mockRejectedValue(new Error('database down'));
    const response = await send();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).toContain('was not sent');
    expect(mocks.dispatchAfterResponse).not.toHaveBeenCalled();
  });

  it('answers an address with no account the same way and no sooner', async () => {
    store.mockResolvedValue(null);
    const started = performance.now();
    const response = await send();
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toEqual({ received: true });
    expect(performance.now() - started).toBeGreaterThanOrEqual(STEADY_ANSWER_MS - 50);
    expect(mocks.after).not.toHaveBeenCalled();
  });
});
