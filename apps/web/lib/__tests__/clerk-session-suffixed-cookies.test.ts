import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clerkSessionCookieValue,
  clerkSessionEnded,
  dropClerkClientCookie,
  dropClerkSessionToken,
  hasClerkSessionCookie,
} from '../clerk-session';

function setCookies(...pairs: string[]): void {
  for (const pair of pairs) document.cookie = `${pair}; path=/`;
}

afterEach(() => {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; Max-Age=0; path=/`;
  }
});

describe('the client cookie Clerk writes with an instance suffix', () => {
  it('counts a live suffixed client cookie next to a plain one at zero', () => {
    setCookies('__client_uat=0', '__client_uat_Ab3dE-f_=1787000000');
    expect(hasClerkSessionCookie()).toBe(true);
    expect(clerkSessionEnded()).toBe(false);
  });

  it('counts a live suffixed client cookie with no plain one', () => {
    setCookies('__client_uat_Ab3dE-f_=1787000000');
    expect(hasClerkSessionCookie()).toBe(true);
  });

  it('is signed out when every client cookie is zero', () => {
    setCookies('__client_uat=0', '__client_uat_Ab3dE-f_=0');
    expect(hasClerkSessionCookie()).toBe(false);
    expect(clerkSessionEnded()).toBe(true);
  });

  it('notices a sign-in that only the suffixed client cookie records', () => {
    setCookies('__client_uat=0', '__client_uat_Ab3dE-f_=0', '__session=token');
    const before = clerkSessionCookieValue();
    setCookies('__client_uat_Ab3dE-f_=1787000000');
    expect(clerkSessionCookieValue()).not.toBe(before);
  });
});

describe('what an ended session leaves in the browser', () => {
  const token = (sid: string) => `h.${btoa(JSON.stringify({ sid }))}.s`;

  it('drops its token under both names, and one that names nobody', () => {
    setCookies(`__session=${token('sess-a')}`, `__session_Ab3=${token('sess-a')}`, '__session_x=?');
    dropClerkSessionToken(new Set(['sess-a']));
    expect(document.cookie).toBe('');
  });

  it('leaves the token of somebody who signed in since', () => {
    setCookies(`__session=${token('sess-b')}`);
    dropClerkSessionToken(new Set(['sess-a']));
    expect(document.cookie).toBe(`__session=${token('sess-b')}`);
  });

  it('removes the client cookie here and where the sign-in service set it', async () => {
    const remove = vi.fn(async () => undefined);
    vi.stubGlobal('cookieStore', { delete: remove });
    vi.stubGlobal('location', { ...window.location, hostname: 'app.example.com' });
    setCookies('__client_uat=1787000000');
    await dropClerkClientCookie();
    vi.unstubAllGlobals();
    expect(hasClerkSessionCookie()).toBe(false);
    const inEachJar = (domain: string) => [
      [{ name: '__client_uat', domain, path: '/' }],
      [{ name: '__client_uat', domain, path: '/', partitioned: true }],
    ];
    expect(remove.mock.calls).toEqual([
      ...inEachJar('app.example.com'),
      ...inEachJar('example.com'),
    ]);
  });

  it('removes both also from the jar of a service that partitions its cookies', async () => {
    const written: string[] = [];
    const jar = `__session=${token('sess-a')}; __client_uat=1787000000`;
    vi.spyOn(document, 'cookie', 'get').mockReturnValue(jar);
    vi.spyOn(document, 'cookie', 'set').mockImplementation((value) => void written.push(value));
    dropClerkSessionToken(new Set(['sess-a']));
    await dropClerkClientCookie();
    vi.restoreAllMocks();
    for (const name of ['__session', '__client_uat']) {
      expect(written).toContain(`${name}=; Max-Age=0; path=/`);
      expect(written).toContain(`${name}=; Max-Age=0; path=/; Secure; SameSite=None; Partitioned`);
    }
  });
});
