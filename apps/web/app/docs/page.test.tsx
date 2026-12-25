import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { docsSections } from '@/features/docs/site/docs-site';
import DocsPage from './page';

vi.mock('@shared/components/layout/Header', () => ({
  Header: () => <header>AGI navigation</header>,
}));

vi.mock('@/features/site/components/SiteFooter', () => ({
  SiteFooter: () => <footer>AGI footer</footer>,
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  usePathname: () => '/docs',
}));

describe('DocsPage', () => {
  it('lists every docs section with links to its pages, separate from the help center', async () => {
    const { container } = render(await DocsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole('heading', { level: 1, name: 'Documentation' })).toBeVisible();
    expect(container.querySelector('[data-site="page"] main h1')).toHaveTextContent(
      'Documentation',
    );
    expect(
      screen.getAllByRole('navigation', { name: 'Documentation pages' }).length,
    ).toBeGreaterThan(0);
    const main = within(screen.getByRole('main'));
    for (const section of docsSections()) {
      expect(main.getByRole('heading', { level: 2, name: section.label })).toBeVisible();
    }
    expect(main.getByRole('link', { name: /^Get started on the web/ })).toHaveAttribute(
      'href',
      '/docs/get-started/web',
    );
    expect(main.getByRole('link', { name: /help center/ })).toHaveAttribute('href', '/help');
    expect(main.getByRole('link', { name: 'llms.txt' })).toHaveAttribute('href', '/docs/llms.txt');
    expect(screen.getByRole('contentinfo')).toHaveTextContent('AGI footer');
  });

  it('marks the overview as the current page in the navigation', async () => {
    render(await DocsPage({ searchParams: Promise.resolve({}) }));

    const current = screen
      .getAllByRole('link', { name: 'Overview' })
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.length).toBeGreaterThan(0);
    current.forEach((link) => expect(link).toHaveAttribute('href', '/docs'));
  });
});
