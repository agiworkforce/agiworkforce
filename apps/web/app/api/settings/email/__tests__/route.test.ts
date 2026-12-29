import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import {
  IdentityRequestRejectedError,
  type IdentityEmailAddress,
  type IdentityUser,
} from '@agiworkforce/identity';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  getNeonDb: vi.fn(),
  claimScope: vi.fn(),
  resolveOrganization: vi.fn(),
  query: vi.fn(),
  getUser: vi.fn(),
  addEmailAddress: vi.fn(),
  setPrimaryEmailAddress: vi.fn(),
  removeEmailAddress: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  recordAuditEvent: vi.fn(),
  assessChange: vi.fn(),
  recordChange: vi.fn(),
  heldUntil: vi.fn(),
  moveBillingEmail: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', () => ({
  getClerkAuthUser: mocks.authenticate,
  getClerkAuthorizedParties: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  assertAccountActive: vi.fn(),
  getCookieSessionAuthUser: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  getSessionHolder: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: mocks.getNeonDb,
  getStripeWebhookDb: vi.fn(),
}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: mocks.claimScope,
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<MockedModule0>()),
  resolveActiveOrganizationId: mocks.resolveOrganization,
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityUser: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getIdentityProvider: () => ({
    getUser: mocks.getUser,
    addEmailAddress: mocks.addEmailAddress,
    setPrimaryEmailAddress: mocks.setPrimaryEmailAddress,
    removeEmailAddress: mocks.removeEmailAddress,
  }),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<MockedModule1>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<MockedModule2>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<MockedModule3>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', () => ({
  BLOCK_APPEAL_PATH: '/support',
  logSecurityEvent: vi.fn(),
  getClientIp: vi.fn(),
  logAuthFailure: vi.fn(),
  logRateLimitExceeded: vi.fn(),
  logCsrfFailure: vi.fn(),
  logInvalidSignature: vi.fn(),
  auditRetentionClassFor: vi.fn(),
  auditEnvelopeFields: vi.fn(),
  sanitizeAuditDetail: vi.fn(),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/services/billing-account-email', () => ({
  moveBillingEmail: mocks.moveBillingEmail,
}));
vi.mock('@/lib/server/two-factor-security-events', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  assessTwoFactorChange: mocks.assessChange,
  recordTwoFactorChange: mocks.recordChange,
  emailChangeHeldUntil: mocks.heldUntil,
}));

process.env['CSRF_SECRET'] = 'email-route-step-up-secret-long-enough-for-fixtures';

import { createError } from '@/lib/errors';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';
import { GET, POST, PATCH } from '../route';

const ACCOUNT = 'product-account-7';
const SUBJECT = 'native-subject-9';
const SESSION = 'sess_native_9';
const ORGANIZATION = '11111111-1111-4111-8111-111111111111';
const OLD: IdentityEmailAddress = {
  id: 'email-old',
  emailAddress: 'old@example.com',
  verified: true,
};
const NEXT: IdentityEmailAddress = {
  id: 'email-next',
  emailAddress: 'next@example.com',
  verified: true,
};
const DB = { query: mocks.query };
const SERVICE_DB = { query: vi.fn(), withUser: vi.fn() };

type Method = 'GET' | 'POST' | 'PATCH';

function providerUser(
  extraAddresses: IdentityEmailAddress[] = [],
): Pick<IdentityUser, 'id' | 'primaryEmail' | 'primaryEmailAddressId' | 'emailAddresses'> {
  return {
    id: SUBJECT,
    primaryEmail: OLD.emailAddress,
    primaryEmailAddressId: OLD.id,
    emailAddresses: [OLD, ...extraAddresses],
  };
}

function grant(resourceId: string | null = null, userId = ACCOUNT) {
  return createStepUpGrant({ userId, action: 'email.change', resourceId, method: 'second_factor' })
    .token;
}

function request(
  method: Method,
  body?: unknown,
  options: { credential?: 'bearer' | 'cookie' | 'none'; proof?: string | null } = {},
) {
  const credential = options.credential ?? 'bearer';
  const proof =
    options.proof === undefined ? grant(method === 'PATCH' ? NEXT.id : null) : options.proof;
  const url = new URL('http://localhost/api/settings/email');
  url.search = new URLSearchParams({
    accountId: 'forged-account',
    subject: 'forged-subject',
    sessionId: 'forged-session',
  }).toString();
  return new NextRequest(url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(credential === 'bearer' ? { authorization: 'Bearer verified-native-token' } : {}),
      ...(credential === 'cookie' ? { cookie: '__session=verified-native-cookie' } : {}),
      ...(method !== 'GET' && proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
      'x-account-id': 'forged-account',
      'x-user-id': 'forged-subject',
      'x-session-id': 'forged-session',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function assertNoMutations() {
  expect(mocks.addEmailAddress).not.toHaveBeenCalled();
  expect(mocks.setPrimaryEmailAddress).not.toHaveBeenCalled();
  expect(mocks.removeEmailAddress).not.toHaveBeenCalled();
  expect(mocks.query).not.toHaveBeenCalled();
  expect(mocks.assessChange).not.toHaveBeenCalled();
  expect(mocks.recordChange).not.toHaveBeenCalled();
  expect(mocks.moveBillingEmail).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  resetStepUpSigningKeyCache();
  mocks.authenticate.mockResolvedValue({
    userId: ACCOUNT,
    identityId: 'identity-mapping-9',
    email: OLD.emailAddress,
    sessionIdentity: { subject: SUBJECT, sessionId: SESSION },
  });
  mocks.getNeonDb.mockReturnValue(SERVICE_DB);
  mocks.claimScope.mockReturnValue(DB);
  mocks.resolveOrganization.mockResolvedValue(ORGANIZATION);
  mocks.getUser.mockResolvedValue(providerUser());
  mocks.addEmailAddress.mockResolvedValue({ ...NEXT, verified: false });
  mocks.setPrimaryEmailAddress.mockResolvedValue(undefined);
  mocks.removeEmailAddress.mockResolvedValue(undefined);
  mocks.query.mockResolvedValue([{ id: ACCOUNT }]);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.recordAuditEvent.mockResolvedValue(undefined);
  mocks.assessChange.mockResolvedValue({ response: null });
  mocks.recordChange.mockResolvedValue(undefined);
  mocks.heldUntil.mockResolvedValue(null);
});

describe('GET /api/settings/email admission', () => {
  it('does no extra provider or workspace reads after canonical auth', async () => {
    const incoming = request('GET');

    const response = await GET(incoming);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      accountId: ACCOUNT,
      subject: SUBJECT,
      sessionId: SESSION,
    });
    expect(mocks.authenticate).toHaveBeenCalledExactlyOnceWith(incoming, {});
    expect(mocks.withRateLimit).toHaveBeenCalledExactlyOnceWith(
      incoming,
      'auth-verify',
      `user:${ACCOUNT}`,
    );
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.getNeonDb).not.toHaveBeenCalled();
    expect(mocks.claimScope).not.toHaveBeenCalled();
    expect(mocks.resolveOrganization).not.toHaveBeenCalled();
    expect(mocks.requireCsrfToken).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
    assertNoMutations();
  });

  it.each(['cookie', 'none'] as const)(
    'rejects %s admission without a bearer',
    async (credential) => {
      expect((await GET(request('GET', undefined, { credential }))).status).toBe(401);

      expect(mocks.authenticate).not.toHaveBeenCalled();
      expect(mocks.getUser).not.toHaveBeenCalled();
      assertNoMutations();
    },
  );

  it('returns the product-account rate limit instead of an admission tuple', async () => {
    mocks.withRateLimit.mockResolvedValue(NextResponse.json({}, { status: 429 }));

    const response = await GET(request('GET'));

    expect(response.status).toBe(429);
    expect((await response.json()).accountId).toBeUndefined();
    expect(mocks.getUser).not.toHaveBeenCalled();
    assertNoMutations();
  });
});

describe('POST /api/settings/email', () => {
  it.each(['bearer', 'cookie'] as const)(
    'adds using native subject and product grant, %s auth',
    async (credential) => {
      const incoming = request('POST', { emailAddress: NEXT.emailAddress }, { credential });

      const response = await POST(incoming);

      expect(response.status).toBe(201);
      await expect(response.json()).resolves.toEqual({ emailAddressId: NEXT.id, verified: false });
      expect(mocks.authenticate).toHaveBeenCalledExactlyOnceWith(incoming, {});
      expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith(SUBJECT);
      expect(mocks.addEmailAddress).toHaveBeenCalledExactlyOnceWith(SUBJECT, NEXT.emailAddress);
      expect(mocks.resolveOrganization).toHaveBeenCalledExactlyOnceWith(
        SERVICE_DB,
        ACCOUNT,
        incoming,
      );
      expect(mocks.claimScope).toHaveBeenCalledExactlyOnceWith(SERVICE_DB, {
        userId: ACCOUNT,
        organizationId: ORGANIZATION,
      });
      expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACCOUNT,
          eventType: 'step_up_satisfied',
          organizationId: ORGANIZATION,
          endpoint: '/api/settings/email',
          detail: { resourceType: 'step_up', resourceId: 'email.change', source: 'second_factor' },
        }),
      );
      expect(mocks.query).not.toHaveBeenCalled();
      expect(mocks.setPrimaryEmailAddress).not.toHaveBeenCalled();
    },
  );

  const STALE = { id: 'stale-unverified', emailAddress: 'stale@example.com', verified: false };

  it('removes only the stale non-primary addresses, and only after the add succeeded', async () => {
    mocks.getUser.mockResolvedValue(providerUser([{ ...NEXT, id: 'verified-secondary' }, STALE]));
    mocks.addEmailAddress.mockResolvedValue({
      id: 'email-replacement',
      emailAddress: 'replacement@example.com',
      verified: false,
    });

    const response = await POST(request('POST', { emailAddress: 'replacement@example.com' }));

    expect(response.status).toBe(201);
    expect(mocks.addEmailAddress).toHaveBeenCalledWith(SUBJECT, 'replacement@example.com');
    expect(mocks.removeEmailAddress).toHaveBeenCalledExactlyOnceWith('stale-unverified');
    expect(mocks.addEmailAddress.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.removeEmailAddress.mock.invocationCallOrder[0]!,
    );
  });

  it('removes nothing when the provider rejects the add', async () => {
    mocks.getUser.mockResolvedValue(providerUser([STALE]));
    mocks.addEmailAddress.mockRejectedValue(
      new IdentityRequestRejectedError('That address is taken', 'form_identifier_exists'),
    );

    const response = await POST(request('POST', { emailAddress: 'replacement@example.com' }));

    expect(response.status).toBe(400);
    expect(mocks.addEmailAddress).toHaveBeenCalledOnce();
    expect(mocks.removeEmailAddress).not.toHaveBeenCalled();
  });

  it('still returns the new address when cleanup of a stale address fails', async () => {
    mocks.getUser.mockResolvedValue(providerUser([STALE]));
    mocks.addEmailAddress.mockResolvedValue({
      id: 'email-replacement',
      emailAddress: 'replacement@example.com',
      verified: false,
    });
    mocks.removeEmailAddress.mockRejectedValue(new Error('Provider unavailable'));

    const response = await POST(request('POST', { emailAddress: 'replacement@example.com' }));

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      emailAddressId: 'email-replacement',
      verified: false,
    });
  });

  it('reuses a pending copy of the same address instead of removing it first', async () => {
    const pending = {
      id: 'pending-same',
      emailAddress: 'Replacement@Example.com',
      verified: false,
    };
    mocks.getUser.mockResolvedValue(providerUser([pending, STALE]));

    const response = await POST(request('POST', { emailAddress: 'replacement@example.com' }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      emailAddressId: 'pending-same',
      verified: false,
    });
    expect(mocks.addEmailAddress).not.toHaveBeenCalled();
    expect(mocks.removeEmailAddress).toHaveBeenCalledExactlyOnceWith('stale-unverified');
  });

  it('reuses only an exactly matching verified address owned by the native user', async () => {
    mocks.getUser.mockResolvedValue(providerUser([NEXT]));

    const response = await POST(request('POST', { emailAddress: NEXT.emailAddress.toUpperCase() }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ emailAddressId: NEXT.id, verified: true });
    assertNoMutations();
  });

  it('rejects injected product or provider identities in the mutation body', async () => {
    const response = await POST(
      request('POST', {
        emailAddress: NEXT.emailAddress,
        accountId: 'forged-account',
        subject: 'forged-subject',
        sessionId: 'forged-session',
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.getUser).not.toHaveBeenCalled();
    assertNoMutations();
  });
});

describe('an email change on an account with a possible takeover', () => {
  beforeEach(() => {
    mocks.getUser.mockResolvedValue(providerUser([NEXT]));
  });

  it('changes nothing, and announces no change, when it looks like a takeover', async () => {
    mocks.assessChange.mockResolvedValue({ response: { responseId: 'response-1' } });

    const response = await PATCH(request('PATCH', { emailAddressId: NEXT.id }));

    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).toContain('signed out');
    expect(mocks.setPrimaryEmailAddress).not.toHaveBeenCalled();
    expect(mocks.removeEmailAddress).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.recordChange).not.toHaveBeenCalled();
  });

  it('refuses a repeated attempt while the account is held, before weighing it', async () => {
    mocks.heldUntil.mockResolvedValue(new Date('2026-12-27T09:00:00.000Z'));

    const response = await PATCH(request('PATCH', { emailAddressId: NEXT.id }));

    expect(response.status).toBe(403);
    expect(mocks.heldUntil).toHaveBeenCalledExactlyOnceWith(ACCOUNT);
    assertNoMutations();
  });

  it('keeps holding both ways to change it after the takeover response was closed', async () => {
    const actual = await vi.importActual<MockedModule4>('@/lib/server/two-factor-security-events');
    mocks.heldUntil.mockImplementation(actual.emailChangeHeldUntil);
    SERVICE_DB.query.mockImplementation(async (sql: string) =>
      /resolved_at is null/i.test(sql)
        ? []
        : [{ opened_at: new Date(Date.now() - 60_000).toISOString() }],
    );

    const switched = await PATCH(request('PATCH', { emailAddressId: NEXT.id }));
    const added = await POST(request('POST', { emailAddress: 'other@example.com' }));

    expect([switched.status, added.status]).toEqual([403, 403]);
    assertNoMutations();
  });

  it('does not add an address while the account is held', async () => {
    mocks.heldUntil.mockResolvedValue(new Date('2026-12-27T09:00:00.000Z'));

    const response = await POST(request('POST', { emailAddress: 'other@example.com' }));

    expect(response.status).toBe(403);
    assertNoMutations();
  });
});

describe('PATCH /api/settings/email', () => {
  beforeEach(() => {
    mocks.getUser.mockResolvedValue(providerUser([NEXT]));
  });

  it.each(['bearer', 'cookie'] as const)(
    'updates native identity and product profile, %s auth',
    async (credential) => {
      const incoming = request('PATCH', { emailAddressId: NEXT.id }, { credential });

      const response = await PATCH(incoming);

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        emailAddress: NEXT.emailAddress,
        previousAddressRemoved: true,
      });
      expect(mocks.authenticate).toHaveBeenCalledExactlyOnceWith(incoming, {});
      expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith(SUBJECT);
      expect(mocks.setPrimaryEmailAddress).toHaveBeenCalledExactlyOnceWith(SUBJECT, NEXT.id);
      expect(mocks.query).toHaveBeenCalledExactlyOnceWith(
        'update public.profiles set email = $2, updated_at = now() where id = $1 returning id',
        [ACCOUNT, NEXT.emailAddress],
      );
      expect(mocks.claimScope).toHaveBeenCalledExactlyOnceWith(SERVICE_DB, {
        userId: ACCOUNT,
        organizationId: ORGANIZATION,
      });
      expect(mocks.removeEmailAddress).toHaveBeenCalledExactlyOnceWith(OLD.id);
      expect(mocks.moveBillingEmail).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        userId: ACCOUNT,
        previousEmail: OLD.emailAddress,
        nextEmail: NEXT.emailAddress,
      });
      const change = {
        userId: ACCOUNT,
        identitySubject: SUBJECT,
        event: 'email_changed',
        noticeRef: NEXT.id,
        request: incoming,
        organizationId: ORGANIZATION,
        detail: { source: 'second_factor', status: 'replaced' },
      };
      expect(mocks.assessChange).toHaveBeenCalledExactlyOnceWith(change);
      expect(mocks.recordChange).toHaveBeenCalledExactlyOnceWith(change);
      expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: ACCOUNT,
          eventType: 'step_up_satisfied',
          detail: {
            resourceType: 'step_up',
            resourceId: 'email.change',
            source: 'second_factor',
            scope: NEXT.id,
          },
        }),
      );
    },
  );

  it('tells the owner after the change, while the profile still names the old mailbox', async () => {
    const order: string[] = [];
    mocks.assessChange.mockImplementation(async () => {
      order.push('weigh');
      return { response: null };
    });
    mocks.setPrimaryEmailAddress.mockImplementation(async () => void order.push('provider'));
    mocks.recordChange.mockImplementation(async () => void order.push('notice'));
    mocks.query.mockImplementation(async () => {
      order.push('profile');
      return [{ id: ACCOUNT }];
    });

    await PATCH(request('PATCH', { emailAddressId: NEXT.id }));

    expect(order).toEqual(['weigh', 'provider', 'notice', 'profile']);
  });

  it('announces no change that the provider refused', async () => {
    mocks.setPrimaryEmailAddress.mockRejectedValue(
      new IdentityRequestRejectedError('Not allowed', 'not_allowed'),
    );

    expect((await PATCH(request('PATCH', { emailAddressId: NEXT.id }))).status).toBe(400);

    expect(mocks.recordChange).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('asks for proof before it finishes a change that is already primary', async () => {
    mocks.getUser.mockResolvedValue({
      ...providerUser([NEXT]),
      primaryEmail: NEXT.emailAddress,
      primaryEmailAddressId: NEXT.id,
    });

    const response = await PATCH(request('PATCH', { emailAddressId: NEXT.id }, { proof: null }));

    expect(response.status).toBe(403);
    assertNoMutations();
  });

  it.each([
    { label: 'zero rows', rows: [] },
    { label: 'missing result', rows: undefined },
    { label: 'non-array result', rows: { id: ACCOUNT } },
    { label: 'null row', rows: [null] },
    { label: 'missing returned identity', rows: [{}] },
    { label: 'foreign product account', rows: [{ id: 'foreign-account' }] },
    { label: 'native subject instead of product account', rows: [{ id: SUBJECT }] },
    { label: 'multiple rows', rows: [{ id: ACCOUNT }, { id: 'foreign-account' }] },
  ])(
    'refuses completion after promotion when the profile update returns $label',
    async ({ rows }) => {
      mocks.query.mockResolvedValue(rows);

      const response = await PATCH(request('PATCH', { emailAddressId: NEXT.id }));

      expect(response.status).toBe(409);
      const body = await response.json();
      expect(body.error.message).toBe(
        'You now sign in with the new address, but your account details still show the old one. Change to the same address again to finish.',
      );
      expect(body.previousAddressRemoved).toBeUndefined();
      expect(body.emailAddress).toBeUndefined();
      expect(mocks.setPrimaryEmailAddress).toHaveBeenCalledExactlyOnceWith(SUBJECT, NEXT.id);
      expect(mocks.query).toHaveBeenCalledExactlyOnceWith(
        'update public.profiles set email = $2, updated_at = now() where id = $1 returning id',
        [ACCOUNT, NEXT.emailAddress],
      );
      expect(mocks.removeEmailAddress).not.toHaveBeenCalled();
      expect(mocks.recordChange).toHaveBeenCalledTimes(1);
    },
  );

  describe('asked again after it stopped halfway', () => {
    let stored: string;
    let held: IdentityEmailAddress[];
    let primary: IdentityEmailAddress;

    beforeEach(() => {
      stored = OLD.emailAddress;
      held = [OLD, NEXT];
      primary = OLD;
      mocks.getUser.mockImplementation(async () => ({
        id: SUBJECT,
        primaryEmail: primary.emailAddress,
        primaryEmailAddressId: primary.id,
        emailAddresses: held,
      }));
      mocks.setPrimaryEmailAddress.mockImplementation(async () => {
        primary = NEXT;
      });
      mocks.query.mockImplementation(async (sql: string, params: string[]) => {
        if (sql.startsWith('select')) return [{ email: stored }];
        stored = params[1]!;
        return [{ id: ACCOUNT }];
      });
      mocks.removeEmailAddress.mockImplementation(async (id: string) => {
        held = held.filter((address) => address.id !== id);
      });
    });

    const change = () => PATCH(request('PATCH', { emailAddressId: NEXT.id }));
    const DONE = { emailAddress: NEXT.emailAddress, previousAddressRemoved: true };

    it('finishes the profile, the billing address and the old address', async () => {
      const works = mocks.query.getMockImplementation()!;
      mocks.query.mockRejectedValueOnce(new Error('Database unavailable'));

      expect((await change()).status).toBe(500);
      expect(stored).toBe(OLD.emailAddress);
      mocks.query.mockImplementation(works);

      const offered = await POST(request('POST', { emailAddress: NEXT.emailAddress }));
      expect(await offered.json()).toEqual({ emailAddressId: NEXT.id, verified: true });

      const repeated = await change();
      expect(repeated.status).toBe(200);
      expect(await repeated.json()).toEqual(DONE);
      expect(stored).toBe(NEXT.emailAddress);
      expect(held).toEqual([NEXT]);
      expect(mocks.setPrimaryEmailAddress).toHaveBeenCalledTimes(1);
      expect(mocks.assessChange).toHaveBeenCalledTimes(2);
      expect(mocks.moveBillingEmail).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        userId: ACCOUNT,
        previousEmail: OLD.emailAddress,
        nextEmail: NEXT.emailAddress,
      });
    });

    it('leaves the profile alone when finishing the change looks like a takeover', async () => {
      primary = NEXT;
      mocks.assessChange.mockResolvedValue({ response: { responseId: 'response-1' } });

      expect((await change()).status).toBe(403);
      expect(stored).toBe(OLD.emailAddress);
      expect(held).toEqual([OLD, NEXT]);
      expect(mocks.moveBillingEmail).not.toHaveBeenCalled();
    });

    it('answers the same when only its answer was lost, and changes nothing more', async () => {
      expect(await (await change()).json()).toEqual(DONE);
      vi.clearAllMocks();

      const repeated = await change();

      expect(repeated.status).toBe(200);
      expect(await repeated.json()).toEqual(DONE);
      expect(mocks.query).toHaveBeenCalledTimes(1);
      expect(mocks.removeEmailAddress).not.toHaveBeenCalled();
      expect(mocks.recordChange).not.toHaveBeenCalled();
      const again = await POST(request('POST', { emailAddress: NEXT.emailAddress }));
      expect(again.status).toBe(400);
    });

    it.each([
      ['refuses', new IdentityRequestRejectedError('Address retained', 'removal_rejected')],
      ['does not answer', new Error('Provider unavailable')],
    ])('says that the old address stayed when the provider %s', async (_label, error) => {
      mocks.removeEmailAddress.mockRejectedValue(error);
      const kept = { emailAddress: NEXT.emailAddress, previousAddressRemoved: false };

      const first = await change();
      expect(first.status).toBe(200);
      expect(await first.json()).toEqual(kept);
      expect(await (await change()).json()).toEqual(kept);
    });

    it('does not call an address kept that another request removed first', async () => {
      mocks.removeEmailAddress.mockImplementation(async (id: string) => {
        held = held.filter((address) => address.id !== id);
        throw new IdentityRequestRejectedError('Not found', 'resource_not_found', true);
      });

      expect(await (await change()).json()).toEqual(DONE);
    });
  });

  it('does not accept an address belonging to another identity even with a grant for its id', async () => {
    const response = await PATCH(
      request(
        'PATCH',
        { emailAddressId: 'foreign-address-id' },
        {
          proof: grant('foreign-address-id'),
        },
      ),
    );

    expect(response.status).toBe(404);
    assertNoMutations();
  });

  it('does not accept an unverified address owned by the native user', async () => {
    mocks.getUser.mockResolvedValue(providerUser([{ ...NEXT, verified: false }]));

    expect((await PATCH(request('PATCH', { emailAddressId: NEXT.id }))).status).toBe(400);

    assertNoMutations();
  });

  it('does not accept a product-account grant for a different address', async () => {
    const response = await PATCH(
      request('PATCH', { emailAddressId: NEXT.id }, { proof: grant(OLD.id) }),
    );

    expect(response.status).toBe(403);
    assertNoMutations();
  });
});

describe.each(['POST', 'PATCH'] as const)('%s /api/settings/email boundaries', (method) => {
  const call = (options: { proof?: string | null } = {}) => {
    const body =
      method === 'POST' ? { emailAddress: NEXT.emailAddress } : { emailAddressId: NEXT.id };
    const incoming = request(method, body, options);
    return method === 'POST' ? POST(incoming) : PATCH(incoming);
  };

  beforeEach(() => {
    if (method === 'PATCH') mocks.getUser.mockResolvedValue(providerUser([NEXT]));
  });

  it('preserves the CSRF check before canonical authentication', async () => {
    mocks.requireCsrfToken.mockResolvedValue(NextResponse.json({}, { status: 403 }));

    expect((await call()).status).toBe(403);

    expect(mocks.authenticate).not.toHaveBeenCalled();
    expect(mocks.getUser).not.toHaveBeenCalled();
    assertNoMutations();
  });

  it('preserves the product-account rate limit before provider reads and mutations', async () => {
    mocks.withRateLimit.mockResolvedValue(NextResponse.json({}, { status: 429 }));

    expect((await call()).status).toBe(429);

    expect(mocks.withRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'auth-verify',
      `user:${ACCOUNT}`,
    );
    expect(mocks.getUser).not.toHaveBeenCalled();
    assertNoMutations();
  });

  it('requires the step-up grant before making any changes', async () => {
    expect((await call({ proof: null })).status).toBe(403);

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ACCOUNT,
        eventType: 'step_up_challenged',
        outcome: 'denied',
      }),
    );
    assertNoMutations();
  });

  it('refuses a native-subject grant where a product-account grant is required', async () => {
    const proof = grant(method === 'PATCH' ? NEXT.id : null, SUBJECT);

    expect((await call({ proof })).status).toBe(403);

    assertNoMutations();
  });

  it.each([
    null,
    { ...providerUser([NEXT]), id: 'foreign-subject' },
    { ...providerUser([NEXT]), id: ACCOUNT },
  ])('rejects a missing or foreign returned provider user: %j', async (user) => {
    mocks.getUser.mockResolvedValue(user);

    expect((await call()).status).toBe(401);

    expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith(SUBJECT);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
    assertNoMutations();
  });
});

describe.each(['GET', 'POST', 'PATCH'] as const)('%s email native-session admission', (method) => {
  const call = () => {
    if (method === 'GET') return GET(request('GET'));
    if (method === 'POST') return POST(request('POST', { emailAddress: NEXT.emailAddress }));
    return PATCH(request('PATCH', { emailAddressId: NEXT.id }));
  };

  it.each([
    { userId: ACCOUNT },
    { userId: ACCOUNT, sessionIdentity: { subject: SUBJECT, sessionId: null } },
    { userId: ACCOUNT, apiKeyId: 'key-1' },
  ])('rejects a canonical principal without a verified native session: %j', async (principal) => {
    mocks.authenticate.mockResolvedValue(principal);

    expect((await call()).status).toBe(401);

    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.claimScope).not.toHaveBeenCalled();
    assertNoMutations();
  });

  it('refuses an authenticated developer credential with 403 before provider work', async () => {
    mocks.authenticate.mockResolvedValue({ userId: ACCOUNT, surfaceClass: 'developer' });

    expect((await call()).status).toBe(403);

    expect(mocks.getNeonDb).not.toHaveBeenCalled();
    expect(mocks.claimScope).not.toHaveBeenCalled();
    expect(mocks.getUser).not.toHaveBeenCalled();
    assertNoMutations();
  });

  it('propagates canonical account-policy denials without falling back to provider identity', async () => {
    mocks.authenticate.mockRejectedValue(createError.forbidden('Account policy refused access'));

    expect((await call()).status).toBe(403);

    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.claimScope).not.toHaveBeenCalled();
    assertNoMutations();
  });
});

type MockedModule0 = typeof import('@/lib/services/active-workspace-service');
type MockedModule1 = typeof import('@/lib/csrf');
type MockedModule2 = typeof import('@/lib/rate-limit');
type MockedModule3 = typeof import('@/lib/logger');
type MockedModule4 = typeof import('@/lib/server/two-factor-security-events');
