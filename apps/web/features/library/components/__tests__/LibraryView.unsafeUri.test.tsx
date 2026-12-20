import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { LibraryTransport } from '@agiworkforce/unified-chat';
import type { LibraryItem } from '@agiworkforce/cloud-contracts';

const { captured, toastError, downloadInWindow } = vi.hoisted(() => ({
  captured: { transport: null as LibraryTransport | null },
  toastError: vi.fn(),
  downloadInWindow: vi.fn(),
}));

type UnifiedChatModule = typeof import('@agiworkforce/unified-chat');
type IdentityClientModule = typeof import('@/lib/identity/client');

vi.mock('@agiworkforce/unified-chat', async (importOriginal) => ({
  ...(await importOriginal<UnifiedChatModule>()),
  LibraryView: ({ transport }: { transport: LibraryTransport }) => {
    captured.transport = transport;
    return null;
  },
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useCurrentUser: () => ({ isLoaded: true, isSignedIn: false, user: null }),
  useSession: () => ({ isLoaded: true, isSignedIn: true }),
  useSignOut: () => vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: toastError } }));
vi.mock('@features/desktop-host/lib/in-window-download', () => ({ downloadInWindow }));

import { LibraryView } from '../LibraryView';

const UNSAFE_URIS: ReadonlyArray<readonly [string, string]> = [
  ['javascript:', 'javascript:alert(document.cookie)'],
  ['absolute https', 'https://attacker.example/report.html'],
  ['protocol-relative', '//attacker.example/report.html'],
  ['backslash', '/\\attacker.example/report.html'],
  ['tab after the slash', '/\t/attacker.example/report.html'],
  ['newline after the slash', '/\n/attacker.example/report.html'],
  ['sentinel host, protocol-relative', '//in-app.invalid/report.html'],
  ['sentinel host, backslash', '/\\in-app.invalid/report.html'],
  ['sentinel host, tab', '/\t/in-app.invalid/report.html'],
  ['sentinel host with credentials', '//u:p@in-app.invalid/report.html'],
];

const fetchMock = vi.fn(async () => ({ ok: true, text: async () => '<p>hi</p>' }) as Response);

function transport(): LibraryTransport {
  render(<LibraryView />);
  if (!captured.transport) throw new Error('LibraryView did not hand a transport to the view');
  return captured.transport;
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockClear();
  toastError.mockClear();
  downloadInWindow.mockClear();
  captured.transport = null;
});

describe('web LibraryView transport · addresses the library does not serve', () => {
  it.each(UNSAFE_URIS)('fetches nothing for a %s file', async (_, uri) => {
    await expect(transport().fetchAsset(uri)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalledWith(uri, expect.anything());
  });

  it.each(UNSAFE_URIS)('opens no tab for a %s preview', (_, uri) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    transport().openPreview(uri);

    expect(open).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it.each(UNSAFE_URIS)('shares nothing fetched from a %s artifact', async (_, uri) => {
    const share = transport().shareArtifact;
    if (!share) throw new Error('web hands the view a share action');
    await expect(
      share({ id: 'item-1', file_name: 'report.html', uri } as LibraryItem),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalledWith(uri, expect.anything());
  });

  it.each(UNSAFE_URIS)('starts no browser download for a %s file', (_, uri) => {
    const download = transport().downloadInBrowser;
    if (!download) throw new Error('web hands the view a browser download');
    download(uri);

    expect(downloadInWindow).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it('asks the shared view to show, frame and download only paths of this app', () => {
    expect(transport().inAppAssetsOnly).toBe(true);
  });

  it('fetches and opens a file the library serves', async () => {
    const path = '/api/files/22222222-2222-4222-8222-222222222222';
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const library = transport();

    await library.fetchAsset(path);
    library.openPreview(path);

    expect(fetchMock).toHaveBeenCalledWith(path, { credentials: 'same-origin' });
    expect(open).toHaveBeenCalledWith(path, '_blank', 'noopener,noreferrer');
    library.downloadInBrowser?.(path);
    expect(downloadInWindow).toHaveBeenCalledWith(path);
  });
});
