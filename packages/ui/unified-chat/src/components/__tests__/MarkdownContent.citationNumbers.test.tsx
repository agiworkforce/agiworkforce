import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { MarkdownContent } from '../markdown/MarkdownContent';

afterEach(cleanup);

/** In arrival order; each carries the number the model saw it under. */
const numbered = [
  { url: 'https://store.google.com/product/pixel_10_pro', title: 'Pixel 10 Pro', citationIndex: 1 },
  {
    url: 'https://www.bestbuy.com/product/iphone-17-pro',
    title: 'Best Buy iPhone',
    citationIndex: 2,
  },
  {
    url: 'https://www.apple.com/newsroom/iphone-17-pro/',
    title: 'Apple newsroom',
    citationIndex: 7,
  },
  {
    url: 'https://store.google.com/product/pixel_10_pro_specs',
    title: 'Pixel specs',
    citationIndex: 4,
  },
  { url: 'https://www.verizon.com/iphone-17-pro', title: 'Verizon iPhone', citationIndex: 5 },
  { url: 'https://store.google.com/config/pixel_10_pro', title: 'Pixel config', citationIndex: 6 },
  { url: 'https://store.google.com/us/config/pixel', title: 'Pixel US config', citationIndex: 8 },
];

describe('a citation chip opens the source the model numbered', () => {
  it('draws [7] as the source stored under 7, not the seventh entry of the list', () => {
    render(<MarkdownContent content="Apple A19 Pro [7]." citations={numbered} />);
    const link = screen.getByRole('link', { name: 'Source 7: Apple newsroom' });
    expect(link.getAttribute('href')).toBe('https://www.apple.com/newsroom/iphone-17-pro/');
  });

  it('draws a number past the length of a stored list that skips numbers', () => {
    const row = [
      {
        url: 'https://everymac.com/iphone-17-pro-us',
        title: 'EveryMac iPhone 17 Pro',
        citationIndex: 22,
      },
      {
        url: 'https://store.google.com/product/pixel_10_pro',
        title: 'Pixel 10 Pro',
        citationIndex: 1,
      },
    ];
    render(<MarkdownContent content="4,252 mAh [22]." citations={row} />);
    expect(screen.getByRole('link', { name: 'Source 22: EveryMac iPhone 17 Pro' })).toBeTruthy();
  });

  it('draws no chip for a number no stored source carries', () => {
    const { container } = render(
      <MarkdownContent content="Battery rated by the maker [3]." citations={numbered} />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.textContent).not.toContain('google');
  });

  it('drops the unknown number from a group and keeps the known one', () => {
    render(<MarkdownContent content="Both phones [3][7]." citations={numbered} />);
    expect(screen.getByRole('link', { name: 'Source 7: Apple newsroom' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Source 3:/ })).toBeNull();
  });
});
