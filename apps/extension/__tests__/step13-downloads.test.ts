/**
 * Downloads, steps 13 and 14. A download the person's own words did not ask for asks first; one they
 * asked for proceeds, wherever its redirects end, unless the person blocked that site or the
 * organisation denied it (D-2026-12-09-12). A file that turns out to be a program or a script, by its
 * final address, the name Chrome saved it under or its media type, is paused with a notice and nothing
 * is deleted. Behaviour, run against a fake `chrome.downloads`: nothing here reads source text.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const policy = vi.hoisted(() => ({
  allowed: false,
  reason: 'not-allowlisted' as string,
}));
type SitePolicyStoreModule = typeof import('../src/features/site-policy/store');
type BrowserControlConsentModule =
  typeof import('../src/features/computer-use/browserControlConsent');
vi.mock('../src/features/site-policy/store', async (importOriginal) => ({
  ...(await importOriginal<SitePolicyStoreModule>()),
  evaluateSiteAccess: vi.fn(async () => ({ allowed: policy.allowed, reason: policy.reason })),
}));

import { guardFinalDownloadUrl } from '../src/features/browser-tools/downloads';
import {
  watchClickDownloads,
  type ClickDownloadApi,
} from '../src/features/computer-use/clickDownloadWatch';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import {
  isDangerousDownloadItem,
  isDangerousDownloadUrl,
} from '../src/features/browser-tools/downloadKind';

type Changed = (delta: chrome.downloads.DownloadDelta) => void;

function installDownloads(blocked: string[] = []) {
  const changed = new Set<Changed>();
  const downloads = {
    onChanged: {
      addListener: (listener: Changed) => changed.add(listener),
      removeListener: (listener: Changed) => changed.delete(listener),
    },
    search: vi.fn(async () => [{ id: 1, state: 'in_progress' }]),
    cancel: vi.fn(async () => undefined),
    pause: vi.fn(async () => undefined),
    removeFile: vi.fn(async () => undefined),
    erase: vi.fn(async () => []),
  };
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
      getManifest: () => ({ host_permissions: ['https://agiworkforce.com/*'] }),
      lastError: undefined,
    },
    notifications: { create: vi.fn() },
    i18n: { getMessage: (key: string) => key },
  };
  return {
    downloads,
    change: (delta: Record<string, unknown>) =>
      [...changed].forEach((listener) => listener({ id: 1, ...delta } as never)),
    redirectTo: (url: string, state?: string) =>
      [...changed].forEach((listener) =>
        listener({
          id: 1,
          finalUrl: { current: url },
          ...(state ? { state: { current: state } } : {}),
        } as never),
      ),
  };
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 60; turn++) await Promise.resolve();
};

beforeEach(() => {
  policy.allowed = false;
  policy.reason = 'not-allowlisted';
});

describe('download_file follows the redirect and keeps what a site the task may act on serves', () => {
  it('keeps a file that redirects from an approved site to a CDN or a signed storage address', async () => {
    const fake = installDownloads();
    guardFinalDownloadUrl(1);
    fake.redirectTo('https://release-assets.githubusercontent.com/github-production/x.zip?sig=abc');
    await settle();
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
    expect(fake.downloads.erase).not.toHaveBeenCalled();
  });

  it('stops one whose final address is a site the person blocked, and leaves the entry', async () => {
    const fake = installDownloads(['bank.example']);
    guardFinalDownloadUrl(1);
    fake.redirectTo('https://files.bank.example/statement.pdf');
    await settle();
    expect(fake.downloads.cancel).toHaveBeenCalledWith(1);
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
    // The entry stays (interrupted), so the receipt says what happened.
    expect(fake.downloads.erase).not.toHaveBeenCalled();
  });

  it('stops one the organisation explicitly denies, and not one it merely does not list', async () => {
    policy.reason = 'admin-blocked';
    const denied = installDownloads();
    guardFinalDownloadUrl(1);
    denied.redirectTo('https://files.example.org/a.zip');
    await settle();
    expect(denied.downloads.cancel).toHaveBeenCalledWith(1);
  });
});

describe('a click that starts a download, on a site only the one approval covers', () => {
  const owner = () => Promise.resolve(['https://invoices.example.com/page']);

  function watcher() {
    const created = new Set<(item: chrome.downloads.DownloadItem) => void>();
    const api: ClickDownloadApi & {
      cancel: ReturnType<typeof vi.fn>;
      removeFile: ReturnType<typeof vi.fn>;
      erase: ReturnType<typeof vi.fn>;
    } = {
      onCreated: { addListener: (l) => created.add(l), removeListener: (l) => created.delete(l) },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
      search: vi.fn(async ({ id }) => [{ id, state: 'in_progress' }] as never),
      cancel: vi.fn(async () => undefined),
      removeFile: vi.fn(async () => undefined),
      erase: vi.fn(async () => []),
    };
    return {
      api,
      start: (item: Partial<chrome.downloads.DownloadItem> & { id: number }) =>
        created.forEach((listener) => listener(item as chrome.downloads.DownloadItem)),
    };
  }

  it('keeps an invoice the task downloaded from a site that is not on the explicit allowlist', async () => {
    installDownloads();
    const fake = watcher();
    // The default policy: only a block ends a download, not "not on the allowlist".
    watchClickDownloads({ ownerPageUrls: owner, downloads: fake.api });
    fake.start({
      id: 1,
      url: 'https://invoices.example.com/inv/123.pdf',
      referrer: 'https://invoices.example.com/page',
    });
    await settle();
    expect(fake.api.cancel).not.toHaveBeenCalled();
    expect(fake.api.removeFile).not.toHaveBeenCalled();
    expect(fake.api.erase).not.toHaveBeenCalled();
  });

  it('keeps the person’s own download from an unlisted site in another tab', async () => {
    installDownloads();
    const fake = watcher();
    watchClickDownloads({ ownerPageUrls: owner, downloads: fake.api });
    fake.start({
      id: 2,
      url: 'https://downloads.vendor-unlisted.example.org/setup.dmg',
      referrer: 'https://vendor-unlisted.example.org/download',
    });
    await settle();
    expect(fake.api.cancel).not.toHaveBeenCalled();
  });

  it('stops a download from a blocked site, deletes nothing, and tells the person', async () => {
    const chromeFake = installDownloads(['blocked.example']);
    const fake = watcher();
    watchClickDownloads({ ownerPageUrls: owner, downloads: fake.api });
    fake.start({
      id: 3,
      url: 'https://files.blocked.example/a.zip',
      referrer: 'https://invoices.example.com/page',
    });
    await settle();
    expect(fake.api.cancel).toHaveBeenCalledWith(3);
    expect(fake.api.removeFile).not.toHaveBeenCalled();
    expect(fake.api.erase).not.toHaveBeenCalled();
    expect((chromeFake.downloads as unknown as { cancel: unknown }).cancel).toBeDefined();
    expect(
      (globalThis as unknown as { chrome: { notifications: { create: ReturnType<typeof vi.fn> } } })
        .chrome.notifications.create,
    ).toHaveBeenCalled();
  });
});

describe('the decision about a download', () => {
  const click = (url: string) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 1, commits: 'none' },
      pageUrl: 'https://invoices.example.com/page',
      targetSignature: 'a||||Download invoice|Download invoice',
      activation: { url, kind: 'download', method: null, submitsForm: false, inDialog: false },
    });

  it('asks before a click that starts a download, a document or a program', () => {
    for (const url of [
      'https://invoices.example.com/inv/123.pdf',
      'https://invoices.example.com/setup.exe',
      'https://invoices.example.com/app.dmg',
    ])
      expect(click(url), url).toEqual({
        alwaysAsk: true,
        reason: 'download',
        ...(isDangerousDownloadUrl(url) ? { runsCode: true } : {}),
      });
  });

  it('asks before download_file, so that the check for what the person asked for is reached', () => {
    const tool = (url: string) =>
      approvalRequirement({
        toolName: 'download_file',
        args: { url, commits: 'none' },
        pageUrl: 'https://invoices.example.com/page',
      });
    for (const url of [
      'https://invoices.example.com/inv/123.pdf',
      'https://invoices.example.com/tool.msi',
    ])
      expect(tool(url), url).toEqual({
        alwaysAsk: true,
        reason: 'download',
        ...(isDangerousDownloadUrl(url) ? { runsCode: true } : {}),
      });
  });
});

describe('what kind of file an address names', () => {
  it('reads the path, a query value, a fragment and a content-disposition', () => {
    for (const url of [
      'https://x.example/setup.exe',
      'https://x.example/get?file=tool.exe',
      'https://x.example/get?id=5&name=Setup%20Tool.MSI',
      'https://x.example/get#filename=tool.dmg',
      'https://x.example/get?response-content-disposition=attachment%3B%20filename%3D%22setup.exe%22',
      'https://x.example/dl/setup.exe.',
      'https://x.example/dl/a%2Fb%5Cinstall.bat',
    ])
      expect(isDangerousDownloadUrl(url), url).toBe(true);
  });

  it('does not read a host name or an email address in a query as a file name', () => {
    for (const url of [
      'https://x.example/inv/123.pdf',
      'https://x.example/get?site=example.com&email=a%40b.com',
      'https://x.example/export?format=csv&name=report',
    ])
      expect(isDangerousDownloadUrl(url), url).toBe(false);
  });

  it('reads the name Chrome saved the file under and its media type', () => {
    expect(isDangerousDownloadItem({ filename: '/Users/someone/Downloads/setup.exe' })).toBe(true);
    expect(isDangerousDownloadItem({ filename: 'C:\\Users\\someone\\Downloads\\run.ps1' })).toBe(
      true,
    );
    expect(isDangerousDownloadItem({ mime: 'application/x-msdownload' })).toBe(true);
    expect(isDangerousDownloadItem({ finalUrl: 'https://cdn.example/a/b.jar?sig=1' })).toBe(true);
    expect(
      isDangerousDownloadItem({
        filename: '/Users/someone/Downloads/statement.pdf',
        mime: 'application/pdf',
      }),
    ).toBe(false);
  });
});

describe('a download that turns out to be a program or a script', () => {
  it('is paused with a notice, not cancelled or deleted, when the final name is code', async () => {
    const fake = installDownloads();
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/get?id=5');
    fake.change({ filename: { current: '/Users/someone/Downloads/setup.exe' } });
    await settle();
    expect(fake.downloads.pause).toHaveBeenCalledWith(1);
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
    expect(fake.downloads.erase).not.toHaveBeenCalled();
    expect(
      (globalThis as unknown as { chrome: { notifications: { create: ReturnType<typeof vi.fn> } } })
        .chrome.notifications.create,
    ).toHaveBeenCalledTimes(1);
  });

  it('says so when the file had already finished and could not be paused, and does not claim a pause', async () => {
    const fake = installDownloads();
    fake.downloads.pause.mockRejectedValue(new Error('Download must be in progress'));
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/get?id=5');
    fake.change({ filename: { current: '/Users/someone/Downloads/setup.exe' } });
    await settle();
    const create = (
      globalThis as unknown as { chrome: { notifications: { create: ReturnType<typeof vi.fn> } } }
    ).chrome.notifications.create;
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      title: 'dlFoundTitle',
      message: 'dlFoundBody',
    });
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
    expect(fake.downloads.removeFile).not.toHaveBeenCalled();
  });

  it('tells the person when a final address on a blocked site ends a download the task started', async () => {
    const fake = installDownloads(['bank.example']);
    guardFinalDownloadUrl(1);
    fake.redirectTo('https://files.bank.example/statement.pdf');
    await settle();
    const create = (
      globalThis as unknown as { chrome: { notifications: { create: ReturnType<typeof vi.fn> } } }
    ).chrome.notifications.create;
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ message: 'dlStoppedBody' });
  });

  it('is paused when only the redirect target is code, once', async () => {
    const fake = installDownloads();
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/get?id=5');
    fake.redirectTo('https://cdn.example.org/dl/installer.pkg?sig=abc');
    fake.change({ mime: { current: 'application/x-apple-diskimage' } });
    await settle();
    expect(fake.downloads.pause).toHaveBeenCalledTimes(1);
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
  });

  it('is left alone when the address asked for was already the program the person was asked about', async () => {
    const fake = installDownloads();
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/setup.exe');
    fake.change({ filename: { current: '/Users/someone/Downloads/setup.exe' } });
    await settle();
    expect(fake.downloads.pause).not.toHaveBeenCalled();
  });

  it('is left alone for a document', async () => {
    const fake = installDownloads();
    guardFinalDownloadUrl(1, undefined, 'https://invoices.example.com/get?id=5');
    fake.change({
      filename: { current: '/Users/someone/Downloads/statement.pdf' },
      mime: { current: 'application/pdf' },
    });
    fake.redirectTo('https://cdn.example.org/dl/statement.pdf?sig=abc');
    await settle();
    expect(fake.downloads.pause).not.toHaveBeenCalled();
    expect(fake.downloads.cancel).not.toHaveBeenCalled();
  });

  it('is held for a click the task made, and not for one the person approved as a program', async () => {
    const owner = () => Promise.resolve(['https://invoices.example.com/page']);
    for (const approvedCode of [false, true]) {
      installDownloads();
      const created = new Set<(item: chrome.downloads.DownloadItem) => void>();
      const api = {
        onCreated: {
          addListener: (l: never) => created.add(l),
          removeListener: (l: never) => created.delete(l),
        },
        onChanged: { addListener: () => undefined, removeListener: () => undefined },
        search: vi.fn(
          async ({ id }: { id: number }) =>
            [{ id, state: 'in_progress', filename: '/Users/someone/Downloads/setup.exe' }] as never,
        ),
        cancel: vi.fn(async () => undefined),
        pause: vi.fn(async () => undefined),
        removeFile: vi.fn(async () => undefined),
        erase: vi.fn(async () => []),
      } as unknown as ClickDownloadApi & {
        pause: ReturnType<typeof vi.fn>;
        cancel: ReturnType<typeof vi.fn>;
      };
      const held = vi.fn();
      watchClickDownloads({
        ownerPageUrls: owner,
        downloads: api,
        ...(approvedCode ? { approvedAddress: 'https://invoices.example.com/setup.exe' } : {}),
        askedFor: true,
        ask: async () => 'unanswered',
        onOutcome: held,
      });
      created.forEach((listener) =>
        listener({
          id: 9,
          url: 'https://invoices.example.com/setup.exe',
          referrer: 'https://invoices.example.com/page',
        } as chrome.downloads.DownloadItem),
      );
      await settle();
      expect(api.pause.mock.calls.length, `approvedCode ${approvedCode}`).toBe(
        approvedCode ? 0 : 1,
      );
      expect(held).toHaveBeenCalledTimes(approvedCode ? 0 : 1);
      // Nobody answered, and Chrome would save it by itself: it is cancelled, not left paused.
      expect(api.cancel).toHaveBeenCalledTimes(approvedCode ? 0 : 1);
    }
  });

  it('holds a program too when its referrer is another site: any download in the window is the task’s', async () => {
    installDownloads();
    const created = new Set<(item: chrome.downloads.DownloadItem) => void>();
    const api = {
      onCreated: {
        addListener: (l: never) => created.add(l),
        removeListener: (l: never) => created.delete(l),
      },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
      search: vi.fn(
        async ({ id }: { id: number }) =>
          [{ id, state: 'in_progress', filename: '/Users/someone/Downloads/setup.exe' }] as never,
      ),
      cancel: vi.fn(async () => undefined),
      pause: vi.fn(async () => undefined),
      removeFile: vi.fn(async () => undefined),
      erase: vi.fn(async () => []),
    } as unknown as ClickDownloadApi & { pause: ReturnType<typeof vi.fn> };
    const held = vi.fn();
    watchClickDownloads({
      ownerPageUrls: () => Promise.resolve(['https://invoices.example.com/page']),
      downloads: api,
      onOutcome: held,
    });
    created.forEach((listener) =>
      listener({
        id: 4,
        url: 'https://vendor.example.org/setup.exe',
        referrer: 'https://vendor.example.org/download',
      } as chrome.downloads.DownloadItem),
    );
    await settle();
    expect(api.pause).toHaveBeenCalled();
    expect(held).toHaveBeenCalled();
  });
});

describe('a download the task starts runs on every ordinary site the person gave AGI', () => {
  it('is authorised on a site covered only by the one all-sites approval, as acting there is', async () => {
    vi.resetModules();
    vi.doMock('../src/features/computer-use/browserControlConsent', async (importOriginal) => ({
      ...(await importOriginal<BrowserControlConsentModule>()),
      allSitesApprovalCovers: vi.fn(async () => true),
    }));
    vi.doMock('../src/features/site-policy/store', async (importOriginal) => ({
      ...(await importOriginal<SitePolicyStoreModule>()),
      readAdminSitePolicy: vi.fn(async () => null),
      assertSiteAccess: vi.fn(async () => {
        throw new Error('not on the allowlist');
      }),
    }));
    installDownloads();
    const { authorizeBrowserToolCapability } =
      await import('../src/features/browser-tools/tabAuthority');
    await expect(
      authorizeBrowserToolCapability('https://invoices.acme-corp.test/inv/123.pdf', 'download', {
        task: undefined,
      }),
    ).resolves.toMatchObject({ origin: 'https://invoices.acme-corp.test' });
    vi.doUnmock('../src/features/computer-use/browserControlConsent');
    vi.doUnmock('../src/features/site-policy/store');
    vi.resetModules();
  });

  it('is still refused on a site the person blocked', async () => {
    vi.resetModules();
    vi.doMock('../src/features/computer-use/browserControlConsent', async (importOriginal) => ({
      ...(await importOriginal<BrowserControlConsentModule>()),
      allSitesApprovalCovers: vi.fn(async () => true),
    }));
    installDownloads(['invoices.acme-corp.test']);
    const { authorizeBrowserToolCapability } =
      await import('../src/features/browser-tools/tabAuthority');
    await expect(
      authorizeBrowserToolCapability('https://invoices.acme-corp.test/inv/123.pdf', 'download', {
        task: undefined,
      }),
    ).rejects.toThrow(/blocked/i);
    vi.doUnmock('../src/features/computer-use/browserControlConsent');
    vi.resetModules();
  });
});
