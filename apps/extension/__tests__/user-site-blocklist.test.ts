import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createBlockedSitesSection } from '../src/features/options/blocked-sites-section';
import {
  USER_SITE_BLOCKLIST_STORAGE_KEY,
  blockSite,
  blockedSiteHost,
  isUserBlockedSite,
  readUserSiteBlocklist,
  unblockSite,
} from '../src/features/site-policy/userBlocklist';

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

describe('user site blocklist', () => {
  it('reduces a typed address to its host and rejects what is not a site', () => {
    expect(blockedSiteHost(' bank.example ')).toBe('bank.example');
    expect(blockedSiteHost('http://intranet.local:8765/path?q=1')).toBe('intranet.local');
    expect(blockedSiteHost('https://User:pw@Example.COM./x')).toBe('example.com');
    expect(blockedSiteHost('*.example.com')).toBe('example.com');
    expect(blockedSiteHost('chrome://settings')).toBeNull();
    expect(blockedSiteHost('')).toBeNull();
  });

  it('blocks a site, takes it off approved sites and withdraws its browser-control grants', async () => {
    const storage = memoryStorage({
      agi_site_allowlist: ['https://bank.example', 'https://docs.example'],
    });
    const grants = {
      revokeConsent: vi.fn(async () => undefined),
      removeHostPermission: vi.fn(async () => undefined),
    };
    await blockSite('https://bank.example/login', storage, grants);
    expect(storage.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toEqual(['bank.example']);
    expect(storage.data['agi_site_allowlist']).toEqual(['https://docs.example']);
    expect(grants.revokeConsent).toHaveBeenCalledWith('https://bank.example');
    expect(grants.removeHostPermission).toHaveBeenCalledWith('https://bank.example');
    expect(await isUserBlockedSite('https://bank.example/statements', storage)).toBe(true);
    expect(await isUserBlockedSite('https://docs.example/a', storage)).toBe(false);
  });

  it('unblocks a site and reads an unreadable list as empty', async () => {
    const storage = memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['https://bank.example'] });
    expect(await readUserSiteBlocklist(storage)).toEqual(['bank.example']);
    expect(await unblockSite('bank.example', storage)).toEqual([]);
    const broken = { get: vi.fn(async () => Promise.reject(new Error('gone'))), set: vi.fn() };
    expect(await readUserSiteBlocklist(broken)).toEqual([]);
    await expect(readUserSiteBlocklist(broken, { failClosed: true })).rejects.toThrow(
      'permissions are unavailable',
    );
    await expect(
      readUserSiteBlocklist(memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['not a site'] }), {
        failClosed: true,
      }),
    ).rejects.toThrow('permissions are unavailable');
  });
});

describe('Blocked sites in extension settings', () => {
  const messages: Record<string, string> = {
    optBlockedSitesEmpty: 'No blocked sites.',
    optBlockedSitesInvalid: 'Enter a website address, for example bank.example.',
    optBlockedSitesRemove: 'Remove',
  };
  beforeEach(() => {
    vi.stubGlobal('chrome', {
      i18n: {
        getMessage: (key: string, substitutions: string[] = []) =>
          messages[key] ?? `${key}${substitutions.length ? `:${substitutions.join(',')}` : ''}`,
        getUILanguage: () => 'en',
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  function store(initial: string[] = []) {
    let list = [...initial];
    return {
      read: vi.fn(async () => [...list]),
      block: vi.fn(async (origin: string) => {
        list = list.includes(origin) ? list : [...list, origin];
        return [...list];
      }),
      unblock: vi.fn(async (origin: string) => {
        list = list.filter((entry) => entry !== origin);
        return [...list];
      }),
    };
  }

  it('blocks a typed site and lists it with a Remove button', async () => {
    const sites = store();
    const section = createBlockedSitesSection(sites);
    await section.loaded;
    expect(section.list.textContent).toBe('No blocked sites.');
    section.input.value = 'bank.example';
    section.element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(section.list.textContent).toContain('bank.example'));
    expect(sites.block).toHaveBeenCalledWith('bank.example');
    expect(section.input.value).toBe('');
    const remove = section.list.querySelector('button')!;
    expect(remove.getAttribute('aria-label')).toBe('optBlockedSitesRemoveLabel:bank.example');
    remove.click();
    await vi.waitFor(() => expect(section.list.textContent).toBe('No blocked sites.'));
  });

  it('refuses an entry that is not a website without touching the list', async () => {
    const sites = store();
    const section = createBlockedSitesSection(sites);
    await section.loaded;
    section.input.value = 'chrome://settings';
    section.element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(section.status.textContent).toBe('Enter a website address, for example bank.example.');
    expect(sites.block).not.toHaveBeenCalled();
  });
});
