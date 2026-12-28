import { CookieJar, JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITE_DISPLAY_NAME } from '@/lib/seo/site';
import { SESSION_NOTE_KEY, usedUpSessionId } from '@shared/stores/session-note';
import {
  ACCOUNT_COVER_SCRIPT,
  ACCOUNT_COVERED_ATTRIBUTE,
  coverAccount,
  uncoverAccount,
} from '../account-cover';

const PAGE = 'https://agi.localhost/chat';

const token = (sid: string) => `h.${btoa(JSON.stringify({ sub: 'u1', sid }))}.s`;
const note = (usedUp?: string) => JSON.stringify({ accountId: 'u1', usedUpSessionId: usedUp });

/** Loads a page of its own, as the browser does, before any other code has run. */
function pageLoaded(stored: string | null, cookies: readonly string[], head = '') {
  const cookieJar = new CookieJar();
  for (const cookie of cookies) cookieJar.setCookieSync(`${cookie}; path=/`, PAGE);
  const { window } = new JSDOM(
    `<!doctype html><head>${head}</head><body><script>${ACCOUNT_COVER_SCRIPT}</script>`,
    {
      url: PAGE,
      cookieJar,
      runScripts: 'dangerously',
      beforeParse: ({ localStorage: saved }) => {
        if (stored !== null) saved.setItem(SESSION_NOTE_KEY, stored);
      },
    },
  );
  return window;
}

const decidedWhileLoading = (stored: string | null, cookies: readonly string[]): boolean =>
  pageLoaded(stored, cookies).document.documentElement.hasAttribute(ACCOUNT_COVERED_ATTRIBUTE);

afterEach(() => {
  localStorage.clear();
  for (const cookie of document.cookie.split(';'))
    document.cookie = `${cookie.split('=')[0]?.trim()}=; Max-Age=0; path=/`;
});

describe('whether the account is covered before the first paint', () => {
  it.each<[string, string | null, string[], boolean]>([
    ['the session whose use has ended', note('s1'), [`__session=${token('s1')}`], true],
    ['another session', note('s1'), [`__session=${token('s2')}`], false],
    ['a session still in use', note(), [`__session=${token('s1')}`], false],
    ['nobody signed in', note('s1'), [], false],
    ['a browser signed out since', note('s1'), ['__client_uat=0', '__client_uat_Ab=0'], false],
    ['a session its cookies do not name', note('s1'), ['__client_uat=1787000000'], true],
    ['the suffixed cookies alone', note('s1'), ['__client_uat_Ab=1787000000'], true],
    ['a token nobody can read', note('s1'), ['__session=a.b.c'], true],
    ['no note', null, [`__session=${token('s1')}`], false],
    ['a broken note', '{', [`__session=${token('s1')}`], false],
  ])('says the same as the page itself: %s', (_, stored, cookies, covered) => {
    if (stored !== null) localStorage.setItem(SESSION_NOTE_KEY, stored);
    for (const cookie of cookies) document.cookie = `${cookie}; path=/`;
    expect(decidedWhileLoading(stored, cookies)).toBe(covered);
    expect(usedUpSessionId()).toBe(covered ? 's1' : null);
  });
});

describe('the title of the tab on a page loaded again', () => {
  const CHAT = 'A letter to my lawyer | AGI';
  const signedInAs = [`__session=${token('s1')}`];

  it('names no chat while the account is covered, whenever the server sends it', async () => {
    const atOnce = pageLoaded(note('s1'), signedInAs, `<title>${CHAT}</title>`);
    expect(atOnce.document.title).toBe(SITE_DISPLAY_NAME);

    const { document: late } = pageLoaded(note('s1'), signedInAs);
    late.body.insertAdjacentHTML('beforeend', `<div hidden><title>${CHAT}</title></div>`);
    await vi.waitFor(() => expect(late.title).toBe(SITE_DISPLAY_NAME));
    late.title = CHAT;
    await vi.waitFor(() => expect(late.title).toBe(SITE_DISPLAY_NAME));
  });

  it('is left alone when nothing is covered, and once the cover is gone', async () => {
    const open = pageLoaded(note(), signedInAs, `<title>${CHAT}</title>`);
    expect(open.document.title).toBe(CHAT);

    const { document: uncovered } = pageLoaded(note('s1'), signedInAs, `<title>${CHAT}</title>`);
    uncovered.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
    uncovered.title = 'The home page';
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(uncovered.title).toBe('The home page');
  });

  it('comes back with the account, and not after a log out', () => {
    document.title = SITE_DISPLAY_NAME;
    Object.assign(window, { __agiHiddenTitle: CHAT });
    coverAccount();
    uncoverAccount({ accountStays: true });
    expect(document.title).toBe(CHAT);

    coverAccount();
    uncoverAccount({ accountStays: false });
    expect(document.title).toBe(SITE_DISPLAY_NAME);
    document.title = '';
  });
});
