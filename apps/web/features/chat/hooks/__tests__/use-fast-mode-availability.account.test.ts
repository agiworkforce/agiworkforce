import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';

const billing = vi.hoisted(() => ({
  store: null as null | {
    setState: (state: { user: { id: string } | null }) => void;
  },
}));

vi.mock('@shared/stores/web-auth-store', () => {
  const useBillingStore = create<{ user: { id: string } | null }>()(() => ({
    user: { id: 'user_a' },
  }));
  billing.store = useBillingStore;
  return { useBillingStore };
});

import { useFastModeAvailability } from '../use-fast-mode-availability';

const answers: Array<(enabled: boolean) => void> = [];
const fetchMock = vi.fn(
  () =>
    new Promise<Response>((resolve) => {
      answers.push((enabled) =>
        resolve(new Response(JSON.stringify({ enabled }), { status: 200 })),
      );
    }),
);

beforeEach(() => {
  answers.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  billing.store?.setState({ user: { id: 'user_a' } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fast mode usage credits across an account switch', () => {
  it('asks again for the next account instead of keeping the previous answer', async () => {
    const { result } = renderHook(() => useFastModeAvailability(true, true, false));
    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => answers[0]?.(false));
    await waitFor(() => expect(result.current.reason).not.toBeNull());
    expect(result.current.allowed).toBe(false);

    act(() => billing.store?.setState({ user: { id: 'user_b' } }));

    // Account A's "usage credits off" no longer decides for B.
    expect(result.current.reason).toBeNull();
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]?.(true));
    expect(result.current.allowed).toBe(true);
  });

  it('ignores a late answer that was asked for the previous account', async () => {
    const { result } = renderHook(() => useFastModeAvailability(true, true, false));
    await waitFor(() => expect(answers).toHaveLength(1));

    act(() => billing.store?.setState({ user: { id: 'user_b' } }));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[0]?.(false));

    expect(result.current.allowed).toBe(true);
    expect(result.current.reason).toBeNull();
  });
});
