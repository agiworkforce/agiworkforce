import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibRateLimit = typeof import('@/lib/rate-limit');
type ModuleLibServerStepUpAuth = typeof import('@/lib/server/step-up-auth');
type ModuleTicketStore = typeof import('@/lib/support/tickets/store');
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/services/identity-events');
type ScanModule1 = typeof import('@/lib/server/session-revocation');
type ModuleRefreshTokenFamily = typeof import('@/lib/server/refresh-token-family');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => {
  class TicketNotFoundError extends Error {
    constructor() {
      super('No such ticket');
      this.name = 'TicketNotFoundError';
    }
  }
  return {
    TicketNotFoundError,
    requireCsrfToken: vi.fn(),
    withRateLimit: vi.fn(),
    getClerkAuthUser: vi.fn(),
    assertAccountActive: vi.fn(),
    readTicketForStaff: vi.fn(),
    readEnrolledAt: vi.fn(),
    removeSecondFactor: vi.fn(),
    addEmailAddress: vi.fn(),
    getUser: vi.fn(),
    emitIdentitySecurityEvent: vi.fn(),
    setPrimaryEmailAddress: vi.fn(),
    revokeEveryOtherSession: vi.fn(),
    finishIntentRevocation: vi.fn(),
    revokeDevices: vi.fn(),
    moveBillingEmail: vi.fn(),
    removeEmailAddress: vi.fn(),
    removeLinkedAccount: vi.fn(),
    recordAuditEvent: vi.fn(),
    logSecurityEvent: vi.fn(),
    query: vi.fn(),
    requireStepUp: vi.fn(),
  };
});

vi.mock('@/lib/csrf', () => ({
  generateCsrfToken: vi.fn(),
  getOrCreateAnonSession: vi.fn(),
  getSessionIdFromRequest: vi.fn(),
  isBearerTokenValid: vi.fn(),
  readCookie: vi.fn(),
  resetCsrfCache: vi.fn(),
  validateCsrfFromRequest: vi.fn(),
  verifyCsrfToken: vi.fn(),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibRateLimit>()),
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({
  getCookieSessionAuthUser: vi.fn(),
  getClerkAuthorizedParties: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  getClerkAuthUser: mocks.getClerkAuthUser,
  assertAccountActive: mocks.assertAccountActive,
  getSessionHolder: vi.fn(),
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getIdentityUser: vi.fn(async () => null),
  getIdentityProvider: () => ({
    removeSecondFactor: mocks.removeSecondFactor,
    addEmailAddress: mocks.addEmailAddress,
    getUser: mocks.getUser,
    setPrimaryEmailAddress: mocks.setPrimaryEmailAddress,
    removeEmailAddress: mocks.removeEmailAddress,
    removeLinkedAccount: mocks.removeLinkedAccount,
  }),
}));
vi.mock('@/lib/services/identity-events', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  emitIdentitySecurityEvent: mocks.emitIdentitySecurityEvent,
}));
vi.mock('@/lib/support/tickets/service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  EmptyEscalationSummaryError: class EmptyEscalationSummaryError extends Error {},
  InvalidTicketTransitionError: class InvalidTicketTransitionError extends Error {},
  MAX_ESCALATION_SUMMARY_CHARS: vi.fn(),
  MAX_TICKETS_LISTED: vi.fn(),
  MAX_TICKET_MESSAGE_CHARS: vi.fn(),
  MAX_TICKET_SUBJECT_CHARS: vi.fn(),
  TicketClosedError: class TicketClosedError extends Error {},
  escalateTicket: vi.fn(),
  listStaffTickets: vi.fn(),
  listTickets: vi.fn(),
  moveTicket: vi.fn(),
  readEscalations: vi.fn(),
  readTicket: vi.fn(),
  replyToTicket: vi.fn(),
  replyToTicketAsStaff: vi.fn(),
  TicketNotFoundError: mocks.TicketNotFoundError,
  openTicket: vi.fn(),
}));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerStepUpAuth>()),
  requireStepUp: mocks.requireStepUp,
}));
vi.mock('@/lib/support/tickets/store', async (importOriginal) => ({
  ...(await importOriginal<ModuleTicketStore>()),
  getRecoveryCase: mocks.readTicketForStaff,
}));
vi.mock('@/lib/server/account-security/store', () => ({
  claimUndoCleanup: vi.fn(),
  endUndoCleanup: vi.fn(),
  lockEnrollment: vi.fn(),
  recordUndoCleanupStep: vi.fn(),
  armEnrollmentUndo: vi.fn(),
  cancelRecovery: vi.fn(),
  clearEnrollment: vi.fn(),
  completeHandoffAssertion: vi.fn(),
  createHandoff: vi.fn(),
  deleteCredential: vi.fn(),
  finishRecovery: vi.fn(),
  insertCredential: vi.fn(),
  listCredentials: vi.fn(),
  promotePendingRecoveryKeys: vi.fn(),
  readEnrollment: vi.fn(),
  readEnrollmentUndo: vi.fn(),
  readOpenHandoff: vi.fn(),
  readOrganizationControl: vi.fn(),
  readSessionVerification: vi.fn(),
  recordCredentialUse: vi.fn(),
  recordSessionVerification: vi.fn(),
  replaceChallenge: vi.fn(),
  replaceEnrollmentCode: vi.fn(),
  setHandoffChallenge: vi.fn(),
  signInAddressChangedSince: vi.fn(),
  startRecoveryWithKey: vi.fn(),
  storePendingRecoveryKeys: vi.fn(),
  takeChallenge: vi.fn(),
  takeCompletedHandoff: vi.fn(),
  takeEnrollmentCode: vi.fn(),
  undoEnrollment: vi.fn(),
  readEnrolledAt: mocks.readEnrolledAt,
}));
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: () => ({ query: mocks.query }),
}));
vi.mock('@/lib/server/session-revocation', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  revokeEveryOtherSession: mocks.revokeEveryOtherSession,
  finishIntentRevocation: mocks.finishIntentRevocation,
}));
vi.mock('@/lib/services/billing-account-email', () => ({
  moveBillingEmail: mocks.moveBillingEmail,
}));
vi.mock('@/lib/server/refresh-token-family', async (importOriginal) => ({
  ...(await importOriginal<ModuleRefreshTokenFamily>()),
  revokeEveryDeviceRefreshCredential: mocks.revokeDevices,
}));
vi.mock('@/lib/security-audit', () => ({
  BLOCK_APPEAL_PATH: '/support',
  auditEnvelopeFields: vi.fn(),
  auditRetentionClassFor: vi.fn(),
  getClientIp: vi.fn(),
  logAuthFailure: vi.fn(),
  logAuthorizationFailure: vi.fn(),
  logCsrfFailure: vi.fn(),
  logInvalidSignature: vi.fn(),
  logRateLimitExceeded: vi.fn(),
  logSecurityEvent: mocks.logSecurityEvent,
  logSuspiciousActivity: vi.fn(),
  sanitizeAuditDetail: vi.fn(),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/support/handoff/escalation-email', () => ({
  sendCustomerTicketEmail: vi.fn(),
  FEEDBACK_INBOX_PATH: '/admin#feedback',
  buildBugReportEmail: vi.fn(),
  notifyTeamOfBugReport: vi.fn(),
}));
// The real account vocabulary: the staff guard the route now loads reads it at import time,
// and a stub of its arrays and predicates breaks that import without testing anything here.

import { POST } from '../route';

const TICKET_ID = '44444444-4444-4444-8444-444444444444';
const OPERATOR = 'user_operator';
const CUSTOMER = 'user_customer';
let storedEmail: string;

function request(body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/support/staff/tickets/${TICKET_ID}/recovery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function context(ticketId = TICKET_ID) {
  return { params: Promise.resolve({ ticketId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', OPERATOR);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.getClerkAuthUser.mockResolvedValue({ userId: OPERATOR, surfaceClass: 'browser' });
  mocks.assertAccountActive.mockResolvedValue(undefined);
  mocks.readTicketForStaff.mockResolvedValue({
    id: TICKET_ID,
    userId: CUSTOMER,
    subject: 'Account recovery request',
    status: 'open',
    escalationReason: 'recovery',
  });
  mocks.readEnrolledAt.mockResolvedValue(null);
  mocks.requireStepUp.mockResolvedValue({});
  mocks.revokeEveryOtherSession.mockResolvedValue({
    ended: ['sess_1', 'sess_2'],
    alreadyGone: [],
    failed: [],
    incomplete: false,
    currentSession: undefined,
    targetCount: 2,
  });
  mocks.finishIntentRevocation.mockResolvedValue(true);
  mocks.revokeDevices.mockReset().mockResolvedValue(1);
  mocks.removeEmailAddress.mockReset().mockResolvedValue(undefined);
  mocks.removeLinkedAccount.mockReset().mockResolvedValue(undefined);
  storedEmail = 'old@example.com';
  mocks.query.mockReset().mockImplementation(async (sql: string, params: unknown[]) => {
    if (/^\s*update public\.profiles set email/i.test(sql)) storedEmail = String(params[1]);
    return /^\s*select email from public\.profiles/i.test(sql) ? [{ email: storedEmail }] : [];
  });
});

afterEach(() => vi.unstubAllEnvs());

describe('POST /api/support/staff/tickets/[ticketId]/recovery', { timeout: 20_000 }, () => {
  it('refuses a signed-in customer who is not a platform operator, without touching the ticket', async () => {
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user_org_admin', surfaceClass: 'browser' });

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(404);
    expect(mocks.readTicketForStaff).not.toHaveBeenCalled();
    expect(mocks.removeSecondFactor).not.toHaveBeenCalled();
  });

  it('refuses an operator id arriving on a developer device token', async () => {
    mocks.getClerkAuthUser.mockResolvedValue({ userId: OPERATOR, surfaceClass: 'developer' });

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(404);
    expect(mocks.removeSecondFactor).not.toHaveBeenCalled();
  });

  it('answers 401 when there is no session', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.getClerkAuthUser.mockRejectedValue(createError.unauthorized('Sign in'));

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(401);
    expect(mocks.readTicketForStaff).not.toHaveBeenCalled();
  });

  it('refuses an account with Advanced Account Security on and changes nothing', async () => {
    mocks.readEnrolledAt.mockResolvedValue('2026-09-01T00:00:00.000Z');

    const response = await POST(request({ action: 'remove_second_factor' }), context());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(JSON.stringify(body)).toContain('Advanced Account Security');
    expect(mocks.readEnrolledAt).toHaveBeenCalledWith(expect.anything(), CUSTOMER);
    expect(mocks.removeSecondFactor).not.toHaveBeenCalled();
    expect(mocks.revokeEveryOtherSession).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('answers 404 for a ticket id that is not a uuid', async () => {
    const response = await POST(request({ action: 'remove_second_factor' }), context('nope'));

    expect(response.status).toBe(404);
    expect(mocks.readTicketForStaff).not.toHaveBeenCalled();
  });

  it('rejects an unknown action with 400', async () => {
    const response = await POST(request({ action: 'delete_account' }), context());

    expect(response.status).toBe(400);
    expect(mocks.readTicketForStaff).not.toHaveBeenCalled();
  });

  it('answers 404 when the ticket does not exist', async () => {
    mocks.readTicketForStaff.mockResolvedValue(null);

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(404);
  });

  it('stops at the CSRF check', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(403);
    expect(mocks.getClerkAuthUser).not.toHaveBeenCalled();
  });

  it('does not report a finished recovery while an Ask from Siri token may still be live', async () => {
    mocks.finishIntentRevocation.mockResolvedValueOnce(false);
    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(400);
    expect(mocks.finishIntentRevocation).toHaveBeenCalledWith(
      expect.objectContaining({ ended: ['sess_1', 'sess_2'], failed: [], incomplete: false }),
      CUSTOMER,
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'account_recovery_completed', outcome: 'failure' }),
    );
  });

  it.each([
    { failed: ['sess_left'], incomplete: false },
    { failed: [], incomplete: true },
  ])(
    'reports unfinished provider cleanup $failed/$incomplete despite intent success',
    async (partial) => {
      const sweep = {
        ended: ['sess_1'],
        alreadyGone: [],
        currentSession: undefined,
        targetCount: 2,
        ...partial,
      };
      mocks.revokeEveryOtherSession.mockResolvedValue(sweep);
      mocks.finishIntentRevocation.mockResolvedValue(true);

      const response = await POST(request({ action: 'remove_second_factor' }), context());

      expect(response.status).toBe(400);
      expect(mocks.removeSecondFactor).toHaveBeenCalled();
      expect(mocks.finishIntentRevocation).toHaveBeenCalledWith(sweep, CUSTOMER);
      expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'account_recovery_completed', outcome: 'failure' }),
      );
    },
  );

  it('ends the device sign-ins of the recovered account, not of the operator', async () => {
    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(200);
    expect(mocks.revokeDevices).toHaveBeenCalledExactlyOnceWith(expect.anything(), CUSTOMER);
  });

  it('ends the device sign-ins and stays unfinished when the sessions cannot be read', async () => {
    mocks.revokeEveryOtherSession.mockRejectedValue(new Error('session provider failed'));

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(400);
    expect(mocks.revokeDevices).toHaveBeenCalledExactlyOnceWith(expect.anything(), CUSTOMER);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'account_recovery_completed', outcome: 'failure' }),
    );
  });

  it('does not report a finished recovery when the device sign-ins could not be ended', async () => {
    mocks.revokeDevices.mockRejectedValue(new Error('database offline'));

    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(500);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'account_recovery_completed', outcome: 'failure' }),
    );
  });

  const OLD_ADDRESS = { id: 'idn_old', emailAddress: 'old@example.com', verified: true };
  const NEW_ADDRESS = { id: 'idn_new', emailAddress: 'new@example.com', verified: true };

  it.each([
    ['is not on the account', []],
    ['was never confirmed', [{ ...NEW_ADDRESS, verified: false }]],
  ])('changes nothing when the new sign-in email %s', async (_state, extra) => {
    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_old',
      linkedAccounts: [],
      emailAddresses: [OLD_ADDRESS, ...extra],
    });

    const response = await POST(
      request({ action: 'replace_email', email: 'New@Example.com' }),
      context(),
    );

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain('has not been confirmed');
    expect(mocks.addEmailAddress).not.toHaveBeenCalled();
    expect(mocks.setPrimaryEmailAddress).not.toHaveBeenCalled();
    expect(mocks.removeEmailAddress).not.toHaveBeenCalled();
    expect(mocks.emitIdentitySecurityEvent).not.toHaveBeenCalled();
    expect(mocks.revokeEveryOtherSession).not.toHaveBeenCalled();
  });

  it('makes a confirmed address primary, then removes the old one before it ends the sessions', async () => {
    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_old',
      linkedAccounts: [],
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
    });

    const response = await POST(
      request({ action: 'replace_email', email: 'New@Example.com' }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(mocks.setPrimaryEmailAddress).toHaveBeenCalledExactlyOnceWith(CUSTOMER, 'idn_new');
    expect(mocks.removeEmailAddress).toHaveBeenCalledExactlyOnceWith('idn_old');
    expect(mocks.moveBillingEmail).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      userId: CUSTOMER,
      previousEmail: 'old@example.com',
      nextEmail: 'new@example.com',
    });
    expect(mocks.emitIdentitySecurityEvent).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ userId: CUSTOMER, event: 'email_changed' }),
    );
    const order = [
      mocks.setPrimaryEmailAddress,
      mocks.removeEmailAddress,
      mocks.revokeEveryOtherSession,
    ].map((mock) => mock.mock.invocationCallOrder[0] ?? 0);
    expect(order).toEqual([...order].sort((left, right) => left - right));
  });

  it('stays unfinished while an old address is kept, and the next run removes it', async () => {
    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_old',
      linkedAccounts: [],
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
    });
    mocks.removeEmailAddress.mockRejectedValueOnce(new Error('refused'));

    const first = await POST(
      request({ action: 'replace_email', email: 'new@example.com' }),
      context(),
    );

    expect(first.status).toBe(400);
    expect(JSON.stringify(await first.json())).toContain('can still sign in');
    expect(mocks.revokeEveryOtherSession).toHaveBeenCalledTimes(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'account_recovery_completed', outcome: 'failure' }),
    );

    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_new',
      linkedAccounts: [],
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
    });
    const second = await POST(
      request({ action: 'replace_email', email: 'new@example.com' }),
      context(),
    );

    expect(second.status).toBe(200);
    expect(mocks.removeEmailAddress).toHaveBeenCalledTimes(2);
    expect(mocks.setPrimaryEmailAddress).toHaveBeenCalledTimes(1);
    expect(mocks.emitIdentitySecurityEvent).toHaveBeenCalledTimes(1);
  });

  it('removes the sign-ins linked through other addresses before the addresses themselves', async () => {
    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_old',
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
      linkedAccounts: [
        { id: 'eac_old', emailAddress: 'Old@example.com', verified: true },
        { id: 'eac_unnamed', emailAddress: null, verified: true },
        { id: 'eac_new', emailAddress: 'New@example.com', verified: true },
        { id: 'eac_unfinished', emailAddress: 'New@example.com', verified: false },
      ],
    });

    const response = await POST(
      request({ action: 'replace_email', email: 'new@example.com' }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(mocks.removeLinkedAccount.mock.calls).toEqual([
      [CUSTOMER, 'eac_old'],
      [CUSTOMER, 'eac_unnamed'],
      [CUSTOMER, 'eac_unfinished'],
    ]);
    expect(mocks.removeLinkedAccount.mock.invocationCallOrder[1]).toBeLessThan(
      mocks.removeEmailAddress.mock.invocationCallOrder[0]!,
    );
  });

  it('stays unfinished while a linked sign-in on the old address is kept', async () => {
    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_old',
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
      linkedAccounts: [{ id: 'eac_old', emailAddress: 'old@example.com', verified: true }],
    });
    mocks.removeLinkedAccount.mockRejectedValue(new Error('refused'));

    const response = await POST(
      request({ action: 'replace_email', email: 'new@example.com' }),
      context(),
    );

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain('can still sign in');
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'account_recovery_completed', outcome: 'failure' }),
    );
  });

  it('sends the notice and moves the billing email on the next run when the first stopped early', async () => {
    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_old',
      linkedAccounts: [],
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
    });
    mocks.emitIdentitySecurityEvent.mockRejectedValueOnce(new Error('database offline'));
    const run = () =>
      POST(request({ action: 'replace_email', email: 'new@example.com' }), context());

    expect((await run()).status).toBe(500);
    expect(mocks.moveBillingEmail).not.toHaveBeenCalled();

    mocks.getUser.mockResolvedValue({
      primaryEmailAddressId: 'idn_new',
      linkedAccounts: [],
      emailAddresses: [OLD_ADDRESS, NEW_ADDRESS],
    });

    expect((await run()).status).toBe(200);
    expect(mocks.setPrimaryEmailAddress).toHaveBeenCalledTimes(1);
    expect(mocks.emitIdentitySecurityEvent).toHaveBeenCalledTimes(2);
    expect(mocks.moveBillingEmail).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      userId: CUSTOMER,
      previousEmail: 'old@example.com',
      nextEmail: 'new@example.com',
    });
  });

  it('removes the second factor for an operator, ends sessions and audits under the operator', async () => {
    const response = await POST(request({ action: 'remove_second_factor' }), context());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sessionsEnded: 2 });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.readTicketForStaff).toHaveBeenCalledWith(TICKET_ID);
    expect(mocks.removeSecondFactor).toHaveBeenCalledWith(CUSTOMER);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR,
        eventType: 'account_recovery_completed',
        outcome: 'success',
        detail: expect.objectContaining({ resourceId: CUSTOMER }),
      }),
    );
  });

  it('writes a required audit record before it changes the account', async () => {
    await POST(request({ action: 'remove_second_factor' }), context());
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR,
        details: expect.objectContaining({
          action: 'account_recovery_requested',
          ticketId: TICKET_ID,
          targetUserId: CUSTOMER,
          recoveryAction: 'remove_second_factor',
        }),
      }),
      { required: true },
    );
    expect(mocks.logSecurityEvent.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.removeSecondFactor.mock.invocationCallOrder[0]!,
    );
  });

  it('changes nothing when the audit record cannot be written', async () => {
    mocks.logSecurityEvent.mockRejectedValueOnce(new Error('audit store down'));
    const response = await POST(request({ action: 'remove_second_factor' }), context());
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mocks.removeSecondFactor).not.toHaveBeenCalled();
  });

  it('asks for a fresh step-up bound to the case, and changes nothing without it', async () => {
    mocks.requireStepUp.mockRejectedValue(
      Object.assign(new Error('Step-up required'), { statusCode: 403 }),
    );
    const response = await POST(request({ action: 'remove_second_factor' }), context());
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.account_recovery',
        resourceId: `${TICKET_ID}:remove_second_factor`,
      }),
    );
    expect(mocks.removeSecondFactor).not.toHaveBeenCalled();
  });

  it('binds the proof for a new sign-in email to that address, not only to the case', async () => {
    mocks.requireStepUp.mockRejectedValue(
      Object.assign(new Error('Step-up required'), { statusCode: 403 }),
    );
    await POST(request({ action: 'replace_email', email: 'New@Example.com' }), context());
    const bound = (mocks.requireStepUp.mock.calls[0]?.[0] as { resourceId: string }).resourceId;
    const { recoveryStepUpTarget } = await import('@/lib/support/tickets/step-up-targets');
    expect(bound).toBe(
      await recoveryStepUpTarget({
        ticketId: TICKET_ID,
        action: 'replace_email',
        email: 'new@example.com',
      }),
    );
    expect(bound).not.toContain('example.com');
    expect(bound).not.toBe(
      await recoveryStepUpTarget({
        ticketId: TICKET_ID,
        action: 'replace_email',
        email: 'other@example.com',
      }),
    );
  });
});

type ImportedModule0 = typeof import('@/lib/support/tickets/service');
