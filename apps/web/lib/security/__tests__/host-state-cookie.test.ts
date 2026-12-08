import { describe, expect, it } from 'vitest';
import { RequestCookies, ResponseCookies } from 'next/dist/compiled/@edge-runtime/cookies';
import {
  clearHostStateCookie,
  readHostStateCookie,
  setHostStateCookie,
} from '@/lib/security/host-state-cookie';

const STATE = 'a'.repeat(64);

function roundTrip(set: (cookies: ResponseCookies) => void): RequestCookies {
  const response = new ResponseCookies(new Headers());
  set(response);
  const header = response
    .getAll()
    .map((cookie) => `${cookie.name}=${encodeURIComponent(cookie.value)}`)
    .join('; ');
  return new RequestCookies(new Headers({ cookie: header }));
}

describe('host state cookie', () => {
  it('sets a __Host- cookie that is Secure, HttpOnly, Path=/ and has no Domain', () => {
    const response = new ResponseCookies(new Headers());
    setHostStateCookie(response, 'github_oauth_state', STATE, 'user-1', { maxAgeSeconds: 600 });

    const cookie = response.get('__Host-github_oauth_state');
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      path: '/',
      sameSite: 'lax',
      maxAge: 600,
    });
    expect(cookie?.domain).toBeUndefined();
  });

  it('returns the state to the user who started the flow', () => {
    const cookies = roundTrip((response) =>
      setHostStateCookie(response, 'github_oauth_state', STATE, 'user-1', { maxAgeSeconds: 600 }),
    );
    expect(readHostStateCookie(cookies, 'github_oauth_state', 'user-1')).toBe(STATE);
  });

  it('returns nothing to a different signed-in user', () => {
    const cookies = roundTrip((response) =>
      setHostStateCookie(response, 'github_oauth_state', STATE, 'user-1', { maxAgeSeconds: 600 }),
    );
    expect(readHostStateCookie(cookies, 'github_oauth_state', 'user-2')).toBeNull();
  });

  it('ignores a cookie planted under the plain name', () => {
    const cookies = new RequestCookies(
      new Headers({ cookie: `github_oauth_state=${STATE}.user-1` }),
    );
    expect(readHostStateCookie(cookies, 'github_oauth_state', 'user-1')).toBeNull();
  });

  it('ignores a value with no user binding', () => {
    const cookies = new RequestCookies(
      new Headers({ cookie: `__Host-github_oauth_state=${STATE}` }),
    );
    expect(readHostStateCookie(cookies, 'github_oauth_state', 'user-1')).toBeNull();
  });

  it('clears with the same attributes it was set with', () => {
    const response = new ResponseCookies(new Headers());
    clearHostStateCookie(response, 'github_oauth_state');
    expect(response.get('__Host-github_oauth_state')).toMatchObject({
      value: '',
      maxAge: 0,
      path: '/',
      secure: true,
    });
  });

  it('refuses a value that could break the binding', () => {
    const response = new ResponseCookies(new Headers());
    expect(() =>
      setHostStateCookie(response, 'github_oauth_state', 'a.b', 'user-1', { maxAgeSeconds: 600 }),
    ).toThrow();
    expect(() =>
      setHostStateCookie(response, 'github_oauth_state', STATE, '', { maxAgeSeconds: 600 }),
    ).toThrow();
  });
});
