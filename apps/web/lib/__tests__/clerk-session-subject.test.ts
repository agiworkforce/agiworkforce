import { afterEach, describe, expect, it, vi } from 'vitest';

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signInAs(subject: string): void {
  const exp = Math.floor(Date.now() / 1000) + 600;
  document.cookie = '__client_uat=1787000000; path=/';
  document.cookie = `__session=${base64Url({ alg: 'none' })}.${base64Url({ sub: subject, exp })}.sig; path=/`;
}

afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  document.cookie = '__client_uat=; Max-Age=0; path=/';
  document.cookie = '__session=; Max-Age=0; path=/';
});

describe('clerk session subject', () => {
  it('names the account the session token is for', async () => {
    const { clerkSessionSubject } = await import('../clerk-session');
    expect(clerkSessionSubject()).toBeNull();
    signInAs('user_a');
    expect(clerkSessionSubject()).toBe('user_a');
    document.cookie = '__session=not-a-jwt; path=/';
    expect(clerkSessionSubject()).toBeNull();
  });

  // Clerk can move a browser to another account without touching __client_uat;
  // the watcher must still notice before the next focus or visibility event.
  it('tells its listeners when the session names another account', async () => {
    vi.useFakeTimers();
    signInAs('user_a');
    const { subscribeToClerkSessionChange } = await import('../clerk-session');
    const changed = vi.fn();
    subscribeToClerkSessionChange(changed);

    vi.advanceTimersByTime(1600);
    expect(changed).not.toHaveBeenCalled();

    signInAs('user_b');
    vi.advanceTimersByTime(1600);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
