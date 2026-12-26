// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';

const authState = vi.hoisted(() => ({
  value: { user: { id: 'u1' }, logout: vi.fn(async () => undefined), isAuthenticated: true } as {
    user: { id: string };
    logout: Mock<(scope?: LogoutScope) => Promise<void>>;
    isAuthenticated: boolean;
  },
}));
const settingsState = vi.hoisted(() => ({
  value: { data: { session_timeout: 15 } } as { data: UserSettings | undefined },
}));

const notice = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }));
vi.mock('sonner', () => ({ toast: notice }));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  useAuthStore: () => authState.value,
}));
vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useUserSettings: () => settingsState.value,
}));

import type { LogoutScope } from '@shared/stores/authentication-store';
import type { UserSettings } from '@features/settings/services/user-preferences';
import {
  noteSessionLifetime,
  noteSignedInAccount,
  SPOKEN_TURN_EVENT,
} from '@shared/stores/session-note';
import { useSessionTimeout, type UseSessionTimeoutReturn } from './useSessionTimeout';

const ACTIVITY_STORAGE_KEY = 'agi_last_activity';
const MINUTE_MS = 60 * 1000;

function mountGuard() {
  const onWarning = vi.fn();
  const onSessionExtended = vi.fn();
  const onTimeout = vi.fn();
  let shown: UseSessionTimeoutReturn | undefined;
  function Guard() {
    shown = useSessionTimeout({
      onWarning: (seconds) => onWarning(seconds),
      onSessionExtended: () => onSessionExtended(),
      onTimeout: () => onTimeout(),
    });
    return null;
  }
  const view = render(React.createElement(Guard));
  return { view, Guard, onWarning, onSessionExtended, onTimeout, latest: () => shown };
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useSessionTimeout idle enforcement', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-09T10:00:00Z'));
    localStorage.clear();
    notice.error.mockClear();
    authState.value = {
      user: { id: 'u1' },
      logout: vi.fn(async (scope?: LogoutScope) => scope?.onEnded?.()),
      isAuthenticated: true,
    };
    settingsState.value = { data: { session_timeout: 15 } };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('keeps a person signed in who talks to a voice call and touches nothing', async () => {
    mountGuard();
    for (let minute = 0; minute < 20; minute += 5) {
      await advance(5 * MINUTE_MS);
      window.dispatchEvent(new Event(SPOKEN_TURN_EVENT));
    }
    expect(authState.value.logout).not.toHaveBeenCalled();

    await advance(16 * MINUTE_MS);
    expect(authState.value.logout).toHaveBeenCalledOnce();
  });

  it('does not treat the idle warning as activity and signs out at the configured window', async () => {
    const { onWarning, onSessionExtended, onTimeout } = mountGuard();
    await advance(1000);
    const startedAt = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    expect(startedAt).not.toBeNull();

    await advance(13 * MINUTE_MS);
    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(onSessionExtended).not.toHaveBeenCalled();
    expect(localStorage.getItem(ACTIVITY_STORAGE_KEY)).toBe(startedAt);

    await advance(2 * MINUTE_MS + 31_000);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(authState.value.logout).toHaveBeenCalledTimes(1);
  });

  it('never signs out when no limit was chosen', async () => {
    settingsState.value = { data: {} } as typeof settingsState.value;
    const { onWarning, onTimeout } = mountGuard();
    await advance(3 * 60 * MINUTE_MS);
    expect(onWarning).not.toHaveBeenCalled();
    expect(onTimeout).not.toHaveBeenCalled();
    expect(authState.value.logout).not.toHaveBeenCalled();
  });

  it('never signs out or tracks activity when the limit is Never', async () => {
    settingsState.value = { data: { session_timeout_off: true } };
    const { onWarning, onTimeout } = mountGuard();
    await advance(3 * 60 * MINUTE_MS);
    expect(onWarning).not.toHaveBeenCalled();
    expect(onTimeout).not.toHaveBeenCalled();
    expect(authState.value.logout).not.toHaveBeenCalled();
    expect(localStorage.getItem(ACTIVITY_STORAGE_KEY)).toBeNull();
  });

  it('keeps the stored limit untouched when Never is chosen so old bundles do not read 0', async () => {
    settingsState.value = { data: { session_timeout: 15, session_timeout_off: true } };
    const { onTimeout } = mountGuard();
    await advance(3 * 60 * MINUTE_MS);
    expect(onTimeout).not.toHaveBeenCalled();
    expect(authState.value.logout).not.toHaveBeenCalled();
  });

  it('applies the stored limit again once Never is switched off', async () => {
    settingsState.value = { data: { session_timeout: 15, session_timeout_off: false } };
    const { onTimeout } = mountGuard();
    await advance(16 * MINUTE_MS);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('cancels a showing warning when the limit is switched to Never', async () => {
    const { view, Guard, onTimeout } = mountGuard();
    await advance(13 * MINUTE_MS + 31_000);
    settingsState.value = { data: { session_timeout: 15, session_timeout_off: true } };
    view.rerender(React.createElement(Guard));
    await advance(5 * MINUTE_MS);
    expect(onTimeout).not.toHaveBeenCalled();
    expect(authState.value.logout).not.toHaveBeenCalled();
  });

  it('keeps the stored activity time across unrelated rerenders', async () => {
    const { view, Guard } = mountGuard();
    await advance(1000);
    const startedAt = localStorage.getItem(ACTIVITY_STORAGE_KEY);

    await advance(10 * MINUTE_MS);
    view.rerender(React.createElement(Guard));
    await advance(1000);

    expect(localStorage.getItem(ACTIVITY_STORAGE_KEY)).toBe(startedAt);
  });

  it('renews on real input during the warning and reports the extension', async () => {
    const { onSessionExtended, onTimeout } = mountGuard();
    await advance(13 * MINUTE_MS + 31_000);
    const warnedWith = localStorage.getItem(ACTIVITY_STORAGE_KEY);

    await act(async () => {
      window.dispatchEvent(new Event('keydown'));
    });

    expect(onSessionExtended).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(ACTIVITY_STORAGE_KEY)).not.toBe(warnedWith);

    await advance(5 * MINUTE_MS);
    expect(onTimeout).not.toHaveBeenCalled();
    expect(authState.value.logout).not.toHaveBeenCalled();
  });

  it('still times out when storage cannot be read or written', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });

    const { onTimeout } = mountGuard();
    await advance(16 * MINUTE_MS);

    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(authState.value.logout).toHaveBeenCalledTimes(1);
  });

  it('stays timed out, says that it failed and tries again when the session could not be ended', async () => {
    authState.value.logout.mockRejectedValueOnce(new Error('unreachable'));
    const { onTimeout, latest } = mountGuard();
    await advance(15 * MINUTE_MS + 1000);

    expect(latest()).toMatchObject({ isTimedOut: true, logOutFailed: true });
    expect(notice.error).not.toHaveBeenCalled();
    expect(onTimeout).not.toHaveBeenCalled();

    await advance(31_000);
    expect(authState.value.logout).toHaveBeenCalledTimes(2);
    expect(onTimeout).toHaveBeenCalledOnce();
  });

  it('counts no input after the limit, whoever it comes from', async () => {
    authState.value.logout.mockRejectedValue(new Error('unreachable'));
    const { onSessionExtended, latest } = mountGuard();
    await advance(15 * MINUTE_MS + 1000);
    const lastActivity = localStorage.getItem(ACTIVITY_STORAGE_KEY);

    window.dispatchEvent(new Event('mousemove'));
    window.dispatchEvent(
      new StorageEvent('storage', { key: ACTIVITY_STORAGE_KEY, newValue: String(Date.now()) }),
    );
    await advance(5 * MINUTE_MS);

    expect(latest()?.isTimedOut).toBe(true);
    expect(authState.value.logout.mock.calls.length).toBeGreaterThan(5);
    expect(localStorage.getItem(ACTIVITY_STORAGE_KEY)).toBe(lastActivity);
    expect(onSessionExtended).not.toHaveBeenCalled();
  });

  it('logs out on the first input after a sleep that outlasted the limit', async () => {
    const { onTimeout } = mountGuard();
    await advance(1000);
    vi.setSystemTime(Date.now() + 2 * 60 * MINUTE_MS);
    await act(async () => {
      window.dispatchEvent(new Event('mousemove'));
    });
    expect(onTimeout).toHaveBeenCalledOnce();
  });

  it('opens again for another session that took over', async () => {
    authState.value.logout.mockResolvedValue(undefined);
    const { onTimeout, latest } = mountGuard();
    await advance(15 * MINUTE_MS + 1000);
    expect(latest()?.isTimedOut).toBe(false);
    expect(onTimeout).not.toHaveBeenCalled();
    await advance(5 * MINUTE_MS);
    expect(authState.value.logout).toHaveBeenCalledOnce();
  });

  describe('on a page that is loaded again', () => {
    const token = (sid: string) => `h.${btoa(JSON.stringify({ sub: 'u1', sid }))}.s`;
    const noteSession = (sid: string) => {
      document.cookie = `__session=${token(sid)}; path=/`;
      noteSignedInAccount('u1');
      noteSessionLifetime('u1', { id: sid, endsAt: Date.now() + 30 * 24 * 60 * MINUTE_MS });
    };
    afterEach(() => {
      document.cookie = '__session=; path=/; max-age=0';
    });

    it('stays timed out for the same session, before the limit is read', async () => {
      noteSession('session-1');
      authState.value.logout.mockRejectedValue(new Error('unreachable'));
      const first = mountGuard();
      await advance(15 * MINUTE_MS + 1000);
      first.view.unmount();
      noteSessionLifetime('u1', { id: 'session-1', endsAt: Date.now() + 60 * MINUTE_MS });

      settingsState.value = { data: undefined };
      const second = mountGuard();
      await advance(100);
      expect(second.latest()?.isTimedOut).toBe(true);
    });

    it('is open for a session that was signed in since', async () => {
      noteSession('session-1');
      authState.value.logout.mockRejectedValue(new Error('unreachable'));
      const first = mountGuard();
      await advance(15 * MINUTE_MS + 1000);
      first.view.unmount();

      noteSession('session-2');
      const second = mountGuard();
      await advance(MINUTE_MS);
      expect(second.latest()?.isTimedOut).toBe(false);
    });
  });

  it('does not let a future stored timestamp keep an idle session alive', async () => {
    const { onTimeout } = mountGuard();
    await advance(1000);
    localStorage.setItem(ACTIVITY_STORAGE_KEY, String(Date.now() + 24 * 60 * MINUTE_MS));

    await advance(16 * MINUTE_MS);

    expect(onTimeout).toHaveBeenCalledTimes(1);
  });
});

type ImportedModule1 = typeof import('@shared/stores/authentication-store');
type ImportedModule0 = typeof import('@features/settings/hooks/use-settings-queries');
