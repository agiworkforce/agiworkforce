import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ signOut: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));

vi.mock('@/lib/identity/client', () => ({ useSignOut: () => mocks.signOut }));
vi.mock('sonner', () => ({ toast: { error: mocks.error, dismiss: mocks.dismiss } }));

import { logOutFailedMessage, useLogOut } from './useLogOut';

const logout = vi.fn(async () => undefined);

beforeEach(() => vi.resetAllMocks());

it('logs out and says nothing when the session ended', async () => {
  const { result } = renderHook(() => useLogOut(logout));
  await result.current();

  expect(mocks.signOut).toHaveBeenCalledExactlyOnceWith({ redirectUrl: '/login' });
  expect(mocks.error).not.toHaveBeenCalled();
});

it('says the log out failed, keeps saying so, and tries again when asked', async () => {
  mocks.signOut.mockRejectedValueOnce(new Error('still active'));
  const { result } = renderHook(() => useLogOut(logout));
  await result.current();

  expect(mocks.error).toHaveBeenCalledExactlyOnceWith(
    logOutFailedMessage(),
    expect.objectContaining({ duration: Infinity }),
  );
  mocks.error.mock.calls[0]![1].action.onClick();
  await vi.waitFor(() => expect(mocks.signOut).toHaveBeenCalledTimes(2));
  expect(mocks.error).toHaveBeenCalledOnce();
  expect(mocks.dismiss).toHaveBeenLastCalledWith(mocks.error.mock.calls[0]![1].id);
});
