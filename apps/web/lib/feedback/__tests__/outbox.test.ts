import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_QUEUE_MAX,
} from '@agiworkforce/cloud-contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CACHE_SCOPE_STORAGE_KEY } from '@shared/stores/kept-unsent-work';
import { __resetPageAccountForTests, notePageAccount } from '@shared/stores/page-account';

type SecureRandomModule = typeof import('@/lib/secure-random');

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
  clearCsrfToken: vi.fn(),
}));

/** Every wait at its longest, so that a test can say when the next attempt is. */
vi.mock('@/lib/secure-random', async (importOriginal) => ({
  ...(await importOriginal<SecureRandomModule>()),
  secureRandomFloat: () => 1,
}));

import {
  keepForLater,
  sendUnsentReports,
  startFeedbackOutbox,
  waitBeforeNextAttempt,
} from '../outbox';
import type { OutgoingReport } from '../send';
import {
  KEPT_PICTURE_MAX_BYTES,
  UNSENT_REPORT_PREFIX,
  announceUnsentReports,
  keepUnsentReport,
  readUnsentReports,
  removeUnsentReport,
  shownFeedback,
} from '../unsent-reports';

type DropFirst<T extends unknown[]> = T extends [unknown, ...infer Rest] ? Rest : never;

const DAY_MS = 24 * 60 * 60 * 1000;
const fetchMock = vi.fn<typeof fetch>();
let nextId = 0;

function report(message: string, writtenAt = Date.now()): OutgoingReport {
  nextId += 1;
  return {
    report_id: `report-${String(nextId).padStart(12, '0')}`,
    occurred_at: new Date(writtenAt).toISOString(),
    subject: 'Something is broken · Web chat',
    message,
    metadata: {
      source: 'web',
      type: 'bug',
      platform: 'web',
      version: 'unknown',
      user_agent: 'test',
    },
  };
}

function answer(status: number, body: unknown = {}, headers: HeadersInit = {}): void {
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status, headers }));
}

function sentMessages(): unknown[] {
  return fetchMock.mock.calls.map(
    ([, init]) => (JSON.parse(String(init?.body)) as OutgoingReport).message,
  );
}

/** The account this browser's storage is recorded for, as the account store writes it. */
function storageIsOf(accountId: string): void {
  localStorage.setItem(CACHE_SCOPE_STORAGE_KEY, `${accountId}/personal`);
}

/** Keeps a report as the page of `accountId` does while that account is the browser's. */
function keep(accountId: string | null, ...rest: DropFirst<Parameters<typeof keepUnsentReport>>) {
  if (accountId !== null) storageIsOf(accountId);
  return keepUnsentReport(accountId, ...rest);
}

const keptKeys = () =>
  Object.keys(localStorage).filter((key) => key.startsWith(UNSENT_REPORT_PREFIX));

const waiting = (accountId: string | null) =>
  readUnsentReports(accountId).map((entry) => entry.report.message);

beforeEach(() => {
  localStorage.clear();
  __resetPageAccountForTests();
  fetchMock.mockReset();
  answer(200, { success: true });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  document.cookie = '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = '__session=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reports waiting in the browser', () => {
  it('are sent only for the account that wrote them', async () => {
    keep('user-1', report('from one'), 'offline', 0);
    keep('user-2', report('from two'), 'offline', 0);
    keep(null, report('from a visitor'), 'offline', 0);
    notePageAccount('user-2');

    await sendUnsentReports('connection');

    expect(sentMessages()).toEqual(['from two']);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({ written_by: 'user-2' });
    expect(waiting('user-1')).toEqual(['from one']);
    expect(waiting(null)).toEqual(['from a visitor']);
  });

  it('wait while it is not known who is signed in, and a visitor\u2019s go once nobody is', async () => {
    keep(null, report('from a visitor'), 'offline', 0);
    document.cookie = '__client_uat=1700000000';
    await sendUnsentReports('person');
    expect(fetchMock).not.toHaveBeenCalled();

    document.cookie = '__client_uat=0';
    await sendUnsentReports('person');
    expect(sentMessages()).toEqual(['from a visitor']);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({ written_by: null });
  });

  it('go in the order they were written', async () => {
    const now = Date.now();
    keep('user-1', report('second', now - 1_000), 'offline', 0);
    keep('user-1', report('first', now - 5_000), 'offline', 0);
    notePageAccount('user-1');
    await sendUnsentReports('connection');
    expect(sentMessages()).toEqual(['first', 'second']);
    expect(waiting('user-1')).toEqual([]);
  });

  it('are left alone once too old to describe the product', async () => {
    const tooOld = Date.now() - FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS - 1_000;
    keep('user-1', report('long ago', tooOld), 'offline', 0);
    notePageAccount('user-1');
    await sendUnsentReports('person');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(waiting('user-1')).toEqual([]);
    expect(JSON.stringify(localStorage)).not.toContain('long ago');
  });

  it('leave a word for their own author when their time is up, until it is seen', () => {
    const tooOld = Date.now() - FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS - 1_000;
    const old = report('long ago', tooOld);
    keep('user-1', old, 'offline', 0);
    announceUnsentReports();

    expect(shownFeedback('user-2').notes).toEqual([]);
    expect(shownFeedback('user-1')).toMatchObject({
      reports: [],
      notes: [{ what: 'expired', writtenAt: old.occurred_at }],
    });

    removeUnsentReport(old.report_id);
    expect(shownFeedback('user-1').notes).toEqual([]);
    expect(keptKeys()).toEqual([]);
  });

  it('are kept for no longer than others when the clock was ahead', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    keep('user-1', report('from the future', now + 30 * DAY_MS), 'offline', 0);
    expect(waiting('user-1')).toEqual(['from the future']);

    vi.setSystemTime(now + FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS);
    expect(waiting('user-1')).toEqual([]);
  });

  it('are dropped, not sent, when the entry is not one this app wrote', async () => {
    localStorage.setItem(`${UNSENT_REPORT_PREFIX}broken`, '{"accountId":"user-1"');
    localStorage.setItem(
      `${UNSENT_REPORT_PREFIX}another`,
      JSON.stringify({
        format: 'agi-feedback-report/1',
        accountId: 'user-1',
        attempts: 1,
        notBefore: 0,
        reason: 'offline',
        report: report('kept under a key that is not its own'),
      }),
    );
    notePageAccount('user-1');
    await sendUnsentReports('person');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(keptKeys()).toEqual([]);
  });

  it('are no more than one installation may keep', () => {
    for (let index = 0; index < FEEDBACK_REPORT_QUEUE_MAX; index += 1) {
      expect(keep('user-1', report(`r${index}`), 'offline', 0).kept).toBe(true);
    }
    expect(keep('user-1', report('no room'), 'offline', 0)).toEqual({
      kept: false,
      why: 'full',
    });
  });

  it('keep the words when the picture does not fit in the browser', async () => {
    const heavy = `data:image/png;base64,${'A'.repeat(KEPT_PICTURE_MAX_BYTES * 2)}`;
    storageIsOf('user-1');
    const kept = await keepForLater(
      'user-1',
      { ...report('look at this'), screenshot: { data_url: heavy } },
      { kind: 'unreachable' },
    );
    expect(kept).toEqual({ kept: true, withoutPicture: true });
    expect(readUnsentReports('user-1')[0]?.report).not.toHaveProperty('screenshot');
  });

  it('say that nothing was kept when the browser refuses to store it', () => {
    storageIsOf('user-1');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(keepUnsentReport('user-1', report('lost?'), 'offline', 0)).toEqual({
      kept: false,
      why: 'storage',
    });
  });
});

describe('trying again', () => {
  beforeEach(() => notePageAccount('user-1'));

  it('writes nothing back once the person has logged out', async () => {
    let settle!: (response: Response) => void;
    fetchMock.mockImplementation(() => new Promise((resolve) => (settle = resolve)));
    keep('user-1', report('on its way'), 'offline', 0);
    const attempt = sendUnsentReports('connection');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    localStorage.clear();
    settle(new Response('{}', { status: 503 }));
    await attempt;
    expect(keptKeys()).toEqual([]);

    await expect(
      keepForLater('user-1', report('answered too late'), { kind: 'unreachable' }),
    ).resolves.toEqual({ kept: false, why: 'storage' });
    expect(keptKeys()).toEqual([]);
  });

  it('stops at the first failure and waits longer each time, whatever the server asks', async () => {
    keep('user-1', report('one', Date.now() - 2_000), 'server', 0);
    keep('user-1', report('two'), 'server', 0);
    answer(429, {}, { 'retry-after': '600' });
    const before = Date.now();

    await sendUnsentReports('timer');

    expect(sentMessages()).toEqual(['one']);
    const [first, second] = readUnsentReports('user-1');
    expect(first).toMatchObject({ attempts: 2, reason: 'server' });
    expect(first?.notBefore).toBeGreaterThanOrEqual(before + 600_000);
    expect(second).toMatchObject({ attempts: 1, notBefore: 0 });
  });

  it('does not send one that has to wait, except when the person asks', async () => {
    keep('user-1', report('later'), 'server', Date.now() + 60_000);
    await sendUnsentReports('timer');
    await sendUnsentReports('connection');
    expect(fetchMock).not.toHaveBeenCalled();
    await sendUnsentReports('person');
    expect(sentMessages()).toEqual(['later']);
  });

  it('stops sending one the server will not take, and goes on with the next', async () => {
    keep('user-1', report('refused', Date.now() - 2_000), 'offline', 0);
    keep('user-1', report('fine'), 'offline', 0);
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 400 }));
    await sendUnsentReports('connection');
    expect(waiting('user-1')).toEqual(['refused']);
    expect(readUnsentReports('user-1')[0]?.reason).toBe('refused');

    await sendUnsentReports('connection');
    expect(sentMessages()).toEqual(['refused', 'fine']);
  });

  it.each([403, 404, 408])(
    'waits after an answer %i that is not about the report',
    async (status) => {
      keep('user-1', report('in the way'), 'offline', 0);
      answer(status);
      await sendUnsentReports('connection');
      expect(readUnsentReports('user-1')[0]?.reason).toBe('server');
    },
  );

  it('keeps one that got a page of somebody else for an answer', async () => {
    keep('user-1', report('through a proxy'), 'offline', 0);
    fetchMock.mockImplementation(async () => new Response('<html>Sign in to the guest network'));
    await sendUnsentReports('connection');
    expect(readUnsentReports('user-1')[0]).toMatchObject({ attempts: 2, reason: 'server' });
  });

  it('sends one that is too large with its picture without it, and says so', async () => {
    const heavy = { ...report('look'), screenshot: { data_url: 'data:image/png;base64,AAAA' } };
    keep('user-1', heavy, 'offline', 0);
    fetchMock.mockResolvedValueOnce(new Response('Request Entity Too Large', { status: 413 }));
    await sendUnsentReports('connection');

    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toHaveProperty('screenshot');
    expect(bodies[1]).not.toHaveProperty('screenshot');
    expect(bodies[1].report_id).toBe(heavy.report_id);
    expect(shownFeedback('user-1')).toMatchObject({
      reports: [],
      notes: [{ what: 'sent-without-picture' }],
    });
  });

  it('does not wait for a time that a wrong clock wrote down', async () => {
    keep('user-1', report('held back'), 'server', Date.now() + 3 * DAY_MS);
    await sendUnsentReports('timer');
    expect(sentMessages()).toEqual(['held back']);
  });

  it('keeps a refused one for two weeks from the refusal, whatever is tried meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = Date.now();
    keep('user-1', report('refused', now - 13 * DAY_MS), 'offline', 0);
    answer(400);
    await sendUnsentReports('connection');

    vi.setSystemTime(now + 13 * DAY_MS);
    answer(503);
    await sendUnsentReports('person');
    expect(readUnsentReports('user-1')[0]).toMatchObject({ reason: 'refused', attempts: 3 });

    vi.setSystemTime(now + 14 * DAY_MS);
    expect(waiting('user-1')).toEqual([]);
    announceUnsentReports();
    expect(shownFeedback('user-1').notes).toMatchObject([{ what: 'expired' }]);
  });

  it('keeps one whose session turned out to be another person\u2019s', async () => {
    keep('user-1', report('mine'), 'offline', 0);
    answer(409);
    await sendUnsentReports('connection');
    expect(waiting('user-1')).toEqual(['mine']);
  });

  it('gives up on a server that never answers and keeps the report', async () => {
    vi.useFakeTimers();
    keep('user-1', report('hello?'), 'offline', 0);
    fetchMock.mockImplementation(() => new Promise(() => undefined));
    const attempt = sendUnsentReports('connection');
    await vi.advanceTimersByTimeAsync(30_000);
    await attempt;
    expect(readUnsentReports('user-1')[0]).toMatchObject({ attempts: 2, reason: 'offline' });
  });

  it('waits twice as long each time and never longer than an hour', () => {
    expect([1, 2, 3].map((attempts) => waitBeforeNextAttempt(attempts, 1))).toEqual([
      30_000, 60_000, 120_000,
    ]);
    expect(waitBeforeNextAttempt(1, 0)).toBe(15_000);
    expect(waitBeforeNextAttempt(40, 1)).toBe(3_600_000);
  });
});

describe('the outbox of a page', () => {
  beforeEach(() => storageIsOf('user-1'));

  it('sends at start, once however many forms the page has, and on each reconnection', async () => {
    notePageAccount('user-1');
    keep('user-1', report('at start'), 'offline', Date.now() + 60_000);
    const stops = [startFeedbackOutbox(), startFeedbackOutbox()];
    await vi.waitFor(() => expect(sentMessages()).toEqual(['at start']));

    keep('user-1', report('after the tunnel'), 'offline', Date.now() + 60_000);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(sentMessages()).toEqual(['at start', 'after the tunnel']));

    for (const stop of stops) stop();
    keep('user-1', report('nobody listens'), 'offline', 0);
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(sentMessages()).toHaveLength(2);
  });

  it('tries again by itself when the wait is over', async () => {
    vi.useFakeTimers();
    notePageAccount('user-1');
    const stop = startFeedbackOutbox();
    answer(503);
    await keepForLater('user-1', report('patience'), { kind: 'unavailable', status: 503 });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sentMessages()).toEqual(['patience']);

    answer(200, { success: true });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sentMessages()).toEqual(['patience', 'patience']);
    expect(waiting('user-1')).toEqual([]);
    stop();
  });

  it('sets no timer while there is no connection', async () => {
    vi.useFakeTimers();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    notePageAccount('user-1');
    const stop = startFeedbackOutbox();
    await keepForLater('user-1', report('in a tunnel'), { kind: 'unreachable' });
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });
});
