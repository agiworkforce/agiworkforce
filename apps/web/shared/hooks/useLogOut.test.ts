import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }));

vi.mock('sonner', () => ({ toast: mocks }));

import { SessionNotEndedError, type LateAnswer } from '@/lib/identity/end-session';
import { notePageLoggedOut } from '@shared/stores/page-account';
import { logOutFailedMessage, useLogOut } from './useLogOut';

const logout = vi.fn(async (): Promise<void> => undefined);
const logOut = () => renderHook(() => useLogOut(logout)).result.current();

function signIn(sid: string) {
  document.cookie = '__client_uat=1787000000; path=/';
  document.cookie = `__session=h.${btoa(JSON.stringify({ sub: 'u1', sid }))}.s; path=/`;
}

function signOutCookies() {
  for (const name of ['__client_uat', '__session']) document.cookie = `${name}=; Max-Age=0; path=/`;
}

afterEach(() => {
  vi.useRealTimers();
  signOutCookies();
  window.history.replaceState({}, '', '/');
});

beforeEach(async () => {
  vi.resetAllMocks();
  let id = 0;
  mocks.error.mockImplementation(() => `notice-${++id}`);
  await logOut();
  logout.mockClear();
  mocks.dismiss.mockClear();
});

it('says nothing when the session ended', async () => {
  await logOut();
  expect(logout).toHaveBeenCalledOnce();
  expect(mocks.error).not.toHaveBeenCalled();
});

it('says the log out failed, keeps saying so, and tries again when asked', async () => {
  logout.mockRejectedValueOnce(new Error('still active'));
  await logOut();

  expect(mocks.error).toHaveBeenCalledExactlyOnceWith(
    logOutFailedMessage(),
    expect.objectContaining({ duration: Infinity }),
  );
  mocks.error.mock.calls[0]![1].action.onClick();
  await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(2));
  expect(mocks.error).toHaveBeenCalledOnce();
  expect(mocks.dismiss).toHaveBeenLastCalledWith('notice-1');
});

it('gives a second failure its own notice, so the one that closes does not take it along', async () => {
  logout.mockRejectedValue(new Error('still active'));
  await logOut();
  mocks.error.mock.calls[0]![1].action.onClick();
  await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(2));

  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('notice-1');
  expect(mocks.error.mock.calls[1]![1]).not.toHaveProperty('id');
});

it('takes the notice away when the session turns out to have ended', async () => {
  let answer: (late: LateAnswer) => void = () => undefined;
  logout.mockRejectedValueOnce(
    new SessionNotEndedError(new Promise((resolve) => (answer = resolve))),
  );
  await logOut();
  expect(mocks.dismiss).not.toHaveBeenCalled();
  answer('ended');
  await vi.waitFor(() => expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('notice-1'));
});

it('keeps the notice when the session turns out to be alive', async () => {
  logout.mockRejectedValueOnce(new SessionNotEndedError(Promise.resolve('alive')));
  await logOut();
  await Promise.resolve();
  expect(mocks.dismiss).not.toHaveBeenCalled();
});

it('takes a failure off the page when another press ends the session', async () => {
  let end: () => void = () => undefined;
  logout.mockReturnValueOnce(new Promise((resolve) => (end = resolve)));
  logout.mockRejectedValueOnce(new Error('refused'));
  const slow = logOut();
  await logOut();
  expect(mocks.error).toHaveBeenCalledOnce();
  end();
  await slow;
  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('notice-1');
});

it('says once that two joined presses failed', async () => {
  logout.mockRejectedValue(new Error('refused'));
  await Promise.all([logOut(), logOut()]);
  expect(mocks.error).toHaveBeenCalledOnce();
  expect(mocks.dismiss).not.toHaveBeenCalled();
});

it('says that a slow log out is under way, and nothing of a quick one', async () => {
  vi.useFakeTimers();
  mocks.loading.mockReturnValue('progress');
  let end: () => void = () => undefined;
  logout.mockReturnValue(new Promise((resolve) => (end = resolve)));
  const presses = [logOut(), logOut()];
  await vi.advanceTimersByTimeAsync(900);
  expect(mocks.loading).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(mocks.loading).toHaveBeenCalledExactlyOnceWith('Logging you out…');
  end();
  await Promise.all(presses);
  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('progress');
});

it('stops saying so once the page says it itself, though the next one has the same address', async () => {
  vi.useFakeTimers();
  mocks.loading.mockReturnValue('progress');
  let cleared: () => void = () => undefined;
  logout.mockImplementationOnce(async () => {
    notePageLoggedOut();
    await new Promise<void>((resolve) => (cleared = resolve));
  });
  const press = logOut();
  await vi.advanceTimersByTimeAsync(5_000);
  cleared();
  await press;
  await vi.advanceTimersByTimeAsync(5_000);
  expect(mocks.loading).not.toHaveBeenCalled();
});

it('says nothing on the page after a quick log out from the home page', async () => {
  vi.useFakeTimers();
  await logOut();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(mocks.loading).not.toHaveBeenCalled();
});

it('stops saying so when the log out failed, or somebody else is signed in by then', async () => {
  vi.useFakeTimers();
  mocks.loading.mockReturnValue('progress');
  const slow = (end: () => void) =>
    new Promise<void>((resolve) => setTimeout(resolve, 2_000)).then(end);
  logout.mockImplementationOnce(() =>
    slow(() => {
      throw new Error('refused');
    }),
  );
  let pressed = logOut();
  await vi.advanceTimersByTimeAsync(2_100);
  await pressed;
  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('progress');

  mocks.dismiss.mockClear();
  logout.mockImplementationOnce(() => slow(() => signIn('session-b')));
  pressed = logOut();
  await vi.advanceTimersByTimeAsync(2_100);
  await pressed;
  expect(mocks.dismiss).toHaveBeenCalledWith('progress');
});

it.each([
  ['another tab ended the session', signOutCookies],
  ['somebody else has signed in', () => signIn('session-b')],
])('takes the failure off the page once %s', async (_, happens) => {
  signIn('session-a');
  logout.mockRejectedValueOnce(new Error('unreachable'));
  await logOut();
  window.dispatchEvent(new Event('focus'));
  expect(mocks.dismiss).not.toHaveBeenCalled();

  happens();
  window.dispatchEvent(new Event('focus'));
  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('notice-1');
});
