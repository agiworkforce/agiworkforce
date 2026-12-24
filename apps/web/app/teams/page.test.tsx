import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type ReactModule = typeof import('react');

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<ReactModule>()),
  ViewTransition: ({ children }: { children: unknown }) => children,
}));
vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/site/components/SiteFooter', () => ({ SiteFooter: () => null }));

import TeamsPage from './page';

describe('TeamsPage', () => {
  it('routes Team buyers to self-serve seat selection while keeping Enterprise sales separate', () => {
    render(<TeamsPage />);

    expect(screen.getByRole('link', { name: 'Choose Team seats' })).toHaveAttribute(
      'href',
      '/pricing#pricing-team-title',
    );
    expect(screen.getByRole('link', { name: 'Start with 2 seats' })).toHaveAttribute(
      'href',
      '/pricing#pricing-team-title',
    );
    expect(screen.getAllByRole('link', { name: 'Enterprise sales' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Team & Enterprise access/i })).toBeNull();
  });
});
