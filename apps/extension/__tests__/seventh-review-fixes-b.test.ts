/**
 * The seventh security read, the block-list and frame items: one strict reader, a way to repair a
 * damaged list, one read in blockSite, the live frame tree, the block list on downloads and uploads,
 * an exact-entry unblock, a normalised navigation address, and no Retry on a blocked-site refusal.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RESET_CONFIRMATION_MS,
  createBlockedSitesSection,
} from '../src/features/options/blocked-sites-section';
import { hostBlockedBy, parseBlocklistStrict } from '../src/features/site-policy/blockMatch';
import {
  USER_SITE_BLOCKLIST_STORAGE_KEY,
  blockSite,
  isUserBlockedSite,
  readUserSiteBlocklist,
  resetUserSiteBlocklist,
} from '../src/features/site-policy/userBlocklist';
import { originBlockedByUser } from '../src/features/site-policy/blocklistKey';
import { frameUrlsFromTree } from '../src/features/computer-use/blockedFrames';
import {
  agentCausedNavigation,
  forgetNavigationEvidence,
  noteAgentNavigation,
} from '../src/features/computer-use/navigationEvidence';
import { isBlockedSiteRefusal } from '../src/features/side-panel/blockedRefusal';

const read = (path: string): string => readFileSync(resolve(__dirname, '..', path), 'utf8');

function memoryStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    get: vi.fn(async (keys: string | string[]) => {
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

describe('LOW 8: one strict reader of the block list', () => {
  it('reads an absent list as empty, a good list as hosts, and anything else as unreadable', () => {
    expect(parseBlocklistStrict(undefined)).toEqual([]);
    expect(parseBlocklistStrict(['https://Example.com/x', 'a.test'])).toEqual([
      'example.com',
      'a.test',
    ]);
    expect(parseBlocklistStrict('example.com')).toBeNull();
    expect(parseBlocklistStrict({ 0: 'example.com' })).toBeNull();
    expect(parseBlocklistStrict(['example.com', 42])).toBeNull();
    expect(parseBlocklistStrict(['example.com', ''])).toBeNull();
  });

  it('makes the approval check, the failed-closed check and the plain read agree on a damaged list', async () => {
    const storage = memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: 'not a list' });
    // @ts-expect-error a partial chrome for the key-based reader
    globalThis.chrome = { storage: { local: storage } };
    expect(await originBlockedByUser('https://shop.example.com')).toBe(true);
    expect(await isUserBlockedSite('https://shop.example.com', storage)).toBe(true);
    await expect(readUserSiteBlocklist(storage, { failClosed: true })).rejects.toThrow();
    expect(await readUserSiteBlocklist(storage)).toEqual([]);
  });

  it('lets a damaged list be reset to a clean empty one, after which blocking works', async () => {
    const storage = memoryStorage({ [USER_SITE_BLOCKLIST_STORAGE_KEY]: 'not a list' });
    await expect(blockSite('example.com', storage)).rejects.toThrow();
    expect(await resetUserSiteBlocklist(storage)).toEqual([]);
    expect(storage.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toEqual([]);
    await blockSite('example.com', storage, { removeHostPermission: async () => undefined });
    expect(storage.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toEqual(['example.com']);
  });

  it('reads storage once in blockSite', async () => {
    const storage = memoryStorage({});
    await blockSite('example.com', storage, { removeHostPermission: async () => undefined });
    expect(storage.get).toHaveBeenCalledTimes(1);
  });

  it('has a reset control in the options page that names what is lost, and a worker that re-reads', () => {
    const section = read('src/features/options/blocked-sites-section.ts');
    expect(section).toContain('optBlockedSitesReset');
    expect(section).toContain('optBlockedSitesResetConfirm');
    expect(section).toContain('failClosed: true');
    const messages = JSON.parse(read('_locales/en/messages.json')) as Record<
      string,
      { message: string }
    >;
    expect(messages['optBlockedSitesResetConfirm']?.message).toMatch(/every site you blocked/i);
    const worker = read('src/background.ts');
    expect(worker).toContain('refreshUserBlocklistCache');
    expect(worker).not.toContain('blockedHostsFrom(');
    expect(read('src/features/site-policy/blocklistKey.ts')).not.toContain('blockedHostsFrom');
  });
});

describe('LOW 9: blocked frames come from the live frame tree', () => {
  it('lists every frame the browser reports, nested ones included, by the address it is on now', () => {
    const tree = {
      frameTree: {
        frame: { id: 'main', url: 'https://allowed.example/' },
        childFrames: [
          {
            frame: { id: 'a', url: 'https://redirected-to.blocked.example/pay' },
            childFrames: [{ frame: { id: 'b', url: 'about:blank' } }],
          },
          { frame: { id: 'c', url: 'https://other.example/' } },
        ],
      },
    };
    expect(frameUrlsFromTree(tree).map((frame) => frame.url)).toEqual([
      'https://allowed.example/',
      'https://redirected-to.blocked.example/pay',
      'about:blank',
      'https://other.example/',
    ]);
    expect(frameUrlsFromTree(null)).toEqual([]);
    expect(frameUrlsFromTree({ frameTree: { frame: { id: 1, url: 2 } } })).toEqual([]);
  });
});

describe('LOW 12: the address the agent asked for is compared in one spelling', () => {
  it('matches https://x.com against the committed https://x.com/', () => {
    const tab = 9121;
    forgetNavigationEvidence(tab);
    noteAgentNavigation(tab, 'https://x.com', 1000);
    expect(agentCausedNavigation(tab, 900, 'https://x.com/')).toBe(true);
    expect(agentCausedNavigation(tab, 900, 'https://X.com/#frag')).toBe(true);
    expect(agentCausedNavigation(tab, 900, 'https://y.com/')).toBe(false);
    forgetNavigationEvidence(tab);
  });
});

describe('LOW 13: the page-question refusal offers the setting, not Retry', () => {
  it('recognises the real blocked-site text for any host, and nothing else', () => {
    const messages = JSON.parse(read('_locales/en/messages.json')) as Record<
      string,
      { message: string }
    >;
    (globalThis as unknown as { chrome: unknown }).chrome = {
      i18n: {
        getMessage: (key: string, substitutions?: string | string[]) => {
          const list = Array.isArray(substitutions)
            ? substitutions
            : substitutions
              ? [substitutions]
              : [];
          return (messages[key]?.message ?? key).replace(/\$HOST\$/gu, list[0] ?? '');
        },
      },
    };
    const refusal = messages['spSiteBlockedByYou']!.message.replace(
      '$HOST$',
      'other-site-1209.com:8765',
    );
    expect(isBlockedSiteRefusal(refusal)).toBe(true);
    expect(isBlockedSiteRefusal(`Error: ${refusal}`)).toBe(true);
    expect(isBlockedSiteRefusal('Something else went wrong')).toBe(false);
    expect(isBlockedSiteRefusal('')).toBe(false);
    expect(isBlockedSiteRefusal(null)).toBe(false);
  });

  it('is applied by the error footer itself, whatever raised the error', () => {
    const bubbles = read('src/features/side-panel/bubbles.ts');
    // The footer asks siteRefusalAction, which covers the blocked-site refusal among others.
    expect(bubbles).toContain('siteRefusalAction(msg.errorText)');
  });
});

describe('step 11: block-list writes are serialised', () => {
  it('keeps both blocks when two are made at once, even when each read waits', async () => {
    const data: Record<string, unknown> = {};
    const storage = {
      data,
      get: vi.fn(async (keys: string | string[]) => {
        const names = typeof keys === 'string' ? [keys] : keys;
        const snapshot = Object.fromEntries(
          names.filter((name) => name in data).map((name) => [name, data[name]]),
        );
        // The read answers late, as a real storage area can: an unserialised writer would lose a block.
        await new Promise((done) => setTimeout(done, 5));
        return snapshot;
      }),
      set: vi.fn(async (items: Record<string, unknown>) => {
        Object.assign(data, items);
      }),
    };
    const grants = { removeHostPermission: async () => undefined };
    await Promise.all([
      blockSite('a-bank.example', storage, grants),
      blockSite('b-bank.example', storage, grants),
      blockSite('c-bank.example', storage, grants),
    ]);
    expect([...(data[USER_SITE_BLOCKLIST_STORAGE_KEY] as string[])].sort()).toEqual([
      'a-bank.example',
      'b-bank.example',
      'c-bank.example',
    ]);
  });
});

describe('step 11: the reset of a damaged block list', () => {
  afterEach(() => vi.useRealTimers());

  const words = JSON.parse(read('_locales/en/messages.json')) as Record<
    string,
    { message: string }
  >;
  const say = (key: string): string => words[key]!.message;

  function sections(readsAs: 'damaged' | 'clean') {
    let damaged = readsAs === 'damaged';
    const store = {
      read: vi.fn(async () => {
        if (damaged) throw new Error('Site permissions are unavailable.');
        return [] as string[];
      }),
      block: vi.fn(async () => [] as string[]),
      unblock: vi.fn(async () => [] as string[]),
      reset: vi.fn(async () => {
        damaged = false;
        return [] as string[];
      }),
    };
    return { store, section: createBlockedSitesSection(store) };
  }

  it('says the list is unreadable, and clears it on a second press that names what is lost', async () => {
    const { store, section } = sections('damaged');
    await section.refresh();
    expect(section.status.textContent).toBe(say('optBlockedSitesUnreadable'));
    const reset = section.element.querySelector<HTMLButtonElement>('#opt-blocked-sites-reset')!;
    reset.click();
    expect(section.status.textContent).toBe(say('optBlockedSitesResetConfirm'));
    expect(store.reset).not.toHaveBeenCalled();
    reset.click();
    await vi.waitFor(() => expect(store.reset).toHaveBeenCalledOnce());
    await vi.waitFor(() =>
      expect(section.status.textContent).toBe(say('optBlockedSitesResetDone')),
    );
  });

  it('forgets the question after it expires, so a late press only asks again', async () => {
    vi.useFakeTimers();
    const { store, section } = sections('clean');
    const reset = section.element.querySelector<HTMLButtonElement>('#opt-blocked-sites-reset')!;
    reset.click();
    expect(section.status.textContent).toBe(say('optBlockedSitesResetConfirm'));
    await vi.advanceTimersByTimeAsync(RESET_CONFIRMATION_MS + 1);
    expect(section.status.textContent).toBe('');
    reset.click();
    expect(store.reset).not.toHaveBeenCalled();
    expect(section.status.textContent).toBe(say('optBlockedSitesResetConfirm'));
  });
});
