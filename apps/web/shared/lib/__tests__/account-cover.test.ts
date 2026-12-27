import { CookieJar, JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import { SESSION_NOTE_KEY, usedUpSessionId } from '@shared/stores/session-note';
import { ACCOUNT_COVER_SCRIPT, ACCOUNT_COVERED_ATTRIBUTE } from '../account-cover';

const PAGE = 'https://agi.localhost/chat';

const token = (sid: string) => `h.${btoa(JSON.stringify({ sub: 'u1', sid }))}.s`;
const note = (usedUp?: string) => JSON.stringify({ accountId: 'u1', usedUpSessionId: usedUp });

/** Loads a page of its own, as the browser does, and looks at it before any other code has run. */
function decidedWhileLoading(stored: string | null, cookies: readonly string[]): boolean {
  const cookieJar = new CookieJar();
  for (const cookie of cookies) cookieJar.setCookieSync(`${cookie}; path=/`, PAGE);
  const { window } = new JSDOM(`<!doctype html><body><script>${ACCOUNT_COVER_SCRIPT}</script>`, {
    url: PAGE,
    cookieJar,
    runScripts: 'dangerously',
    beforeParse: ({ localStorage: saved }) => {
      if (stored !== null) saved.setItem(SESSION_NOTE_KEY, stored);
    },
  });
  return window.document.documentElement.hasAttribute(ACCOUNT_COVERED_ATTRIBUTE);
}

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
