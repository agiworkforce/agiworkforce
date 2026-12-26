/**
 * A report a person wrote must reach the team once, under the account that wrote
 * it, even when the browser was offline, the worker restarted or the answer was lost.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
  feedbackReportBody,
  type FeedbackReportBody,
} from '@agiworkforce/cloud-contracts';
type FreeTrialClientModule = typeof import('../src/features/cloud-bridge/freeTrialClient');

const browser = vi.hoisted(() => ({
  local: {} as Record<string, unknown>,
  alarms: new Map<string, unknown>(),
  storageRefuses: false,
  storageUnreadable: false,
}));

vi.stubGlobal('chrome', {
  runtime: { getManifest: () => ({ version: '1.2.0' }), lastError: null },
  storage: {
    local: {
      get: async (keys: string[]) => {
        if (browser.storageUnreadable) throw new Error('The storage area could not be read');
        return Object.fromEntries(
          keys
            .filter((key) => key in browser.local)
            .map((key) => [key, structuredClone(browser.local[key])]),
        );
      },
      set: async (items: Record<string, unknown>) => {
        if (browser.storageRefuses) throw new Error('QUOTA_BYTES quota exceeded');
        Object.assign(browser.local, structuredClone(items));
      },
      remove: async (key: string) => {
        delete browser.local[key];
      },
    },
  },
  cookies: {
    getAll: async () =>
      auth.webSessionSince === null
        ? []
        : [{ name: '__client_uat', value: auth.webSessionSince, domain: '.agiworkforce.example' }],
  },
  alarms: {
    get: async (name: string) => browser.alarms.get(name),
    create: async (name: string, info: unknown) => {
      browser.alarms.set(name, info);
    },
    clear: async (name: string) => browser.alarms.delete(name),
  },
});

const auth = vi.hoisted(() => ({
  accountId: 'user_a' as string | null,
  offline: false,
  /** What Clerk's `__client_uat` holds for the site, or null without the cookie. */
  webSessionSince: null as string | null,
}));

vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialClientModule>()),
  FREE_TRIAL_GATEWAY: 'https://agiworkforce.example',
  getManagedCloudAuthContextOrThrow: async () => {
    if (auth.offline) throw new Error('The AGI Cloud sign-in could not be read. Try again.');
    return auth.accountId === null
      ? null
      : {
          token: `token-${auth.accountId}`,
          owner: { accountId: auth.accountId, authIncarnation: 'session' },
        };
  },
}));

vi.stubEnv('CLERK_SYNC_HOST', 'https://agiworkforce.example');

const {
  FEEDBACK_OUTBOX_ALARM,
  flushFeedbackOutbox,
  sendSignedOutReportsFromAccount,
  submitReport,
  deleteReport,
  forgetExpiredReports,
  keptReports,
  sendRefusedReportAgain,
} = await import('../src/features/feedback/outbox');

const { FEEDBACK_OUTBOX_KEY, eraseReportsOfAccount } =
  await import('../src/features/feedback/outbox-store');

const REPORT_URL = 'https://agiworkforce.example/api/feedback';

function report(name: string, occurredAt = new Date()): FeedbackReportBody {
  return feedbackReportBody({
    reportId: `report-${name}`.padEnd(20, '0'),
    source: 'chrome',
    type: 'bug',
    subject: 'Bug report',
    message: name,
    occurredAt: occurredAt.toISOString(),
    platform: 'Chrome extension 1.2.0',
    version: '1.2.0',
    userAgent: 'Chrome',
  });
}

const answers = {
  ok: () => Response.json({ success: true }),
  limited: () =>
    Response.json(
      { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests.' } },
      { status: 429, headers: { 'Retry-After': '900' } },
    ),
  invalid: () => Response.json({ error: { code: 'BAD_REQUEST', message: 'no' } }, { status: 400 }),
  down: () => new Response('', { status: 503 }),
};

let fetchMock = vi.fn<typeof fetch>();

interface Post {
  message: string;
  reportId: string;
  writtenBy: string | null | undefined;
  init: RequestInit;
}

function posts(): Post[] {
  return fetchMock.mock.calls
    .filter(([url]) => url === REPORT_URL)
    .map(([, init]) => {
      const body = JSON.parse(String(init?.body)) as FeedbackReportBody & {
        written_by?: string | null;
      };
      return {
        message: body.message,
        reportId: body.report_id,
        writtenBy: body.written_by,
        init: init!,
      };
    });
}

function outbox(): Array<{ owner: unknown; body: FeedbackReportBody }> {
  const stored = browser.local[FEEDBACK_OUTBOX_KEY] as
    { reports: Array<{ owner: unknown; body: FeedbackReportBody }> } | undefined;
  return stored?.reports ?? [];
}

beforeEach(() => {
  for (const key of Object.keys(browser.local)) delete browser.local[key];
  browser.alarms.clear();
  browser.storageRefuses = false;
  browser.storageUnreadable = false;
  Object.assign(auth, { accountId: 'user_a', offline: false, webSessionSince: null });
  fetchMock = vi.fn<typeof fetch>(async () => answers.ok());
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('sending a report', () => {
  it('writes it down before the request and crosses it off once it is taken', async () => {
    let atRequest = 0;
    fetchMock.mockImplementation(async () => {
      atRequest = outbox().length;
      return answers.ok();
    });

    await expect(submitReport(report('first'))).resolves.toEqual({ kind: 'sent' });

    expect(atRequest).toBe(1);
    expect(browser.local).not.toHaveProperty(FEEDBACK_OUTBOX_KEY);
    expect(posts()[0]!.init.headers).toMatchObject({ Authorization: 'Bearer token-user_a' });
    expect(browser.alarms.size).toBe(0);
  });

  it('keeps a report whose answer was lost and sends it again under the same id', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(submitReport(report('lost'))).resolves.toEqual({ kind: 'queued' });
    expect(browser.alarms.has(FEEDBACK_OUTBOX_ALARM)).toBe(true);

    await flushFeedbackOutbox();
    expect(posts().map(({ reportId }) => reportId)).toEqual([
      'report-lost000000000',
      'report-lost000000000',
    ]);
    expect(outbox()).toEqual([]);
    expect(browser.alarms.size).toBe(0);
  });

  it('waits out the hourly limit, unless the person asks', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fetchMock.mockResolvedValueOnce(answers.limited());
    await expect(submitReport(report('limited'))).resolves.toEqual({
      kind: 'rate-limited',
      kept: true,
    });

    await flushFeedbackOutbox();
    expect(posts()).toHaveLength(1);

    vi.setSystemTime(Date.now() + 901_000);
    fetchMock.mockResolvedValueOnce(answers.down());
    await flushFeedbackOutbox();
    expect(posts()).toHaveLength(2);
    await flushFeedbackOutbox();
    expect(posts()).toHaveLength(2);

    await flushFeedbackOutbox({ now: true });
    expect(posts()).toHaveLength(3);
    expect(outbox()).toEqual([]);
  });

  it('does not keep a report the server will never take', async () => {
    fetchMock.mockResolvedValue(answers.invalid());
    await expect(submitReport(report('invalid'))).resolves.toEqual({ kind: 'refused' });
    expect(outbox()).toEqual([]);
  });

  it('says there is no room instead of dropping an older report', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    for (let index = 0; index < FEEDBACK_REPORT_QUEUE_MAX; index += 1)
      await submitReport(report(`kept-${index}`));

    await expect(submitReport(report('over'))).resolves.toEqual({
      kind: 'not-sent',
      reason: 'queue-full',
    });
    expect(outbox()).toHaveLength(FEEDBACK_REPORT_QUEUE_MAX);
    expect(outbox()[0]!.body.message).toBe('kept-0');
  });

  it('does not claim a report is saved when the browser could not store it', async () => {
    browser.storageRefuses = true;
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(submitReport(report('unsaved'))).resolves.toEqual({
      kind: 'not-sent',
      reason: 'storage',
    });
  });

  it('does not erase what is waiting when the storage cannot be read for a moment', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await submitReport(report('waiting'));

    browser.storageUnreadable = true;
    await expect(submitReport(report('second'))).resolves.toEqual({
      kind: 'not-sent',
      reason: 'storage',
    });
    await expect(flushFeedbackOutbox({ now: true })).rejects.toThrow('could not be read');
    browser.storageUnreadable = false;

    expect(outbox().map(({ body }) => body.message)).toEqual(['waiting']);
  });

  it('sends a report once when the worker and the page act together, and loses neither', async () => {
    await Promise.all([
      submitReport(report('one')),
      flushFeedbackOutbox({ now: true }),
      submitReport(report('two')),
      flushFeedbackOutbox({ now: true }),
    ]);

    expect(
      posts()
        .map(({ message }) => message)
        .sort(),
    ).toEqual(['one', 'two']);
    expect(outbox()).toEqual([]);
  });

  it('stops at the first report that cannot go and keeps the rest in order', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    for (const name of ['one', 'two', 'three']) await submitReport(report(name));
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(answers.ok()).mockResolvedValueOnce(answers.down());

    await flushFeedbackOutbox();

    expect(outbox().map(({ body }) => body.message)).toEqual(['two', 'three']);
  });

  it('drops a report too old to describe the extension, and a damaged record', async () => {
    const old = new Date(Date.now() - FEEDBACK_REPORT_MAX_AGE_DAYS * 86_400_000 - 1000);
    browser.local[FEEDBACK_OUTBOX_KEY] = {
      retryAt: 'soon',
      reports: [
        null,
        { owner: { kind: 'account', accountId: 'user_a' }, body: report('old', old) },
      ],
    };
    browser.alarms.set(FEEDBACK_OUTBOX_ALARM, {});

    await flushFeedbackOutbox();

    expect(posts()).toEqual([]);
    expect(outbox()).toEqual([]);
    expect(JSON.stringify(browser.local)).not.toContain('"message"');
    expect(browser.alarms.size).toBe(0);

    await expect(keptReports()).resolves.toMatchObject({ expired: [old.toISOString()] });
    auth.accountId = 'user_b';
    await expect(keptReports()).resolves.toMatchObject({ expired: [] });
    auth.accountId = 'user_a';
    await forgetExpiredReports();
    expect(browser.local).not.toHaveProperty(FEEDBACK_OUTBOX_KEY);
  });

  it('is not kept longer, nor held back, by a clock that was ahead', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    browser.local[FEEDBACK_OUTBOX_KEY] = {
      retryAt: now + 3 * 86_400_000,
      reports: [
        {
          owner: { kind: 'account', accountId: 'user_b' },
          body: report('future', new Date(now + 30 * 86_400_000)),
        },
        { owner: { kind: 'account', accountId: 'user_a' }, body: report('held') },
      ],
    };
    await flushFeedbackOutbox();
    expect(posts().map(({ message }) => message)).toEqual(['held']);

    vi.setSystemTime(now + FEEDBACK_REPORT_MAX_AGE_DAYS * 86_400_000);
    await flushFeedbackOutbox();
    expect(outbox()).toEqual([]);
  });

  it('takes no page of a proxy for a yes', async () => {
    fetchMock.mockImplementation(async () => new Response('<html>Sign in to this network</html>'));
    await expect(submitReport(report('proxy'))).resolves.toEqual({ kind: 'queued' });
    await flushFeedbackOutbox({ now: true });
    expect(outbox().map(({ body }) => body.message)).toEqual(['proxy']);
  });

  it('keeps a report the server refuses, marked, until its author decides', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await submitReport(report('bad'));
    fetchMock.mockResolvedValue(answers.invalid());
    await flushFeedbackOutbox();
    await flushFeedbackOutbox({ now: true });

    expect(posts()).toHaveLength(2);
    expect(browser.alarms.size).toBe(0);
    await expect(keptReports()).resolves.toMatchObject({
      sending: 0,
      refused: [{ reportId: 'report-bad0000000000', message: 'bad' }],
    });

    await sendRefusedReportAgain('report-bad0000000000');
    expect(posts()).toHaveLength(3);
    await deleteReport('report-bad0000000000');
    expect(browser.local).not.toHaveProperty(FEEDBACK_OUTBOX_KEY);
  });

  it('keeps a refused report for two weeks from the refusal, whatever is tried meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    browser.local[FEEDBACK_OUTBOX_KEY] = {
      retryAt: 0,
      reports: [
        {
          owner: { kind: 'account', accountId: 'user_a' },
          body: report('bad', new Date(now - 13 * 86_400_000)),
          refusedAt: new Date(now).toISOString(),
        },
      ],
    };
    vi.setSystemTime(now + 13 * 86_400_000);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await sendRefusedReportAgain('report-bad0000000000');
    await expect(keptReports()).resolves.toMatchObject({ refused: [{ message: 'bad' }] });

    vi.setSystemTime(now + 14 * 86_400_000);
    await expect(keptReports()).resolves.toMatchObject({
      refused: [],
      expired: [expect.any(String)],
    });
  });

  it.each([415, 422])('ends the attempts at %i, and waits after a 404', async (status) => {
    fetchMock.mockImplementation(async () => Response.json({}, { status: 404 }));
    await expect(submitReport(report('elsewhere'))).resolves.toEqual({ kind: 'queued' });
    fetchMock.mockImplementation(async () => Response.json({}, { status }));
    await expect(submitReport(report('no'))).resolves.toEqual({ kind: 'refused' });
  });
});

describe('whose report it is', () => {
  it('never sends a report under another account', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await submitReport(report('from-a'));

    auth.accountId = 'user_b';
    await flushFeedbackOutbox({ now: true });
    auth.accountId = null;
    await flushFeedbackOutbox({ now: true });
    expect(posts()).toHaveLength(1);
    await expect(keptReports()).resolves.toMatchObject({ sending: 0, signedOut: 0 });

    auth.accountId = 'user_a';
    await flushFeedbackOutbox({ now: true });
    expect(posts()[1]!.init.headers).toMatchObject({ Authorization: 'Bearer token-user_a' });
    expect(posts()[1]!.writtenBy).toBeUndefined();
  });

  it('sends a signed-out report without an account, with a token the site gave', async () => {
    auth.accountId = null;
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/api/csrf') ? Response.json({ token: 'csrf-1' }) : answers.ok(),
    );

    await expect(submitReport(report('anonymous'))).resolves.toEqual({ kind: 'sent' });

    expect(posts()[0]!.init).toMatchObject({ credentials: 'include' });
    expect(posts()[0]!.init.headers).toMatchObject({ 'x-csrf-token': 'csrf-1' });
    expect(posts()[0]!.init.headers).not.toHaveProperty('Authorization');
    expect(posts()[0]!.writtenBy).toBeNull();
  });

  it('holds a signed-out report while a web session would put a name on it', async () => {
    auth.accountId = null;
    auth.webSessionSince = '1792370668';
    await expect(submitReport(report('held'))).resolves.toEqual({ kind: 'queued' });
    expect(fetchMock).not.toHaveBeenCalled();

    auth.accountId = 'user_a';
    await flushFeedbackOutbox({ now: true });
    expect(posts()).toEqual([]);
    await expect(keptReports()).resolves.toMatchObject({ sending: 0, signedOut: 1 });

    await sendSignedOutReportsFromAccount();
    expect(posts()[0]!.init.headers).toMatchObject({ Authorization: 'Bearer token-user_a' });
    expect(outbox()).toEqual([]);
  });

  it('gives a report written offline to the account that can be read next', async () => {
    auth.offline = true;
    await expect(submitReport(report('offline'))).resolves.toEqual({ kind: 'queued' });
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(keptReports()).resolves.toMatchObject({ sending: 1, signedOut: 0 });

    auth.offline = false;
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await flushFeedbackOutbox();
    expect(outbox()[0]!.owner).toEqual({ kind: 'account', accountId: 'user_a' });

    auth.accountId = 'user_b';
    await flushFeedbackOutbox();
    expect(posts()).toHaveLength(1);
    auth.accountId = 'user_a';
    await flushFeedbackOutbox();
    expect(posts().map(({ message }) => message)).toEqual(['offline', 'offline']);
    expect(outbox()).toEqual([]);
  });

  it('sends a report of someone who signed out of the site earlier', async () => {
    auth.accountId = null;
    auth.webSessionSince = '0';
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/api/csrf') ? Response.json({ token: 'csrf-1' }) : answers.ok(),
    );
    await expect(submitReport(report('signed out'))).resolves.toEqual({ kind: 'sent' });
    expect(posts()[0]!.writtenBy).toBeNull();
  });

  it('knows when a signed-out report may already be with the team', async () => {
    auth.accountId = null;
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/api/csrf')) return Response.json({ token: 'csrf-1' });
      throw new TypeError('Failed to fetch');
    });
    await submitReport(report('no answer'));
    auth.accountId = 'user_a';
    await expect(keptReports()).resolves.toMatchObject({
      signedOut: 1,
      signedOutUnconfirmed: true,
    });
  });

  it('does not say so of one that never left', async () => {
    auth.accountId = null;
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await submitReport(report('no token'));
    auth.accountId = 'user_a';
    await expect(keptReports()).resolves.toMatchObject({
      signedOut: 1,
      signedOutUnconfirmed: false,
    });
  });

  it('erases what an account had not sent when the person logs out, and nobody else\u2019s', async () => {
    const owners = [
      { kind: 'account', accountId: 'user_a' },
      { kind: 'account', accountId: 'user_b' },
      { kind: 'signed-out' },
      { kind: 'unread' },
    ];
    const fill = () => {
      browser.local[FEEDBACK_OUTBOX_KEY] = {
        retryAt: 0,
        reports: owners.map((owner, index) => ({ owner, body: report(`of-${index}`) })),
        expired: owners.map((owner) => ({ owner, writtenAt: new Date().toISOString() })),
      };
    };
    fill();
    await eraseReportsOfAccount('user_a');
    expect(outbox().map(({ owner }) => owner)).toEqual([owners[1], owners[2]]);

    fill();
    await eraseReportsOfAccount(null);
    expect(outbox().map(({ owner }) => owner)).toEqual([owners[2]]);
  });
});
