/**
 * Step 15, downloads against D-2026-12-09-12: whatever arrives in the watch window is the task's; only an
 * explicit no cancels; a completed file is never deleted; a program that `download_file` fetches is put
 * to the person on a card; the receipt says what became of it; the person's words ask for one file and
 * not for every file a page pushes, and not in a negation or a question.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type SitePolicyStoreModule = typeof import('../src/features/site-policy/store');
vi.mock('../src/features/site-policy/store', async (importOriginal) => ({
  ...(await importOriginal<SitePolicyStoreModule>()),
  evaluateSiteAccess: vi.fn(async () => ({ allowed: false, reason: 'not-allowlisted' })),
}));

import { goalAuthorizesDownload } from '../src/features/computer-use/askBeforeActing';
import {
  watchClickDownloads,
  type ClickDownloadApi,
  type ClickDownloadWatchOptions,
} from '../src/features/computer-use/clickDownloadWatch';
import {
  formatDownloadRecord,
  guardFinalDownloadUrl,
  type DownloadRecord,
} from '../src/features/browser-tools/downloads';
import {
  isDangerousDownloadItem,
  isDangerousDownloadUrl,
} from '../src/features/browser-tools/downloadKind';
import { approvalWording } from '../src/features/computer-use/approvalWording';

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 80; turn++) await Promise.resolve();
};

function installChrome(blocked: string[] = []) {
  const created = new Set<(item: chrome.downloads.DownloadItem) => void>();
  const changed = new Set<(delta: chrome.downloads.DownloadDelta) => void>();
  const calls: string[] = [];
  const state = { current: 'in_progress' as string };
  const downloads = {
    onCreated: {
      addListener: (l: never) => created.add(l),
      removeListener: (l: never) => created.delete(l),
    },
    onChanged: {
      addListener: (l: never) => changed.add(l),
      removeListener: (l: never) => changed.delete(l),
    },
    search: vi.fn(async ({ id }: { id: number }) => [{ id, state: state.current }] as never),
    cancel: vi.fn(async (id: number) => void calls.push(`cancel ${id}`)),
    pause: vi.fn(async (id: number) => void calls.push(`pause ${id}`)),
    resume: vi.fn(async (id: number) => void calls.push(`resume ${id}`)),
    removeFile: vi.fn(async (id: number) => void calls.push(`removeFile ${id}`)),
    erase: vi.fn(async () => []),
  };
  const notify = vi.fn();
  (globalThis as unknown as { chrome: unknown }).chrome = {
    downloads,
    storage: {
      local: {
        get: vi.fn(async () => ({ agi_site_blocklist: blocked })),
        set: vi.fn(async () => undefined),
        onChanged: { addListener: () => undefined },
      },
    },
    runtime: {
      getURL: (path: string) => `chrome-extension://x/${path}`,
      getManifest: () => ({ host_permissions: [] }),
      lastError: undefined,
    },
    notifications: { create: notify },
    i18n: { getMessage: (key: string) => key },
  };
  return {
    downloads,
    calls,
    state,
    notify,
    start: (item: Record<string, unknown>) =>
      created.forEach((listener) => listener(item as unknown as chrome.downloads.DownloadItem)),
    change: (delta: Record<string, unknown>) =>
      changed.forEach((listener) => listener({ id: 1, ...delta } as never)),
  };
}

beforeEach(() => vi.clearAllMocks());

function watch(
  fake: ReturnType<typeof installChrome>,
  extra: Partial<ClickDownloadWatchOptions> = {},
) {
  const ask = vi.fn(async () => 'allow' as const);
  const outcome = vi.fn();
  watchClickDownloads({
    ownerPageUrls: () => Promise.resolve(['https://invoices.example.com/page']),
    downloads: fake.downloads as unknown as ClickDownloadApi,
    ask,
    onOutcome: outcome,
    ...extra,
  });
  return { ask, outcome };
}

describe('gap 1: every download in the watch window is the task’s', () => {
  it.each([
    ['no referrer', { id: 1, url: 'https://files.example.org/a.pdf', referrer: '' }],
    [
      'a referrer that is not a task page',
      { id: 1, url: 'https://files.example.org/a.pdf', referrer: 'https://other.example/p' },
    ],
    ['a blob address', { id: 1, url: 'blob:https://invoices.example.com/6f1' }],
    ['a program with no referrer', { id: 1, url: 'https://files.example.org/setup.exe' }],
  ])('pauses and asks about a download with %s', async (_name, item) => {
    const fake = installChrome();
    const { ask } = watch(fake);
    fake.start(item);
    await settle();
    expect(fake.calls[0]).toBe('pause 1');
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('gap 8: nothing is deleted and a cancel is true', () => {
  it('cancels, and never removes a file, for a download still coming in from a blocked site', async () => {
    const fake = installChrome(['blocked.example']);
    const { outcome } = watch(fake);
    fake.start({ id: 1, url: 'https://files.blocked.example/a.zip', referrer: '' });
    await settle();
    expect(fake.calls).toContain('cancel 1');
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
    expect(fake.notify).toHaveBeenCalledTimes(1);
    expect(outcome).not.toHaveBeenCalled();
  });

  it('leaves a download that had already finished where it is, and says so', async () => {
    const fake = installChrome(['blocked.example']);
    fake.state.current = 'complete';
    const { outcome } = watch(fake);
    fake.start({ id: 1, url: 'https://files.blocked.example/a.zip', referrer: '' });
    await settle();
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
    expect(outcome.mock.calls[0]?.[0]).toBe('kept');
  });

  it('does the same for the redirect guard of download_file', async () => {
    const fake = installChrome(['blocked.example']);
    fake.state.current = 'complete';
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/get?id=5');
    fake.change({
      finalUrl: { current: 'https://files.blocked.example/a.pdf' },
      state: { current: 'complete' },
    });
    await settle();
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
    expect(fake.notify).toHaveBeenCalledTimes(1);
    expect(fake.notify.mock.calls[0]?.[0]).toMatchObject({ message: 'dlKeptBody' });
  });
});

describe('gap 5: a download_file that ends as a program is put to the person', () => {
  it('asks once with the file and the site, resumes on yes', async () => {
    const fake = installChrome();
    const ask = vi.fn(async () => 'allow' as const);
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/get?id=5', ask);
    fake.change({
      finalUrl: { current: 'https://cdn.vendor.example/dl/tool.pkg' },
      filename: { current: '/Users/someone/Downloads/tool.pkg' },
    });
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0]).toEqual({
      name: 'tool.pkg',
      host: 'cdn.vendor.example',
      code: true,
    });
    expect(fake.calls).toEqual(['pause 1', 'resume 1']);
  });

  it('cancels only on an explicit no, and leaves it paused when nobody answers', async () => {
    const declined = installChrome();
    guardFinalDownloadUrl(1, undefined, 'https://x.example/get', async () => 'decline');
    declined.change({ filename: { current: '/Users/someone/Downloads/tool.pkg' } });
    await settle();
    expect(declined.calls).toEqual(['pause 1', 'cancel 1']);
    expect(declined.downloads.removeFile).not.toHaveBeenCalled();

    const quiet = installChrome();
    guardFinalDownloadUrl(1, undefined, 'https://x.example/get', async () => 'unanswered');
    quiet.change({ filename: { current: '/Users/someone/Downloads/tool.pkg' } });
    await settle();
    expect(quiet.calls).toEqual(['pause 1']);
    expect(quiet.notify.mock.calls[0]?.[0]).toMatchObject({ message: 'dlUnansweredBody' });
  });
});

describe('the receipt says what became of a held download', () => {
  const record = (extra: Partial<DownloadRecord>): DownloadRecord => ({
    id: 1,
    url: 'https://x.example/get',
    filename: '/Users/someone/Downloads/tool.pkg',
    origin: 'https://x.example',
    state: 'in_progress',
    bytesReceived: 0,
    totalBytes: 0,
    startedAt: 1,
    ...extra,
  });

  it('does not call a paused program "still in progress", nor a kept file simply downloaded', () => {
    expect(
      formatDownloadRecord(
        record({ error: 'Paused: the file is a program or a script (tool.pkg).' }),
      ),
    ).toMatch(/Paused: the file is a program/u);
    expect(formatDownloadRecord(record({ error: 'Paused: x' }))).not.toMatch(/still in progress/u);
    expect(
      formatDownloadRecord(
        record({ state: 'complete', error: 'It was left in place and not opened.' }),
      ),
    ).toMatch(/left in place/u);
    expect(formatDownloadRecord(record({}))).toMatch(/still in progress/u);
  });
});

describe('gap 6: the card names the file and the site the file comes from', () => {
  it('names the file’s own host, not the page’s', () => {
    const card = approvalWording({
      toolName: 'download_file',
      args: { url: 'https://cdn.vendor.example/dl/statement.pdf' },
      controlLabel: null,
      host: 'news.example.com',
      reason: null,
    });
    expect(card.title).toContain('statement.pdf');
    expect(card.title).toContain('cdn.vendor.example');
    expect(card.title).not.toContain('news.example.com');
  });

  it('says a program can run code', () => {
    const card = approvalWording({
      toolName: 'download_file',
      args: { url: 'https://cdn.vendor.example/dl/setup.exe' },
      controlLabel: null,
      host: 'news.example.com',
      reason: null,
    });
    expect(card.description).toMatch(/run code/u);
  });
});

describe('gap 4: the person’s own words ask for a download only in a request', () => {
  it.each([
    'Download the PDF of my statement',
    'Please download my latest invoice',
    'Can you download the report?',
    'Go to billing and download the latest invoice',
    'Summarize this page. Then download the receipt.',
    'save the report as a file',
    'I want to export this to a document',
    'please export this to a document',
    'Read the page and do not download anything. Then export the report',
  ])('asks: %s', (goal) => {
    expect(goalAuthorizesDownload(goal), goal).toBe(true);
  });

  it.each([
    'Do not download anything, just read the page',
    "Don't save the file",
    'Is this a safe download?',
    'What is the download size of this app?',
    'Tell me how to export the data',
    'Never download files from this site',
    'How do I download my statement?',
    'Open the downloads page',
    'Find roles that suit me',
  ])('does not ask: %s', (goal) => {
    expect(goalAuthorizesDownload(goal), goal).toBe(false);
  });

  it('covers one file, not every file a page pushes', async () => {
    const fake = installChrome();
    let left = 1;
    const { ask } = watch(fake, {
      takeAskedFor: () => {
        if (left === 0) return false;
        left -= 1;
        return true;
      },
    });
    fake.start({ id: 1, url: 'https://files.example.org/a.pdf', referrer: '' });
    fake.start({ id: 2, url: 'https://files.example.org/b.pdf', referrer: '' });
    await settle();
    expect(fake.calls.filter((call) => call.startsWith('pause'))).toEqual(['pause 2']);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('gap 11b: the runnable types', () => {
  it.each([
    'py',
    'msix',
    'appx',
    'cpl',
    'pif',
    'scf',
    'url',
    'inf',
    'chm',
    'jnlp',
    'xll',
    'dotm',
    'xltm',
    'xlam',
    'ppam',
    'img',
    'vhd',
    'appimage',
    'desktop',
    'mpkg',
    'scpt',
  ])('reads .%s as a program or a script', (extension) => {
    expect(isDangerousDownloadUrl(`https://x.example/a/file.${extension}`)).toBe(true);
    expect(
      isDangerousDownloadItem({ filename: `/Users/someone/Downloads/file.${extension}` }),
    ).toBe(true);
  });

  it.each(['pdf', 'txt', 'csv', 'png', 'docx', 'xlsx', 'zip', 'mp4'])(
    'does not read .%s',
    (extension) => {
      expect(isDangerousDownloadUrl(`https://x.example/a/file.${extension}`)).toBe(false);
    },
  );

  it('reads the script media types', () => {
    for (const mime of ['text/x-shellscript', 'application/x-executable', 'application/javascript'])
      expect(isDangerousDownloadItem({ mime }), mime).toBe(true);
  });
});
