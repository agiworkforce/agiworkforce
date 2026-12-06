import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CircleAlert } from 'lucide-react';

import { ProductNoticeCard } from '../ProductNotice';

const MESSAGE = 'Some requests may fail right now. We are working on it.';

function measureText({
  scrollHeight,
  clientHeight,
}: {
  scrollHeight: number;
  clientHeight: number;
}) {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(scrollHeight);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(clientHeight);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ProductNoticeCard', () => {
  it('shows the whole message in text, never only in a tooltip', () => {
    measureText({ scrollHeight: 40, clientHeight: 40 });
    render(<ProductNoticeCard icon={CircleAlert} tone="warning" message={MESSAGE} />);

    const message = screen.getByText(MESSAGE);
    expect(message.getAttribute('title')).toBeNull();
    expect(message.className).not.toContain('truncate');
    expect(message.className).toContain('line-clamp-2');
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('offers the rest of a message longer than two lines and gives it back on request', () => {
    measureText({ scrollHeight: 80, clientHeight: 40 });
    render(<ProductNoticeCard icon={CircleAlert} tone="warning" message={MESSAGE} />);

    const more = screen.getByRole('button', { name: 'Show more' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);

    const less = screen.getByRole('button', { name: 'Show less' });
    expect(less.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(MESSAGE).className).not.toContain('line-clamp-2');
    fireEvent.click(less);
    expect(screen.getByText(MESSAGE).className).toContain('line-clamp-2');
  });
});
