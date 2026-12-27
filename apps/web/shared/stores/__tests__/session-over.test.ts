// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteLoggedOutByPerson } from '../kept-unsent-work';
import {
  noteSessionEndedWhileShown,
  noteSignedInAccount,
  sessionEndIsExplained,
  takeSessionEndedWhileShown,
} from '../session-note';
import {
  heldSessionIsOver,
  noteLogOutBegins,
  noteLogOutGivenUp,
  noteLoggedOut,
  noteSessionFoundOver,
  onSessionOver,
  personIsLoggingOut,
  SESSION_OVER_KEY,
  SESSION_OVER_LASTS_MS,
} from '../session-over';

const SESSION = 'sess_a1';

function hold(sessionId: string | null) {
  const token = sessionId && `h.${btoa(JSON.stringify({ sub: 'user_a1', sid: sessionId }))}.s`;
  document.cookie = `__client_uat=${token ? '1760000000' : '0'}; path=/`;
  document.cookie = token ? `__session=${token}; path=/` : '__session=; path=/; max-age=0';
}

const mark = () => localStorage.getItem(SESSION_OVER_KEY);

/** What this tab gets when another one has written. */
function hear(newValue: string) {
  window.dispatchEvent(
    new StorageEvent('storage', { key: SESSION_OVER_KEY, newValue, storageArea: localStorage }),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-03-04T10:00:00Z') });
  localStorage.clear();
  hold('sess_before');
  noteSignedInAccount('user_before');
  hold(SESSION);
});

afterEach(() => {
  localStorage.clear();
  hold(null);
  takeSessionEndedWhileShown();
  vi.useRealTimers();
});

describe('what a tab leaves for the others when a session ends', () => {
  it('names neither the account nor the session', () => {
    noteLoggedOutByPerson('user_a1', SESSION);
    expect(mark()).not.toBeNull();
    expect(mark()).not.toContain('user_a1');
    expect(mark()).not.toContain(SESSION);
  });

  it('goes by itself', () => {
    noteLoggedOut(SESSION);
    vi.advanceTimersByTime(SESSION_OVER_LASTS_MS - 1_000);
    expect(mark()).not.toBeNull();
    vi.advanceTimersByTime(1_000);
    expect(mark()).toBeNull();
  });

  it.each([
    ['later than it lasts', SESSION_OVER_LASTS_MS],
    ['with a clock that was set back', -60_000],
  ])('says nothing to a tab that reads it %s, and goes then', (_when, passed) => {
    noteLoggedOut(SESSION);
    vi.setSystemTime(Date.now() + passed);
    expect(personIsLoggingOut()).toBe(false);
    expect(mark()).toBeNull();
  });

  it('is there before the session is over, and is taken back when the log out fails', () => {
    noteLogOutBegins(SESSION);
    expect(personIsLoggingOut()).toBe(true);
    expect(heldSessionIsOver()).toBe(false);
    noteLogOutGivenUp();
    expect(mark()).toBeNull();
  });

  it('keeps that the person asked for it when a tab finds the end first', () => {
    noteLogOutBegins(SESSION);
    noteSessionFoundOver(null);
    expect(personIsLoggingOut()).toBe(true);
    noteLoggedOut(SESSION);
    noteLogOutGivenUp();
    expect(personIsLoggingOut()).toBe(true);
  });

  it('says that the session is over while the cookies still name it, and of no other session', () => {
    noteLoggedOut(SESSION);
    expect(heldSessionIsOver()).toBe(true);
    hold('sess_b2');
    expect(heldSessionIsOver()).toBe(false);
    expect(personIsLoggingOut()).toBe(false);
  });

  it('goes when somebody signs in, and stays for a late answer about the ended session', () => {
    noteLoggedOut(SESSION);
    noteSignedInAccount('user_a1');
    expect(mark()).not.toBeNull();
    hold('sess_b2');
    noteSignedInAccount('user_b2');
    expect(mark()).toBeNull();
  });

  it('is readable in a tab that opens afterwards, which does not say that the session ended', () => {
    noteLoggedOut(SESSION);
    hold(null);
    expect(sessionEndIsExplained()).toBe(true);
    noteSessionEndedWhileShown();
    expect(takeSessionEndedWhileShown()).toBe(false);
  });

  it('reaches a tab that is open, which remembers it after the mark has gone', () => {
    const heard = vi.fn();
    const stop = onSessionOver(heard);
    noteLoggedOut(SESSION);
    hold(null);
    hear(mark() ?? '');
    expect(heard).toHaveBeenCalledOnce();
    stop();
    vi.advanceTimersByTime(SESSION_OVER_LASTS_MS);
    expect(mark()).toBeNull();
    noteSessionEndedWhileShown();
    expect(takeSessionEndedWhileShown()).toBe(false);
  });
});
