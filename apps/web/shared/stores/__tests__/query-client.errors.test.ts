import { afterEach, describe, expect, it, vi } from 'vitest';
import { onlineManager } from '@tanstack/react-query';
import { toast } from 'sonner';
import { queryClient } from '../query-client';
type ScanModule0 = typeof import('sonner');

vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  toast: { error: vi.fn() },
}));

afterEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
});

describe('shared mutation error notifications', () => {
  it.each([
    [
      new Error('HTTP 400: Free plan includes one project folder.'),
      'Free plan includes one project folder.',
    ],
    [new Error('SELECT token FROM private_credentials'), 'Something went wrong. Try again.'],
    [
      new Error('HTTP 503: upstream exploded 0xdeadbeef'),
      'Something went wrong on our side. Try again shortly.',
    ],
    [new Error('Choose a different workspace name.'), 'Choose a different workspace name.'],
  ])('shows a readable message for %s', async (error, expected) => {
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: async () => {
        throw error;
      },
      retry: false,
    });
    await expect(mutation.execute(undefined)).rejects.toBe(error);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it('leaves feedback to a mutation that owns its error handler', async () => {
    const onError = vi.fn();
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: async () => {
        throw new Error('HTTP 400: rejected');
      },
      retry: false,
      onError,
    });
    await expect(mutation.execute(undefined)).rejects.toThrow();
    expect(onError).toHaveBeenCalledOnce();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('a change is sent once', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not send it again when the answer is lost', async () => {
    const mutationFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn });
    await expect(mutation.execute(undefined)).rejects.toThrow();
    expect(mutationFn).toHaveBeenCalledOnce();
  });

  it('says so at once while offline instead of holding it for later', async () => {
    onlineManager.setOnline(false);
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    try {
      const mutationFn = vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      });
      const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn });
      await expect(mutation.execute(undefined)).rejects.toThrow();
      expect(mutation.state.isPaused).toBe(false);
      expect(toast.error).toHaveBeenCalledOnce();
      expect(vi.mocked(toast.error).mock.calls[0]?.[0]).toMatch(/offline/i);
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
