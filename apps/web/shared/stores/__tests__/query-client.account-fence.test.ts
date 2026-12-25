import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationObserver } from '@tanstack/react-query';
import { toast } from 'sonner';
import { queryClient, retireAccountMutations } from '../query-client';
type SonnerModule = typeof import('sonner');

vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<SonnerModule>()),
  toast: { error: vi.fn() },
}));

const PREFERENCES_KEY = ['settings', 'preferences', undefined] as const;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
});

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sessionFor(subject: string): void {
  document.cookie = `__session=${base64Url({ alg: 'none' })}.${base64Url({ sub: subject })}.sig; path=/`;
}

afterEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  vi.useRealTimers();
  document.cookie = '__session=; Max-Age=0; path=/';
});

/** A change that asks to be repeated, which the fence must stop when the account changes. */
const RETRIED = { retry: 1, retryDelay: 1000 };

describe('mutations across an account change', () => {
  it('does not resend the previous account mutation with the next account session', async () => {
    const mutationFn = vi.fn(async () => {
      throw new Error('HTTP 503: try again');
    });
    const onError = vi.fn(() => {
      queryClient.setQueryData(PREFERENCES_KEY, { owner: 'account a' });
    });
    const observer = new MutationObserver<void, Error, { theme: string }>(queryClient, {
      ...RETRIED,
      mutationFn,
      onError,
    });
    const settled = observer.mutate({ theme: 'dark' }).catch(() => undefined);

    await vi.advanceTimersByTimeAsync(0);
    expect(mutationFn).toHaveBeenCalledTimes(1);

    retireAccountMutations();
    await vi.advanceTimersByTimeAsync(2000);
    await settled;

    expect(mutationFn).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(PREFERENCES_KEY)).toBeUndefined();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('skips the option callbacks of a late answer for the previous account', async () => {
    const answer = deferred<{ owner: string }>();
    const onSuccess = vi.fn((data: { owner: string }) => {
      queryClient.setQueryData(PREFERENCES_KEY, data);
    });
    const observer = new MutationObserver<{ owner: string }, Error, { theme: string }>(
      queryClient,
      {
        mutationFn: () => answer.promise,
        onSuccess,
      },
    );
    const settled = observer.mutate({ theme: 'dark' });
    await vi.advanceTimersByTimeAsync(0);

    retireAccountMutations();
    // A re-render hands the pending mutation fresh options, as useMutation does.
    const replacedOnSuccess = vi.fn((data: { owner: string }) => {
      queryClient.setQueryData(PREFERENCES_KEY, data);
    });
    observer.setOptions({ mutationFn: () => answer.promise, onSuccess: replacedOnSuccess });
    answer.resolve({ owner: 'account a' });
    await settled;

    expect(onSuccess).not.toHaveBeenCalled();
    expect(replacedOnSuccess).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(PREFERENCES_KEY)).toBeUndefined();
  });

  it('leaves mutations of the same account alone', async () => {
    let attempts = 0;
    const mutationFn = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('HTTP 503: try again');
      return { owner: 'account a' };
    });
    const onSuccess = vi.fn();
    const observer = new MutationObserver(queryClient, { ...RETRIED, mutationFn, onSuccess });
    const settled = observer.mutate({ theme: 'dark' });

    await vi.advanceTimersByTimeAsync(2000);
    await settled;

    expect(mutationFn).toHaveBeenCalledTimes(2);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('fences a mutation started after the change by the new account only', async () => {
    retireAccountMutations();
    const onSuccess = vi.fn();
    const observer = new MutationObserver(queryClient, {
      mutationFn: async () => ({ owner: 'account b' }),
      onSuccess,
    });
    await observer.mutate(undefined);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('does not resend once the session names another account, before the switch is handled', async () => {
    sessionFor('user_a');
    const mutationFn = vi.fn(async () => {
      throw new Error('HTTP 503: try again');
    });
    const onError = vi.fn();
    const observer = new MutationObserver(queryClient, { ...RETRIED, mutationFn, onError });
    const settled = observer.mutate({ theme: 'dark' }).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(mutationFn).toHaveBeenCalledTimes(1);

    sessionFor('user_b');
    await vi.advanceTimersByTimeAsync(2000);
    await settled;

    expect(mutationFn).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('keeps retrying when the session is renewed for the same account', async () => {
    sessionFor('user_a');
    let attempts = 0;
    const mutationFn = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('HTTP 503: try again');
      return 'saved';
    });
    const observer = new MutationObserver(queryClient, { ...RETRIED, mutationFn });
    const settled = observer.mutate(undefined);
    await vi.advanceTimersByTimeAsync(0);

    sessionFor('user_a');
    await vi.advanceTimersByTimeAsync(2000);

    await expect(settled).resolves.toBe('saved');
    expect(mutationFn).toHaveBeenCalledTimes(2);
  });
});
