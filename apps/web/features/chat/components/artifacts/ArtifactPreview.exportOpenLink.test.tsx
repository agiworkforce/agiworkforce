import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  message: vi.fn(),
  loading: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));
type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  addCsrfHeaders: vi.fn(async (headers: HeadersInit = {}) => headers),
  getCsrfToken: vi.fn(async () => 't'),
}));

type TypesModule = typeof import('@agiworkforce/types');
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => true,
}));

const { ArtifactPreview } = await import('./ArtifactPreview');
const { useArtifactsStore } = await import('../../stores/artifacts-store');

const ID = 'qa-wave3-export-open-link';

const UNSAFE_URLS: ReadonlyArray<readonly [string, string]> = [
  ['javascript:', 'javascript:alert(document.cookie)'],
  ['data:', 'data:text/html,<script>alert(1)</script>'],
  ['protocol-relative', '//evil.example/doc'],
  ['backslash', '/\\evil.example/doc'],
  ['tab after the slash', '/\t/evil.example/doc'],
];

/** A saved file whose answer is malformed: the save happened, only the link is unusable. */
const NOT_AN_ADDRESS: ReadonlyArray<readonly [string, unknown]> = [
  ['a number', 123],
  ['an object', { href: 'https://docs.google.com/document/d/1' }],
  ['a list', ['https://docs.google.com/document/d/1']],
];

/** The shapes the Google Drive and Microsoft Graph APIs return, as the routes pass them on. */
const REAL_URLS: ReadonlyArray<readonly [string, string]> = [
  ['google-docs', 'https://docs.google.com/document/d/1AbC_dEf-123/edit?usp=drivesdk'],
  ['drive', 'https://drive.google.com/file/d/1AbC_dEf-123/view?usp=drivesdk'],
  ['onedrive', 'https://contoso-my.sharepoint.com/personal/ada_contoso_com/Documents/Apps/Plan.md'],
];

const DESTINATIONS = {
  'google-docs': {
    path: '/api/artifacts/export/google-docs',
    testId: 'artifact-save-google-docs',
    success: 'Saved to Google Docs',
  },
  drive: {
    path: '/api/artifacts/save-to-drive',
    testId: 'artifact-save-drive',
    success: 'Saved to Google Drive',
  },
  onedrive: {
    path: '/api/artifacts/save-to-onedrive',
    testId: 'artifact-save-onedrive',
    success: 'Saved to the app folder in OneDrive',
  },
} as const;

type Destination = keyof typeof DESTINATIONS;

beforeEach(() => {
  useArtifactsStore.getState().reset();
  useArtifactsStore.getState().addArtifact({
    id: ID,
    type: 'document',
    title: 'Plan',
    language: 'markdown',
    content: '# Plan\n\nShip.',
    messageId: 'm',
    conversationId: 'c',
  });
  toast.success.mockClear();
  toast.error.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function saveAndReadToast(destination: Destination, url: unknown) {
  const { path, testId, success } = DESTINATIONS[destination];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input) === path
        ? new Response(JSON.stringify({ fileName: 'Plan.md', url }), { status: 201 })
        : new Response(JSON.stringify({ items: [] })),
    ),
  );
  const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
  const artifact = useArtifactsStore.getState().artifacts[0]!;
  render(<ArtifactPreview artifact={artifact} variant="panel" versionHistory={[]} />);
  fireEvent.click(screen.getByRole('button', { name: 'More artifact actions' }));
  fireEvent.click(screen.getByTestId(testId));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith(success, expect.anything()));
  const options = toast.success.mock.calls.at(-1)![1] as {
    action?: { label: string; onClick: () => void };
  };
  return { options, openSpy };
}

describe('the Open action after saving to Google Docs, Drive or OneDrive', () => {
  for (const destination of Object.keys(DESTINATIONS) as Destination[]) {
    it.each(UNSAFE_URLS)(
      `${destination}: offers no Open action for a %s address`,
      async (_, url) => {
        const { options, openSpy } = await saveAndReadToast(destination, url);
        expect(options.action).toBeUndefined();
        expect(openSpy).not.toHaveBeenCalled();
      },
    );
  }

  for (const destination of Object.keys(DESTINATIONS) as Destination[]) {
    it.each(NOT_AN_ADDRESS)(
      `${destination}: still reports the save when the answer carries %s for an address`,
      async (_, url) => {
        const { options, openSpy } = await saveAndReadToast(destination, url);
        expect(toast.error).not.toHaveBeenCalled();
        expect(options.action).toBeUndefined();
        expect(openSpy).not.toHaveBeenCalled();
      },
    );
  }

  it.each(REAL_URLS)('%s: opens the address the route returned', async (destination, url) => {
    const { options, openSpy } = await saveAndReadToast(destination as Destination, url);
    expect(options.action?.label).toBe('Open');
    options.action!.onClick();
    expect(openSpy).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
  });
});
