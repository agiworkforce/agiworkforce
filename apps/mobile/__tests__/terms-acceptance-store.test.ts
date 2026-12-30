import {
  isTermsAnswerPending,
  useTermsAcceptanceStore,
} from '../src/features/auth/store/termsAcceptanceStore';
import { ApiHttpError, CloudCredentialUnavailableError } from '../services/apiErrors';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockStorage = new Map<string, string>();

jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));

jest.mock('@/services/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

describe('whether the Terms answer for a signed-in account is still in flight', () => {
  it('is pending before the check starts, for another account, and while it runs', () => {
    expect(isTermsAnswerPending({ userId: null, status: 'idle' }, 'person-a')).toBe(true);
    expect(isTermsAnswerPending({ userId: 'person-b', status: 'accepted' }, 'person-a')).toBe(true);
    expect(isTermsAnswerPending({ userId: 'person-a', status: 'checking' }, 'person-a')).toBe(true);
  });

  it('is settled once the server answered or the check failed', () => {
    for (const status of ['accepted', 'required', 'accepting', 'error'] as const) {
      expect(isTermsAnswerPending({ userId: 'person-a', status }, 'person-a')).toBe(false);
    }
  });

  it('follows the store through a check', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockGet.mockReset();
    mockGet.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    useTermsAcceptanceStore.getState().reset();

    const check = useTermsAcceptanceStore.getState().verify('person-a');
    expect(isTermsAnswerPending(useTermsAcceptanceStore.getState(), 'person-a')).toBe(true);

    answer({ currentVersion: 'current-policy', accepted: true });
    await check;
    expect(isTermsAnswerPending(useTermsAcceptanceStore.getState(), 'person-a')).toBe(false);
  });
});

describe('native Terms acceptance', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    useTermsAcceptanceStore.getState().reset();
  });

  it('keeps Cloud locked until the current server version is recorded for the account', async () => {
    mockGet.mockResolvedValue({ currentVersion: 'current-policy', accepted: false });
    mockPost.mockResolvedValue({ version: 'current-policy', acceptedAt: '2026-09-26T00:00:00Z' });

    await useTermsAcceptanceStore.getState().verify('person-a');
    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      userId: 'person-a',
      status: 'required',
      currentVersion: 'current-policy',
    });
    expect(mockPost).not.toHaveBeenCalled();

    await useTermsAcceptanceStore.getState().accept('person-a');
    expect(mockPost).toHaveBeenCalledWith('/api/terms/accept', {
      surface: 'mobile-auth',
      version: 'current-policy',
    });
    expect(useTermsAcceptanceStore.getState().status).toBe('accepted');
  });

  it('does not apply an earlier account check to the current account', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    mockGet
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ currentVersion: 'current-policy', accepted: false });

    const first = useTermsAcceptanceStore.getState().verify('person-a');
    await useTermsAcceptanceStore.getState().verify('person-b');
    resolveFirst({ currentVersion: 'current-policy', accepted: true });
    await first;

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      userId: 'person-b',
      status: 'required',
    });
  });

  it('requires a fresh policy check when recording acceptance fails', async () => {
    mockGet.mockResolvedValue({ currentVersion: 'current-policy', accepted: false });
    mockPost.mockRejectedValue(new Error('offline'));

    await useTermsAcceptanceStore.getState().verify('person-a');
    await useTermsAcceptanceStore.getState().accept('person-a');

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      status: 'error',
      currentVersion: null,
    });
  });

  it('does not unlock Cloud for a malformed acceptance response', async () => {
    mockGet.mockResolvedValue({ currentVersion: 'current-policy', accepted: 'yes' });

    await useTermsAcceptanceStore.getState().verify('person-a');

    expect(useTermsAcceptanceStore.getState().status).toBe('error');
  });

  it('does not unlock Cloud when the acceptance write lacks a valid recorded time', async () => {
    mockGet.mockResolvedValue({ currentVersion: 'current-policy', accepted: false });
    mockPost.mockResolvedValue({ version: 'current-policy', acceptedAt: 'not-a-date' });

    await useTermsAcceptanceStore.getState().verify('person-a');
    await useTermsAcceptanceStore.getState().accept('person-a');

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      status: 'error',
      currentVersion: null,
    });
  });

  it('explains when the live service has not received the Terms status endpoint', async () => {
    mockGet.mockRejectedValue(new ApiHttpError('Request failed (HTTP 405)', 405));

    await useTermsAcceptanceStore.getState().verify('person-a');

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      status: 'error',
      error: expect.stringContaining('AGI Cloud is being updated. Use Local Mode for now.'),
    });
  });

  it('says a passkey is needed when Advanced Account Security stops the check', async () => {
    mockGet.mockRejectedValue(new ApiHttpError('Verify with a passkey.', 403, 'PASSKEY_REQUIRED'));

    await useTermsAcceptanceStore.getState().verify('person-a');

    expect(useTermsAcceptanceStore.getState()).toMatchObject({ status: 'error' });
    expect(useTermsAcceptanceStore.getState().error).toContain('passkey');
    expect(useTermsAcceptanceStore.getState().error).toContain('Try again');
    expect(useTermsAcceptanceStore.getState().error).toContain('continue in your browser');
  });

  it('names no Settings row for the passkey check, because iOS hides Advanced Account Security', async () => {
    mockGet.mockRejectedValue(new ApiHttpError('Verify with a passkey.', 403, 'PASSKEY_REQUIRED'));

    await useTermsAcceptanceStore.getState().verify('person-a');

    expect(useTermsAcceptanceStore.getState().error).not.toContain('Advanced Account Security');
  });

  it('does not mistake a missing bound mobile credential for a service outage', async () => {
    mockGet.mockRejectedValue(new CloudCredentialUnavailableError());

    await useTermsAcceptanceStore.getState().verify('person-a');

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      status: 'error',
      error: expect.stringContaining("Couldn't verify this session. Try again, or use Local Mode."),
    });
  });

  it('rechecks an accepted account without dropping it while the answer is pending', async () => {
    mockGet.mockResolvedValueOnce({ currentVersion: 'v1', accepted: true });
    await useTermsAcceptanceStore.getState().verify('person-a');

    let resolveCheck: (value: unknown) => void = () => undefined;
    mockGet.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCheck = resolve;
        }),
    );
    const pending = useTermsAcceptanceStore.getState().recheck('person-a');
    expect(useTermsAcceptanceStore.getState().status).toBe('accepted');

    resolveCheck({ currentVersion: 'v2', accepted: false });
    await pending;
    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      status: 'required',
      currentVersion: 'v2',
    });
  });

  it('keeps an accepted account when the recheck cannot reach the server', async () => {
    mockGet.mockResolvedValueOnce({ currentVersion: 'v1', accepted: true });
    await useTermsAcceptanceStore.getState().verify('person-a');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockGet.mockRejectedValueOnce(new Error('offline'));

    await useTermsAcceptanceStore.getState().recheck('person-a');

    expect(useTermsAcceptanceStore.getState().status).toBe('accepted');
    warn.mockRestore();
  });

  it('re-prompts with the newer version when the Terms changed mid-review', async () => {
    mockGet.mockResolvedValueOnce({ currentVersion: 'v1', accepted: false });
    await useTermsAcceptanceStore.getState().verify('person-a');
    mockPost.mockRejectedValueOnce(
      new ApiHttpError(
        'The Terms of Service changed after this page loaded.',
        409,
        'TERMS_VERSION_OUTDATED',
        {
          body: { currentVersion: 'v2' },
        },
      ),
    );

    await useTermsAcceptanceStore.getState().accept('person-a');

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      status: 'required',
      currentVersion: 'v2',
      error: 'The Terms changed. Review the current version before continuing.',
    });
  });
});

describe('a cold start with no network', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockStorage.clear();
    useTermsAcceptanceStore.getState().reset();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the Terms answer the server confirmed earlier for that account', async () => {
    mockGet.mockResolvedValueOnce({ currentVersion: 'current-policy', accepted: true });
    await useTermsAcceptanceStore.getState().verify('person-a');
    expect(mockStorage.get('auth.confirmed-terms:person-a')).toBe('current-policy');

    mockGet.mockRejectedValueOnce(new TypeError('Network request failed'));
    const check = useTermsAcceptanceStore.getState().verify('person-a');
    expect(useTermsAcceptanceStore.getState().status).toBe('accepted');
    await check;

    expect(useTermsAcceptanceStore.getState()).toMatchObject({
      userId: 'person-a',
      status: 'accepted',
      currentVersion: 'current-policy',
    });
  });

  it('asks again when the server says the Terms changed', async () => {
    mockStorage.set('auth.confirmed-terms:person-a', 'old-policy');
    mockGet.mockResolvedValueOnce({ currentVersion: 'new-policy', accepted: false });

    await useTermsAcceptanceStore.getState().verify('person-a');

    expect(useTermsAcceptanceStore.getState().status).toBe('required');
    expect(mockStorage.has('auth.confirmed-terms:person-a')).toBe(false);
  });

  it('remembers nothing for another account, and forgets on sign-out', async () => {
    mockStorage.set('auth.confirmed-terms:person-a', 'current-policy');
    mockGet.mockRejectedValueOnce(new TypeError('Network request failed'));

    await useTermsAcceptanceStore.getState().verify('person-b');
    expect(useTermsAcceptanceStore.getState().status).toBe('error');

    mockGet.mockRejectedValueOnce(new TypeError('Network request failed'));
    await useTermsAcceptanceStore.getState().verify('person-a');
    useTermsAcceptanceStore.getState().reset();
    expect(mockStorage.has('auth.confirmed-terms:person-a')).toBe(false);
  });
});
