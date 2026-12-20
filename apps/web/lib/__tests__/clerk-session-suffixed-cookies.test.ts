import { afterEach, describe, expect, it } from 'vitest';

import {
  clerkSessionCookieValue,
  clerkSessionEnded,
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
