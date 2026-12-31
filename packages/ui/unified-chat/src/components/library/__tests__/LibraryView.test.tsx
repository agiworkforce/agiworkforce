/**
 * LibraryView.test.tsx, the shared Library surface.
 *
 * The view takes a LibraryTransport, which is the entire difference between
 * hosts: web supplies session cookies, a CSRF header, a project listing and an
 * upload path, desktop supplies a bearer-token fetch and none of the rest.
 * These tests drive the view through a stub transport, so they cover the
 * behaviour both hosts inherit and prove the optional host capabilities stay
 * absent rather than rendering dead controls.
 *
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  LIBRARY_DEFAULT_PAGE_SIZE,
  MAX_CHAT_ATTACHMENT_BYTES,
} from '@agiworkforce/cloud-contracts';
import {
  LibraryView,
  isLibraryTab,
  storageUsedPercent,
  type LibraryTransport,
} from '../LibraryView';
import { useTierStore } from '../../../stores/tierStore';

function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => body,
    blob: async () => new Blob(['x']),
  } as unknown as Response;
}

const ITEM = {
  id: 'asset-1',
  file_name: 'quarterly-report.pdf',
  mime_type: 'application/pdf',
  kind: 'file',
  byte_count: 2048,
  uri: '/api/files/asset-1',
  surface: 'file',
  previewable: false,
  origin: 'generated',
  source_surface: 'web',
  provider: null,
  model: null,
  prompt: null,
  created_at: '2026-07-01T00:00:00.000Z',
};

const FOLDER = {
  id: 'project-1',
  name: 'Runway model',
  updatedAt: '2026-08-02T00:00:00.000Z',
  itemCount: 4,
};

function pageOf(items: unknown[], hasMore = false, nextOffset: number | null = null) {
  return vi.fn(async () => jsonResponse({ items, has_more: hasMore, next_offset: nextOffset }));
}

function makeTransport(overrides: Partial<LibraryTransport> = {}): LibraryTransport {
  return {
    isSignedIn: true,
    listPage: pageOf([ITEM]),
    fetchAsset: vi.fn(async () => jsonResponse({})),
    deleteItem: vi.fn(async () => jsonResponse({ success: true })),
    permanentlyDeleteItem: vi.fn(async () => jsonResponse({ success: true })),
    restoreItem: vi.fn(async () => jsonResponse({ success: true })),
    openPreview: vi.fn(),
    ...overrides,
  };
}

function lastParams(transport: LibraryTransport): URLSearchParams {
  const calls = (transport.listPage as ReturnType<typeof vi.fn>).mock.calls;
  return calls[calls.length - 1]![0] as URLSearchParams;
}

function openRowMenu(fileName: string) {
  fireEvent.click(screen.getByRole('button', { name: `Actions for ${fileName}` }));
}

afterEach(() => {
  window.localStorage.clear();
});

describe('shared LibraryView', () => {
  it('renders items supplied by the host transport', async () => {
    const transport = makeTransport();
    render(<LibraryView transport={transport} />);

    expect(await screen.findByText('quarterly-report.pdf')).toBeTruthy();
    expect(transport.listPage).toHaveBeenCalled();
  });

  it('tells two saves of the same file apart by their time', async () => {
    const saves = [
      { ...ITEM, id: 'asset-1', updated_at: '2026-11-26T09:05:00.000Z' },
      { ...ITEM, id: 'asset-2', updated_at: '2026-11-26T15:42:00.000Z' },
    ];
    render(<LibraryView transport={makeTransport({ listPage: pageOf(saves) })} />);

    await screen.findAllByText('quarterly-report.pdf');
    for (const save of saves) {
      const time = new Date(save.updated_at).toLocaleTimeString(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      });
      expect(screen.getAllByText((text) => text.includes(time)).length).toBeGreaterThan(0);
    }
  });

  describe('the storage line (desktop/VQ-6)', () => {
    const gib = 1024 ** 3;
    const meterPage = (extra: Record<string, number> = {}) =>
      vi.fn(async () =>
        jsonResponse({
          items: [ITEM],
          has_more: false,
          next_offset: null,
          storage_used_bytes: 2 * gib,
          storage_limit_bytes: 62 * gib,
          download_used_bytes: gib,
          download_limit_bytes: 13 * gib,
          ...extra,
        }),
      );

    afterEach(() => {
      useTierStore.setState({ tier: 'byok' });
    });

    it('says one line in percent on a paid plan, with no byte counts and no downloads meter', async () => {
      render(
        <LibraryView transport={makeTransport({ listPage: meterPage() })} isFreePlan={false} />,
      );

      expect((await screen.findByTestId('library-storage-used')).textContent).toBe(
        '3% of file storage used',
      );
      expect(screen.queryByTestId('library-downloads-used')).toBeNull();
    });

    it('draws no meter at all on the Free plan', async () => {
      render(<LibraryView transport={makeTransport({ listPage: meterPage() })} isFreePlan />);

      await screen.findAllByText('quarterly-report.pdf');
      expect(screen.queryByTestId('library-storage-used')).toBeNull();
      expect(screen.queryByTestId('library-downloads-used')).toBeNull();
      expect(screen.queryByText(/file storage used|downloads used/)).toBeNull();
    });

    it('takes the plan from the shared tier store when the host does not pass it', async () => {
      useTierStore.setState({ tier: 'premium' });
      const { unmount } = render(
        <LibraryView transport={makeTransport({ listPage: meterPage() })} />,
      );
      expect(await screen.findByTestId('library-storage-used')).toBeTruthy();
      unmount();

      useTierStore.setState({ tier: 'free' });
      render(<LibraryView transport={makeTransport({ listPage: meterPage() })} />);
      await screen.findAllByText('quarterly-report.pdf');
      expect(screen.queryByTestId('library-storage-used')).toBeNull();
    });

    it('lets the host override the tier store', async () => {
      useTierStore.setState({ tier: 'free' });
      render(
        <LibraryView transport={makeTransport({ listPage: meterPage() })} isFreePlan={false} />,
      );

      expect(await screen.findByTestId('library-storage-used')).toBeTruthy();
    });

    it('draws nothing on a paid plan with no cap to measure against', async () => {
      const listPage = vi.fn(async () =>
        jsonResponse({
          items: [ITEM],
          has_more: false,
          next_offset: null,
          storage_used_bytes: 2 * gib,
        }),
      );
      render(<LibraryView transport={makeTransport({ listPage })} isFreePlan={false} />);

      await screen.findAllByText('quarterly-report.pdf');
      expect(screen.queryByTestId('library-storage-used')).toBeNull();
    });

    it.each([
      [0, 62, 0],
      [1, 62 * gib, 1],
      [31 * gib, 62 * gib, 50],
      [70 * gib, 62 * gib, 100],
    ])('rounds %s of %s bytes to %s percent', (used, limit, percent) => {
      expect(storageUsedPercent(used, limit)).toBe(percent);
    });

    it('has no percent without a positive cap', () => {
      expect(storageUsedPercent(5, null)).toBeNull();
      expect(storageUsedPercent(5, 0)).toBeNull();
    });
  });

  it('never fetches when the host reports a signed-out session', async () => {
    const transport = makeTransport({ isSignedIn: false });
    render(<LibraryView transport={transport} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(transport.listPage).not.toHaveBeenCalled();
  });

  it('shows loading rather than an empty account while host auth is unresolved', async () => {
    const transport = makeTransport({ isAuthReady: false, isSignedIn: false });
    const view = render(<LibraryView transport={transport} />);

    expect(screen.getByTestId('library-loading')).toBeTruthy();
    expect(screen.queryByTestId('library-empty-state')).toBeNull();
    expect(transport.listPage).not.toHaveBeenCalled();

    const signedIn = makeTransport({ isAuthReady: true, isSignedIn: true });
    view.rerender(<LibraryView transport={signedIn} />);

    expect(await screen.findByText('quarterly-report.pdf')).toBeTruthy();
    expect(signedIn.listPage).toHaveBeenCalledTimes(1);
  });

  it('names a generated image by its prompt, not the repeated stored filename', async () => {
    const generated = {
      ...ITEM,
      id: 'asset-img',
      file_name: 'image.jpg',
      mime_type: 'image/jpeg',
      kind: 'image',
      previewable: true,
      prompt: 'one flat cobalt circle on white, no text',
    };
    render(<LibraryView transport={makeTransport({ listPage: pageOf([generated]) })} />);

    expect(await screen.findByText('one flat cobalt circle on white, no text')).toBeTruthy();
    expect(screen.queryByText('image.jpg')).toBeNull();
  });

  it('keeps the stored filename for an item that carries no prompt', async () => {
    render(<LibraryView transport={makeTransport()} />);

    expect(await screen.findByText('quarterly-report.pdf')).toBeTruthy();
  });

  it('surfaces a load failure with a retry instead of an empty grid', async () => {
    const transport = makeTransport({ listPage: vi.fn(async () => jsonResponse({}, false)) });
    render(<LibraryView transport={transport} />);

    expect(await screen.findByTestId('library-error')).toBeTruthy();
    expect(screen.queryByTestId('library-empty-state')).toBeNull();
  });

  it('asks for one bounded page of a large Library and waits to be asked for more', async () => {
    const backlog = Array.from({ length: LIBRARY_DEFAULT_PAGE_SIZE }, (_item, index) => ({
      ...ITEM,
      id: `asset-${index}`,
      file_name: `report-${index}.pdf`,
    }));
    const transport = makeTransport({ listPage: pageOf(backlog, true, LIBRARY_DEFAULT_PAGE_SIZE) });
    render(<LibraryView transport={transport} />);

    expect(await screen.findByText('report-0.pdf')).toBeTruthy();
    expect(lastParams(transport).get('limit')).toBe(String(LIBRARY_DEFAULT_PAGE_SIZE));
    await waitFor(() => expect(screen.getByTestId('library-show-more')).toBeTruthy());
    expect(transport.listPage).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(`report-${LIBRARY_DEFAULT_PAGE_SIZE}.pdf`)).toBeNull();
  });

  it('appends the next page rather than replacing it', async () => {
    const listPage = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ items: [ITEM], has_more: true, next_offset: 24 }))
      .mockResolvedValueOnce(
        jsonResponse({
          items: [{ ...ITEM, id: 'asset-2', file_name: 'data.csv' }],
          has_more: false,
          next_offset: null,
        }),
      );
    render(<LibraryView transport={makeTransport({ listPage })} />);

    fireEvent.click(await screen.findByTestId('library-show-more'));

    expect(await screen.findByText('data.csv')).toBeTruthy();
    expect(screen.getByText('quarterly-report.pdf')).toBeTruthy();
    expect((listPage.mock.calls[1]![0] as URLSearchParams).get('offset')).toBe('24');
  });

  describe('pagination cursor', () => {
    const SECOND = { ...ITEM, id: 'asset-2', file_name: 'data.csv' };

    async function deleteFirstRow() {
      openRowMenu('quarterly-report.pdf');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(screen.queryByText('quarterly-report.pdf')).toBeNull());
    }

    it('rebases the next offset after a loaded row is deleted so no unseen row is skipped', async () => {
      const listPage = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ items: [ITEM, SECOND], has_more: true, next_offset: 2 }),
        )
        .mockResolvedValueOnce(jsonResponse({ items: [], has_more: false, next_offset: null }));
      render(<LibraryView transport={makeTransport({ listPage })} />);
      await screen.findByText('quarterly-report.pdf');

      await deleteFirstRow();
      fireEvent.click(screen.getByTestId('library-show-more'));

      await waitFor(() => expect(listPage).toHaveBeenCalledTimes(2));
      expect((listPage.mock.calls[1]![0] as URLSearchParams).get('offset')).toBe('1');
    });

    it('leaves the offset alone when the delete is refused', async () => {
      const listPage = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ items: [ITEM, SECOND], has_more: true, next_offset: 2 }),
        )
        .mockResolvedValueOnce(jsonResponse({ items: [], has_more: false, next_offset: null }));
      const transport = makeTransport({
        listPage,
        deleteItem: vi.fn(async () => jsonResponse({ success: false })),
      });
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(transport.deleteItem).toHaveBeenCalled());
      fireEvent.click(screen.getByTestId('library-show-more'));

      await waitFor(() => expect(listPage).toHaveBeenCalledTimes(2));
      expect((listPage.mock.calls[1]![0] as URLSearchParams).get('offset')).toBe('2');
    });

    it('drops a page that was requested before a row was removed', async () => {
      let resolveMore: (response: Response) => void = () => undefined;
      const listPage = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ items: [ITEM, SECOND], has_more: true, next_offset: 2 }),
        )
        .mockImplementationOnce(() => new Promise<Response>((resolve) => (resolveMore = resolve)));
      render(<LibraryView transport={makeTransport({ listPage })} />);
      await screen.findByText('quarterly-report.pdf');

      fireEvent.click(screen.getByTestId('library-show-more'));
      await waitFor(() => expect(listPage).toHaveBeenCalledTimes(2));
      await deleteFirstRow();
      resolveMore(
        jsonResponse({
          items: [{ ...ITEM, id: 'asset-3', file_name: 'late.txt' }],
          has_more: true,
          next_offset: 3,
        }),
      );

      await waitFor(() => expect(screen.getByTestId('library-show-more')).toBeTruthy());
      await waitFor(() =>
        expect((screen.getByTestId('library-show-more') as HTMLButtonElement).disabled).toBe(false),
      );
      expect(screen.queryByText('late.txt')).toBeNull();
    });

    it('offers no Show more while a replacement load is pending', async () => {
      let resolveReplacement: (response: Response) => void = () => undefined;
      const listPage = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ items: [ITEM], has_more: true, next_offset: 24 }))
        .mockImplementationOnce(
          () => new Promise<Response>((resolve) => (resolveReplacement = resolve)),
        );
      render(<LibraryView transport={makeTransport({ listPage })} />);
      await screen.findByTestId('library-show-more');

      fireEvent.click(screen.getByRole('tab', { name: 'Images' }));
      await waitFor(() => expect(listPage).toHaveBeenCalledTimes(2));

      expect(screen.queryByTestId('library-show-more')).toBeNull();
      resolveReplacement(jsonResponse({ items: [SECOND], has_more: false, next_offset: null }));
      expect(await screen.findByText('data.csv')).toBeTruthy();
      expect(listPage).toHaveBeenCalledTimes(2);
    });
  });

  describe('filter tabs', () => {
    it('asks the host for the active kinds instead of filtering the loaded page', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());
      expect(lastParams(transport).get('kind')).toBeNull();

      fireEvent.click(screen.getByRole('tab', { name: 'Images' }));
      await waitFor(() => expect(lastParams(transport).get('kind')).toBe('image'));

      fireEvent.click(screen.getByRole('tab', { name: 'Documents' }));
      await waitFor(() => expect(lastParams(transport).get('kind')).toBe('file'));
      expect(lastParams(transport).get('surface')).toBe('file');

      fireEvent.click(screen.getByRole('tab', { name: 'All' }));
      await waitFor(() => expect(lastParams(transport).get('kind')).toBeNull());
      expect(lastParams(transport).get('surface')).toBeNull();
    });

    it('gives videos their own tab instead of folding them into Images', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());

      fireEvent.click(screen.getByRole('tab', { name: 'Videos' }));
      await waitFor(() => expect(lastParams(transport).get('kind')).toBe('video'));
      expect(lastParams(transport).get('surface')).toBeNull();
      expect(lastParams(transport).get('origin')).toBeNull();
    });

    it('filters to artifacts from a visible tab', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());

      fireEvent.click(screen.getByRole('tab', { name: 'Artifacts' }));
      await waitFor(() => expect(lastParams(transport).get('surface')).toBe('artifact'));
      expect(lastParams(transport).get('kind')).toBeNull();
    });

    it('filters to files the work produced, excluding uploads', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());

      fireEvent.click(screen.getByRole('tab', { name: 'Generated files' }));
      await waitFor(() => expect(lastParams(transport).get('origin')).toBe('generated'));
      expect(lastParams(transport).get('kind')).toBe('file');
    });

    it('opens on the Artifacts tab when the host preselects the artifact surface', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} initialSurface="artifact" />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());

      expect(screen.getByRole('tab', { name: 'Artifacts' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(lastParams(transport).get('surface')).toBe('artifact');
    });

    it('opens on the tab the host names, ahead of the surface', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} initialSurface="artifact" initialTab="images" />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());

      expect(screen.getByRole('tab', { name: 'Images' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(lastParams(transport).get('kind')).toBe('image');
    });

    it('accepts only real tab ids from a URL', () => {
      expect(isLibraryTab('images')).toBe(true);
      expect(isLibraryTab('Images')).toBe(false);
      expect(isLibraryTab(null)).toBe(false);
    });

    it('marks exactly one tab selected', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByText('quarterly-report.pdf');

      fireEvent.click(screen.getByRole('tab', { name: 'Images' }));
      expect(screen.getByRole('tab', { name: 'Images' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(screen.getByRole('tab', { name: 'All' }).getAttribute('aria-selected')).toBe('false');
    });

    it('moves between the tabs with the arrow keys, Home and End', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByText('quarterly-report.pdf');

      screen.getByRole('tab', { name: 'All' }).focus();
      for (const [key, name] of [
        ['ArrowRight', 'Images'],
        ['End', 'Generated files'],
        ['Home', 'All'],
      ] as const) {
        fireEvent.keyDown(document.activeElement!, { key });
        const opened = screen.getByRole('tab', { name });
        expect(document.activeElement).toBe(opened);
        expect(opened.getAttribute('aria-selected')).toBe('true');
        expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toEqual([opened]);
      }
    });
  });

  describe('sort control', () => {
    it('sends the chosen sort to the host so it orders across pages', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await waitFor(() => expect(transport.listPage).toHaveBeenCalled());
      expect(lastParams(transport).get('sort')).toBe('modified');

      fireEvent.click(screen.getByRole('button', { name: 'Sort by Modified' }));
      fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Size' }));

      await waitFor(() => expect(lastParams(transport).get('sort')).toBe('size'));
      expect(
        screen.getByRole('button', { name: 'Sort by Size' }).getAttribute('aria-expanded'),
      ).toBe('false');
    });

    it('closes the sort menu on Escape and returns focus to its trigger', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByText('quarterly-report.pdf');

      const trigger = screen.getByRole('button', { name: 'Sort by Modified' });
      fireEvent.click(trigger);
      await screen.findByRole('menu', { name: 'Sort the library' });

      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      expect(document.activeElement).toBe(trigger);
    });
  });

  describe('grid and list views', () => {
    it('opens on the grid and remembers a switch to the list for the next mount', async () => {
      const first = render(<LibraryView transport={makeTransport()} />);
      await screen.findByTestId('library-grid');

      fireEvent.click(screen.getByRole('button', { name: 'List view' }));
      expect(screen.getByTestId('library-list')).toBeTruthy();
      expect(screen.queryByTestId('library-grid')).toBeNull();
      first.unmount();

      render(<LibraryView transport={makeTransport()} />);
      expect(await screen.findByTestId('library-list')).toBeTruthy();
    });

    it('gives the list the name, modified and size columns', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByTestId('library-grid');
      fireEvent.click(screen.getByRole('button', { name: 'List view' }));

      for (const column of ['Name', 'Modified', 'Size']) {
        expect(screen.getByRole('columnheader', { name: column })).toBeTruthy();
      }
      expect(screen.getByText('2 KB')).toBeTruthy();
    });

    it('shows a thumbnail in the grid only when the host exposes an inline URI', async () => {
      const image = { ...ITEM, file_name: 'chart.png', mime_type: 'image/png', previewable: true };
      const withoutUri = makeTransport({ listPage: pageOf([image]) });
      const first = render(<LibraryView transport={withoutUri} />);

      await screen.findByText('chart.png');
      expect(screen.queryByTestId('library-thumbnail')).toBeNull();
      first.unmount();

      const inlinePreviewUri = vi.fn((uri: string) => uri);
      render(
        <LibraryView transport={makeTransport({ listPage: pageOf([image]), inlinePreviewUri })} />,
      );

      expect((await screen.findByTestId('library-thumbnail')).getAttribute('src')).toBe(
        '/api/files/asset-1',
      );
      expect(inlinePreviewUri).toHaveBeenCalledWith('/api/files/asset-1');
    });

    it('draws the tile from the small thumbnail the server offers instead of the whole file', async () => {
      const image = {
        ...ITEM,
        file_name: 'chart.png',
        mime_type: 'image/png',
        previewable: true,
        thumbnail_uri: '/api/files/asset-1/thumbnail',
      };
      render(
        <LibraryView
          transport={makeTransport({ listPage: pageOf([image]), inlinePreviewUri: (uri) => uri })}
        />,
      );

      expect((await screen.findByTestId('library-thumbnail')).getAttribute('src')).toBe(
        '/api/files/asset-1/thumbnail',
      );
    });

    it('draws the whole file when the server cannot make the small thumbnail', async () => {
      const image = {
        ...ITEM,
        file_name: 'panorama.png',
        mime_type: 'image/png',
        previewable: true,
        thumbnail_uri: '/api/files/asset-1/thumbnail',
      };
      const fetchAsset = vi.fn(async () => ({ status: 404, ok: false }) as Response);
      render(
        <LibraryView
          transport={makeTransport({
            fetchAsset,
            inlinePreviewUri: (uri) => uri,
            listPage: pageOf([image]),
          })}
        />,
      );

      fireEvent.error(await screen.findByTestId('library-thumbnail'));

      await waitFor(() =>
        expect(screen.getByTestId('library-thumbnail').getAttribute('src')).toBe(
          '/api/files/asset-1',
        ),
      );
      expect(fetchAsset).not.toHaveBeenCalled();
      expect(screen.queryByText(/file is unavailable right now/i)).toBeNull();

      fireEvent.error(screen.getByTestId('library-thumbnail'));

      await waitFor(() => expect(fetchAsset).toHaveBeenCalledWith('/api/files/asset-1'));
      expect(await screen.findByText(/file is unavailable right now/i)).toBeTruthy();
    });

    it('carries no provenance chip and no readiness badge on the face', async () => {
      render(
        <LibraryView
          transport={makeTransport({
            listPage: pageOf([{ ...ITEM, provider: 'someprovider', model: 'somemodel' }]),
          })}
        />,
      );

      await screen.findByText('quarterly-report.pdf');
      for (const noise of [/managed/i, /ready/i, /gateway/i]) {
        expect(screen.queryByText(noise)).toBeNull();
      }
    });

    it('reports vanished bytes and drops the open gesture after an authenticated 404', async () => {
      const image = {
        ...ITEM,
        file_name: 'missing.png',
        mime_type: 'image/png',
        previewable: true,
      };
      const fetchAsset = vi.fn(async () => ({ status: 404, ok: false }) as Response);
      render(
        <LibraryView
          transport={makeTransport({
            fetchAsset,
            inlinePreviewUri: (uri) => uri,
            listPage: pageOf([image]),
          })}
        />,
      );

      fireEvent.error(await screen.findByTestId('library-thumbnail'));

      await waitFor(() => expect(fetchAsset).toHaveBeenCalledWith('/api/files/asset-1'));
      expect(await screen.findByText(/file is unavailable right now/i)).toBeTruthy();
      expect(screen.queryByTestId('library-thumbnail')).toBeNull();
    });
  });

  describe('a deleted picture', () => {
    const picture = {
      ...ITEM,
      file_name: 'harbour.png',
      mime_type: 'image/png',
      previewable: true,
      erase_after: '2027-01-25T12:00:00.000Z',
    };

    function renderWithDeletedPicture(live: unknown[]) {
      let restored = live;
      const fetchAsset = vi.fn(async () => ({ status: 404, ok: false }) as Response);
      const transport = makeTransport({
        fetchAsset,
        inlinePreviewUri: (uri) => uri,
        listPage: vi.fn(async (params: URLSearchParams) =>
          jsonResponse({
            items: params.get('deleted') === 'true' ? [picture] : restored,
            has_more: false,
            next_offset: null,
          }),
        ),
        restoreItem: vi.fn(async () => {
          restored = [picture];
          return jsonResponse({ success: true });
        }),
      });
      render(<LibraryView transport={transport} />);
      return { fetchAsset, transport };
    }

    async function restore() {
      openRowMenu('harbour.png');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Restore' }));
      await waitFor(() => expect(screen.queryByTestId('library-tile')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }));
    }

    it('shows only how long it is kept, and asks for no picture the server refuses', async () => {
      const { fetchAsset, transport } = renderWithDeletedPicture([]);
      fireEvent.click(await screen.findByRole('button', { name: 'Recently deleted' }));

      expect(await screen.findByText(/^Kept until /)).toBeTruthy();
      expect(lastParams(transport).get('deleted')).toBe('true');
      expect(screen.queryByTestId('library-thumbnail')).toBeNull();
      expect(fetchAsset).not.toHaveBeenCalled();
      expect(screen.queryByText(/file is unavailable right now/i)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Open harbour.png' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('is back with its picture after Restore, also when it failed while it was being deleted', async () => {
      renderWithDeletedPicture([picture]);
      fireEvent.error(await screen.findByTestId('library-thumbnail'));
      expect(await screen.findByText(/file is unavailable right now/i)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }));
      expect(await screen.findByText(/^Kept until /)).toBeTruthy();
      expect(screen.queryByText(/file is unavailable right now/i)).toBeNull();
      await restore();

      expect((await screen.findByTestId('library-thumbnail')).getAttribute('src')).toBe(
        '/api/files/asset-1',
      );
      expect(screen.queryByText(/file is unavailable right now/i)).toBeNull();
    });
  });

  describe('thumbnail failure probe', () => {
    it('classifies a failed thumbnail with one fetch per item and discards the body', async () => {
      const cancel = vi.fn(async () => undefined);
      const fetchAsset = vi.fn(
        async () => ({ status: 500, ok: false, body: { cancel } }) as unknown as Response,
      );
      render(
        <LibraryView
          transport={makeTransport({
            fetchAsset,
            inlinePreviewUri: (uri) => uri,
            listPage: pageOf([
              { ...ITEM, file_name: 'flaky.png', mime_type: 'image/png', previewable: true },
            ]),
          })}
        />,
      );

      const thumbnail = await screen.findByTestId('library-thumbnail');
      fireEvent.error(thumbnail);
      await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
      fireEvent.error(thumbnail);
      await Promise.resolve();

      expect(fetchAsset).toHaveBeenCalledTimes(1);
    });
  });

  describe('row menu and confirmation', () => {
    it('keeps Delete behind the row menu and behind a confirm that names the consequence', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
      openRowMenu('quarterly-report.pdf');

      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
      expect(screen.getByText(/It moves to Recently deleted for 30 days\./i)).toBeTruthy();
      expect(transport.deleteItem).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(transport.deleteItem).toHaveBeenCalledWith('asset-1'));
      await waitFor(() => expect(screen.queryByText('quarterly-report.pdf')).toBeNull());
    });

    it('downloads from the row menu through the host authed fetch', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Download' }));

      await waitFor(() => expect(transport.fetchAsset).toHaveBeenCalledWith('/api/files/asset-1'));
    });

    it('turns a failed download status into useful user copy', async () => {
      const transport = makeTransport({ fetchAsset: vi.fn(async () => jsonResponse({}, false)) });
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Download' }));

      const message = await screen.findByText(/went wrong on our side/i);
      expect(message.textContent).not.toMatch(/HTTP\s+\d/i);
    });

    describe('a file above the inline chat attachment limit', () => {
      const large = {
        ...ITEM,
        file_name: 'survey-footage.zip',
        mime_type: 'application/zip',
        byte_count: MAX_CHAT_ATTACHMENT_BYTES + 1,
        origin: 'uploaded',
      };

      async function downloadFromRowMenu(fileName: string) {
        await screen.findByText(fileName);
        openRowMenu(fileName);
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Download' }));
      }

      it('hands the download to the browser instead of reading it into the page', async () => {
        const downloadInBrowser = vi.fn();
        const transport = makeTransport({ listPage: pageOf([large]), downloadInBrowser });
        render(<LibraryView transport={transport} />);

        await downloadFromRowMenu('survey-footage.zip');

        await waitFor(() => expect(downloadInBrowser).toHaveBeenCalledWith('/api/files/asset-1'));
        expect(downloadInBrowser).toHaveBeenCalledTimes(1);
        expect(transport.fetchAsset).not.toHaveBeenCalled();
        expect(screen.queryByText(/could not be downloaded/i)).toBeNull();
      });

      it('keeps a file at the limit on the host fetch', async () => {
        const downloadInBrowser = vi.fn();
        const transport = makeTransport({
          listPage: pageOf([{ ...large, byte_count: MAX_CHAT_ATTACHMENT_BYTES }]),
          downloadInBrowser,
        });
        render(<LibraryView transport={transport} />);

        await downloadFromRowMenu('survey-footage.zip');

        await waitFor(() =>
          expect(transport.fetchAsset).toHaveBeenCalledWith('/api/files/asset-1'),
        );
        expect(downloadInBrowser).not.toHaveBeenCalled();
      });

      it('keeps the host fetch for a host that cannot hand downloads to the browser', async () => {
        const transport = makeTransport({ listPage: pageOf([large]) });
        render(<LibraryView transport={transport} />);

        await downloadFromRowMenu('survey-footage.zip');

        await waitFor(() =>
          expect(transport.fetchAsset).toHaveBeenCalledWith('/api/files/asset-1'),
        );
      });

      it.each([
        ['a generated file', { origin: 'generated' }],
        ['an uploaded video', { file_name: 'survey-footage.mp4', mime_type: 'video/mp4' }],
      ])(
        'keeps %s on the host fetch, which the server never hands to storage',
        async (_, shape) => {
          const downloadInBrowser = vi.fn();
          const item = { ...large, ...shape };
          const transport = makeTransport({ listPage: pageOf([item]), downloadInBrowser });
          render(<LibraryView transport={transport} />);

          await downloadFromRowMenu(item.file_name);

          await waitFor(() =>
            expect(transport.fetchAsset).toHaveBeenCalledWith('/api/files/asset-1'),
          );
          expect(downloadInBrowser).not.toHaveBeenCalled();
        },
      );

      it('says so and requests nothing when the file is larger than the downloads left', async () => {
        const downloadInBrowser = vi.fn();
        const transport = makeTransport({
          listPage: vi.fn(async () =>
            jsonResponse({
              items: [large],
              has_more: false,
              next_offset: null,
              download_used_bytes: 4 * MAX_CHAT_ATTACHMENT_BYTES,
              download_limit_bytes: 5 * MAX_CHAT_ATTACHMENT_BYTES,
            }),
          ),
          downloadInBrowser,
        });
        render(<LibraryView transport={transport} />);

        await downloadFromRowMenu('survey-footage.zip');

        expect(
          await screen.findByText('This file is larger than the file downloads left this month.'),
        ).toBeTruthy();
        expect(downloadInBrowser).not.toHaveBeenCalled();
        expect(transport.fetchAsset).not.toHaveBeenCalled();
      });

      it('hands it to the browser when the downloads left cover it', async () => {
        const downloadInBrowser = vi.fn();
        const transport = makeTransport({
          listPage: vi.fn(async () =>
            jsonResponse({
              items: [large],
              has_more: false,
              next_offset: null,
              download_used_bytes: 0,
              download_limit_bytes: 5 * MAX_CHAT_ATTACHMENT_BYTES,
            }),
          ),
          downloadInBrowser,
        });
        render(<LibraryView transport={transport} />);

        await downloadFromRowMenu('survey-footage.zip');

        await waitFor(() => expect(downloadInBrowser).toHaveBeenCalledTimes(1));
        expect(screen.queryByText(/downloads left this month/i)).toBeNull();
      });
    });

    it('turns a failed delete status into useful user copy', async () => {
      const transport = makeTransport({ deleteItem: vi.fn(async () => jsonResponse({}, false)) });
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

      const message = await screen.findByText(/went wrong on our side/i);
      expect(message.textContent).not.toMatch(/HTTP\s+\d/i);
      expect(screen.getByText('quarterly-report.pdf')).toBeTruthy();
    });

    it('closes the row menu on Escape and returns focus to its trigger', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByText('quarterly-report.pdf');

      const trigger = screen.getByRole('button', { name: 'Actions for quarterly-report.pdf' });
      fireEvent.click(trigger);
      await screen.findByRole('menu', { name: 'Actions for quarterly-report.pdf' });

      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      expect(document.activeElement).toBe(trigger);
    });

    it('names permanent erasure as unrecoverable before erasing a deleted item', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }));
      await waitFor(() => expect(lastParams(transport).get('deleted')).toBe('true'));

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete permanently' }));
      expect(
        screen.getByText(
          /This file is deleted now and can['’]t be restored\. Links to it stop working\./i,
        ),
      ).toBeTruthy();
      expect(transport.permanentlyDeleteItem).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
      await waitFor(() => expect(transport.permanentlyDeleteItem).toHaveBeenCalledWith('asset-1'));
    });

    it('offers Restore rather than Download while viewing Recently deleted', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }));
      await waitFor(() => expect(lastParams(transport).get('deleted')).toBe('true'));

      openRowMenu('quarterly-report.pdf');
      expect(await screen.findByRole('menuitem', { name: 'Restore' })).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: 'Download' })).toBeNull();

      fireEvent.click(screen.getByRole('menuitem', { name: 'Restore' }));
      await waitFor(() => expect(transport.restoreItem).toHaveBeenCalledWith('asset-1'));
    });
  });

  describe('folders', () => {
    it('lists host folders alongside files and opens the one that is clicked', async () => {
      const openFolder = vi.fn();
      render(
        <LibraryView
          transport={makeTransport({ listFolders: async () => [FOLDER], openFolder })}
        />,
      );

      fireEvent.click(await screen.findByRole('button', { name: 'Open Runway model' }));
      expect(openFolder).toHaveBeenCalledWith(FOLDER);
      expect(screen.getByTestId('library-folder-tile')).toBeTruthy();
      expect(screen.getByText('quarterly-report.pdf')).toBeTruthy();
    });

    it('renders a folder row in the list view too', async () => {
      const openFolder = vi.fn();
      render(
        <LibraryView
          transport={makeTransport({ listFolders: async () => [FOLDER], openFolder })}
        />,
      );
      await screen.findByTestId('library-folder-tile');
      fireEvent.click(screen.getByRole('button', { name: 'List view' }));

      const row = screen.getByTestId('library-folder-row');
      fireEvent.keyDown(row, { key: 'Enter' });
      expect(openFolder).toHaveBeenCalledWith(FOLDER);
    });

    it('renders no folder affordance for a host that lists none', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByText('quarterly-report.pdf');

      expect(screen.queryByTestId('library-folder-tile')).toBeNull();
      expect(screen.queryByRole('button', { name: /New/ })).toBeNull();
    });

    it('hides folders under a type tab, where a folder is neither kind', async () => {
      render(<LibraryView transport={makeTransport({ listFolders: async () => [FOLDER] })} />);
      await screen.findByTestId('library-folder-tile');

      fireEvent.click(screen.getByRole('tab', { name: 'Documents' }));
      await waitFor(() => expect(screen.queryByTestId('library-folder-tile')).toBeNull());
    });
  });

  describe('the keyboard in the list view', () => {
    const previewable = { ...ITEM, previewable: true };

    async function listView() {
      render(<LibraryView transport={makeTransport({ listPage: pageOf([previewable]) })} />);
      await screen.findByText('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    }

    // fireEvent answers false when a handler cancelled the key, which is what
    // stops the browser from pressing the focused button.
    it('lets Enter press the Actions button and the items of its menu', async () => {
      await listView();
      const actions = screen.getByRole('button', { name: 'Actions for quarterly-report.pdf' });
      expect(fireEvent.keyDown(actions, { key: 'Enter' })).toBe(true);
      fireEvent.click(actions);
      for (const item of screen.getAllByRole('menuitem')) {
        expect(fireEvent.keyDown(item, { key: 'Enter' })).toBe(true);
      }
      expect(screen.queryByTestId('library-file-viewer')).toBeNull();
    });

    it('still opens the file when Enter is pressed on the row itself', async () => {
      await listView();
      fireEvent.keyDown(screen.getByTestId('library-row'), { key: 'Enter' });
      expect(await screen.findByTestId('library-file-viewer')).toBeTruthy();
    });
  });

  describe('handing a file to chat and projects', () => {
    it('offers no hand-off actions for a host that supplies none', async () => {
      render(<LibraryView transport={makeTransport()} />);
      await screen.findByText('quarterly-report.pdf');
      openRowMenu('quarterly-report.pdf');

      expect(screen.queryByRole('menuitem', { name: 'Add to chat' })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Add to project' })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Share link' })).toBeNull();
    });

    it('hands the item itself to the host for chat', async () => {
      const addToChat = vi.fn(async () => {});
      render(<LibraryView transport={makeTransport({ addToChat })} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add to chat' }));
      await waitFor(() => expect(addToChat).toHaveBeenCalledWith(ITEM));
    });

    it('shows a failed hand-off on the row instead of dropping it', async () => {
      const addToChat = vi.fn(async () => {
        throw new Error('The file is no longer available');
      });
      render(<LibraryView transport={makeTransport({ addToChat })} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add to chat' }));

      expect(await screen.findByText('The file is no longer available')).toBeTruthy();
    });

    it('never offers hand-off actions from Recently deleted', async () => {
      const transport = makeTransport({
        addToChat: vi.fn(async () => {}),
      });
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }));
      await waitFor(() => expect(lastParams(transport).get('deleted')).toBe('true'));
      await screen.findByText('quarterly-report.pdf');
      openRowMenu('quarterly-report.pdf');

      expect(screen.getByRole('menuitem', { name: 'Restore' })).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: 'Add to chat' })).toBeNull();
    });

    it('adds the file to the project picked from the host folder list', async () => {
      const addToProject = vi.fn(async () => {});
      render(
        <LibraryView
          transport={makeTransport({ listFolders: async () => [FOLDER], addToProject })}
        />,
      );
      await screen.findByTestId('library-folder-tile');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add to project' }));
      const picker = await screen.findByTestId('library-project-picker');
      fireEvent.click(within(picker).getByRole('button', { name: /Runway model/ }));

      await waitFor(() => expect(addToProject).toHaveBeenCalledWith(ITEM, FOLDER));
      await waitFor(() => expect(screen.queryByTestId('library-project-picker')).toBeNull());
    });

    it('keeps the project picker open with the reason when adding fails', async () => {
      const addToProject = vi.fn(async () => {
        throw new Error('This file is already in the project as "quarterly-report.pdf".');
      });
      render(
        <LibraryView
          transport={makeTransport({ listFolders: async () => [FOLDER], addToProject })}
        />,
      );
      await screen.findByTestId('library-folder-tile');

      openRowMenu('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add to project' }));
      const picker = await screen.findByTestId('library-project-picker');
      fireEvent.click(within(picker).getByRole('button', { name: /Runway model/ }));

      expect(await screen.findByText(/already in the project/)).toBeTruthy();
      expect(screen.getByTestId('library-project-picker')).toBeTruthy();
    });

    it('offers Add to project only when the host can list projects', async () => {
      render(<LibraryView transport={makeTransport({ addToProject: vi.fn(async () => {}) })} />);
      await screen.findByText('quarterly-report.pdf');
      openRowMenu('quarterly-report.pdf');

      expect(screen.queryByRole('menuitem', { name: 'Add to project' })).toBeNull();
    });
  });

  describe('remixing a saved image', () => {
    const IMAGE = {
      ...ITEM,
      id: 'asset-img',
      file_name: 'image.jpg',
      mime_type: 'image/jpeg',
      kind: 'image',
      previewable: true,
      prompt: 'one flat cobalt circle on white',
    };

    it('hands the saved image to the host generator', async () => {
      const remixItem = vi.fn(async () => {});
      render(<LibraryView transport={makeTransport({ listPage: pageOf([IMAGE]), remixItem })} />);
      await screen.findByText('one flat cobalt circle on white');

      openRowMenu('image.jpg');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remix' }));

      await waitFor(() => expect(remixItem).toHaveBeenCalledWith(IMAGE));
    });

    it('offers Remix on an image only, and never on a document', async () => {
      const remixItem = vi.fn(async () => {});
      render(<LibraryView transport={makeTransport({ remixItem })} />);
      await screen.findByText('quarterly-report.pdf');
      openRowMenu('quarterly-report.pdf');

      expect(screen.queryByRole('menuitem', { name: 'Remix' })).toBeNull();
    });

    it('renders no Remix row for a host with no image generator', async () => {
      render(<LibraryView transport={makeTransport({ listPage: pageOf([IMAGE]) })} />);
      await screen.findByText('one flat cobalt circle on white');
      openRowMenu('image.jpg');

      expect(screen.queryByRole('menuitem', { name: 'Remix' })).toBeNull();
    });

    it('shows a failed remix on the row instead of dropping it', async () => {
      const remixItem = vi.fn(async () => {
        throw new Error('Only an image can be remixed.');
      });
      render(<LibraryView transport={makeTransport({ listPage: pageOf([IMAGE]), remixItem })} />);
      await screen.findByText('one flat cobalt circle on white');

      openRowMenu('image.jpg');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remix' }));

      expect(await screen.findByText('Only an image can be remixed.')).toBeTruthy();
    });
  });

  describe('sharing an artifact from the library', () => {
    const ARTIFACT = {
      ...ITEM,
      id: 'asset-artifact',
      file_name: 'pricing.html',
      mime_type: 'text/html',
      surface: 'artifact',
    };

    it('asks before publishing and names who can open the link', async () => {
      const shareArtifact = vi.fn(async () => {});
      render(
        <LibraryView transport={makeTransport({ listPage: pageOf([ARTIFACT]), shareArtifact })} />,
      );
      await screen.findByText('pricing.html');

      openRowMenu('pricing.html');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Share link' }));

      expect(await screen.findByText(/without signing in/)).toBeTruthy();
      expect(shareArtifact).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
      await waitFor(() => expect(shareArtifact).toHaveBeenCalledWith(ARTIFACT));
    });

    it('offers no share link for a plain file', async () => {
      render(<LibraryView transport={makeTransport({ shareArtifact: vi.fn(async () => {}) })} />);
      await screen.findByText('quarterly-report.pdf');
      openRowMenu('quarterly-report.pdf');

      expect(screen.queryByRole('menuitem', { name: 'Share link' })).toBeNull();
    });
  });

  describe('the New menu', () => {
    it('hands picked files to the host uploader and reloads the first page', async () => {
      const uploadFiles = vi.fn(async () => {});
      const transport = makeTransport({ uploadFiles });
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      fireEvent.click(screen.getByRole('button', { name: /New/ }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Upload file' }));

      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['x'], 'notes.txt', { type: 'text/plain' });
      Object.defineProperty(input, 'files', { value: [file] });
      fireEvent.change(input);

      await waitFor(() => expect(uploadFiles).toHaveBeenCalledWith([file]));
      await waitFor(() => expect(transport.listPage).toHaveBeenCalledTimes(2));
    });

    it('offers New project only when the host can create one', async () => {
      const withCreate = makeTransport({ uploadFiles: async () => {}, createFolder: vi.fn() });
      const first = render(<LibraryView transport={withCreate} />);
      await screen.findByText('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('button', { name: /New/ }));
      expect(await screen.findByRole('menuitem', { name: 'New project' })).toBeTruthy();
      first.unmount();

      render(<LibraryView transport={makeTransport({ uploadFiles: async () => {} })} />);
      await screen.findByText('quarterly-report.pdf');
      fireEvent.click(screen.getByRole('button', { name: /New/ }));
      expect(await screen.findByRole('menuitem', { name: 'Upload file' })).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: 'New project' })).toBeNull();
    });

    it('reports a failed upload rather than a silently unchanged list', async () => {
      const uploadFiles = vi.fn(async () => {
        throw new Error('Object storage is not configured');
      });
      render(<LibraryView transport={makeTransport({ uploadFiles })} />);
      await screen.findByText('quarterly-report.pdf');

      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      Object.defineProperty(input, 'files', {
        value: [new File(['x'], 'notes.txt', { type: 'text/plain' })],
      });
      fireEvent.change(input);

      expect(await screen.findByRole('alert')).toBeTruthy();
    });
  });

  describe('empty states', () => {
    it('uploads a pick one file at a time, and keeps the rest when one is refused', async () => {
      const uploadFiles = vi.fn(async ([file]: File[]) => {
        if (file!.name === 'empty.txt') {
          throw new Error('"empty.txt" is empty. Add content to the file and try again.');
        }
      });
      const transport = makeTransport({ uploadFiles });
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const pick = ['empty.txt', ...Array.from({ length: 21 }, (_, index) => `f${index}.txt`)].map(
        (name) => new File([name], name, { type: 'text/plain' }),
      );
      Object.defineProperty(input, 'files', { value: pick });
      fireEvent.change(input);

      expect((await screen.findByRole('alert')).textContent).toBe(
        '21 of 22 files were added. "empty.txt" is empty. Add content to the file and try again.',
      );
      expect(uploadFiles.mock.calls.map(([files]) => files)).toEqual(pick.map((file) => [file]));
      expect(transport.listPage).toHaveBeenCalledTimes(2);
    });

    it('stops at the upload rate limit and says how many files were added', async () => {
      const uploadFiles = vi.fn(async ([file]: File[]) => {
        if (file!.name !== 'f0.txt') {
          throw Object.assign(new Error('Too many requests'), { status: 429 });
        }
      });
      render(<LibraryView transport={makeTransport({ uploadFiles })} />);
      await screen.findByText('quarterly-report.pdf');
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      Object.defineProperty(input, 'files', {
        value: Array.from({ length: 5 }, (_, index) => new File(['x'], `f${index}.txt`)),
      });
      fireEvent.change(input);

      expect((await screen.findByRole('alert')).textContent).toContain('1 of 5 files were added.');
      expect(uploadFiles).toHaveBeenCalledTimes(2);
    });

    it('offers an upload from an empty library that a host can upload to', async () => {
      render(
        <LibraryView
          transport={makeTransport({ listPage: pageOf([]), uploadFiles: async () => {} })}
        />,
      );

      await screen.findByTestId('library-empty-state');
      expect(screen.getByText('Your library is empty')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Upload a file/ })).toBeTruthy();
    });

    it('does not call the library empty when only the chosen kind is', async () => {
      render(
        <LibraryView
          transport={makeTransport({ listPage: pageOf([]), uploadFiles: async () => {} })}
        />,
      );
      await screen.findByTestId('library-empty-state');
      fireEvent.click(screen.getByRole('tab', { name: 'Videos' }));

      expect(await screen.findByText('Nothing of this kind yet')).toBeTruthy();
      expect(screen.queryByText('Your library is empty')).toBeNull();
    });

    it('explains retention when Recently deleted is empty and offers no upload there', async () => {
      render(
        <LibraryView
          transport={makeTransport({ listPage: pageOf([]), uploadFiles: async () => {} })}
        />,
      );
      await screen.findByTestId('library-empty-state');

      fireEvent.click(screen.getByRole('button', { name: 'Recently deleted' }));

      expect(await screen.findByText('Recently deleted is empty')).toBeTruthy();
      expect(screen.getByText(/30 days/i)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Upload a file/ })).toBeNull();
    });

    it('separates a search miss from an empty account', async () => {
      const transport = makeTransport({ listPage: pageOf([]) });
      render(<LibraryView transport={transport} initialQuery="nothingmatches" />);

      expect(await screen.findByText('No matches')).toBeTruthy();
      await waitFor(() => expect(lastParams(transport).get('q')).toBe('nothingmatches'));
    });
  });

  describe('artifact-class rows', () => {
    const ARTIFACT_ITEM = {
      ...ITEM,
      id: 'asset-artifact',
      file_name: 'dashboard.html',
      mime_type: 'text/html',
      surface: 'artifact',
      previewable: true,
    };

    function artifactTransport(content: string, overrides: Partial<LibraryTransport> = {}) {
      return makeTransport({
        listPage: pageOf([ARTIFACT_ITEM]),
        fetchAsset: vi.fn(
          async () => ({ ok: true, status: 200, text: async () => content }) as Response,
        ),
        ...overrides,
      });
    }

    it('renders an artifact row through the sandboxed renderer, not the host raw-bytes tab', async () => {
      const transport = artifactTransport('<p>hi</p>');
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open dashboard.html' }));

      expect(await screen.findByTestId('artifact-renderer')).toBeTruthy();
      expect(transport.openPreview).not.toHaveBeenCalled();
    });

    it('opens a non-artifact row in the in-app file viewer, not the host preview gesture', async () => {
      const transport = makeTransport({ listPage: pageOf([{ ...ITEM, previewable: true }]) });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));

      expect(await screen.findByTestId('library-file-viewer')).toBeTruthy();
      expect(transport.openPreview).not.toHaveBeenCalled();
    });

    it('opens the item a deep link names once its page loads', async () => {
      const transport = artifactTransport('<p>linked</p>');
      render(<LibraryView transport={transport} initialItemId="asset-artifact" />);

      expect(await screen.findByTestId('artifact-renderer')).toBeTruthy();
    });

    it('switches from the current filter to open an artifact linked in the mounted library', async () => {
      const transport = artifactTransport('<p>linked</p>', {
        listPage: vi.fn(async (params: URLSearchParams) =>
          pageOf(params.get('surface') === 'artifact' ? [ARTIFACT_ITEM] : [])(),
        ),
      });
      const { rerender } = render(<LibraryView transport={transport} initialSurface="artifact" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Open dashboard.html' }));
      await screen.findByTestId('artifact-renderer');
      fireEvent.click(screen.getByRole('tab', { name: 'Images' }));
      await waitFor(() => expect(lastParams(transport).get('kind')).toBe('image'));

      rerender(
        <LibraryView
          transport={transport}
          initialSurface="artifact"
          initialItemId="asset-artifact"
          initialQuery="dashboard.html"
        />,
      );

      expect(await screen.findByTestId('artifact-renderer')).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Artifacts' }).getAttribute('aria-selected')).toBe(
        'true',
      );
    });

    it('opens nothing for a deep link naming an item the page does not hold', async () => {
      const transport = makeTransport({ listPage: pageOf([{ ...ITEM, previewable: true }]) });
      render(<LibraryView transport={transport} initialItemId="asset-missing" />);

      await screen.findByText('quarterly-report.pdf');
      expect(screen.queryByTestId('library-file-viewer')).toBeNull();
    });

    it.each([
      [401, /session has expired/i],
      [500, /went wrong on our side/i],
    ])(
      'reports an artifact that returns HTTP %s without exposing the status code',
      async (status, expectedMessage) => {
        const transport = makeTransport({
          listPage: pageOf([ARTIFACT_ITEM]),
          fetchAsset: vi.fn(async () => ({ ok: false, status }) as Response),
        });
        render(<LibraryView transport={transport} />);

        fireEvent.click(await screen.findByRole('button', { name: 'Open dashboard.html' }));

        const error = await screen.findByTestId('library-artifact-error-asset-artifact');
        expect(error.textContent).toMatch(expectedMessage);
        expect(error.textContent).not.toContain(`HTTP ${status}`);
      },
    );

    it('refuses to inline an artifact large enough to hang the tab', async () => {
      render(<LibraryView transport={artifactTransport('x'.repeat(512 * 1024 + 1))} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open dashboard.html' }));

      expect(await screen.findByText(/too large to preview here/i)).toBeTruthy();
      expect(screen.queryByTestId('artifact-renderer')).toBeNull();
    });

    it('invokes the host native export handler with the real fetched content', async () => {
      const exportNative = vi.fn(async () => {});
      const markdown = {
        ...ARTIFACT_ITEM,
        id: 'asset-markdown',
        file_name: 'summary.md',
        mime_type: 'text/markdown',
      };
      render(
        <LibraryView
          transport={makeTransport({
            listPage: pageOf([markdown]),
            fetchAsset: vi.fn(
              async () => ({ ok: true, status: 200, text: async () => '# Revenue' }) as Response,
            ),
            exportNative,
            nativeExportFormats: ['pdf'] as const,
          })}
        />,
      );

      fireEvent.click(await screen.findByRole('button', { name: 'Open summary.md' }));
      await screen.findByTestId('artifact-renderer');
      fireEvent.click(screen.getByRole('button', { name: 'Download or export artifact' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Export as PDF' }));

      await waitFor(() =>
        expect(exportNative).toHaveBeenCalledWith(
          'pdf',
          'asset-markdown',
          '# Revenue',
          'summary.md',
        ),
      );
    });

    it('offers no native export option when the host declares none', async () => {
      render(<LibraryView transport={artifactTransport('<p>x</p>')} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open dashboard.html' }));
      await screen.findByTestId('artifact-renderer');
      fireEvent.click(screen.getByRole('button', { name: 'Download or export artifact' }));

      expect(screen.queryByRole('button', { name: /^Export as/ })).toBeNull();
    });
  });

  describe('file viewer (slice E item 5)', () => {
    const DOC_ITEM = { ...ITEM, previewable: true };
    const IMAGE_ITEM = {
      ...ITEM,
      id: 'asset-image',
      file_name: 'chart.png',
      mime_type: 'image/png',
      previewable: true,
    };
    const VIDEO_ITEM = {
      ...ITEM,
      id: 'asset-video',
      file_name: 'video.mp4',
      mime_type: 'video/mp4',
      kind: 'video',
      uri: '/api/files/asset-video',
      previewable: true,
    };

    it('shows a Library breadcrumb naming the open file, with download and close', async () => {
      const transport = makeTransport({ listPage: pageOf([DOC_ITEM]) });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      const viewer = await screen.findByTestId('library-file-viewer');

      expect(viewer.className).toContain('bg-[var(--scrim)]');
      expect(viewer.className).not.toContain('backdrop-blur');
      expect(viewer.textContent).toContain('Library');
      expect(viewer.textContent).toContain('quarterly-report.pdf');
      expect(screen.getByRole('button', { name: 'Download quarterly-report.pdf' })).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Close file viewer' }));
      expect(screen.queryByTestId('library-file-viewer')).toBeNull();
    });

    it('offers zoom for an image with an inline preview and none for a document', async () => {
      const transport = makeTransport({
        listPage: pageOf([IMAGE_ITEM]),
        inlinePreviewUri: (uri) => uri,
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open chart.png' }));
      await screen.findByTestId('library-file-viewer');

      expect(screen.getByRole('group', { name: 'Zoom' })).toBeTruthy();
      expect(screen.getByText('100%')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(screen.getByText('125%')).toBeTruthy();
    });

    it('plays a generated video inline instead of offering only a download', async () => {
      const transport = makeTransport({
        listPage: pageOf([VIDEO_ITEM]),
        inlinePreviewUri: (uri) => uri,
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open video.mp4' }));
      await screen.findByTestId('library-file-viewer');

      const player = screen.getByTestId('library-video-player');
      expect(player.tagName).toBe('VIDEO');
      expect(player.getAttribute('src')).toBe('/api/files/asset-video');
      expect(player.hasAttribute('controls')).toBe(true);
      expect(screen.queryByText('Preview isn\u2019t available for this file inline.')).toBeNull();
      expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull();
    });

    it('reads a PDF inline in a framed reader', async () => {
      const transport = makeTransport({ listPage: pageOf([DOC_ITEM]) });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      await screen.findByTestId('library-file-viewer');

      expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull();
      const reader = screen.getByTestId('library-pdf-reader');
      expect(reader.getAttribute('src')).toContain('preview=pdf');
      expect(reader.getAttribute('title')).toBe('quarterly-report.pdf');
    });

    it('hands the typed question and the file to askAboutFile, then clears the composer', async () => {
      const askAboutFile = vi.fn(async () => {});
      const transport = makeTransport({
        listPage: pageOf([DOC_ITEM]),
        askAboutFile,
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      const input = await screen.findByLabelText('Ask about this file');

      fireEvent.change(input, { target: { value: 'What is the Q3 revenue?' } });
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

      expect(askAboutFile).toHaveBeenCalledWith(DOC_ITEM, 'What is the Q3 revenue?');
      await waitFor(() => expect((input as HTMLInputElement).value).toBe(''));
    });

    it('keeps the question and says why when the file could not be attached', async () => {
      const transport = makeTransport({
        listPage: pageOf([DOC_ITEM]),
        askAboutFile: vi.fn(async () => {
          throw new Error('HTTP 500');
        }),
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      const input = await screen.findByLabelText('Ask about this file');
      fireEvent.change(input, { target: { value: 'What is the Q3 revenue?' } });
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

      expect(await screen.findByRole('alert')).toBeTruthy();
      expect((input as HTMLInputElement).value).toBe('What is the Q3 revenue?');
    });

    it('shows a failed download in the viewer it was asked for in', async () => {
      const transport = makeTransport({
        listPage: pageOf([DOC_ITEM]),
        fetchAsset: vi.fn(async () => jsonResponse({}, false)),
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      const viewer = await screen.findByTestId('library-file-viewer');
      fireEvent.click(
        within(viewer).getByRole('button', { name: 'Download quarterly-report.pdf' }),
      );

      expect((await within(viewer).findByRole('alert')).textContent).toContain('on our side');
    });

    it('says a text preview failed, and loads it on another try', async () => {
      const note = { ...DOC_ITEM, file_name: 'notes.txt', mime_type: 'text/plain' };
      const fetchAsset = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({}, false))
        .mockResolvedValue(
          jsonResponse({
            kind: 'text',
            text: 'The code word is VELA-74.',
            truncated: false,
            fileName: 'notes.txt',
          }),
        );
      const transport = makeTransport({
        listPage: pageOf([note]),
        fetchAsset,
        textPreviewUri: (uri) => `${uri}/text`,
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open notes.txt' }));
      const viewer = await screen.findByTestId('library-file-viewer');

      expect((await within(viewer).findByRole('alert')).textContent).toContain('on our side');
      expect(within(viewer).queryByText(/available for this file inline/)).toBeNull();
      fireEvent.click(within(viewer).getByRole('button', { name: 'Try again' }));
      expect(await within(viewer).findByText('The code word is VELA-74.')).toBeTruthy();
    });

    it('omits the ask composer entirely when the host offers no askAboutFile', async () => {
      const transport = makeTransport({ listPage: pageOf([DOC_ITEM]) });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      await screen.findByTestId('library-file-viewer');

      expect(screen.queryByLabelText('Ask about this file')).toBeNull();
    });

    it('closes on Escape', async () => {
      const transport = makeTransport({ listPage: pageOf([DOC_ITEM]) });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      await screen.findByTestId('library-file-viewer');

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('library-file-viewer')).toBeNull();
    });

    it('portals into the given container, covering it without reaching the rest of the page', async () => {
      const overlayRoot = document.createElement('div');
      overlayRoot.id = 'shell-content-overlay';
      document.body.appendChild(overlayRoot);

      const transport = makeTransport({ listPage: pageOf([DOC_ITEM]) });
      render(<LibraryView transport={transport} overlayContainerId="shell-content-overlay" />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      const viewer = await screen.findByTestId('library-file-viewer');

      expect(overlayRoot.contains(viewer)).toBe(true);
      expect(viewer.className).toContain('absolute');
      expect(viewer.className).not.toContain('fixed');

      document.body.removeChild(overlayRoot);
    });

    it('falls back to a full-viewport overlay when the named container is not found', async () => {
      const transport = makeTransport({ listPage: pageOf([DOC_ITEM]) });
      render(<LibraryView transport={transport} overlayContainerId="does-not-exist" />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      const viewer = await screen.findByTestId('library-file-viewer');

      expect(viewer.className).toContain('fixed');
    });

    it('shows the ask pill in the composer shape: attach, model, mic and a round send', async () => {
      const transport = makeTransport({
        listPage: pageOf([DOC_ITEM]),
        askAboutFile: vi.fn(),
      });
      render(<LibraryView transport={transport} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Open quarterly-report.pdf' }));
      await screen.findByLabelText('Ask about this file');

      const pill = (await screen.findByLabelText('Ask about this file')).closest('form');
      expect(pill).toBeTruthy();
      expect(within(pill as HTMLElement).getAllByRole('button', { hidden: true }).length).toBe(3);
    });
  });

  describe('project sources', () => {
    const PROJECT_FILE = {
      ...ITEM,
      id: 'project-file-1',
      file_name: 'lighthouse notes.txt',
      mime_type: 'text/plain',
      byte_count: 412,
      uri: '/api/projects/project-1/knowledge-files/project-file-1',
      previewable: true,
      origin: 'uploaded',
      updated_at: '2026-12-09T10:05:00.000Z',
      source: 'project',
      project: { id: 'project-1', name: 'QA Garden' },
    };

    it('asks the host for project sources beside the library files', async () => {
      const transport = makeTransport();
      render(<LibraryView transport={transport} />);
      await screen.findByText('quarterly-report.pdf');

      expect(lastParams(transport).get('source')).toBe('library,project');
    });

    it('names the project a source belongs to on its row', async () => {
      render(<LibraryView transport={makeTransport({ listPage: pageOf([PROJECT_FILE]) })} />);

      expect(await screen.findByText('lighthouse notes.txt')).toBeTruthy();
      expect(screen.getAllByText((text) => text.startsWith('QA Garden, ')).length).toBeGreaterThan(
        0,
      );
    });

    it('opens the project instead of offering a Library delete for a project source', async () => {
      const openFolder = vi.fn();
      const transport = makeTransport({ listPage: pageOf([PROJECT_FILE]), openFolder });
      render(<LibraryView transport={transport} />);
      await screen.findByText('lighthouse notes.txt');

      openRowMenu('lighthouse notes.txt');
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
      expect(screen.getByRole('menuitem', { name: 'Download' })).toBeTruthy();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Open project' }));

      expect(openFolder).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'project-1', name: 'QA Garden' }),
      );
      expect(transport.deleteItem).not.toHaveBeenCalled();
    });

    it('downloads a project source from its own route', async () => {
      const fetchAsset = vi.fn(async () => jsonResponse({}));
      const createObjectURL = vi.fn(() => 'blob:x');
      const revokeObjectURL = vi.fn();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
      render(
        <LibraryView transport={makeTransport({ listPage: pageOf([PROJECT_FILE]), fetchAsset })} />,
      );
      await screen.findByText('lighthouse notes.txt');

      openRowMenu('lighthouse notes.txt');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Download' }));

      await waitFor(() => expect(fetchAsset).toHaveBeenCalledWith(PROJECT_FILE.uri));
    });

    it('offers a project PDF for download rather than framing bytes no page can frame', async () => {
      const fetchAsset = vi.fn(async () => jsonResponse({}));
      const pdf = { ...PROJECT_FILE, file_name: 'plan.pdf', mime_type: 'application/pdf' };
      render(
        <LibraryView
          transport={makeTransport({
            listPage: pageOf([pdf]),
            fetchAsset,
            textPreviewUri: (uri: string) => `${uri}/text`,
          })}
        />,
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Open plan.pdf' }));

      expect(await screen.findByTestId('library-file-viewer')).toBeTruthy();
      expect(screen.queryByTestId('library-pdf-reader')).toBeNull();
      expect(screen.getByRole('button', { name: 'Download to view' })).toBeTruthy();
      expect(fetchAsset).not.toHaveBeenCalled();
    });

    it('offers no Open project when the host has no project page', async () => {
      render(<LibraryView transport={makeTransport({ listPage: pageOf([PROJECT_FILE]) })} />);
      await screen.findByText('lighthouse notes.txt');

      openRowMenu('lighthouse notes.txt');
      expect(screen.queryByRole('menuitem', { name: 'Open project' })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
    });

    it('keeps Delete for a library file', async () => {
      render(<LibraryView transport={makeTransport({ openFolder: vi.fn() })} />);
      await screen.findByText('quarterly-report.pdf');

      openRowMenu('quarterly-report.pdf');
      expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: 'Open project' })).toBeNull();
    });
  });
});
