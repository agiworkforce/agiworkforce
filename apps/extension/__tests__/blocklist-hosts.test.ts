/**
 * A block is the broadest match: the host, on every scheme and every port, and every host below it.
 * An approval is the narrowest (one origin); the two are not the same key, and a block outranks every
 * approval. Before this, a block was stored and compared as an https origin, so the same host over http,
 * or on another port, was not blocked.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  blockRefusal,
  blockedHostOf,
  blockedHostsFrom,
  hostBlockedBy,
  urlBlockedBy,
} from '../src/features/site-policy/blockMatch';
import {
  USER_SITE_BLOCKLIST_STORAGE_KEY,
  blockSite,
  isUserBlockedSite,
  unblockSite,
  readUserSiteBlocklist,
} from '../src/features/site-policy/userBlocklist';
import { judgeOtherTab } from '../src/features/side-panel/otherTabs';
import { searchBrowsingHistory } from '../src/features/computer-use/historySearch';
import { originBlockedByUser } from '../src/features/site-policy/blocklistKey';
import { packagedManifest } from './fixtures/packaged-manifest';

function memoryStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    get: vi.fn(async (keys: string | string[]) => {
      // Like Chrome: a key that was not asked for is absent from the answer.
      const names = typeof keys === 'string' ? [keys] : keys;
      return Object.fromEntries(
        names.filter((name) => name in data).map((name) => [name, data[name]]),
      );
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(data, items);
    }),
  };
}

describe('the one matcher', () => {
  const blocked = ['example.com'];

  it.each([
    'http://example.com/',
    'https://example.com/',
    'http://example.com:8765/compare-b.html',
    'https://example.com:444/x?y=1#z',
    'http://www.example.com:8765/',
    'https://a.b.example.com/',
    'http://EXAMPLE.com./',
  ])('blocks %s', (url) => {
    expect(urlBlockedBy(url, blocked)).toBe(true);
  });

  it.each([
    'https://notexample.com/',
    'http://example.com.evil.test/',
    'https://myexample.com:8765/',
    'https://example.org/',
  ])('does not block %s: the match is on a dot boundary, not a suffix', (url) => {
    expect(urlBlockedBy(url, blocked)).toBe(false);
  });

  it('keeps a narrower block narrow: blocking www.example.com leaves the bare host alone', () => {
    expect(hostBlockedBy('www.example.com', ['www.example.com'])).toBe(true);
    expect(hostBlockedBy('a.www.example.com', ['www.example.com'])).toBe(true);
    expect(hostBlockedBy('example.com', ['www.example.com'])).toBe(false);
  });

  it('reduces a typed address to its host, and reads an old origin entry as its host', () => {
    expect(blockedHostOf('https://Other-Site-1209.com:8765/compare-b.html')).toBe(
      'other-site-1209.com',
    );
    expect(blockedHostOf('other-site-1209.com')).toBe('other-site-1209.com');
    expect(blockedHostOf('ftp://example.com')).toBeNull();
    expect(
      blockedHostsFrom(['https://other-site-1209.com', 'http://other-site-1209.com:8765', 7]),
    ).toEqual(['other-site-1209.com']);
  });
});

describe('every consumer uses it', () => {
  it('migrates a stored origin when the list is read, and the read path then refuses the host over http', async () => {
    const storage = memoryStorage({
      [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['https://other-site-1209.com'],
    });
    expect(await readUserSiteBlocklist(storage)).toEqual(['other-site-1209.com']);
    // The live finding: blocked as https, read and navigated to over http on a port.
    expect(await isUserBlockedSite('http://other-site-1209.com:8765/compare-b.html', storage)).toBe(
      true,
    );
    expect(await originBlockedByUser('http://other-site-1209.com:8765', storage)).toBe(true);
    expect(await originBlockedByUser('http://elsewhere-1209.com:8765', storage)).toBe(false);
  });

  it('refuses the navigate tool before the tab moves, naming the rule', async () => {
    const { authorizeBrowserToolUrl } = await import('../src/features/browser-tools/tabAuthority');
    const local = memoryStorage({
      [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['https://other-site-1209.com'],
    });
    vi.stubGlobal('chrome', {
      runtime: { getManifest: packagedManifest },
      storage: { local, managed: { get: vi.fn(async () => ({})) } },
      i18n: { getMessage: (key: string, subs: string[] = []) => `${key}:${subs.join(',')}` },
    });
    await expect(
      authorizeBrowserToolUrl('http://other-site-1209.com:8765/compare-b.html', {
        task: undefined,
      }),
    ).rejects.toThrow(/spSiteBlockedByYou/);
    // The same destination is a deny in the site plan the lease uses before an agent move.
    const { planSiteAccessForUrl } = await import('../src/features/computer-use/siteAccessFacts');
    await expect(
      planSiteAccessForUrl('http://www.other-site-1209.com:8765/compare-b.html', 'act', {
        task: undefined,
      }),
    ).resolves.toMatchObject({ action: 'deny', denial: 'blocked-by-user' });
  });

  it('keeps a blocked tab out of the other-tab row', async () => {
    const list = ['other-site-1209.com'];
    const checks = {
      isAccountOrigin: () => false,
      isBlocked: async (url: string) => urlBlockedBy(url, list),
      policyAllows: async () => true,
    };
    await expect(
      judgeOtherTab({ url: 'http://other-site-1209.com:8765/compare-b.html' }, checks),
    ).resolves.toEqual({ allowed: false });
    await expect(
      judgeOtherTab({ url: 'http://qa-fixtures-1209.com:8765/list.html' }, checks),
    ).resolves.toMatchObject({ allowed: true });
  });

  it('drops a blocked host from history suggestions, on any scheme or port', async () => {
    const entries = await searchBrowsingHistory(
      { query: 'x', days: 7 },
      {
        search: async () => [
          { url: 'http://other-site-1209.com:8765/a', title: 'blocked', lastVisitTime: 2 },
          { url: 'https://sub.other-site-1209.com/b', title: 'blocked too', lastVisitTime: 3 },
          { url: 'https://fine.example/c', title: 'fine', lastVisitTime: 1 },
        ],
        sitePolicy: async () => ({ admin: null, userAllowlist: [] }),
        blockedOrigins: async () => ['other-site-1209.com'],
        now: () => 1_000_000,
      },
    );
    expect(entries.map((entry) => entry.title)).toEqual(['fine']);
  });

  it('is the matcher the worker, the selected-text editor and the options page use', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = join(dirname(fileURLToPath(import.meta.url)), '../src');
    for (const file of [
      'background.ts',
      'options.ts',
      'features/background/editable-selection.ts',
    ]) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(text, file).toContain('urlBlockedBy');
      expect(text, file).not.toMatch(/blocked\w*\.includes\(origin\)|userBlocklistCache\.has/u);
    }
  });
});

describe('a block outranks every approval', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('takes back what was approved before it, on every origin under the host', async () => {
    const storage = memoryStorage({
      agi_site_allowlist: [
        'http://other-site-1209.com:8765',
        'https://www.other-site-1209.com',
        'https://docs.example',
      ],
      agi_cu_browser_control_consent: ['http://other-site-1209.com:8765', 'https://docs.example'],
      agi_sensitive_read_sites: ['https://other-site-1209.com'],
    });
    const grants = {
      revokeConsent: vi.fn(async () => undefined),
      removeHostPermission: vi.fn(async () => undefined),
    };
    await blockSite('https://other-site-1209.com/anything', storage, grants);
    expect(storage.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toEqual(['other-site-1209.com']);
    expect(storage.data['agi_site_allowlist']).toEqual(['https://docs.example']);
    // The sensitive-read approvals of other sites survive: nothing is written back as empty.
    expect(storage.data['agi_sensitive_read_sites']).toEqual([]);
    expect(storage.data['agi_cu_browser_control_consent']).toEqual(['https://docs.example']);
    const revoked = grants.revokeConsent.mock.calls.map(([origin]) => origin as string).sort();
    expect(revoked).toEqual(['http://other-site-1209.com:8765', 'https://www.other-site-1209.com']);
    // And the check that precedes every approval still says blocked, for each of them.
    for (const origin of revoked) expect(await originBlockedByUser(origin, storage)).toBe(true);
  });

  it('wins over the local-address Allow and the per-task site memory: the plan denies before it asks', async () => {
    const local = memoryStorage({
      [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['other-site-1209.com'],
      agi_site_allowlist: ['http://other-site-1209.com:8765'],
      agi_cu_browser_control_consent: ['http://other-site-1209.com:8765'],
    });
    vi.stubGlobal('chrome', {
      runtime: { getManifest: packagedManifest },
      storage: { local, managed: { get: vi.fn(async () => ({})) } },
      permissions: { contains: vi.fn(async () => true) },
    });
    const { planSiteAccessForUrl } = await import('../src/features/computer-use/siteAccessFacts');
    await expect(
      planSiteAccessForUrl('http://other-site-1209.com:8765/compare-b.html', 'act', {
        servedFromLocalAddress: true,
      }),
    ).resolves.toMatchObject({ action: 'deny', denial: 'blocked-by-user' });
  });
});

describe('MEDIUM 1: blocking one site leaves every other site’s approvals alone', () => {
  it('reads all three keys at once, so none is written back as empty', async () => {
    const storage = memoryStorage({
      agi_site_allowlist: ['https://shop.blocked.com', 'https://other.com'],
      agi_cu_browser_control_consent: ['https://mail.blocked.com', 'https://bank.other.com'],
      agi_sensitive_read_sites: ['https://bank.other.com', 'https://mail.blocked.com'],
    });
    const revoked: string[] = [];
    await blockSite('blocked.com', storage, {
      revokeConsent: async (origin) => {
        revoked.push(origin);
      },
      removeHostPermission: async () => undefined,
    });
    expect(storage.data['agi_sensitive_read_sites']).toEqual(['https://bank.other.com']);
    expect(storage.data['agi_cu_browser_control_consent']).toEqual(['https://bank.other.com']);
    expect(storage.data['agi_site_allowlist']).toEqual(['https://other.com']);
    // Consent under the blocked host is revoked, and stays gone after an unblock.
    expect(revoked.sort()).toEqual(['https://mail.blocked.com', 'https://shop.blocked.com']);
    await unblockSite('blocked.com', storage);
    expect(storage.data['agi_cu_browser_control_consent']).toEqual(['https://bank.other.com']);
    // One read of the list and all three approval keys together, so what is checked and what is
    // written back come from one moment.
    expect(storage.get).toHaveBeenCalledWith([
      'agi_site_blocklist',
      'agi_site_allowlist',
      'agi_cu_browser_control_consent',
      'agi_sensitive_read_sites',
    ]);
  });
});

describe('fail closed: a list that cannot be read is never overwritten, and blocks nothing open', () => {
  it('refuses to block or unblock on a read error or a malformed value, and writes nothing', async () => {
    const broken = {
      get: vi.fn(async () => Promise.reject(new Error('gone'))),
      set: vi.fn(async () => undefined),
    };
    await expect(blockSite('blocked.com', broken as never)).rejects.toThrow(/unavailable/);
    await expect(unblockSite('blocked.com', broken as never)).rejects.toThrow(/unavailable/);
    expect(broken.set).not.toHaveBeenCalled();
    const malformed = memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: { not: 'a list' } });
    await expect(blockSite('blocked.com', malformed)).rejects.toThrow(/unavailable/);
    const junk = memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['good.com', 42] });
    await expect(blockSite('blocked.com', junk)).rejects.toThrow(/unavailable/);
    expect(junk.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toEqual(['good.com', 42]);
  });

  it('treats an unreadable list as blocking, for the check that guards an action', async () => {
    const broken = {
      get: vi.fn(async () => Promise.reject(new Error('gone'))),
      set: vi.fn(async () => undefined),
    };
    expect(await isUserBlockedSite('https://anything.example/', broken as never)).toBe(true);
    const malformed = memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: 'nope' });
    expect(await isUserBlockedSite('https://anything.example/', malformed)).toBe(true);
    expect(await isUserBlockedSite('https://anything.example/', memoryStorage())).toBe(false);
  });

  it('refuses an empty entry, a wildcard and a bare public suffix, with a reason', async () => {
    for (const entry of ['', '   ', '*', '*.', 'com', 'co.uk', 'github.io', '*.org']) {
      await expect(blockSite(entry, memoryStorage()), entry).rejects.toThrow();
    }
    expect(blockRefusal('com')).toMatch(/public suffix/);
    expect(blockRefusal('co.uk')).toMatch(/public suffix/);
    expect(blockRefusal('bank.co.uk')).toBeNull();
    expect(blockRefusal('example.com')).toBeNull();
  });
});

describe('an address wrapped in another scheme belongs to the origin inside it', () => {
  it.each([
    'blob:https://blocked.com/6f1a2b3c',
    'filesystem:https://blocked.com/temporary/a.txt',
    'view-source:https://blocked.com/page',
    'view-source:blob:https://blocked.com/x',
    'blob:http://www.blocked.com:8765/x',
  ])('blocks %s', (url) => {
    expect(urlBlockedBy(url, ['blocked.com'])).toBe(true);
  });
  it('does not block a wrapped address of another host, or a scheme with no origin', () => {
    expect(urlBlockedBy('blob:https://fine.example/x', ['blocked.com'])).toBe(false);
    expect(blockedHostOf('data:text/html,hi')).toBeNull();
    expect(blockedHostOf('about:srcdoc')).toBeNull();
  });
});

describe('MEDIUM 2: a block reaches the allowlist-only gate', () => {
  it('is checked inside the worker’s one approval question, and clears one-time grants', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const worker = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/background.ts'),
      'utf8',
    );
    const question = worker.slice(
      worker.indexOf('function isOriginApprovedForAutomation'),
      worker.indexOf(
        'chrome.storage.onChanged.addListener',
        worker.indexOf('function isOriginApprovedForBrowserTasks'),
      ),
    );
    expect(question).toContain('userBlocklistCache === null');
    expect(question).toContain('urlBlockedBy(origin, userBlocklistCache)');
    expect(question.indexOf('urlBlockedBy')).toBeLessThan(question.indexOf('evaluateSitePolicy'));
    const changed = worker.slice(worker.indexOf('USER_SITE_BLOCKLIST_STORAGE_KEY]) return;'));
    expect(changed).toContain('taskSiteGrants.endSites(');
  });

  it('drops a live one-time grant under a blocked host', async () => {
    const { TaskSiteGrants } = await import('../src/features/computer-use/taskSiteGrants');
    const grants = new TaskSiteGrants();
    const give = (origin: string) =>
      grants.give({
        grantId: `site_once_${crypto.randomUUID()}`,
        task: 'reply-a',
        panelId: 'panel-a',
        origin,
        tabId: 1,
        use: 'act',
      });
    expect(give('http://www.blocked.com:8765')).not.toBeNull();
    expect(give('https://fine.example')).not.toBeNull();
    await grants.endSites((origin) => urlBlockedBy(origin, ['blocked.com']));
    expect(grants.covers('reply-a', 'http://www.blocked.com:8765')).toBe(false);
    expect(grants.covers('reply-a', 'https://fine.example')).toBe(true);
    await grants.endAll();
  });
});

describe('MEDIUM 2: approving a site under a blocked host', () => {
  it('refuses it in words, or removes the block explicitly for the host itself', async () => {
    const { saveApprovedSites } = await import('../src/features/options/allowlist-save');
    const make = (blocked: string[]) =>
      memoryStorage({
        agi_site_blocklist: blocked,
        agi_site_allowlist: [],
      });
    // sub.example.com while example.com stays blocked: refused with the reason, nothing written.
    const under = make(['example.com']);
    await expect(saveApprovedSites(['https://sub.example.com'], under)).rejects.toThrow(
      /is blocked because you blocked example\.com/,
    );
    expect(under.set).not.toHaveBeenCalled();
    // The host itself: the block is removed explicitly, and only that entry.
    const own = make(['example.com', 'bank.example']);
    await saveApprovedSites(['https://example.com'], own);
    expect(own.data['agi_site_blocklist']).toEqual(['bank.example']);
    expect(own.data['agi_site_allowlist']).toEqual(['https://example.com']);
    // The rule the page applies is the matcher's: a name under a block is covered, its own host is equal.
    expect(urlBlockedBy('https://sub.example.com', ['example.com'])).toBe(true);
    expect(blockedHostOf('https://sub.example.com')).not.toBe('example.com');
    expect(blockedHostOf('https://example.com:444')).toBe('example.com');
  });

  it('a block migrated from an origin covers www and http entries approved earlier, in the worker’s question', () => {
    // The stored origin "https://example.com" is read as the host: every origin under it is blocked.
    const hosts = blockedHostsFrom(['https://example.com']);
    for (const approvedEarlier of [
      'http://example.com',
      'https://www.example.com',
      'http://x.example.com:8080',
    ])
      expect(urlBlockedBy(approvedEarlier, hosts), approvedEarlier).toBe(true);
  });
});
