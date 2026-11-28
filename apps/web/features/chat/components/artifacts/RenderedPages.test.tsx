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

    function slideFrames() {
      return within(screen.getByTestId('rendered-slides')).getAllByRole('listitem');
    }

    const SLIDE_HEIGHT = 155;
    const SLIDE_GAP = 12;
    const PANEL_HEIGHT = 650;

    function narrowPanel() {
      const scroller = screen.getByTestId('rendered-deck-scroller');
      const frames = slideFrames();
      const contentHeight = frames.length * (SLIDE_HEIGHT + SLIDE_GAP);
      const range = Math.max(contentHeight - PANEL_HEIGHT, 0);
      let offset = 0;
      Object.defineProperty(scroller, 'clientHeight', { value: PANEL_HEIGHT, configurable: true });
      Object.defineProperty(scroller, 'scrollHeight', { value: contentHeight, configurable: true });
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        get: () => offset,
        set: (next: number) => {
          offset = Math.min(Math.max(next, 0), range);
        },
      });
      scroller.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;
      frames.forEach((item, index) => {
        item.getBoundingClientRect = () =>
          ({ top: 100 + index * (SLIDE_HEIGHT + SLIDE_GAP) - offset }) as DOMRect;
      });
      const scrollTo = (next: number) => {
        scroller.scrollTop = next;
        act(() => {
          fireEvent.scroll(scroller);
        });
      };
      return { scroller, range, scrollTo };
    }

    function openPresent() {
      fireEvent.click(screen.getByRole('button', { name: 'Present' }));
      return screen.getByRole('dialog', { name: 'Presenting Quarterly plan' });
    }

    it('shows every slide in one scroll, each as wide as the panel at its own shape, with no strip', async () => {
      renderDeck(3);

      const list = screen.getByTestId('rendered-slides');
      expect(list.style.width).toBe('100%');
      expect(slideFrames()).toHaveLength(3);
      for (const frame of slideFrames()) {
        const picture = frame.firstElementChild as HTMLElement;
        expect(picture.style.aspectRatio).toBe('1400 / 788');
        expect(picture).toHaveClass('w-full');
      }
      expect(screen.queryByTestId('rendered-thumbnails')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Next slide' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Previous slide' })).toBeNull();
      expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 1 / 3');
      await waitFor(() =>
        expect(screen.getByRole('img', { name: 'Quarterly plan, slide 2' })).toBeInTheDocument(),
      );
      expect(screen.getByRole('img', { name: 'Quarterly plan, slide 1' })).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith(`/api/files/${FILE_ID}/pages/1`, {
        credentials: 'same-origin',
      });
    });

    it('moves the slide counter with the scroll, from the first slide to the last, in a narrow panel', () => {
      renderDeck(5);
      const indicator = () => screen.getByTestId('rendered-page-indicator');
      const { range, scrollTo } = narrowPanel();

      scrollTo(1);
      expect(indicator()).toHaveTextContent('Slide 1 / 5');
      scrollTo(60);
      expect(indicator()).toHaveTextContent('Slide 2 / 5');
      scrollTo(range);
      expect(indicator()).toHaveTextContent('Slide 5 / 5');
      scrollTo(0);
      expect(indicator()).toHaveTextContent('Slide 1 / 5');
    });

    it('offers Fit and a few zoom levels, Fit being the panel width', async () => {
      renderDeck(2);
      const trigger = screen.getByRole('button', { name: 'Zoom: Fit' });

      fireEvent.keyDown(trigger, { key: 'ArrowDown' });
      const options = await screen.findAllByRole('menuitemradio');
      expect(options.map((option) => option.textContent)).toEqual(['Fit', '125%', '150%', '200%']);

      fireEvent.click(screen.getByRole('menuitemradio', { name: '150%' }));
      expect(screen.getByTestId('rendered-slides').style.width).toBe('150%');
      expect(screen.getByRole('button', { name: 'Zoom: 150%' })).toBeInTheDocument();
    });

    it('says when it shows only the first slides of a longer file', () => {
      renderDeck(2, 40);

      expect(screen.getByText(/first 2 of 40 slides/)).toBeInTheDocument();
    });

    it('says so, in place of the slide, when one page cannot be loaded', async () => {
      renderDeck(3);

      await waitFor(() =>
        expect(within(slideFrames()[2]!).getByText('This page could not be loaded.')).toBeVisible(),
      );
      expect(within(slideFrames()[0]!).queryByText('This page could not be loaded.')).toBeNull();
    });

    it('frees the page pictures it made when it closes', async () => {
      const { unmount } = renderDeck(2);
      await waitFor(() => screen.getByRole('img', { name: 'Quarterly plan, slide 1' }));

      unmount();

      expect(revoke).toHaveBeenCalled();
    });

    describe('Present', () => {
      it('opens a full-screen slideshow of one slide, focused, without fetching a page twice', async () => {
        renderDeck(3);
        await waitFor(() => screen.getByRole('img', { name: 'Quarterly plan, slide 1' }));
        const fetchedBefore = fetchMock.mock.calls.length;

        const show = openPresent();

        expect(show).toHaveClass('inset-0', 'h-dvh', 'w-full', 'max-w-none', 'rounded-none');
        expect(show).toHaveAttribute('aria-modal', 'true');
        expect(document.activeElement).toBe(show);
        expect(screen.getByTestId('rendered-deck-presenting-indicator')).toHaveTextContent('1 / 3');
        expect(within(show).getAllByRole('img')).toHaveLength(1);
        expect(within(show).getByRole('img', { name: 'Quarterly plan, slide 1' })).toBeVisible();
        expect(fetchMock.mock.calls.length).toBe(fetchedBefore);
      });

      it('moves with the arrow keys and Space, and stops at the first and last slide', () => {
        renderDeck(3);
        const show = openPresent();
        const indicator = () => screen.getByTestId('rendered-deck-presenting-indicator');

        fireEvent.keyDown(show, { key: 'ArrowRight' });
        expect(indicator()).toHaveTextContent('2 / 3');
        fireEvent.keyDown(show, { key: ' ' });
        expect(indicator()).toHaveTextContent('3 / 3');
        fireEvent.keyDown(show, { key: 'ArrowRight' });
        expect(indicator()).toHaveTextContent('3 / 3');
        expect(within(show).getByRole('button', { name: 'Next slide' })).toBeDisabled();
        fireEvent.keyDown(show, { key: 'ArrowLeft' });
        expect(indicator()).toHaveTextContent('2 / 3');
        fireEvent.keyDown(show, { key: 'Home' });
        expect(indicator()).toHaveTextContent('1 / 3');
        expect(within(show).getByRole('button', { name: 'Previous slide' })).toBeDisabled();
        fireEvent.click(within(show).getByRole('button', { name: 'Next slide' }));
        expect(indicator()).toHaveTextContent('2 / 3');
        expect(screen.getByRole('dialog', { name: 'Presenting Quarterly plan' })).toBe(show);
      });

      it('starts on the slide the panel shows and leaves the panel on the slide it ended on', async () => {
        renderDeck(5);
        const { scroller, range, scrollTo } = narrowPanel();
        scrollTo(range);
        expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 5 / 5');

        const show = openPresent();
        expect(screen.getByTestId('rendered-deck-presenting-indicator')).toHaveTextContent('5 / 5');
        fireEvent.keyDown(show, { key: 'ArrowLeft' });
        fireEvent.keyDown(show, { key: 'ArrowLeft' });
        fireEvent.keyDown(show, { key: 'PageUp' });
        fireEvent.click(within(show).getByRole('button', { name: 'Stop presenting' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(screen.getByTestId('rendered-page-indicator')).toHaveTextContent('Slide 2 / 5');
        expect(scroller.scrollTop).toBe(SLIDE_HEIGHT + SLIDE_GAP);
      });

      it('keeps focus inside while open, closes on Escape and gives focus back to Present', async () => {
        const escapes: boolean[] = [];
        const onKeyDown = (event: KeyboardEvent) => {
          if (event.key === 'Escape') escapes.push(event.defaultPrevented);
        };
        document.addEventListener('keydown', onKeyDown);
        renderDeck(3);
        const present = screen.getByRole('button', { name: 'Present' });
        present.focus();
        const show = openPresent();

        act(() => {
          present.focus();
        });
        expect(show.contains(document.activeElement)).toBe(true);

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(present));
        expect(escapes).toEqual([true]);
        document.removeEventListener('keydown', onKeyDown);
      });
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
