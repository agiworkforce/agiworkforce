import { createRequestAuthority } from '@/lib/identity/request-authority';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/cloud-contracts');

const RELOCATED = '/api/relocated-preferences';

vi.mock('@agiworkforce/cloud-contracts', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MANAGED_CLOUD_SETTINGS_PREFERENCES_PATH: RELOCATED,
    managedCloudPreferencesNamespacePath: (namespace: string) =>
      `${RELOCATED}?namespace=${encodeURIComponent(namespace)}`,
  };
});

vi.mock('@shared/lib/get-auth-token', () => ({
  getAuthToken: vi.fn(),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCsrfToken: vi.fn(),
  addCsrfHeaders: vi.fn(),
  clearCsrfToken: vi.fn(),
}));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

function ok(body: unknown) {
  return { ok: true, status: 200, json: async () => body };
}

beforeEach(async () => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(ok({ settings: {} }));
  const { getAuthToken } = await import('@shared/lib/get-auth-token');
  const { getCsrfToken, addCsrfHeaders } = await import('@/lib/client/csrf');
  vi.mocked(getAuthToken).mockResolvedValue('test-auth-token');
  vi.mocked(getCsrfToken).mockResolvedValue('test-csrf-token');
  vi.mocked(addCsrfHeaders).mockImplementation(async (headers) => headers as HeadersInit);
  const { invalidatePreferencesSnapshot, observePreferenceOwner } =
    await import('./preferences-client');
  observePreferenceOwner(null);
  invalidatePreferencesSnapshot();
});

function requestedUrls(): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0]));
}

describe('settings preference paths come from the cloud contract', () => {
  it('routes mandatory-owner reads and writes through the same relocated contract', async () => {
    const { observePreferenceOwner, readOwnedPreferences, saveOwnedPreferenceNamespace } =
      await import('./preferences-client');
    const owner = observePreferenceOwner({
      userId: 'fixture-owner',
      sessionId: 'fixture-session',
      isCurrent: () => true,
      getToken: async () => 'fixture-token',
    })!;
    await readOwnedPreferences(owner);
    await saveOwnedPreferenceNamespace(owner, 'capabilities', { memory: true }, { merge: true });
    expect(requestedUrls()).toEqual([RELOCATED, RELOCATED]);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ credentials: 'omit', method: 'PUT' });
  });

  it('does not dispatch an owned preference write after session retirement during CSRF', async () => {
    const { savePreferenceNamespace } = await import('./preferences-client');
    const { addCsrfHeaders } = await import('@/lib/client/csrf');
    let finish!: (headers: HeadersInit) => void;
    vi.mocked(addCsrfHeaders).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const authority = createRequestAuthority({
      userId: 'owner-a',
      sessionId: 'session-a',
      isCurrent: () => true,
      getToken: async () => 'owner-a-token',
    });
    const saving = savePreferenceNamespace('provider-consent', { accepted: true }, { authority });
    const rejected = expect(saving).rejects.toMatchObject({ name: 'AbortError' });
    authority.retire();
    finish({});
    await rejected;
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads and writes namespaces through the relocated contract path', async () => {
    const {
      fetchStoredPreferenceNamespace,
      savePreferenceNamespace,
      PREFERENCE_NAMESPACE_SAVED_EVENT,
    } = await import('./preferences-client');

    const saved = vi.fn();
    window.addEventListener(PREFERENCE_NAMESPACE_SAVED_EVENT, saved);

    await fetchStoredPreferenceNamespace('time focus');
    await savePreferenceNamespace('general', { chatFont: 'system' });

    expect(requestedUrls()).toEqual([RELOCATED, RELOCATED]);
    expect(saved).toHaveBeenCalledOnce();
    expect(saved.mock.calls[0]?.[0]).toMatchObject({
      detail: { namespace: 'general', value: { chatFont: 'system' } },
    });
    window.removeEventListener(PREFERENCE_NAMESPACE_SAVED_EVENT, saved);
  });

  it('shares one snapshot fetch across namespaces until a write invalidates it', async () => {
    const { fetchStoredPreferenceNamespace, savePreferenceNamespace } =
      await import('./preferences-client');

    await fetchStoredPreferenceNamespace('general');
    await fetchStoredPreferenceNamespace('notifications');
    await fetchStoredPreferenceNamespace('privacy');

    expect(requestedUrls()).toEqual([RELOCATED]);

    await savePreferenceNamespace('general', { chatFont: 'system' });
    await fetchStoredPreferenceNamespace('general');

    expect(requestedUrls()).toEqual([RELOCATED, RELOCATED, RELOCATED]);
  });

  it('routes settingsService reads and writes through the relocated contract path', async () => {
    const { settingsService } = await import('@/features/settings/services/user-preferences');

    await settingsService.getSettings();
    await settingsService.updateSettings({ session_timeout: 30 });

    const preferenceUrls = requestedUrls().filter((url) => url.startsWith(RELOCATED));
    expect(preferenceUrls).toEqual([RELOCATED, RELOCATED]);
    expect(requestedUrls().some((url) => url.startsWith('/api/settings/preferences'))).toBe(false);
  });
});

describe('a refused preference request', () => {
  it('keeps its status, so an ended session reads as one and not as a failed save', async () => {
    const { savePreferenceNamespace, saveDisplayName } = await import('./preferences-client');
    const { toUserMessage } = await import('@/lib/user-error-message');
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Unauthorized' } }),
    });

    for (const attempt of [
      () => savePreferenceNamespace('appearance', { theme: 'dark' }, { merge: true }),
      () => saveDisplayName('QA Name'),
    ]) {
      const error = await attempt().catch((caught: unknown) => caught);
      expect(error).toMatchObject({ status: 401 });
      expect(toUserMessage(error, 'Failed to save.')).toBe(
        'Your session has expired. Sign in again to continue.',
      );
    }
  });
});
