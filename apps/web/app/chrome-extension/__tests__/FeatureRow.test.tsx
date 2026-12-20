import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureRow } from '../FeatureRow';

const ITEM = {
  meta: 'Summaries',
  title: 'Get the gist of any page',
  body: 'AGI summarizes the tab you are reading when you ask.',
  image: {
    src: { src: '/page-summary.png', width: 1280, height: 800 },
    alt: 'A policy page beside the AGI side panel summarizing it.',
  },
};

describe('a Chrome page feature row', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
  });

  it('pairs a titled description with the real screenshot it describes', () => {
    render(<FeatureRow item={ITEM} flipped={false} />);

    const row = screen.getByRole('article');
    expect(screen.getByRole('heading', { level: 3, name: ITEM.title })).toBeInTheDocument();
    expect(row).toHaveTextContent(ITEM.body);
    const shot = screen.getByRole('img', { name: ITEM.image.alt });
    expect(shot).toHaveAttribute('width', '1280');
    expect(shot).toHaveAttribute('height', '800');
  });

  it('marks every other row so its screenshot sits on the other side', () => {
    const { rerender } = render(<FeatureRow item={ITEM} flipped={false} />);
    const plain = screen.getByRole('article').className;
    rerender(<FeatureRow item={ITEM} flipped />);
    expect(screen.getByRole('article').className).not.toBe(plain);
  });
});
