import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ error: vi.fn(), dismiss: vi.fn() }));

vi.mock('sonner', () => ({ toast: { error: mocks.error, dismiss: mocks.dismiss } }));

import { SessionNotEndedError } from '@/lib/identity/end-session';
import { logOutFailedMessage, useLogOut } from './useLogOut';

const logout = vi.fn(async (): Promise<void> => undefined);
const logOut = () => renderHook(() => useLogOut(logout)).result.current();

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
  let answer: () => void = () => undefined;
  logout.mockRejectedValueOnce(
    new SessionNotEndedError(new Promise((resolve) => (answer = resolve))),
  );
  await logOut();
  expect(mocks.dismiss).not.toHaveBeenCalled();
  answer();
  await vi.waitFor(() => expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('notice-1'));
});
