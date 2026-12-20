import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchStoredPreferenceNamespace,
  forgetPreferencesAccount,
  invalidatePreferencesSnapshot,
  readAutonomousToolApprovalsAllowed,
  readOrganizationMemoryAllowed,
  readPreferencesVersion,
  savePreferenceNamespace,
} from './preferences-client';

type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: vi.fn(),
  addCsrfHeaders: vi.fn(async (headers: HeadersInit) => headers),
  clearCsrfToken: vi.fn(),
}));

const pending: Array<(response: Response) => void> = [];
const fetchMock = vi.fn<typeof fetch>();

function snapshot(account: string, allowsAutonomy: boolean) {
  return new Response(
    JSON.stringify({
      settings: { general: { aboutYou: `about ${account}` } },
      version: `version-${account}`,
      organizationMemoryAllowed: !allowsAutonomy,
      autonomousToolApprovalsAllowed: allowsAutonomy,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function answer(index: number, response: Response): void {
  const resolve = pending[index];
  if (!resolve) throw new Error(`no preferences request #${index}`);
  resolve(response);
}

beforeEach(() => {
  forgetPreferencesAccount();
  invalidatePreferencesSnapshot();
  pending.length = 0;
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    () =>
      new Promise<Response>((resolve) => {
        pending.push(resolve);
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
});

describe('cookie-authenticated preference reads across an account change', () => {
  it('never lets the previous account answer for the next one', async () => {
    const previousRead = readAutonomousToolApprovalsAllowed();
    const previousVersion = readPreferencesVersion();
    const previousRejected = expect(previousRead).rejects.toMatchObject({ name: 'AbortError' });
    const previousVersionRejected = expect(previousVersion).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    forgetPreferencesAccount();

    const nextRead = readAutonomousToolApprovalsAllowed();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    answer(1, snapshot('b', false));
    await expect(nextRead).resolves.toBe(false);

    // Account A's answer arrives after B's has been read.
    answer(0, snapshot('a', true));
    await previousRejected;
    await previousVersionRejected;

    await expect(readAutonomousToolApprovalsAllowed()).resolves.toBe(false);
    await expect(readOrganizationMemoryAllowed()).resolves.toBe(true);
    await expect(readPreferencesVersion()).resolves.toBe('version-b');
    await expect(fetchStoredPreferenceNamespace('general')).resolves.toEqual({
      aboutYou: 'about b',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('starts a fresh read for the next account instead of joining the previous one', async () => {
    const previousRead = fetchStoredPreferenceNamespace('general');
    const previousRejected = expect(previousRead).rejects.toMatchObject({ name: 'AbortError' });

    forgetPreferencesAccount();
    const nextRead = fetchStoredPreferenceNamespace('general');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    answer(0, snapshot('a', true));
    answer(1, snapshot('b', false));
    await previousRejected;
    await expect(nextRead).resolves.toEqual({ aboutYou: 'about b' });
  });

  it('lets a read in flight across a save of the same account still answer', async () => {
    const read = readPreferencesVersion();
    const save = savePreferenceNamespace('general', { aboutYou: 'saved' });
    await vi.waitFor(() => expect(pending).toHaveLength(2));

    answer(1, new Response(JSON.stringify({ version: 'version-saved' }), { status: 200 }));
    await expect(save).resolves.toEqual({ version: 'version-saved' });
    answer(0, snapshot('a', false));
    await expect(read).resolves.toBe('version-a');
  });
});
