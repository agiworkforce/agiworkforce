/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LibraryView, type LibraryTransport } from '../LibraryView';

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    blob: async () => new Blob(['x']),
  } as unknown as Response;
}

function itemWith(uri: string, overrides: Record<string, unknown> = {}) {
  return {
    id: 'asset-1',
    file_name: 'quarterly-report.pdf',
    mime_type: 'application/pdf',
    kind: 'file',
    byte_count: 2048,
    uri,
    surface: 'file',
    previewable: true,
    origin: 'generated',
    source_surface: 'web',
    provider: null,
    model: null,
    prompt: null,
    created_at: '2026-07-01T00:00:00.000Z',
    ...overrides,
  };
}

function transportFor(item: unknown): LibraryTransport {
  return {
    isSignedIn: true,
    listPage: vi.fn(async () =>
      jsonResponse({ items: [item], has_more: false, next_offset: null }),
    ),
    fetchAsset: vi.fn(async () => jsonResponse({})),
    deleteItem: vi.fn(async () => jsonResponse({ success: true })),
    permanentlyDeleteItem: vi.fn(async () => jsonResponse({ success: true })),
    restoreItem: vi.fn(async () => jsonResponse({ success: true })),
    openPreview: vi.fn(),
    inlinePreviewUri: (uri) => uri,
  };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const UNSAFE_URIS: ReadonlyArray<readonly [string, string]> = [
  ['javascript:', 'javascript:alert(document.cookie)//'],
  ['data:', 'data:text/html,<script>alert(1)</script>'],
  ['host-less', 'attacker.example/report.pdf'],
  ['protocol-relative', '//attacker.example/report.pdf'],
  ['backslash', '/\\attacker.example/report.pdf'],
  ['tab after the slash', '/\t/attacker.example/report.pdf'],
  ['newline after the slash', '/\n/attacker.example/report.pdf'],
  ['sentinel host, protocol-relative', '//in-app.invalid/report.pdf'],
  ['sentinel host, backslash', '/\\in-app.invalid/report.pdf'],
  ['sentinel host, tab', '/\t/in-app.invalid/report.pdf'],
  ['sentinel host with credentials', '//u:p@in-app.invalid/report.pdf'],
];

describe('shared LibraryView · file addresses that are not a host path or http(s)', () => {
  it.each(UNSAFE_URIS)('frames, plays and shows nothing for a %s file', async (_, uri) => {
    const transport = transportFor(itemWith(uri));
    render(<LibraryView transport={transport} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));

    expect(screen.getAllByText(/This file is unavailable right now/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('library-file-viewer')).toBeNull();
    expect(screen.queryByTestId('library-pdf-reader')).toBeNull();
    expect(transport.fetchAsset).not.toHaveBeenCalled();
  });

  it.each(UNSAFE_URIS)('loads no thumbnail for a %s image', async (_, uri) => {
    const transport = transportFor(
      itemWith(uri, { id: 'asset-image', file_name: 'chart.png', mime_type: 'image/png' }),
    );
    render(<LibraryView transport={transport} />);

    await screen.findAllByText('chart.png');
    expect(screen.queryByTestId('library-thumbnail')).toBeNull();
  });

  it.each(UNSAFE_URIS)('fetches nothing when a %s file is downloaded', async (_, uri) => {
    const transport = transportFor(itemWith(uri));
    render(<LibraryView transport={transport} />);
    await screen.findAllByText('quarterly-report.pdf');

    fireEvent.click(screen.getByRole('button', { name: 'Actions for quarterly-report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Download' }));

    expect(
      await screen.findByText('This file is saved at an address the library cannot open.'),
    ).toBeTruthy();
    expect(transport.fetchAsset).not.toHaveBeenCalled();
  });

  it.each(
    ['Add to chat', 'Add to Work', 'Add to project'].flatMap((action) =>
      UNSAFE_URIS.map(([label, uri]) => [action, label, uri] as const),
    ),
  )('runs no %s host action for a %s file', async (action, _, uri) => {
    const addToChat = vi.fn(async () => {});
    const addToWork = vi.fn(async () => {});
    const addToProject = vi.fn(async () => {});
    const listFolders = vi.fn(async () => [
      { id: 'project-1', name: 'Research', updatedAt: '2026-12-01T00:00:00.000Z', itemCount: 1 },
    ]);
    const transport = {
      ...transportFor(itemWith(uri)),
      addToChat,
      addToWork,
      addToProject,
      listFolders,
    };
    render(<LibraryView transport={transport} />);
    await screen.findAllByText('quarterly-report.pdf');

    fireEvent.click(screen.getByRole('button', { name: 'Actions for quarterly-report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: action }));

    expect(
      await screen.findByText('This file is saved at an address the library cannot open.'),
    ).toBeTruthy();
    expect(addToChat).not.toHaveBeenCalled();
    expect(addToWork).not.toHaveBeenCalled();
    expect(addToProject).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the file when only the thumbnail address is unsafe', async () => {
    const transport = transportFor(
      itemWith('/api/files/asset-image', {
        id: 'asset-image',
        file_name: 'chart.png',
        mime_type: 'image/png',
        thumbnail_uri: '//attacker.example/thumb.png',
      }),
    );
    render(<LibraryView transport={transport} />);

    const thumbnail = await screen.findByTestId('library-thumbnail');
    expect(thumbnail.getAttribute('src')).toBe('/api/files/asset-image');
  });

  it('frames a PDF served by the host', async () => {
    const transport = transportFor(itemWith('/api/files/asset-1'));
    render(<LibraryView transport={transport} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
    await waitFor(() =>
      expect(screen.getByTestId('library-pdf-reader').getAttribute('src')).toBe(
        '/api/files/asset-1?preview=pdf',
      ),
    );
  });
});

describe('shared LibraryView · a host that serves only its own paths', () => {
  const ABSOLUTE = 'https://files.example.org/quarterly-report.pdf';

  it('frames, fetches and downloads nothing at an absolute address', async () => {
    const downloadInBrowser = vi.fn();
    const transport = {
      ...transportFor(itemWith(ABSOLUTE)),
      inAppAssetsOnly: true,
      downloadInBrowser,
    };
    render(<LibraryView transport={transport} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
    expect(screen.getAllByText(/This file is unavailable right now/).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('library-pdf-reader')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Actions for quarterly-report.pdf' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Download' }));
    expect(
      await screen.findByText('This file is saved at an address the library cannot open.'),
    ).toBeTruthy();
    expect(transport.fetchAsset).not.toHaveBeenCalled();
    expect(downloadInBrowser).not.toHaveBeenCalled();
  });

  it('loads no thumbnail from an absolute address and falls back to the file path', async () => {
    const transport = {
      ...transportFor(
        itemWith('/api/files/asset-image', {
          id: 'asset-image',
          file_name: 'chart.png',
          mime_type: 'image/png',
          thumbnail_uri: 'https://files.example.org/thumb.png',
        }),
      ),
      inAppAssetsOnly: true,
    };
    render(<LibraryView transport={transport} />);

    const thumbnail = await screen.findByTestId('library-thumbnail');
    expect(thumbnail.getAttribute('src')).toBe('/api/files/asset-image');
  });

  it('frames an absolute address for a host that allows them', async () => {
    const transport = transportFor(itemWith(ABSOLUTE));
    render(<LibraryView transport={transport} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
    await waitFor(() =>
      expect(screen.getByTestId('library-pdf-reader').getAttribute('src')).toBe(
        `${ABSOLUTE}?preview=pdf`,
      ),
    );
  });
});
