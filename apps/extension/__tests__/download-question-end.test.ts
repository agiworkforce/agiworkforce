/**
 * A file Chrome can finish by itself (EXT-DOWNLOAD-CLICK-APPROVAL-01): its name is held open while the
 * person is asked, it is cancelled before Chrome stops waiting, and a later yes fetches it again. Run
 * through the real watch against Chrome's rules in `fixtures/fake-downloads.ts`.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  describeDownloadOutcomes,
  watchClickDownloads,
  type ClickDownloadWatchOptions,
  type DownloadAnswer,
} from '../src/features/computer-use/clickDownloadWatch';
import { downloadHoldOf } from '../src/features/computer-use/downloadHold';
import type { DownloadCardOutcome } from '../src/features/browser-tools/downloadKind';
import { EXTENSION_ID, createFakeDownloads, type FakeStart } from './fixtures/fake-downloads';

const PAGE = 'https://reports.example.com/page';
const REPORT: FakeStart = {
  url: 'https://reports.example.com/get?id=5',
  name: 'report.csv',
  referrer: PAGE,
};
const HOST = 'reports.example.com';

function setup(extra: Partial<ClickDownloadWatchOptions> = {}, answer?: DownloadAnswer) {
  const fake = createFakeDownloads();
  let reply: (value: DownloadAnswer) => void = () => undefined;
  const ask = vi.fn(
    async (): Promise<DownloadAnswer> => answer ?? new Promise((resolve) => (reply = resolve)),
  );
  const outcome = vi.fn();
  const seen: number[] = [];
  const watch = (more: Partial<ClickDownloadWatchOptions> = {}) =>
    watchClickDownloads({
      ownerPageUrls: async () => [PAGE],
      allowed: async () => true,
      downloads: fake.api,
      ask,
      onOutcome: outcome,
      onForeignStopped: vi.fn(),
      onSeen: (id) => seen.push(id),
      ...extra,
      ...more,
    });
  return { fake, ask, outcome, seen, watch, reply: (value: DownloadAnswer) => reply(value) };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('chrome', { runtime: { id: EXTENSION_ID } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('several watches and the one name listener Chrome allows', () => {
  it('lets a second watch open while the first is open, and ends both', () => {
    const { fake, watch } = setup();
    const stops = [watch(), watch()];
    expect(fake.listeners.onNaming.size).toBe(1);
    for (const stop of stops) stop();
    expect(fake.listeners.onNaming.size).toBe(0);
    expect(fake.listeners.onCreated.size).toBe(0);
  });

  it('lets the next step open a watch while an earlier card is still open', async () => {
    const { fake, ask, watch } = setup();
    const stop = watch();
    fake.start(REPORT);
    await pass(1);
    stop();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(watch).not.toThrow();
    expect(fake.listeners.onNaming.size).toBe(1);
  });

  it('gives a download to the watch whose page started it, and asks once', async () => {
    const { fake, ask, watch } = setup();
    const other = vi.fn(async (): Promise<DownloadAnswer> => 'allow');
    watch();
    watch({ ownerPageUrls: async () => ['https://elsewhere.example/'], ask: other });
    fake.start(REPORT);
    await pass(1);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it('does not ask about a download AGI itself starts', async () => {
    const { fake, ask, watch } = setup();
    watch();
    fake.start({ ...REPORT, byExtensionId: EXTENSION_ID });
    await pass(1);
    expect(ask).not.toHaveBeenCalled();
    expect(fake.saved()).toEqual(['report.csv']);
  });
});

describe('a listener that a worker left behind when it ended', () => {
  it('lets a name go at once when the worker starts, and is gone after that', async () => {
    const { fake } = setup();
    downloadHoldOf(fake.api).dropLeftover();
    expect(fake.listeners.onNaming.size).toBe(1);
    fake.start({ ...REPORT, name: 'mine.csv' });
    expect(fake.saved()).toEqual(['mine.csv']);
    await pass(1_000);
    expect(fake.listeners.onNaming.size).toBe(0);
  });

  it('stays while a step is watched, and still holds what that step starts', async () => {
    const { fake, ask, watch } = setup();
    downloadHoldOf(fake.api).dropLeftover();
    const stop = watch();
    await pass(1_500);
    fake.start(REPORT);
    await pass(100);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fake.saved()).toEqual([]);
    stop();
  });

  it('is asked for as the worker starts, before anything is awaited', () => {
    const worker = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/background.ts'),
      'utf8',
    );
    expect(worker).toMatch(
      /^if \(chrome\.downloads\) downloadHoldOf\(chrome\.downloads\)\.dropLeftover\(\);$/mu,
    );
  });
});

describe('a download of the person’s own while a step is watched', () => {
  const MINE: FakeStart = {
    url: 'https://files.bank.example/statement.pdf',
    name: 'statement.pdf',
    referrer: 'https://bank.example/me#top',
  };
  const pages = (others: string[], task: string[] = [PAGE]) => ({
    openPages: async () => ({ task, others }),
  });

  it.each<[string, Partial<FakeStart>, string[]]>([
    ['the page it came from', {}, ['https://bank.example/me']],
    ['only the site, for a file from another site', { referrer: 'https://bank.example/' }, []],
    ['a program', { name: 'setup.exe' }, []],
  ])('is saved as it is when Chrome names %s', async (_what, more, others) => {
    const takeAskedFor = vi.fn(() => true);
    const { fake, ask, outcome, seen, watch } = setup(
      {
        takeAskedFor,
        ...pages([...others, 'https://bank.example/me', 'https://reports.example.com/mine']),
      },
      'unanswered',
    );
    watch();
    const id = fake.start({ ...MINE, ...more });
    await pass(1);
    expect(fake.saved()).toEqual([more.name ?? 'statement.pdf']);
    expect(fake.item(id).paused).toBe(false);
    await pass(20_000);
    for (const told of [takeAskedFor, ask, outcome]) expect(told).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });

  it.each<[string, Partial<FakeStart>]>([
    ['Chrome names no page', { referrer: '' }],
    ['the page is open in the task too', { referrer: PAGE }],
    ['the task is on its site, at another page', { referrer: 'https://reports.example.com/mine' }],
    ['the site alone is named and the task is on it', { referrer: 'https://reports.example.com/' }],
    ['no open page matches', { referrer: 'https://gone.example/' }],
  ])('counts as the task’s when %s', async (_what, more) => {
    const { fake, ask, watch } = setup(
      pages(['https://bank.example/me', 'https://reports.example.com/mine', PAGE]),
    );
    watch();
    fake.start({ ...MINE, ...more });
    await pass(20_000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fake.saved()).toEqual([]);
  });

  it('counts as the task’s when the task’s own tab was seen to ask for it', async () => {
    const { fake, ask, watch } = setup({
      ...pages(['https://bank.example/me']),
      requestMethod: (url) => (url === MINE.url ? 'GET' : undefined),
    });
    watch();
    fake.start(MINE);
    await pass(20_000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fake.saved()).toEqual([]);
  });

  it('counts as a task’s when the page is in a tab of any task being watched', async () => {
    const { fake, ask, watch } = setup();
    watch(pages(['https://other.example/'], [PAGE, 'https://bank.example/me']));
    watch({
      ownerPageUrls: async () => ['https://other.example/'],
      ...pages([PAGE, MINE.referrer!]),
    });
    fake.start(MINE);
    await pass(1);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('is asked about when what is open cannot be read in time', async () => {
    const { fake, ask, watch } = setup({ openPages: () => new Promise(() => undefined) });
    watch();
    fake.start(MINE);
    await pass(60_000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fake.saved()).toEqual([]);
  });

  it('is still stopped when its site is blocked', async () => {
    const stopped = vi.fn();
    const { fake, watch } = setup({
      ...pages(['https://bank.example/me']),
      allowed: async (url) => !url.includes('files.bank.example'),
      onForeignStopped: stopped,
    });
    watch();
    fake.start(MINE);
    await pass(1_000);
    expect(fake.saved()).toEqual([]);
    expect(stopped).toHaveBeenCalledTimes(1);
  });
});

describe('when Chrome’s own record of a download is missing', () => {
  it.each<[string, () => Promise<chrome.downloads.DownloadItem[]>]>([
    ['empty', async () => []],
    ['never given', () => new Promise(() => undefined)],
  ])('%s: the file is asked about, and nothing is saved unanswered', async (_what, search) => {
    const { fake, ask, watch } = setup();
    fake.api.search = search;
    watch();
    fake.start(REPORT);
    await pass(60_000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fake.saved()).toEqual([]);
  });

  it.each([true, false])(
    'the second fetch is still checked, with another watch open: %s',
    async (watched) => {
      const { fake, ask, watch, reply } = setup();
      fake.second.answer = { name: 'other.csv' };
      const stop = watch();
      fake.start(REPORT);
      await pass(40_000);
      stop();
      if (watched) watch({ takeAskedFor: () => true, askedFor: true });
      fake.api.search = async () => [];
      reply('allow');
      await pass(60_000);
      expect(fake.requested).toEqual([REPORT.url]);
      expect(ask).toHaveBeenCalledTimes(2);
      expect(fake.saved()).toEqual([]);
    },
  );
});

describe('a click the person approved as a download', () => {
  const SITE = 'https://reports.example.com';
  const at = (path: string, name: string) => ({ url: `${SITE}${path}`, name });
  const approve = (path: string) => setup({ approvedAddress: `${SITE}${path}` }, 'unanswered');

  it.each<[string, string, Partial<FakeStart>]>([
    ['the file it names', '/report.csv', {}],
    ['the same file under Chrome’s number', '/report.csv', { name: 'report (2).csv' }],
    ['a name written with codes', '/Q1%20report.csv', { name: 'Q1 report.csv' }],
    ['the program it names', '/setup.exe', { name: 'setup.exe' }],
    ['any harmless file when it names none', '/get?id=5', { name: 'anything.zip' }],
    ['a program its question names', '/get?file=tool.exe', { name: 'tool.exe' }],
    ['a link with a fragment', '/report.csv#top', at('/report.csv', 'report.csv')],
    ['a name with a loose percent sign', '/report%.pdf', { name: 'report%.pdf' }],
  ])('saves %s without a card', async (_what, path, more) => {
    const { fake, ask, watch } = approve(path);
    watch();
    fake.start({ ...REPORT, url: `${SITE}${path}`, ...more });
    await pass(30_000);
    expect(ask).not.toHaveBeenCalled();
    expect(fake.saved()).toEqual([more.name ?? 'report.csv']);
  });

  it.each<[string, string, Partial<FakeStart>, boolean]>([
    ['another program', '/setup.exe', { name: 'malware.exe' }, true],
    ['another name', '/report.pdf', { name: 'payload.zip' }, false],
    ['another site', '/report.csv', { finalUrl: 'https://other.example/report.csv' }, false],
    ['another site, no file named', '/get?id=5', { finalUrl: 'https://other.example/x' }, false],
    ['a program where no file is named', '/get?id=5', { name: 'setup.exe' }, true],
    ['the type of a program', '/report.csv', { mime: 'application/x-msdownload' }, true],
    [
      'a program with another name than the link gave',
      '/get?file=tool.exe',
      { name: 'x.exe' },
      true,
    ],
    ['a name where the address is badly written', '/report%.pdf', { name: 'payload.zip' }, false],
    ['a program from another address', '/get?file=tool.exe', at('/x', 'evil.scr'), true],
    ['another number', '/get?id=5', at('/get?id=999', 'anything.csv'), false],
    ['another folder', '/2024/invoice.pdf', at('/other-person/invoice.pdf', 'invoice.pdf'), false],
  ])('asks about %s, and saves nothing unanswered', async (_what, path, more, code) => {
    const { fake, ask, watch } = approve(path);
    watch();
    fake.start({ ...REPORT, url: `${SITE}${path}`, ...more });
    await pass(30_000);
    expect(ask).toHaveBeenCalledTimes(1);
    const card = expect.objectContaining({ name: more.name ?? 'report.csv', code });
    expect(ask).toHaveBeenCalledWith(card, undefined);
    expect(fake.saved()).toEqual([]);
  });

  it.each(['malware.exe', 'report.csv'])('is a yes to one file: %s after it asks', async (name) => {
    const { fake, ask, watch } = approve('/report.csv');
    watch();
    fake.start({ ...REPORT, url: `${SITE}/report.csv` });
    await pass(1_000);
    fake.start({ ...REPORT, url: `${SITE}/${name}`, name });
    await pass(30_000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fake.saved()).toEqual(['report.csv']);
  });
});

describe('a small file nobody asked for', () => {
  it('is not saved while the person is asked, however long that takes', async () => {
    const { fake, ask, watch } = setup();
    watch();
    fake.start(REPORT);
    await pass(60_000);
    expect(ask).toHaveBeenCalledWith({ name: 'report.csv', host: HOST, code: false }, undefined);
    expect(fake.saved()).toEqual([]);
  });

  it.each([
    ['no answer', {}],
    ['no answer about a program', { name: 'setup.exe' }],
  ])('is not saved on %s, and the person is told so', async (_what, more) => {
    const { fake, outcome, watch } = setup({}, 'unanswered');
    watch();
    fake.start({ ...REPORT, ...more });
    await pass(60_000);
    expect(fake.saved()).toEqual([]);
    expect(outcome.mock.calls).toEqual([['dropped', more.name ?? 'report.csv', HOST]]);
  });

  it('is saved on a yes in time, and cancelled on a no', async () => {
    for (const [answer, saved] of [
      ['allow', ['report.csv']],
      ['decline', []],
    ] as const) {
      const { fake, watch, reply } = setup();
      watch();
      fake.start(REPORT);
      await pass(5_000);
      reply(answer);
      await pass(60_000);
      expect(fake.saved()).toEqual(saved);
      expect(fake.requested).toEqual([]);
    }
  });

  it('is fetched again, once and without a second question, on a yes that comes late', async () => {
    const { fake, ask, outcome, seen, watch, reply } = setup();
    watch();
    fake.start(REPORT);
    await pass(40_000);
    watch();
    reply('allow');
    await pass(1_000);
    expect(fake.requested).toEqual([REPORT.url]);
    expect(fake.saved()).toEqual(['report.csv']);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(outcome).not.toHaveBeenCalled();
    expect(seen).toEqual([1, 2]);
  });

  it('is not fetched again on a late no', async () => {
    const { fake, outcome, watch, reply } = setup();
    watch();
    fake.start(REPORT);
    await pass(40_000);
    reply('decline');
    await pass(1_000);
    expect(fake.requested).toEqual([]);
    expect(outcome.mock.calls).toEqual([['declined', 'report.csv', HOST]]);
  });

  it.each<[string, Partial<FakeStart>, Partial<ClickDownloadWatchOptions>]>([
    ['a file made in the page', { url: `blob:${new URL(PAGE).origin}/1-2` }, {}],
    ['a posted form', {}, { requestMethod: () => 'POST' }],
  ])('sends the person back to the button for %s', async (_what, more, options) => {
    const { fake, outcome, watch, reply } = setup(options);
    watch();
    fake.start({ ...REPORT, ...more });
    await pass(40_000);
    reply('allow');
    await pass(1_000);
    expect(fake.requested).toEqual([]);
    expect(outcome.mock.calls.map((call) => call[0])).toEqual(['not-again']);
    expect(fake.saved()).toEqual([]);
  });

  it('is not replaced by an error page or a sign-in page, and a failed fetch is told', async () => {
    for (const answer of [{ mime: 'text/html; charset=utf-8', name: 'get.html' }, null]) {
      const { fake, outcome, watch, reply } = setup();
      fake.second.answer = answer;
      watch();
      fake.start(REPORT);
      await pass(40_000);
      reply('allow');
      await pass(1_000);
      expect(fake.saved()).toEqual([]);
      expect(outcome.mock.calls).toEqual([['not-again', 'report.csv', HOST]]);
    }
  });

  it('is not fetched again from a site the person blocked meanwhile', async () => {
    let blocked = false;
    const stopped = vi.fn();
    const { fake, watch, reply } = setup({
      allowed: async () => !blocked,
      onForeignStopped: stopped,
    });
    watch();
    fake.start(REPORT);
    await pass(40_000);
    blocked = true;
    reply('allow');
    await pass(1_000);
    expect(fake.requested).toEqual([]);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  describe.each([0, 11_000, 90_000])(
    'when the site answers the second time after %i ms',
    (delayMs) => {
      const answered = async (
        second: Partial<FakeStart>,
        first: Partial<FakeStart> = {},
        options: Partial<ClickDownloadWatchOptions> = {},
      ) => {
        const parts = setup(options);
        Object.assign(parts.fake.second, { answer: second, delayMs });
        parts.watch();
        parts.fake.start({ ...REPORT, ...first });
        await pass(40_000);
        parts.reply('allow');
        await pass(delayMs + 1_000);
        return parts;
      };

      it.each<[string, Partial<FakeStart>, Partial<FakeStart>, object]>([
        ['a program', { name: 'setup.exe' }, {}, { name: 'setup.exe', code: true }],
        ['another file', { name: 'payroll.csv' }, {}, { name: 'payroll.csv' }],
        ['another site', { finalUrl: 'https://other.example/x' }, {}, { host: 'other.example' }],
        ['another type', { mime: 'application/zip' }, {}, {}],
        ['a page, the first type unknown', { mime: 'text/html' }, { mime: '' }, {}],
        [
          'another program',
          { name: 'other.exe' },
          { name: 'setup.exe' },
          { name: 'other.exe', code: true },
        ],
      ])(
        'asks again about %s, and saves it only on that yes',
        async (_what, second, first, card) => {
          const { fake, ask, watch, reply } = await answered(second, first);
          expect(ask).toHaveBeenCalledTimes(2);
          expect(ask).toHaveBeenLastCalledWith(
            { name: 'report.csv', host: HOST, code: false, ...card },
            undefined,
          );
          await pass(5_000);
          expect(fake.saved()).toEqual([]);
          watch();
          reply('allow');
          await pass(1_000);
          expect(fake.saved()).toEqual([second.name ?? 'report.csv']);
          expect(fake.requested).toHaveLength(1);
        },
      );

      it('does not ask again about the same file, whatever number Chrome gives it', async () => {
        const { fake, ask } = await answered(
          { name: 'setup (1).exe', mime: 'application/x-msdownload' },
          { name: 'setup.exe', mime: 'application/x-msdownload' },
        );
        expect(ask).toHaveBeenCalledTimes(1);
        expect(fake.saved()).toEqual(['setup (1).exe']);
      });
    },
  );

  it('keeps the worker awake until the site has answered, and saves nothing after a Stop', async () => {
    const stop = new AbortController();
    const sleepAgain = vi.fn();
    const stayAwake = vi.fn(() => sleepAgain);
    const parts = setup({ signal: stop.signal, stayAwake });
    parts.fake.second.delayMs = 11_000;
    parts.watch();
    parts.fake.start(REPORT);
    await pass(40_000);
    parts.reply('allow');
    await pass(10_000);
    expect(stayAwake).toHaveBeenCalledTimes(1);
    expect(sleepAgain).not.toHaveBeenCalled();
    stop.abort();
    await pass(5_000);
    expect(sleepAgain).toHaveBeenCalledTimes(1);
    expect(parts.fake.saved()).toEqual([]);
    expect(parts.outcome.mock.calls).toEqual([['dropped', 'report.csv', HOST]]);
  });

  it('is asked about as a program at once when only its name shows one', async () => {
    const { fake, ask, watch } = setup({ askedFor: true }, 'decline');
    watch();
    fake.start({ ...REPORT, name: 'setup.exe' });
    await pass(1_000);
    expect(ask.mock.calls).toEqual([[{ name: 'setup.exe', host: HOST, code: true }, undefined]]);
    expect(fake.saved()).toEqual([]);
  });
});

describe('a large file that is still coming in', () => {
  const LARGE: FakeStart = { ...REPORT, bytes: [2 * 1024 * 1024, 90 * 1024 * 1024] };

  it('stays paused past the time Chrome waits for a name, and goes on at a late yes', async () => {
    const { fake, watch, reply } = setup();
    watch();
    const id = fake.start(LARGE);
    await pass(40_000);
    expect(fake.item(id)).toMatchObject({ state: 'in_progress', paused: true });
    reply('allow');
    await pass(1);
    expect(fake.item(id).paused).toBe(false);
    expect(fake.requested).toEqual([]);
  });

  it('stays paused when nobody answers, and the person is told so', async () => {
    const { fake, outcome, watch } = setup({}, 'unanswered');
    watch();
    const id = fake.start(LARGE);
    await pass(40_000);
    expect(fake.item(id)).toMatchObject({ state: 'in_progress', paused: true });
    expect(outcome.mock.calls).toEqual([['unanswered', 'report.csv', HOST]]);
  });
});

describe('what the card is told of the file', () => {
  const heard = async (
    second: Partial<FakeStart> | null,
    waited: number,
    extra: Partial<ClickDownloadWatchOptions> = {},
  ) => {
    const outcomes: DownloadCardOutcome[][] = [];
    const replies: Array<(answer: DownloadAnswer) => void> = [];
    const { fake, watch } = setup({
      ask: () =>
        new Promise((resolve) => {
          const mine: DownloadCardOutcome[] = [];
          outcomes.push(mine);
          replies.push((answer) => resolve({ answer, tell: (outcome) => mine.push(outcome) }));
        }),
      ...extra,
    });
    fake.second.answer = second;
    watch();
    fake.start(REPORT);
    await pass(waited);
    return {
      outcomes,
      fake,
      reply: async (at: number, answer: DownloadAnswer) => {
        replies[at]!(answer);
        await pass(20_000);
      },
    };
  };

  it.each<[string, DownloadAnswer, number, Partial<FakeStart> | null, DownloadCardOutcome]>([
    ['a yes in time', 'allow', 5_000, {}, 'saved'],
    ['a late yes', 'allow', 40_000, {}, 'saved'],
    ['a late yes the site refuses', 'allow', 40_000, null, 'not-again'],
    ['a no', 'decline', 5_000, {}, 'declined'],
    ['no answer', 'unanswered', 40_000, {}, 'dropped'],
  ])('after %s', async (_what, answer, waited, second, outcome) => {
    const { outcomes, reply } = await heard(second, waited);
    await reply(0, answer);
    expect(outcomes).toEqual([[outcome]]);
  });

  it('hands over to a second card when the site sends another file', async () => {
    const { outcomes, reply, fake } = await heard({ name: 'setup.exe' }, 40_000);
    await reply(0, 'allow');
    expect(outcomes).toEqual([['asked-again'], []]);
    await reply(1, 'allow');
    expect(outcomes).toEqual([['asked-again'], ['saved']]);
    expect(fake.saved()).toEqual(['setup.exe']);
  });

  it('is that its site was blocked before the yes', async () => {
    let blocked = false;
    const { outcomes, reply, fake } = await heard({}, 5_000, { allowed: async () => !blocked });
    blocked = true;
    await reply(0, 'allow');
    expect(outcomes).toEqual([['blocked']]);
    expect(fake.saved()).toEqual([]);
  });
});

describe('what the model is told', () => {
  it('says of an open card that it outlives the task', async () => {
    const { fake, watch } = setup();
    watch();
    const line = describeDownloadOutcomes([fake.start(REPORT)], { downloads: fake.api });
    await pass(20_000);
    expect((await line)[0]).toContain('also after this task is done');
  });

  const report = async (fake: ReturnType<typeof createFakeDownloads>, id: number) => {
    const lines = describeDownloadOutcomes([id], { downloads: fake.api });
    await pass(20_000);
    return (await lines)[0];
  };

  it('gives the saved name of a file the person asked for, though Chrome takes its time', async () => {
    const { fake, watch } = setup({ askedFor: true });
    const { search } = fake.api;
    // Chrome names and checks the file for some seconds after the name was let go.
    const began = Date.now();
    fake.api.search = async (query) =>
      Date.now() - began < 7_000
        ? [{ ...fake.item(query.id), state: 'in_progress', filename: '' }]
        : search(query);
    watch();
    expect(await report(fake, fake.start(REPORT))).toBe(
      'Chrome finished the download: saved as report.csv (10 bytes).',
    );
  });

  it.each<[DownloadAnswer | undefined, string]>([
    [undefined, 'Nothing is saved'],
    ['decline', 'The person said no'],
    ['unanswered', 'was not approved'],
  ])('says that nothing was saved after the answer %s', async (answer, words) => {
    const { fake, watch } = setup({}, answer);
    watch();
    const id = fake.start(REPORT);
    await pass(14_000);
    const line = await report(fake, id);
    expect(line).toContain(words);
    expect(line).toContain('report.csv');
    expect(line).not.toContain('USER_CANCELED');
  });
});
