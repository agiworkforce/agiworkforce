import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/help',
  notFound: () => {
    throw new Error('not found');
  },
}));
vi.mock('@shared/components/agi/AgiMark', () => ({ AgiMark: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({
  MarketingFooter: () => null,
}));

import { supportCollectionIndex } from '../collections';
import HelpCollectionPage from '../collections/[id]/page';

describe('the help collection page', () => {
  it('shows the site header menus and every collection beside the one being read', async () => {
    const [collection] = supportCollectionIndex().collections;
    expect(collection).toBeDefined();
    render(await HelpCollectionPage({ params: Promise.resolve({ id: collection?.id ?? '' }) }));

    const primary = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(primary)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Products', 'Solutions', 'Resources']);

    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
    const others = within(screen.getByRole('navigation', { name: 'All collections' }));
    expect(others.getByRole('link', { name: 'All collections' })).toHaveAttribute(
      'href',
      '/help#collections',
    );
    expect(others.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      supportCollectionIndex().collections.map((entry) => entry.label),
    );
    expect(others.getByRole('link', { name: collection?.label })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
