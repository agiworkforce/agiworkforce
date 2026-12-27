import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResponse, AuthUser } from '@shared/services/authentication-manager';
import { sessionStanding } from '../session-standing';

type LoggerModule = typeof import('@shared/lib/logger');

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn<() => Promise<AuthResponse>>(),
  refreshBilling: vi.fn(async () => undefined),
  billing: { subscription: null as object | null, error: null as string | null },
}));

vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: mocks.getCurrentUser,
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));

vi.mock('@shared/lib/logger', async (importOriginal) => {
  const actual = await importOriginal<LoggerModule>();
  return { ...actual, logger: { ...actual.logger, auth: vi.fn(), debug: vi.fn(), error: vi.fn() } };
});

vi.mock('../web-auth-store', () => ({
  useBillingStore: {
    getState: () => ({ ...mocks.billing, refreshUser: mocks.refreshBilling }),
  },
}));

const ADA: AuthUser = { id: 'user-ada', email: 'ada@example.test', role: 'user', plan: 'premium' };
const SERVER_ERROR: AuthResponse = { user: null, error: 'HTTP 503', transient: true };

let answers: Array<(answer: AuthResponse) => void>;

async function openPage() {
  vi.resetModules();
  const { useAuthStore } = await import('../authentication-store');
  const standing = () => sessionStanding(useAuthStore.getState());
  return { useAuthStore, standing };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'Date'] });
  vi.clearAllMocks();
  localStorage.clear();
  mocks.billing = { subscription: null, error: null };
  answers = [];
  mocks.getCurrentUser.mockReset();
  mocks.getCurrentUser.mockImplementation(
    () => new Promise((resolve) => void answers.push(resolve)),
  );
  document.cookie = '__client_uat=100; path=/';
});

afterEach(async () => {
  document.cookie = '__client_uat=0; path=/';
  vi.useRealTimers();
});

describe('a signed-in browser whose account check is slow or fails', () => {
  it('is never taken for a visitor while the answer is late, and the late answer is used', async () => {
    const { useAuthStore, standing } = await openPage();
    expect(standing()).toBe('checking');

    await vi.advanceTimersByTimeAsync(6_000);
    expect(standing()).toBe('checking');

    answers[0]?.({ user: ADA, error: null });
    await vi.waitFor(() => expect(standing()).toBe('signed-in'));
    expect(useAuthStore.getState().user).toEqual(ADA);
    expect(mocks.getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('says the check failed on a server error, then recovers by itself', async () => {
    mocks.getCurrentUser.mockResolvedValue(SERVER_ERROR);
    const { standing } = await openPage();
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => expect(standing()).toBe('unavailable'));

    mocks.billing = { subscription: null, error: '/api/me returned 503' };
    mocks.getCurrentUser.mockResolvedValue({ user: ADA, error: null });
    await vi.advanceTimersByTimeAsync(10_000);

    await vi.waitFor(() => expect(standing()).toBe('signed-in'));
    await vi.waitFor(() => expect(mocks.refreshBilling).toHaveBeenCalledTimes(1));
  });

  it('waits longer between attempts while the server keeps failing', async () => {
    mocks.getCurrentUser.mockResolvedValue(SERVER_ERROR);
    const { standing } = await openPage();
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(5 * 60_000);

    expect(standing()).toBe('unavailable');
    expect(mocks.getCurrentUser.mock.calls.length).toBeLessThanOrEqual(8);
    expect(mocks.getCurrentUser.mock.calls.length).toBeGreaterThanOrEqual(6);
  });

  it('stops saying it is checking once a request hangs, and asks with a new one', async () => {
    const { standing } = await openPage();

    await vi.advanceTimersByTimeAsync(16_000);
    expect(standing()).toBe('unavailable');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(answers).toHaveLength(2);
    answers[1]?.({ user: ADA, error: null });
    await vi.waitFor(() => expect(standing()).toBe('signed-in'));
  });

  it('asks again at once when the person asks, however recent the last attempt', async () => {
    mocks.getCurrentUser.mockResolvedValue(SERVER_ERROR);
    const { useAuthStore, standing } = await openPage();
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => expect(standing()).toBe('unavailable'));
    mocks.getCurrentUser.mockResolvedValue({ user: ADA, error: null });

    const retry = useAuthStore.getState().retrySession();
    expect(standing()).toBe('checking');
    await retry;

    expect(standing()).toBe('signed-in');
  });

  it('ignores a late failure once a newer lookup has found the account', async () => {
    const { useAuthStore, standing } = await openPage();
    await vi.advanceTimersByTimeAsync(6_000);
    const retry = useAuthStore.getState().retrySession();
    answers[1]?.({ user: ADA, error: null });
    await retry;

    answers[0]?.(SERVER_ERROR);
    await vi.advanceTimersByTimeAsync(0);

    expect(standing()).toBe('signed-in');
  });

  it('is a visitor once the server says the session is over', async () => {
    mocks.getCurrentUser.mockResolvedValue({ user: null, error: 'Not authenticated' });
    const { standing } = await openPage();
    await vi.advanceTimersByTimeAsync(0);

    await vi.waitFor(() => expect(standing()).toBe('signed-out'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('keeps the account it already shows when a later read fails', async () => {
    mocks.getCurrentUser.mockResolvedValue({ user: ADA, error: null });
    const { useAuthStore, standing } = await openPage();
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => expect(standing()).toBe('signed-in'));

    mocks.getCurrentUser.mockResolvedValue(SERVER_ERROR);
    await useAuthStore.getState().fetchUser();

    expect(standing()).toBe('signed-in');
  });
});
