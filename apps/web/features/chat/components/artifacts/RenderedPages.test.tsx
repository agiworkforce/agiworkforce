import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RenderedPages } from './RenderedPages';

const FILE_ID = '22222222-2222-4222-8222-222222222222';

function manifest(pages: number, totalPages = pages) {
  return {
    pages: Array.from({ length: pages }, (_, index) => ({
      page: index + 1,
      width: 1400,
      height: 788,
    })),
    totalPages,
    sandboxMade: true,
  };
}

describe('RenderedPages', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let revoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => ({
      ok: !url.endsWith('/3'),
      status: url.endsWith('/3') ? 404 : 200,
      blob: async () => new Blob([url], { type: 'image/webp' }),
    }));
    revoke = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: vi.fn((blob: Blob) => `blob:page-${blob.size}`),
        revokeObjectURL: revoke,
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('deck', () => {
    function renderDeck(pages = 3, totalPages = pages) {
      return render(
        <RenderedPages
          fileId={FILE_ID}
          title="Quarterly plan"
          manifest={manifest(pages, totalPages)}
          layout="deck"
        />,
      );
    }

    it('shows the selected slide large and every slide in the strip beneath, each a real page', async () => {
      renderDeck(3);

      const strip = screen.getByTestId('rendered-thumbnails');
      expect(within(strip).getAllByRole('button')).toHaveLength(3);
      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 1 / 3');
      await waitFor(() =>
        expect(screen.getByRole('img', { name: 'Quarterly plan, slide 1' })).toBeInTheDocument(),
      );
      const requested = fetchMock.mock.calls.map((call) => call[0]);
      expect(requested).toContain(`/api/files/${FILE_ID}/pages/1`);
      expect(requested).toContain(`/api/files/${FILE_ID}/pages/2`);
      expect(fetchMock).toHaveBeenCalledWith(`/api/files/${FILE_ID}/pages/1`, {
        credentials: 'same-origin',
      });
    });

    it('asks for each page once although the large view and the strip both show it', async () => {
      renderDeck(3);
      await waitFor(() => screen.getByRole('img', { name: 'Quarterly plan, slide 1' }));

      const firstPage = fetchMock.mock.calls.filter(
        (call) => call[0] === `/api/files/${FILE_ID}/pages/1`,
      );
      expect(firstPage).toHaveLength(1);
    });

    it('moves to the slide that is picked, by strip, by buttons and by arrow keys', async () => {
      renderDeck(3);
      const strip = screen.getByTestId('rendered-thumbnails');

      fireEvent.click(within(strip).getByRole('button', { name: 'Slide 2' }));
      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 2 / 3');
      await waitFor(() => screen.getByRole('img', { name: 'Quarterly plan, slide 2' }));

      fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 3 / 3');
      expect(screen.getByRole('button', { name: 'Next slide' })).toBeDisabled();

      fireEvent.keyDown(screen.getByTestId('rendered-deck'), { key: 'ArrowLeft' });
      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 2 / 3');
      fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }));
      expect(screen.getByRole('button', { name: 'Previous slide' })).toBeDisabled();
    });

    it('zooms the large slide in and out within its steps', () => {
      renderDeck(2);
      const frame = () =>
        screen.getByTestId('rendered-deck').querySelector('.mx-auto') as HTMLElement;

      expect(frame().style.width).toBe('100%');
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(frame().style.width).toBe('125%');
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      expect(frame().style.width).toBe('50%');
      expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    });

    it('says when it shows only the first slides of a longer file', () => {
      renderDeck(2, 40);

      expect(screen.getByText(/first 2 of 40 slides/)).toBeInTheDocument();
    });

    it('says so, in place of the slide, when one page cannot be loaded', async () => {
      renderDeck(3);

      fireEvent.click(
        within(screen.getByTestId('rendered-thumbnails')).getByRole('button', { name: 'Slide 3' }),
      );

      await waitFor(() =>
        expect(screen.getAllByText('This page could not be loaded.').length).toBeGreaterThan(0),
      );
    });

    it('frees the page pictures it made when it closes', async () => {
      const { unmount } = renderDeck(2);
      await waitFor(() => screen.getByRole('img', { name: 'Quarterly plan, slide 1' }));

      unmount();

      expect(revoke).toHaveBeenCalled();
    });
  });

  describe('pages', () => {
    function renderPages(pages = 3, totalPages = pages) {
      return render(
        <RenderedPages
          fileId={FILE_ID}
          title="Report"
          manifest={manifest(pages, totalPages)}
          layout="pages"
        />,
      );
    }

    it('stacks every page in order under a page indicator', async () => {
      renderPages(3);

      expect(screen.getAllByRole('listitem')).toHaveLength(3);
      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Page 1 / 3');
      await waitFor(() => screen.getByRole('img', { name: 'Report, page 1' }));
    });

    it('moves the indicator to the page that is scrolled to', () => {
      renderPages(3);
      const scroller = screen.getByTestId('rendered-pages').querySelector('.overflow-auto')!;
      Object.defineProperty(scroller, 'clientHeight', { value: 500 });
      scroller.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
      const tops = [-900, -150, 120];
      screen.getAllByRole('listitem').forEach((item, index) => {
        item.getBoundingClientRect = () => ({ top: 100 + tops[index]! }) as DOMRect;
      });

      act(() => {
        fireEvent.scroll(scroller);
      });

      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Page 3 / 3');
    });

    it('zooms the whole stack and says when only the first pages are shown', () => {
      renderPages(2, 9);

      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(screen.getByText('150%')).toBeInTheDocument();
      expect(screen.getByText(/first 2 of 9 pages/)).toBeInTheDocument();
    });
  });
});
