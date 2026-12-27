import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CitationPill } from '../CitationPill';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CitationPill · citation urls that are not http(s)', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['host-less', 'example.com/page'],
  ])('renders a %s citation as plain text that opens nothing and draws no favicon', (_, url) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { container } = render(
      <CitationPill citation={{ id: 'c1', url, title: 'Refused source' }} />,
    );

    expect(screen.getByText('Refused source').textContent).toBe('Refused source');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    fireEvent.click(screen.getByText('Refused source'));
    expect(open).not.toHaveBeenCalled();
  });

  it('opens an https citation at its address as written', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { container } = render(
      <CitationPill
        citation={{ id: 'c2', url: 'https://example.org/report?id=7', title: 'Safe source' }}
      />,
    );
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/api/favicon?domain=example.org',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open citation: Safe source' }));
    expect(open).toHaveBeenCalledWith(
      'https://example.org/report?id=7',
      '_blank',
      'noopener,noreferrer',
    );
  });
});
