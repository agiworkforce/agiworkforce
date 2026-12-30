import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type AdultEligibilityModule = typeof import('@/lib/server/adult-eligibility');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  bindExecute: vi.fn(),
  bindQuery: vi.fn(),
  auth: vi.fn(),
  withRateLimit: vi.fn(),
  adultEligibility: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/email-confirmation', async (importOriginal) => ({
  ...(await importOriginal()),
  readAccountForEmailCheck: vi.fn(async () => ({
    primaryEmail: 'person@example.com',
    primaryEmailVerification: 'verified',
    createdAt: Date.now(),
  })),
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityModule>()),
  readAdultEligibilityState: (...args: unknown[]) => mocks.adultEligibility(...args),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mocks.query(...args),
    transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) => {
          const [sql] = args as [string];
          if (sql.includes("set_config('request.jwt.claim.sub'")) {
            mocks.bindQuery(...args);
            return [];
          }
          return mocks.query(...args);
        },
        execute: (...args: unknown[]) => {
          mocks.bindExecute(...args);
          return 0;
        },
      }),
  })),
}));
vi.mock('@clerk/nextjs/server', () => ({ auth: () => mocks.auth() }));
vi.mock('@/lib/api-auth', () => ({
  getClerkAuthUser: async () => {
    const { createError } = await import('@/lib/errors');
    const { userId } = (await mocks.auth()) as { userId: string | null };
    if (!userId) throw createError.unauthorized('Sign in to record terms acceptance');
    return { userId };
  },
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: (...args: unknown[]) => mocks.withRateLimit(...args),
  getClientIpForRateLimit: () => '203.0.113.7',
}));

import { MARKETING_EMAIL_CONSENT_PURPOSE } from '@/lib/consent-purposes';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { CURRENT_TERMS_VERSION, hasAcceptedCurrentTerms, recordTermsAcceptance } from './terms';
import { POST as acceptTerms } from '@/app/api/terms/accept/route';

function acceptRequest(
  body: unknown = { surface: 'web-signup', version: POLICY_LAST_UPDATED.terms },
): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/terms/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function writes(): [string, unknown[]][] {
  return (mocks.query.mock.calls as [string, unknown[]][]).filter(([sql]) =>
    /^\s*insert into/i.test(sql),
  );
}

describe('recordTermsAcceptance', () => {
  beforeEach(() => {
    mocks.query.mockReset();
    mocks.bindExecute.mockReset();
    mocks.bindQuery.mockReset();
  });

  it('names the revision of /terms the user was actually shown', () => {
    expect(CURRENT_TERMS_VERSION).toBe(POLICY_LAST_UPDATED.terms);
  });

  it('binds the caller as the tenant before writing the profiles row', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        terms_version: CURRENT_TERMS_VERSION,
        terms_accepted_at: '2026-08-08T10:00:00.000Z',
        terms_accepted_surface: 'web-signup',
      },
    ]);

    await recordTermsAcceptance('user_123', 'web-signup');

    expect(mocks.bindExecute).toHaveBeenCalledWith('set local role app_rls');
    expect(mocks.bindQuery).toHaveBeenCalledWith(
      expect.stringContaining("set_config('request.jwt.claim.sub', $1, true)"),
      ['user_123', ''],
    );
  });

  it('writes the version, instant and surface against the account', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        terms_version: CURRENT_TERMS_VERSION,
        terms_accepted_at: '2026-08-08T10:00:00.000Z',
        terms_accepted_surface: 'web-signup',
      },
    ]);

    const acceptance = await recordTermsAcceptance('user_123', 'web-signup');

    expect(acceptance).toEqual({
      version: CURRENT_TERMS_VERSION,
      acceptedAt: '2026-08-08T10:00:00.000Z',
      surface: 'web-signup',
    });
    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/insert into public\.profiles/i);
    expect(sql).toMatch(/privacy_notice_version = excluded\.privacy_notice_version/i);
    expect(params).toEqual([
      'user_123',
      CURRENT_TERMS_VERSION,
      'web-signup',
      POLICY_LAST_UPDATED.privacy,
    ]);
  });

  it('keeps the first acceptance of a version when the flow is re-entered', async () => {
    mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        terms_version: CURRENT_TERMS_VERSION,
        terms_accepted_at: '2026-08-01T09:00:00.000Z',
        terms_accepted_surface: 'web-signup',
      },
    ]);

    const acceptance = await recordTermsAcceptance('user_123', 'web-signup');

    expect(acceptance.acceptedAt).toBe('2026-08-01T09:00:00.000Z');
    expect(mocks.query.mock.calls[1]?.[0]).toMatch(/select terms_version/i);
    expect(mocks.query.mock.calls[0]?.[0]).toMatch(
      /on conflict \(id\) do update[\s\S]*where public\.profiles\.terms_version is null\s+or public\.profiles\.terms_version < excluded\.terms_version/i,
    );
  });

  it('keeps a newer version recorded by a newer release and counts it as current', async () => {
    const newer = {
      terms_version: '2999-01-01',
      terms_accepted_at: '2026-08-01T09:00:00.000Z',
      terms_accepted_surface: 'web-login',
    };
    mocks.query.mockResolvedValueOnce([]).mockResolvedValueOnce([newer]);
    await expect(recordTermsAcceptance('user_123', 'web-signup')).resolves.toMatchObject({
      version: '2999-01-01',
    });

    mocks.query.mockResolvedValueOnce([newer]);
    await expect(hasAcceptedCurrentTerms('user_123')).resolves.toBe(true);
  });

  it('fails loudly when the database accepts neither the write nor the read', async () => {
    mocks.query.mockResolvedValue([]);
    await expect(recordTermsAcceptance('user_123', 'web-signup')).rejects.toThrow(
      /neither written nor found/,
    );
  });

  it.each([
    ['missing', [], false],
    [
      'outdated',
      [
        {
          terms_version: '1970-01-01',
          terms_accepted_at: '2026-08-01T09:00:00.000Z',
          terms_accepted_surface: 'web-signup',
        },
      ],
      false,
    ],
    [
      'current',
      [
        {
          terms_version: CURRENT_TERMS_VERSION,
          terms_accepted_at: '2026-08-01T09:00:00.000Z',
          terms_accepted_surface: 'web-signup',
        },
      ],
      true,
    ],
  ] as const)('identifies a %s durable acceptance', async (_label, rows, expected) => {
    mocks.query.mockResolvedValueOnce(rows);
    await expect(hasAcceptedCurrentTerms('user_123')).resolves.toBe(expected);
  });
});

describe('POST /api/terms/accept', () => {
  beforeEach(() => {
    mocks.query.mockReset();
    mocks.bindExecute.mockReset();
    mocks.bindQuery.mockReset();
    mocks.auth.mockReset();
    mocks.adultEligibility.mockReset().mockResolvedValue('confirmed');
  });

  it('records the acceptance for the signed-in account', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });
    mocks.query.mockResolvedValueOnce([
      {
        terms_version: CURRENT_TERMS_VERSION,
        terms_accepted_at: '2026-08-08T10:00:00.000Z',
        terms_accepted_surface: 'web-signup',
      },
    ]);

    const response = await acceptTerms(acceptRequest());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      version: CURRENT_TERMS_VERSION,
      acceptedAt: '2026-08-08T10:00:00.000Z',
    });
    expect((mocks.query.mock.calls[0] as [string, unknown[]])[1]?.[0]).toBe('user_abc');
    expect(mocks.withRateLimit).not.toHaveBeenCalled();
  });

  it('records login acceptance on the distinct login surface', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });
    mocks.query.mockResolvedValueOnce([
      {
        terms_version: CURRENT_TERMS_VERSION,
        terms_accepted_at: '2026-08-08T10:00:00.000Z',
        terms_accepted_surface: 'web-login',
      },
    ]);

    const response = await acceptTerms(
      acceptRequest({ surface: 'web-login', version: POLICY_LAST_UPDATED.terms }),
    );

    expect(response.status).toBe(200);
    expect((mocks.query.mock.calls[0] as [string, unknown[]])[1]).toEqual([
      'user_abc',
      CURRENT_TERMS_VERSION,
      'web-login',
      POLICY_LAST_UPDATED.privacy,
    ]);
  });

  it('refuses to attribute an acceptance to nobody', async () => {
    mocks.auth.mockResolvedValue({ userId: null });

    const response = await acceptTerms(acceptRequest());

    expect(response.status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects a surface the clickwrap never collected', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });

    const response = await acceptTerms(
      acceptRequest({ surface: 'somewhere-else', version: POLICY_LAST_UPDATED.terms }),
    );

    expect(response.status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('returns the current revision when the displayed policy became stale', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });

    const response = await acceptTerms(
      acceptRequest({ surface: 'web-login', version: '1970-01-01' }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'TERMS_VERSION_OUTDATED' },
      currentVersion: CURRENT_TERMS_VERSION,
    });
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it.each(['web-signup', 'web-login'] as const)(
    'appends the marketing email grant to the ledger against %s, after the acceptance',
    async (surface) => {
      mocks.auth.mockResolvedValue({ userId: 'user_abc' });
      mocks.query
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            terms_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: '2026-10-04T10:00:00.000Z',
            terms_accepted_surface: surface,
          },
        ])
        .mockResolvedValueOnce([
          {
            purpose: MARKETING_EMAIL_CONSENT_PURPOSE.id,
            granted: true,
            notice_version: POLICY_LAST_UPDATED.privacy,
            surface,
            recorded_at: '2026-10-04T10:00:00.000Z',
          },
        ]);

      const response = await acceptTerms(
        acceptRequest({
          surface,
          version: POLICY_LAST_UPDATED.terms,
          marketingEmailNoticeVersion: POLICY_LAST_UPDATED.privacy,
        }),
      );

      expect(response.status).toBe(200);
      expect(mocks.query.mock.calls[0]).toEqual([
        expect.stringMatching(
          /from public\.consent_records\s+where user_id = \$1 and purpose = \$2/,
        ),
        ['user_abc', MARKETING_EMAIL_CONSENT_PURPOSE.id],
      ]);
      expect(writes().map(([sql]) => sql.match(/insert into public\.(\w+)/i)?.[1])).toEqual([
        'profiles',
        'consent_records',
      ]);
      expect(writes()[1]?.[1]).toEqual([
        'user_abc',
        null,
        MARKETING_EMAIL_CONSENT_PURPOSE.id,
        true,
        POLICY_LAST_UPDATED.privacy,
        surface,
      ]);
    },
  );

  it('writes the grant as marketing_email, and still writes it for an account that agreed to waitlist product updates', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });
    mocks.query.mockImplementation(async (sql: string, params: unknown[]) => {
      if (/from public\.consent_records/.test(sql)) {
        return params[1] === 'product_updates'
          ? [
              {
                purpose: 'product_updates',
                granted: true,
                notice_version: POLICY_LAST_UPDATED.privacy,
                surface: 'web-waitlist-inline',
                recorded_at: '2026-10-01T10:00:00.000Z',
              },
            ]
          : [];
      }
      if (/insert into public\.profiles/i.test(sql)) {
        return [
          {
            terms_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: '2026-10-04T10:00:00.000Z',
            terms_accepted_surface: 'web-signup',
          },
        ];
      }
      return [
        {
          purpose: params[2],
          granted: params[3],
          notice_version: params[4],
          surface: params[5],
          recorded_at: '2026-10-04T10:00:00.000Z',
        },
      ];
    });

    const response = await acceptTerms(
      acceptRequest({
        surface: 'web-signup',
        version: POLICY_LAST_UPDATED.terms,
        marketingEmailNoticeVersion: POLICY_LAST_UPDATED.privacy,
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.query.mock.calls[0]?.[1]).toEqual(['user_abc', 'marketing_email']);
    expect(writes().find(([sql]) => /insert into public\.consent_records/i.test(sql))?.[1]).toEqual(
      ['user_abc', null, 'marketing_email', true, POLICY_LAST_UPDATED.privacy, 'web-signup'],
    );
    expect(
      mocks.query.mock.calls.some(([, params]) =>
        (params as unknown[]).includes('product_updates'),
      ),
    ).toBe(false);
  });

  it('touches only the profile when the marketing email box was left unticked', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });
    mocks.query.mockResolvedValueOnce([
      {
        terms_version: CURRENT_TERMS_VERSION,
        terms_accepted_at: '2026-10-04T10:00:00.000Z',
        terms_accepted_surface: 'web-signup',
      },
    ]);

    const response = await acceptTerms(acceptRequest());

    expect(response.status).toBe(200);
    expect(writes().map(([sql]) => sql.match(/insert into public\.(\w+)/i)?.[1])).toEqual([
      'profiles',
    ]);
  });

  it('answers 400 to a marketing email choice from a surface that never asks it', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });

    const response = await acceptTerms(
      acceptRequest({
        surface: 'mobile-auth',
        version: POLICY_LAST_UPDATED.terms,
        marketingEmailNoticeVersion: POLICY_LAST_UPDATED.privacy,
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('answers 409 and reaches no table when the privacy notice changed after the box was ticked', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });

    const response = await acceptTerms(
      acceptRequest({
        surface: 'web-signup',
        version: POLICY_LAST_UPDATED.terms,
        marketingEmailNoticeVersion: '1970-01-01',
      }),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'NOTICE_VERSION_OUTDATED' },
      currentNoticeVersion: POLICY_LAST_UPDATED.privacy,
    });
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it.each([
    ['granted at sign-up', true, 'web-signup'],
    ['withdrew in settings', false, 'web-settings'],
  ] as const)(
    'appends no second row for an account that already %s',
    async (_case, granted, decidedOn) => {
      mocks.auth.mockResolvedValue({ userId: 'user_abc' });
      mocks.query
        .mockResolvedValueOnce([
          {
            purpose: MARKETING_EMAIL_CONSENT_PURPOSE.id,
            granted,
            notice_version: POLICY_LAST_UPDATED.privacy,
            surface: decidedOn,
            recorded_at: '2026-10-04T10:05:00.000Z',
          },
        ])
        .mockResolvedValueOnce([
          {
            terms_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: '2026-10-04T10:00:00.000Z',
            terms_accepted_surface: 'web-signup',
          },
        ]);

      const response = await acceptTerms(
        acceptRequest({
          surface: 'web-signup',
          version: POLICY_LAST_UPDATED.terms,
          marketingEmailNoticeVersion: POLICY_LAST_UPDATED.privacy,
        }),
      );

      expect(response.status).toBe(200);
      expect(writes().map(([sql]) => sql.match(/insert into public\.(\w+)/i)?.[1])).toEqual([
        'profiles',
      ]);
    },
  );

  it('answers 500 and writes to no table when the ledger cannot be read', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });
    mocks.query.mockRejectedValueOnce(new Error('ledger unavailable'));

    const response = await acceptTerms(
      acceptRequest({
        surface: 'web-signup',
        version: POLICY_LAST_UPDATED.terms,
        marketingEmailNoticeVersion: POLICY_LAST_UPDATED.privacy,
      }),
    );

    expect(response.status).toBe(500);
    expect(writes()).toEqual([]);
  });

  it('answers 500 when the ledger refuses the grant, so the recorder offers a retry', async () => {
    mocks.auth.mockResolvedValue({ userId: 'user_abc' });
    mocks.query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          terms_version: CURRENT_TERMS_VERSION,
          terms_accepted_at: '2026-10-04T10:00:00.000Z',
          terms_accepted_surface: 'web-signup',
        },
      ])
      .mockRejectedValueOnce(new Error('ledger unavailable'));

    const response = await acceptTerms(
      acceptRequest({
        surface: 'web-signup',
        version: POLICY_LAST_UPDATED.terms,
        marketingEmailNoticeVersion: POLICY_LAST_UPDATED.privacy,
      }),
    );

    expect(response.status).toBe(500);
  });

  it.each(['unconfirmed', 'ineligible'] as const)(
    'writes no acceptance for a web account whose age decision is %s',
    async (state) => {
      mocks.auth.mockResolvedValue({ userId: 'user_abc' });
      mocks.adultEligibility.mockResolvedValue(state);

      const response = await acceptTerms(
        acceptRequest({ surface: 'web-login', version: POLICY_LAST_UPDATED.terms }),
      );

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: state === 'ineligible' ? 'age_ineligible' : 'age_confirmation_required' },
      });
      expect(mocks.adultEligibility).toHaveBeenCalledWith('user_abc');
      expect(writes()).toEqual([]);
    },
  );
});
