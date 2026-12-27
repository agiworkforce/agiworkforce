import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSupportSignedIn } from '../hooks/useSupportSignedIn';

const answers = vi.fn<() => Promise<Response>>();
const status = (code: number) => () => Promise.resolve(new Response('{}', { status: code }));

beforeEach(() => {
  vi.useFakeTimers();
  answers.mockReset();
  vi.stubGlobal('fetch', answers);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

describe('useSupportSignedIn', () => {
  it('takes only a 401 for signed out', async () => {
    answers.mockImplementation(status(401));
    const { result } = renderHook(() => useSupportSignedIn(true));
    await settle();
    expect(result.current.signedIn).toBe(false);
  });

  it.each([
    ['a refusal for too many requests', status(429)],
    ['a server failure', status(503)],
    ['a lost connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('asks again after %s', async (_what, failure) => {
    answers.mockImplementationOnce(failure).mockImplementation(status(200));
    const { result } = renderHook(() => useSupportSignedIn(true));
    await settle();
    expect(result.current.signedIn).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(result.current.signedIn).toBe(true);
    expect(answers).toHaveBeenCalledTimes(2);
  });

  it('gives up after a few failures, and stops when the messenger closes', async () => {
    answers.mockImplementation(status(503));
    const { rerender, result } = renderHook(({ open }) => useSupportSignedIn(open), {
      initialProps: { open: true },
    });
    await act(() => vi.advanceTimersByTimeAsync(60 * 60_000));
    const asked = answers.mock.calls.length;
    expect(asked).toBeGreaterThan(2);
    expect(asked).toBeLessThan(10);
    expect(result.current.signedIn).toBeNull();

    act(() => {
      result.current.recheck();
    });
    await settle();
    expect(answers).toHaveBeenCalledTimes(asked + 1);
    rerender({ open: false });
    await act(() => vi.advanceTimersByTimeAsync(60 * 60_000));
    expect(answers).toHaveBeenCalledTimes(asked + 1);
  });

  it('forgets that a visitor was signed out when asked to look again, and keeps a signed-in one', async () => {
    answers.mockImplementation(status(401));
    const { result } = renderHook(() => useSupportSignedIn(true));
    await settle();
    answers.mockImplementation(status(200));
    act(() => {
      result.current.recheck();
    });
    expect(result.current.signedIn).toBeNull();
    await settle();
    expect(result.current.signedIn).toBe(true);
    answers.mockImplementation(status(503));
    act(() => {
      result.current.recheck();
    });
    await settle();
    expect(result.current.signedIn).toBe(true);
    answers.mockImplementation(status(401));
    act(() => {
      result.current.recheck();
    });
    await settle();
    expect(result.current.signedIn).toBe(false);
  });
});
