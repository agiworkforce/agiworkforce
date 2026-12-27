import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const preload = vi.hoisted(() => vi.fn());
vi.mock('../../lib/preload-transcript-markdown', () => ({
  preloadTranscriptMarkdown: preload,
  preloadTranscriptMarkdownWhenIdle: vi.fn(() => () => undefined),
}));

const { loadMarkdownContent } = await import('./transcript-markdown');
const Drawn = ({ content }: { content: string }) => <strong>{content}</strong>;

beforeEach(() => {
  vi.useFakeTimers();
  preload.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the text of a message whose code could not be fetched', () => {
  it('is shown as it was written, and drawn once the connection is back', async () => {
    preload.mockResolvedValue(null);
    const Text = await loadMarkdownContent();
    render(<Text content={'my first\nlong **question**'} />);
    expect(screen.getByText(/long \*\*question\*\*/u).tagName).toBe('DIV');

    preload.mockResolvedValue({ MarkdownContent: Drawn });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByText(/long \*\*question\*\*/u).tagName).toBe('STRONG');
  });

  it('is drawn at once when the code is there', async () => {
    preload.mockResolvedValue({ MarkdownContent: Drawn });
    expect(await loadMarkdownContent()).toBe(Drawn);
  });
});
