/**
 * A download a page starts that nobody asked for (D-2026-12-09-12): it is paused the moment it is seen
 * and put to the person on one card that names the file and the site. Yes resumes it, no cancels it and
 * says so, no answer leaves it paused and says so. One the person's words asked for proceeds, and so does
 * one whose click they approved as a download; a program or a script asks anyway. Run through the real
 * watcher with a fake `chrome.downloads`.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type SitePolicyStoreModule = typeof import('../src/features/site-policy/store');
vi.mock('../src/features/site-policy/store', async (importOriginal) => ({
  ...(await importOriginal<SitePolicyStoreModule>()),
  evaluateSiteAccess: vi.fn(async () => ({ allowed: false, reason: 'not-allowlisted' })),
}));

import {
  watchClickDownloads,
  type ClickDownloadApi,
  type ClickDownloadWatchOptions,
  type DownloadAnswer,
} from '../src/features/computer-use/clickDownloadWatch';

const PAGE = 'https://invoices.example.com/page';
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 80; turn++) await Promise.resolve();
};

function setup(blocked: string[] = []) {
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get: vi.fn(async () => ({ agi_site_blocklist: blocked })),
        set: vi.fn(async () => undefined),
        onChanged: { addListener: () => undefined },
      },
    },
    runtime: { getManifest: () => ({ host_permissions: [] }), lastError: undefined },
    i18n: { getMessage: (key: string) => key },
  };
  const created = new Set<(item: chrome.downloads.DownloadItem) => void>();
  const changed = new Set<(delta: chrome.downloads.DownloadDelta) => void>();
  const calls: string[] = [];
  const api = {
    onCreated: {
      addListener: (l: never) => created.add(l),
      removeListener: (l: never) => created.delete(l),
    },
    onChanged: {
      addListener: (l: never) => changed.add(l),
      removeListener: (l: never) => changed.delete(l),
    },
    search: vi.fn(async ({ id }: { id: number }) => [{ id, state: 'in_progress' }] as never),
    cancel: vi.fn(async (id: number) => void calls.push(`cancel ${id}`)),
    pause: vi.fn(async (id: number) => void calls.push(`pause ${id}`)),
    resume: vi.fn(async (id: number) => void calls.push(`resume ${id}`)),
    removeFile: vi.fn(async () => undefined),
    erase: vi.fn(async () => []),
  } as unknown as ClickDownloadApi & {
    cancel: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
  };
  return {
    api,
    calls,
    start: (item: Partial<chrome.downloads.DownloadItem> & { id: number }) =>
      created.forEach((listener) => listener(item as chrome.downloads.DownloadItem)),
    change: (delta: Record<string, unknown>) =>
      changed.forEach((listener) => listener({ id: 1, ...delta } as never)),
  };
}

function watch(
  fake: ReturnType<typeof setup>,
  extra: Partial<ClickDownloadWatchOptions> = {},
  answer: DownloadAnswer | Promise<DownloadAnswer> = 'allow',
) {
  const ask = vi.fn(async () => answer);
  const outcome = vi.fn();
  watchClickDownloads({
    ownerPageUrls: () => Promise.resolve([PAGE]),
    downloads: fake.api,
    ask,
    onOutcome: outcome,
    ...extra,
  });
  return { ask, outcome };
}

const OWNED = {
  id: 1,
  url: 'https://invoices.example.com/get?id=5',
  referrer: PAGE,
};

beforeEach(() => vi.clearAllMocks());

describe('a download a page started that nobody asked for', () => {
  it('is paused as soon as it is seen, and asked about once with the file and the site', async () => {
    const fake = setup();
    const { ask } = watch(fake);
    fake.start({ ...OWNED, filename: '/Users/someone/Downloads/statement.pdf' });
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0]).toEqual({
      name: 'statement.pdf',
      host: 'invoices.example.com',
      code: false,
    });
    // The pause comes before the answer is given, and nothing is cancelled.
    expect(fake.calls[0]).toBe('pause 1');
    expect(fake.api.cancel).not.toHaveBeenCalled();
  });

  it('is resumed on yes', async () => {
    const fake = setup();
    const { outcome } = watch(fake, {}, 'allow');
    fake.start(OWNED);
    await settle();
    expect(fake.calls).toEqual(['pause 1', 'resume 1']);
    expect(outcome).not.toHaveBeenCalled();
  });

  it('is cancelled on no, and the person is told in one notice that says so', async () => {
    const fake = setup();
    const { outcome } = watch(fake, {}, 'decline');
    fake.start(OWNED);
    await settle();
    expect(fake.calls).toEqual(['pause 1', 'cancel 1']);
    expect(fake.api.resume).not.toHaveBeenCalled();
    expect(outcome).toHaveBeenCalledTimes(1);
    expect(outcome.mock.calls[0]?.[0]).toBe('declined');
  });

  it('is left paused when nobody answers, and the person is told so', async () => {
    const fake = setup();
    const { outcome } = watch(fake, {}, 'unanswered');
    fake.start(OWNED);
    await settle();
    expect(fake.calls).toEqual(['pause 1']);
    expect(outcome).toHaveBeenCalledTimes(1);
    expect(outcome.mock.calls[0]?.[0]).toBe('unanswered');
  });

  it('is left paused, never downloaded, when there is no way to ask', async () => {
    const fake = setup();
    const outcome = vi.fn();
    watchClickDownloads({
      ownerPageUrls: () => Promise.resolve([PAGE]),
      downloads: fake.api,
      onOutcome: outcome,
    });
    fake.start(OWNED);
    await settle();
    expect(fake.calls).toEqual(['pause 1']);
    expect(outcome.mock.calls[0]?.[0]).toBe('unanswered');
  });

  it('is not asked about when it had already finished: the person is told it is there, unopened', async () => {
    const fake = setup();
    fake.api.pause.mockRejectedValue(new Error('Download must be in progress'));
    const { ask, outcome } = watch(fake);
    fake.start(OWNED);
    await settle();
    expect(ask).not.toHaveBeenCalled();
    expect(outcome.mock.calls[0]?.[0]).toBe('late');
    expect(fake.api.cancel).not.toHaveBeenCalled();
  });

  it('is cancelled by a block, with no question, and is not paused after', async () => {
    const fake = setup(['invoices.example.com']);
    const { ask } = watch(fake);
    fake.start(OWNED);
    await settle();
    expect(ask).not.toHaveBeenCalled();
    expect(fake.calls).toEqual(['cancel 1']);
  });
});

describe('a small file, complete before a pause can stop it', () => {
  /** Chrome 160 as measured: the file is complete as soon as its name is settled, paused or not. */
  function chromeWithNames(fake: ReturnType<typeof setup>) {
    const state = { current: 'in_progress' };
    const listeners = new Set<(item: unknown, suggest: () => void) => unknown>();
    Object.assign(fake.api, {
      onDeterminingFilename: {
        addListener: (l: never) => listeners.add(l),
        removeListener: (l: never) => listeners.delete(l),
      },
      search: async ({ id }: { id: number }) => [{ id, state: state.current }],
      cancel: async () => {
        if (state.current === 'in_progress') state.current = 'interrupted';
      },
    });
    const finish = (): void => {
      if (state.current === 'in_progress') state.current = 'complete';
    };
    return {
      state,
      listeners,
      name: (filename: string) => {
        const held = [...listeners].some((l) => l({ id: 1, filename }, finish) === true);
        if (!held) finish();
      },
    };
  }

  it('is not finished while the person is asked, and is cancelled on no', async () => {
    const fake = setup();
    const chrome160 = chromeWithNames(fake);
    let answer: (value: DownloadAnswer) => void = () => undefined;
    const { ask, outcome } = watch(fake, {}, new Promise((resolve) => (answer = resolve)));
    fake.start(OWNED);
    chrome160.name('invoice.pdf');
    await settle();
    expect(ask).toHaveBeenCalledWith(
      { name: 'invoice.pdf', host: 'invoices.example.com', code: false },
      undefined,
    );
    expect(chrome160.state.current).toBe('in_progress');
    answer('decline');
    await settle();
    expect(chrome160.state.current).toBe('interrupted');
    expect(outcome).toHaveBeenCalledWith('declined', 'invoice.pdf', 'invoices.example.com');
  });

  it('is finished on yes, and at once when the person asked for it', async () => {
    for (const extra of [{}, { askedFor: true }]) {
      const fake = setup();
      const chrome160 = chromeWithNames(fake);
      watch(fake, extra, 'allow');
      fake.start(OWNED);
      chrome160.name('invoice.pdf');
      await settle();
      expect(chrome160.state.current).toBe('complete');
    }
  });

  it('is asked about as a program when only its name shows one', async () => {
    const fake = setup();
    const chrome160 = chromeWithNames(fake);
    const { ask } = watch(fake, { askedFor: true }, 'decline');
    fake.start(OWNED);
    await settle();
    chrome160.name('setup.exe');
    await settle();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ code: true }), undefined);
    expect(chrome160.state.current).toBe('interrupted');
  });

  it('is not called paused or cancelled when it finished before the answer', async () => {
    const fake = setup();
    const chrome160 = chromeWithNames(fake);
    let answer: (value: DownloadAnswer) => void = () => undefined;
    const { outcome } = watch(fake, {}, new Promise((resolve) => (answer = resolve)));
    fake.start(OWNED);
    chrome160.name('invoice.pdf');
    await settle();
    chrome160.state.current = 'complete';
    answer('decline');
    await settle();
    expect(outcome.mock.calls).toEqual([['late', 'invoice.pdf', 'invoices.example.com']]);
  });

  it('leaves the name of a download it did not see alone, and stops listening at the end', async () => {
    const fake = setup();
    const chrome160 = chromeWithNames(fake);
    const stop = watchClickDownloads({
      ownerPageUrls: () => Promise.resolve([PAGE]),
      downloads: fake.api,
    });
    chrome160.name('mine.pdf');
    expect(chrome160.state.current).toBe('complete');
    stop();
    expect(chrome160.listeners.size).toBe(0);
  });
});

describe('a download that needs no question', () => {
  it('proceeds when the person’s own words asked for downloads', async () => {
    const fake = setup();
    const { ask } = watch(fake, { askedFor: true });
    fake.start({ ...OWNED, filename: '/Users/someone/Downloads/statement.pdf' });
    await settle();
    expect(ask).not.toHaveBeenCalled();
    expect(fake.calls).toEqual([]);
  });

  it('proceeds when the click was approved as a download', async () => {
    const fake = setup();
    const { ask } = watch(fake, { announced: true });
    fake.start(OWNED);
    await settle();
    expect(ask).not.toHaveBeenCalled();
    expect(fake.calls).toEqual([]);
  });

  it('is asked about when its referrer is another site or none: any download in the window is the task’s', async () => {
    const fake = setup();
    const { ask } = watch(fake);
    fake.start({
      id: 1,
      url: 'https://vendor.example.org/statement.pdf',
      referrer: 'https://vendor.example.org/download',
    });
    fake.start({ id: 2, url: 'https://vendor.example.org/other.pdf', referrer: '' });
    fake.start({ id: 3, url: 'blob:https://vendor.example.org/1234' });
    await settle();
    expect(ask).toHaveBeenCalledTimes(3);
    expect(fake.calls.filter((call) => call.startsWith('pause')).sort()).toEqual([
      'pause 1',
      'pause 2',
      'pause 3',
    ]);
  });
});

describe('a program or a script asks anyway', () => {
  it('is paused and asked about, as code, even when the person asked for a download', async () => {
    const fake = setup();
    fake.api.search.mockResolvedValue([
      { id: 1, state: 'in_progress', filename: '/Users/someone/Downloads/setup.exe' },
    ] as never);
    const { ask } = watch(fake, { askedFor: true });
    fake.start(OWNED);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0]).toMatchObject({ name: 'setup.exe', code: true });
    expect(fake.calls).toEqual(['pause 1', 'resume 1']);
  });

  it('is found by the name Chrome chooses later, and cancelled on no', async () => {
    const fake = setup();
    const { ask, outcome } = watch(fake, { askedFor: true }, 'decline');
    fake.start(OWNED);
    await settle();
    expect(ask).not.toHaveBeenCalled();
    fake.change({ filename: { current: '/Users/someone/Downloads/installer.pkg' } });
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0]).toMatchObject({ name: 'installer.pkg', code: true });
    expect(fake.calls).toEqual(['pause 1', 'cancel 1']);
    expect(outcome.mock.calls[0]?.[0]).toBe('declined');
  });

  it('is asked about once more as code when an unasked file turns out to be a program after a yes', async () => {
    const fake = setup();
    const { ask } = watch(fake, {}, 'allow');
    fake.start(OWNED);
    await settle();
    fake.change({ filename: { current: '/Users/someone/Downloads/tool.msi' } });
    await settle();
    expect(ask.mock.calls.map((call) => (call[0] as { code: boolean }).code)).toEqual([
      false,
      true,
    ]);
  });

  it('is not asked about again when the click was approved as that program', async () => {
    const fake = setup();
    const { ask } = watch(fake, { announced: true, approvedCode: true });
    fake.start(OWNED);
    fake.change({ filename: { current: '/Users/someone/Downloads/setup.exe' } });
    await settle();
    expect(ask).not.toHaveBeenCalled();
  });
});
