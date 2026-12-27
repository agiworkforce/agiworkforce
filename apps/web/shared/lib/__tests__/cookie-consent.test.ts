import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => ({
    ...headers,
    'x-csrf-token': 'test-csrf-token',
  })),
}));

import { findConsentPurpose, isConsentSurface } from '@/lib/consent-purposes';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import {
  ALL_ACCEPTED_PREFERENCES,
  ANALYTICS_CONSENT_PURPOSE,
  COOKIE_CONSENT_STORAGE_KEY,
  COOKIE_NOTICE_VERSION,
  CONSENT_LEDGER_NOTICE_VERSION,
  NECESSARY_ONLY_PREFERENCES,
  adoptAccountCookieConsent,
  applyAnalyticsConsentLocally,
  buildCookieConsentRecord,
  isAnalyticsAllowed,
  isAnalyticsLockedByOptOutSignal,
  parseCookieConsentRecord,
  readAccountCookieConsent,
  readCookieConsentRecord,
  readCookiePreferences,
  reconcileCookieConsentWithAccount,
  writeCookiePreferences,
} from '../cookie-consent';

function storedRecord(): Record<string, unknown> {
  return JSON.parse(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY) ?? 'null') as Record<
    string,
    unknown
  >;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.localStorage.clear();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ recorded: [] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('cookie consent proof of consent', () => {
  it('stamps the stored decision with a timestamp and the notice version', () => {
    const before = Date.now();
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);

    const record = storedRecord();
    expect(record['analytics']).toBe(true);
    expect(record['noticeVersion']).toBe(COOKIE_NOTICE_VERSION);
    expect(typeof record['decidedAt']).toBe('string');
    expect(Date.parse(String(record['decidedAt']))).toBeGreaterThanOrEqual(before);
  });

  it('reads back the stamped record', () => {
    writeCookiePreferences(NECESSARY_ONLY_PREFERENCES);

    const record = readCookieConsentRecord();
    expect(record?.analytics).toBe(false);
    expect(record?.noticeVersion).toBe(COOKIE_NOTICE_VERSION);
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
  });

  it('ties the version to the cookie notice alone, so a privacy edit does not re-ask', () => {
    expect(COOKIE_NOTICE_VERSION).toBe(`cookies:${POLICY_LAST_UPDATED.cookies}`);
  });
});

describe('cookie consent expiry when the notice changes', () => {
  it('treats consent given against a superseded notice as undecided', () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify({
        ...buildCookieConsentRecord(ALL_ACCEPTED_PREFERENCES),
        noticeVersion: 'cookies:1999-01-01+privacy:1999-01-01',
      }),
    );

    expect(readCookiePreferences()).toBeNull();
  });

  it('treats a version-less legacy record as undecided rather than as consent', () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify({ necessary: true, analytics: true }),
    );

    expect(readCookiePreferences()).toBeNull();
  });

  it('rejects a record whose timestamp is missing or unparseable', () => {
    expect(parseCookieConsentRecord(JSON.stringify({ analytics: true, noticeVersion: 'x' }))).toBe(
      null,
    );
    expect(
      parseCookieConsentRecord(
        JSON.stringify({ analytics: true, noticeVersion: 'x', decidedAt: 'never' }),
      ),
    ).toBe(null);
  });

  it('honours a record written against the current notice', () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(ALL_ACCEPTED_PREFERENCES)),
    );

    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
  });
});

describe('a withdrawal the browser refuses to store', () => {
  it('leaves no older acceptance for the next page load to restore', async () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(ALL_ACCEPTED_PREFERENCES)),
    );
    vi.resetModules();
    const page = await import('../cookie-consent');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(page.writeCookiePreferences(NECESSARY_ONLY_PREFERENCES)).toBe(false);
      expect(page.readCookiePreferences()).toEqual(NECESSARY_ONLY_PREFERENCES);
    } finally {
      setItem.mockRestore();
    }

    vi.resetModules();
    const reloaded = await import('../cookie-consent');
    expect(reloaded.readCookiePreferences()).toBeNull();
    expect(reloaded.isAnalyticsAllowed(reloaded.readCookiePreferences())).toBe(false);
  });
});

describe('cookie consent server ledger', () => {
  beforeEach(() => {
    document.cookie = '__client_uat=1700000000; path=/';
  });

  afterEach(() => {
    document.cookie = '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('posts the analytics decision to the consent ledger with CSRF and notice version', async () => {
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/consent');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers).toMatchObject({ 'x-csrf-token': 'test-csrf-token' });
    expect(JSON.parse(String(init.body))).toEqual({
      decisions: [{ purpose: ANALYTICS_CONSENT_PURPOSE, granted: true }],
      surface: 'web-cookie-banner',
      noticeVersion: CONSENT_LEDGER_NOTICE_VERSION,
    });
  });

  it('records a withdrawal as an explicit false, not as silence', async () => {
    writeCookiePreferences(NECESSARY_ONLY_PREFERENCES);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body)).decisions).toEqual([
      { purpose: ANALYTICS_CONSENT_PURPOSE, granted: false },
    ]);
  });

  it('keeps the local decision when the ledger write fails', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }));

    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
  });

  it('writes nothing to the ledger for a signed-out visitor and keeps the local decision', async () => {
    document.cookie = '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
  });

  it('sends a purpose and surface the ledger actually accepts', () => {
    expect(findConsentPurpose(ANALYTICS_CONSENT_PURPOSE)).toBeDefined();
    expect(isConsentSurface('web-cookie-banner')).toBe(true);
    expect(CONSENT_LEDGER_NOTICE_VERSION).toBe(POLICY_LAST_UPDATED.privacy);
  });
});

describe('a browser that sends the opt-out signal', () => {
  function optOut(value: unknown): void {
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value });
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  });

  it('reads as analytics off even when an acceptance is stored', () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord(ALL_ACCEPTED_PREFERENCES)),
    );
    optOut(true);

    expect(readCookiePreferences()).toEqual(NECESSARY_ONLY_PREFERENCES);
    expect(isAnalyticsAllowed(readCookiePreferences())).toBe(false);
  });

  it('keeps the necessary category, so the signal never costs a session', () => {
    optOut(true);
    expect(readCookiePreferences()?.necessary).toBe(true);
  });

  it('cannot be talked out of it by a later acceptance', async () => {
    document.cookie = '__client_uat=1700000000; path=/';
    optOut(true);
    document.cookie = '__client_uat=1700000000; path=/';
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    document.cookie = '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

    expect(storedRecord()['analytics']).toBe(false);
    expect(readCookiePreferences()).toEqual(NECESSARY_ONLY_PREFERENCES);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body)).decisions).toEqual([
      { purpose: ANALYTICS_CONSENT_PURPOSE, granted: false },
    ]);
    document.cookie = '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('does not force the account-side record off when the browser is silent', async () => {
    optOut(false);
    await applyAnalyticsConsentLocally(true);
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
  });

  it('holds the account-side record to off while the signal is on', () => {
    optOut(true);
    applyAnalyticsConsentLocally(true);
    expect(readCookiePreferences()).toEqual(NECESSARY_ONLY_PREFERENCES);
  });

  it('is reported to the interface so the switch can explain itself', () => {
    optOut(true);
    expect(isAnalyticsLockedByOptOutSignal()).toBe(true);
    optOut(false);
    expect(isAnalyticsLockedByOptOutSignal()).toBe(false);
  });
});

describe('a signed-in account that already answered elsewhere', () => {
  const afterNotice = `${POLICY_LAST_UPDATED.cookies}T12:00:00.000Z`;

  function signIn(signedIn: boolean): void {
    document.cookie = signedIn
      ? '__client_uat=1700000000; path=/'
      : '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  }

  function ledgerAnswers(consents: unknown[]): void {
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ consents }), { status: 200 }),
    );
  }

  afterEach(() => signIn(false));

  it('asks the ledger only when a session exists', async () => {
    signIn(false);
    expect(await readAccountCookieConsent()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('carries a decision made under the current cookie notice to this browser', async () => {
    signIn(true);
    ledgerAnswers([{ purpose: ANALYTICS_CONSENT_PURPOSE, granted: true, recordedAt: afterNotice }]);

    const record = await readAccountCookieConsent();
    expect(record).not.toBeNull();
    adoptAccountCookieConsent(record!);

    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
    expect(readCookieConsentRecord()?.decidedAt).toBe(afterNotice);
  });

  it('asks again when the account decision predates the current cookie notice', async () => {
    signIn(true);
    ledgerAnswers([
      { purpose: ANALYTICS_CONSENT_PURPOSE, granted: true, recordedAt: '1999-01-01T00:00:00.000Z' },
    ]);

    expect(await readAccountCookieConsent()).toBeNull();
  });

  it('treats a failed or empty ledger read as undecided', async () => {
    signIn(true);
    ledgerAnswers([]);
    expect(await readAccountCookieConsent()).toBeNull();

    fetchMock.mockImplementation(async () => new Response('{}', { status: 401 }));
    expect(await readAccountCookieConsent()).toBeNull();
  });
});

describe('a browser choice and the account it is signed in to', () => {
  const now = Date.now();
  const at = (offsetMs: number) => new Date(now + offsetMs).toISOString();
  const HOUR = 3_600_000;

  function signIn(signedIn: boolean): void {
    document.cookie = signedIn
      ? '__client_uat=1700000000; path=/'
      : '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  }

  function ledger(
    granted: boolean | null,
    recordedAt = at(0),
    withheldByWorkspace: string[] = [],
  ): void {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? new Response(JSON.stringify({ recorded: [] }), { status: 200 })
        : new Response(
            JSON.stringify({
              consents:
                granted === null
                  ? []
                  : [{ purpose: ANALYTICS_CONSENT_PURPOSE, granted, recordedAt }],
              withheldByWorkspace,
            }),
            { status: 200 },
          ),
    );
  }

  function posted(): unknown[] {
    return fetchMock.mock.calls
      .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)).decisions);
  }

  function choseSignedOut(analytics: boolean, decidedAt = at(-HOUR)): void {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(buildCookieConsentRecord({ necessary: true, analytics }, new Date(decidedAt))),
    );
  }

  afterEach(() => signIn(false));

  it('records a choice made before sign-up on the new account, once', async () => {
    choseSignedOut(true);
    signIn(true);
    ledger(null);

    await reconcileCookieConsentWithAccount();
    expect(posted()).toEqual([[{ purpose: ANALYTICS_CONSENT_PURPOSE, granted: true }]]);

    ledger(true);
    await reconcileCookieConsentWithAccount();
    expect(posted()).toHaveLength(1);
    expect(readCookiePreferences()?.analytics).toBe(true);
  });

  it('follows a withdrawal made on another device after this browser allowed analytics', async () => {
    choseSignedOut(true);
    signIn(true);
    ledger(false, at(0));

    await reconcileCookieConsentWithAccount();

    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
    expect(posted()).toEqual([]);
  });

  it('never moves one account’s permission to the next account on a shared browser', async () => {
    signIn(true);
    ledger(true);
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    await vi.waitFor(() => expect(storedRecord()['onAccount']).toBe(true));
    fetchMock.mockClear();

    ledger(null);
    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([]);
    expect(readCookiePreferences()).toBeNull();
  });

  it('records a later signed-out refusal on an account that had allowed analytics', async () => {
    choseSignedOut(false, at(0));
    signIn(true);
    ledger(true, at(-HOUR));

    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([[{ purpose: ANALYTICS_CONSENT_PURPOSE, granted: false }]]);
    expect(readCookiePreferences()?.analytics).toBe(false);
  });

  it('never replaces an account’s refusal with an Allow someone gave while signed out', async () => {
    choseSignedOut(true, at(0));
    signIn(true);
    ledger(false, at(-200 * HOUR));

    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([]);
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
  });

  it('ties a signed-out Allow to the first account that holds it, not to the next one too', async () => {
    choseSignedOut(true);
    signIn(true);
    ledger(true, at(0));
    await reconcileCookieConsentWithAccount();
    expect(readCookiePreferences()?.analytics).toBe(true);

    ledger(null);
    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([]);
    expect(readCookiePreferences()).toBeNull();
  });

  it('stops analytics when a workspace turned it off, whatever this browser had allowed', async () => {
    signIn(true);
    ledger(true, at(-HOUR));
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    await vi.waitFor(() => expect(storedRecord()['onAccount']).toBe(true));
    ledger(true, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);

    await reconcileCookieConsentWithAccount();

    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
  });

  it.each([
    ['on again when the account allowed it', true, { necessary: true, analytics: true }],
    ['off when the account refused it', false, { necessary: true, analytics: false }],
    ['unanswered when the account never answered', null, null],
  ])('reads as %s, once the workspace lifts its block', async (_label, granted, expected) => {
    choseSignedOut(true);
    signIn(true);
    ledger(granted, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);
    await reconcileCookieConsentWithAccount();
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });

    ledger(granted, at(-HOUR));
    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([]);
    expect(readCookiePreferences()).toEqual(expected);
  });

  it.each([
    ['Settings', () => applyAnalyticsConsentLocally(true)],
    ['the cookie notice', () => writeCookiePreferences(ALL_ACCEPTED_PREFERENCES)],
  ])('keeps analytics off when it is switched on in %s under a block', async (_label, allow) => {
    signIn(true);
    ledger(true, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);

    void allow();
    await vi.waitFor(() => expect(storedRecord()?.['withheldByWorkspace']).toBe(true));
    expect(readCookiePreferences()?.analytics).toBe(false);

    ledger(true, at(-HOUR));
    await reconcileCookieConsentWithAccount();
    expect(readCookiePreferences()?.analytics).toBe(true);
  });

  it('never lets analytics run from Settings while the workspace is still being read', async () => {
    signIn(true);
    ledger(true, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);
    const seen: unknown[] = [];
    const note = () => seen.push(readCookiePreferences()?.analytics);
    window.addEventListener('cookie-consent-updated', note);

    await applyAnalyticsConsentLocally(true);

    window.removeEventListener('cookie-consent-updated', note);
    expect(seen).toEqual([false]);
  });

  it('keeps a block when the account cannot be read while analytics is switched on', async () => {
    signIn(true);
    ledger(true, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);
    await applyAnalyticsConsentLocally(true);
    fetchMock.mockImplementation(async () => new Response('{}', { status: 503 }));

    await applyAnalyticsConsentLocally(true);
    expect(readCookiePreferences()?.analytics).toBe(false);

    ledger(true, at(-HOUR));
    await reconcileCookieConsentWithAccount();
    expect(readCookiePreferences()?.analytics).toBe(true);
  });

  it.each([
    ['after this person had refused', () => applyAnalyticsConsentLocally(false)],
    ['with nothing stored', () => undefined],
  ])('keeps a grant off %s until the account can be read', async (_label, before) => {
    signIn(true);
    await before();
    fetchMock.mockImplementation(async () => new Response('{}', { status: 503 }));

    await applyAnalyticsConsentLocally(true);
    expect(readCookiePreferences()?.analytics).toBe(false);

    ledger(true, at(0));
    await reconcileCookieConsentWithAccount();
    expect(readCookiePreferences()?.analytics).toBe(true);
  });

  it('keeps analytics running for an account already allowed when a read fails', async () => {
    signIn(true);
    ledger(true, at(0));
    await applyAnalyticsConsentLocally(true);
    fetchMock.mockImplementation(async () => new Response('{}', { status: 503 }));

    await applyAnalyticsConsentLocally(true);

    expect(readCookiePreferences()?.analytics).toBe(true);
  });

  it('lets a withdrawal made while a grant is being checked win', async () => {
    signIn(true);
    ledger(true, at(-HOUR));

    const grant = applyAnalyticsConsentLocally(true);
    void applyAnalyticsConsentLocally(false);
    await grant;

    expect(readCookiePreferences()?.analytics).toBe(false);
  });

  it('does not keep a workspace block it met before this browser had an answer', async () => {
    signIn(true);
    ledger(true, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);
    adoptAccountCookieConsent((await readAccountCookieConsent())!);
    expect(readCookiePreferences()?.analytics).toBe(false);

    ledger(true, at(-HOUR));
    await reconcileCookieConsentWithAccount();

    expect(readCookiePreferences()?.analytics).toBe(true);
  });

  it('keeps the person’s own refusal through a workspace block', async () => {
    choseSignedOut(false, at(0));
    signIn(true);
    ledger(true, at(-HOUR), [ANALYTICS_CONSENT_PURPOSE]);
    await reconcileCookieConsentWithAccount();

    ledger(true, at(-HOUR));
    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([[{ purpose: ANALYTICS_CONSENT_PURPOSE, granted: false }]]);
    expect(readCookiePreferences()?.analytics).toBe(false);
  });

  it('changes nothing when the account cannot be read or nobody is signed in', async () => {
    choseSignedOut(true);
    await reconcileCookieConsentWithAccount();
    expect(fetchMock).not.toHaveBeenCalled();

    signIn(true);
    fetchMock.mockImplementation(async () => new Response('{}', { status: 503 }));
    await reconcileCookieConsentWithAccount();

    expect(posted()).toEqual([]);
    expect(readCookiePreferences()?.analytics).toBe(true);
  });
});
