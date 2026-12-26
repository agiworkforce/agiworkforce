import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const limiter = vi.hoisted(() => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: limiter.withRateLimit,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn(async () => ({ userId: 'operator_1' })) }));
const auth = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(async () => ({ userId: 'operator_1' })),
  assertAccountActive: vi.fn(async () => {}),
}));
vi.mock('@/lib/api-auth', () => auth);
vi.mock('@/lib/server/account-security/gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  assertAccountSecurity: vi.fn(async () => undefined),
  isPasskeyRequiredError: vi.fn(() => false),
  PasskeyRequiredError: class PasskeyRequiredError extends Error {},
  subjectSessionPassesAccountSecurity: vi.fn(async () => true),
}));

const audits = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  logSecurityEvent: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(async (event: Record<string, unknown>) => {
    audits.push(event);
  }),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(),
}));

const db = vi.hoisted(() => {
  const handle = {
    query: vi.fn(async () => []),
    execute: vi.fn(async () => 0),
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(handle)),
  };
  return handle;
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => db,
}));

const stepUp = vi.hoisted(() => ({ requireStepUp: vi.fn(async () => ({})) }));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireStepUp: stepUp.requireStepUp,
}));

const alerts = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock('@/lib/support/notifications/after-response', () => ({
  dispatchSupportNotificationsAfterResponse: alerts.dispatch,
}));

const storage = vi.hoisted(() => ({ getPrivateObject: vi.fn() }));
vi.mock('@/lib/server/object-storage', () => storage);

const metrics = vi.hoisted(() => ({
  previewBulkUsageReset: vi.fn(),
  resetAllUsersUsage: vi.fn(),
  grantBonusCredits: vi.fn(),
  resetUserUsage: vi.fn(),
  readOperatorOverview: vi.fn(),
  readRecentUsers: vi.fn(),
}));
const inbox = vi.hoisted(() => ({ readFeedbackInbox: vi.fn() }));
vi.mock('@/features/admin/services/feedback-inbox', () => inbox);
vi.mock('@/features/admin/services/operator-metrics', () => metrics);

const feedback = vi.hoisted(() => ({
  setFeedbackTriageStatus: vi.fn(),
  openTicketFromFeedback: vi.fn(),
}));
vi.mock('@/features/admin/services/founder-feedback', () => feedback);

const accounts = vi.hoisted(() => ({
  MAX_OPERATOR_RESETS_PER_GRANT: 10,
  lookupFounderAccount: vi.fn(),
  listResetPromotionOptions: vi.fn(),
  grantOperatorBankedResets: vi.fn(),
  applyBankedResetForAccount: vi.fn(),
}));
vi.mock('@/features/admin/services/founder-accounts', () => accounts);

const kpis = vi.hoisted(() => ({ readFounderKpis: vi.fn() }));
vi.mock('@/features/admin/services/founder-kpis', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...kpis,
}));

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';

process.env[PLATFORM_ADMIN_ENV_VAR] = 'operator_1';

import { NextRequest } from 'next/server';
import {
  grantBankedResetResource,
  spendBankedResetResource,
} from '@/features/admin/lib/step-up-resources';
import { recordAuditEvent } from '@/lib/security-audit';
import { GET, POST } from '../route';

type GateModule = typeof import('@/lib/server/account-security/gate');
type SecurityAuditModule = typeof import('@/lib/security-audit');

function get(query: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/operator?${query}`);
}

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/operator', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const FEEDBACK_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

beforeEach(() => {
  audits.length = 0;
  vi.clearAllMocks();
  auth.getClerkAuthUser.mockResolvedValue({ userId: 'operator_1' });
  inbox.readFeedbackInbox.mockResolvedValue({
    feedback: [
      { id: FEEDBACK_ID, userId: 'user_1' },
      { id: 'f2', userId: null },
    ],
    nextCursor: null,
  });
});

describe('staff access to user content is audited', () => {
  it('records a data_accessed event when the feedback inbox is read', async () => {
    const res = await GET(get('view=feedback'));
    expect(res.status).toBe(200);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      userId: 'operator_1',
      eventType: 'data_accessed',
      detail: { resourceType: 'feedback', count: 2, actorRole: 'platform_admin' },
    });
  });

  it('records a data_accessed event for each screenshot opened', async () => {
    storage.getPrivateObject.mockResolvedValue({
      data: Buffer.from('png'),
      contentType: 'image/png',
    });
    const res = await GET(get('view=feedback-screenshot&key=feedback%2Fuser_1%2Fshot.png'));
    expect(res.status).toBe(200);
    expect(audits[0]).toMatchObject({
      eventType: 'data_accessed',
      detail: {
        resourceType: 'feedback_screenshot',
        resourceId: 'feedback/user_1/shot.png',
        actorRole: 'platform_admin',
      },
    });
  });

  it.each([
    ['feedback', 'admin-feedback'],
    ['feedback-screenshot&key=feedback%2Fuser_1%2Fshot.png', 'admin-feedback'],
    ['account&q=a%40example.com', 'admin-operator'],
  ])('counts a read of %s against %s', async (view, bucket) => {
    await GET(get(`view=${view}`));
    expect(limiter.withRateLimit).toHaveBeenLastCalledWith(expect.anything(), bucket);
  });

  it('records a data_accessed event naming the account looked up', async () => {
    accounts.lookupFounderAccount.mockResolvedValue({ id: 'user_1', email: 'a@example.com' });
    accounts.listResetPromotionOptions.mockResolvedValue([]);
    const res = await GET(get('view=account&q=a%40example.com'));
    expect(res.status).toBe(200);
    expect(audits[0]).toMatchObject({
      eventType: 'data_accessed',
      detail: {
        resourceType: 'account',
        resourceId: 'user_1',
        targetUserId: 'user_1',
        scope: 'full',
        actorRole: 'platform_admin',
      },
    });
  });

  it.each([
    ['feedback'],
    ['feedback-screenshot&key=feedback%2Fuser_1%2Fshot.png'],
    ['account&q=a%40example.com'],
    ['users'],
  ])('answers nothing a user sent for %s when its audit row cannot be written', async (view) => {
    const sent = 'reporter@example.com';
    const actual = await vi.importActual<SecurityAuditModule>('@/lib/security-audit');
    vi.mocked(recordAuditEvent).mockImplementationOnce(actual.recordAuditEvent);
    db.execute.mockRejectedValueOnce(new Error('No space left on device'));
    inbox.readFeedbackInbox.mockResolvedValue({ feedback: [{ id: 'f1', email: sent }] });
    storage.getPrivateObject.mockResolvedValue({ data: Buffer.from(sent), contentType: null });
    accounts.lookupFounderAccount.mockResolvedValue({ id: 'user_1', email: sent });
    metrics.readRecentUsers.mockResolvedValue([{ id: 'user_1', email: sent }]);
    const res = await GET(get(`view=${view}`));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain(sent);
  });

  it('audits nothing and answers 404 when the lookup finds no account', async () => {
    accounts.lookupFounderAccount.mockResolvedValue(null);
    const res = await GET(get('view=account&q=nobody'));
    expect(res.status).toBe(404);
    expect(audits).toHaveLength(0);
  });

  it('refuses a non-admin before reading anything', async () => {
    auth.getClerkAuthUser.mockResolvedValue({ userId: 'someone_else' });
    const res = await GET(get('view=feedback'));
    expect(res.status).toBe(404);
    expect(inbox.readFeedbackInbox).not.toHaveBeenCalled();
  });
});

describe('feedback triage', () => {
  it('sets a status and audits the old and new value', async () => {
    feedback.setFeedbackTriageStatus.mockResolvedValue({
      feedbackId: FEEDBACK_ID,
      previous: 'new',
      status: 'resolved',
      triagedAt: '2026-11-30T00:00:00.000Z',
    });
    const res = await POST(
      post({ action: 'feedback-status', feedbackId: FEEDBACK_ID, status: 'resolved' }),
    );
    expect(res.status).toBe(200);
    expect(feedback.setFeedbackTriageStatus).toHaveBeenCalledWith(
      FEEDBACK_ID,
      'resolved',
      'operator_1',
    );
    expect(audits[0]).toMatchObject({
      eventType: 'admin_policy_changed',
      detail: {
        resourceType: 'feedback',
        resourceId: FEEDBACK_ID,
        changesBefore: ['new'],
        changesAfter: ['resolved'],
      },
    });
  });

  it('refuses an unknown status', async () => {
    const res = await POST(
      post({ action: 'feedback-status', feedbackId: FEEDBACK_ID, status: 'done' }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(feedback.setFeedbackTriageStatus).not.toHaveBeenCalled();
  });

  it('opens a ticket from feedback and audits the link', async () => {
    feedback.openTicketFromFeedback.mockResolvedValue({
      feedbackId: FEEDBACK_ID,
      ticketId: 'ticket_1',
      created: true,
      targetUserId: 'user_1',
      previous: 'new',
    });
    const res = await POST(post({ action: 'feedback-ticket', feedbackId: FEEDBACK_ID }));
    expect(res.status).toBe(200);
    expect(alerts.dispatch).toHaveBeenCalledTimes(1);
    expect(audits[0]).toMatchObject({
      detail: {
        resourceType: 'feedback',
        resourceId: FEEDBACK_ID,
        targetUserId: 'user_1',
        status: 'ticket_opened',
      },
    });
  });
});

describe('banked resets', () => {
  it('needs a reason before giving resets', async () => {
    const res = await POST(
      post({ action: 'grant-banked-reset', userId: 'user_1', promotionId: 'goodwill', count: 1 }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(accounts.grantOperatorBankedResets).not.toHaveBeenCalled();
  });

  it('gives resets and audits how many, from which promotion, to whom', async () => {
    accounts.grantOperatorBankedResets.mockResolvedValue({
      granted: 2,
      expiresAt: '2026-12-30T00:00:00.000Z',
      referenceId: 'operator-1',
    });
    const res = await POST(
      post({
        action: 'grant-banked-reset',
        userId: 'user_1',
        promotionId: 'goodwill',
        count: 2,
        reason: 'Outage on 29 November',
      }),
    );
    expect(res.status).toBe(200);
    expect(accounts.grantOperatorBankedResets).toHaveBeenCalledWith(
      { userId: 'user_1', promotionId: 'goodwill', count: 2 },
      db,
    );
    expect(stepUp.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.usage_reset',
        resourceId: grantBankedResetResource('user_1', 'goodwill', 2),
      }),
    );
    expect(audits[0]).toMatchObject({
      eventType: 'usage_limit_reset_applied',
      detail: {
        targetUserId: 'user_1',
        resourceId: 'goodwill',
        count: 2,
        status: 'granted',
        actorRole: 'platform_admin',
        changesBefore: ['banked_resets_granted=0'],
        changesAfter: ['banked_resets_granted=2'],
      },
    });
  });

  it('uses a reset for the account and audits the outcome, including a refusal', async () => {
    accounts.applyBankedResetForAccount.mockResolvedValue({
      status: 'refused',
      reason: 'no_reset',
    });
    const res = await POST(post({ action: 'use-banked-reset', userId: 'user_1' }));
    expect(res.status).toBe(200);
    expect(stepUp.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.usage_reset',
        resourceId: spendBankedResetResource('user_1'),
      }),
    );
    await expect(res.json()).resolves.toMatchObject({ status: 'refused', reason: 'no_reset' });
    expect(audits[0]).toMatchObject({
      eventType: 'usage_limit_reset_applied',
      outcome: 'denied',
      detail: {
        targetUserId: 'user_1',
        status: 'refused',
        reason: 'no_reset',
        actorRole: 'platform_admin',
      },
    });
  });
});

describe('founder KPI row', () => {
  it('answers view=kpis with the KPI reader and no user data access event', async () => {
    const row = { windowDays: 30, signups: { state: 'empty' } };
    kpis.readFounderKpis.mockResolvedValue(row);
    audits.length = 0;

    const response = await GET(get('view=kpis'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ kpis: row });
    expect(kpis.readFounderKpis).toHaveBeenCalledTimes(1);
    expect(audits).toEqual([]);
  });

  it('refuses view=kpis to a non-admin with 404', async () => {
    auth.getClerkAuthUser.mockResolvedValueOnce({ userId: 'someone_else' });
    const response = await GET(get('view=kpis'));
    expect(response.status).toBe(404);
    expect(kpis.readFounderKpis).not.toHaveBeenCalled();
  });
});
