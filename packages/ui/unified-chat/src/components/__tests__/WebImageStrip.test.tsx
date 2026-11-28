import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebImagesCardBody } from '@agiworkforce/types';

import { AnswerImageRendererContext, type AnswerImageRenderer } from '../markdown/AnswerImage';
import { WebImageStrip, webImageRowMatches } from '../WebImageStrip';

type MermaidDiagramModule = typeof import('../markdown/MermaidDiagram');
type HighlightedCodeModule = typeof import('../markdown/HighlightedCode');

vi.mock('../markdown/MermaidDiagram', async (importOriginal) => ({
  ...(await importOriginal<MermaidDiagramModule>()),
  MermaidDiagram: ({ source }: { source: string }) => <pre>{source}</pre>,
}));
vi.mock('../markdown/HighlightedCode', async (importOriginal) => ({
  ...(await importOriginal<HighlightedCodeModule>()),
  HighlightedCode: ({ code }: { code: string }) => <>{code}</>,
}));

const { MarkdownContent } = await import('../markdown/MarkdownContent');

const BODY: WebImagesCardBody = {
  query: 'Senso-ji Asakusa',
  title: 'Day 1: Asakusa',
  images: [
    {
      imageUrl: 'https://www.japan-guide.com/g18/3001_11.jpg',
      sourceUrl: 'https://www.japan-guide.com/e/e3001.html',
      title: 'Sensoji (Asakusa Kannon Temple)',
      width: 832,
      height: 468,
    },
    {
      imageUrl: 'https://media.timeout.com/images/105639400/image.jpg',
      sourceUrl: 'https://www.timeout.com/tokyo/news/sensoji',
      title: 'Kaminarimon gate',
    },
  ],
};

beforeEach(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

describe('WebImageStrip', () => {
  it('shows no caption and keeps the row title as its accessible name', () => {
    const { container } = render(<WebImageStrip body={BODY} />);
    expect(screen.queryByText('Day 1: Asakusa')).toBeNull();
    expect(container.querySelector('figcaption')).toBeNull();
    expect(screen.getByRole('list', { name: 'Photos: Day 1: Asakusa' })).toBeTruthy();
  });

  it('names an untitled row by its query', () => {
    render(<WebImageStrip body={{ query: BODY.query, images: BODY.images }} />);
    expect(screen.getByRole('list', { name: 'Photos: Senso-ji Asakusa' })).toBeTruthy();
  });

  it('shows each photo lazily with its title as alt text and its source site linked', () => {
    render(<WebImageStrip body={BODY} />);
    const row = screen.getByRole('list', { name: /Day 1: Asakusa/ });
    const photos = within(row).getAllByRole('img');
    expect(photos.map((photo) => photo.getAttribute('alt'))).toEqual([
      'Sensoji (Asakusa Kannon Temple)',
      'Kaminarimon gate',
    ]);
    for (const photo of photos) {
      expect(photo.getAttribute('loading')).toBe('lazy');
      expect(photo.getAttribute('referrerpolicy')).toBe('no-referrer');
    }
    const source = within(row).getByRole('link', { name: 'japan-guide.com' });
    expect(source.getAttribute('href')).toBe('https://www.japan-guide.com/e/e3001.html');
    expect(source.getAttribute('rel')).toContain('noopener');
    expect(source.getAttribute('target')).toBe('_blank');
  });

  it('opens a larger view with a link to the source page', () => {
    render(<WebImageStrip body={BODY} />);
    fireEvent.click(screen.getByRole('button', { name: /View larger: Kaminarimon gate/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img', { name: 'Kaminarimon gate' })).toBeTruthy();
    expect(
      within(dialog).getByRole('link', { name: 'Visit timeout.com' }).getAttribute('href'),
    ).toBe('https://www.timeout.com/tokyo/news/sensoji');
  });

  it('drops a photo that fails to load and renders nothing once all have failed', () => {
    const { container } = render(<WebImageStrip body={BODY} />);
    for (const photo of screen.getAllByRole('img')) fireEvent.error(photo);
    expect(container.querySelector('[data-web-images]')).toBeNull();
  });

  it('never renders a stored image that is not https', () => {
    render(
      <WebImageStrip
        body={{
          ...BODY,
          images: [{ ...BODY.images[0]!, imageUrl: 'javascript:alert(1)' }, BODY.images[1]!],
        }}
      />,
    );
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('matches a placement line by any of its photo URLs only', () => {
    expect(webImageRowMatches(BODY, 'https://media.timeout.com/images/105639400/image.jpg')).toBe(
      true,
    );
    expect(webImageRowMatches(BODY, 'https://elsewhere.example/x.jpg')).toBe(false);
    expect(webImageRowMatches(BODY, 'not a url')).toBe(false);
  });
});

describe('placing a row inside an answer', () => {
  const renderRow: AnswerImageRenderer = ({ src }) =>
    webImageRowMatches(BODY, src) ? (
      <div data-placed-row="">
        <WebImageStrip body={BODY} />
      </div>
    ) : undefined;

  it('renders the row where the answer names one of its photos, outside any paragraph', () => {
    const { container } = render(
      <AnswerImageRendererContext.Provider value={renderRow}>
        <MarkdownContent
          content={
            '## Day 1\n\nMorning at Senso-ji.\n\n![Day 1: Asakusa](https://www.japan-guide.com/g18/3001_11.jpg)\n\n## Day 2\n\nShibuya.'
          }
        />
      </AnswerImageRendererContext.Provider>,
    );
    const placed = container.querySelector('[data-placed-row]');
    expect(placed).not.toBeNull();
    expect(placed?.closest('p')).toBeNull();
    const headings = [...container.querySelectorAll('h2')];
    expect(
      headings[0]!.compareDocumentPosition(placed!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      placed!.compareDocumentPosition(headings[1]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('leaves an image the renderer does not claim to the ordinary image path', () => {
    const { container } = render(
      <AnswerImageRendererContext.Provider value={renderRow}>
        <MarkdownContent content={'![Other](https://elsewhere.example/x.jpg)'} />
      </AnswerImageRendererContext.Provider>,
    );
    expect(container.querySelector('[data-placed-row]')).toBeNull();
  });
});
