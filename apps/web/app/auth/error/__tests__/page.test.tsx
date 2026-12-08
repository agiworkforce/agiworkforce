import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';

const query = vi.hoisted(() => ({ value: '' }));

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useSearchParams: () => new URLSearchParams(query.value),
  usePathname: () => '/auth/error',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({ MarketingFooter: () => null }));

import AuthErrorPage from '../page';
import { GET as retiredCallback } from '../../callback/route';
import { AUTH_ERROR_COPY } from '../auth-error-codes';
type NavigationModule = typeof import('next/navigation');

const PLANTED = 'Your account is locked. Call +1 555 0100 to restore access';

describe('/auth/error', () => {
  beforeEach(() => {
    query.value = '';
  });

  it('never shows query text as error detail', async () => {
    query.value = new URLSearchParams({
      error: PLANTED,
      error_description: `${PLANTED} now`,
    }).toString();
    const { container } = render(<AuthErrorPage />);

    expect(await screen.findByText('No additional details available.')).toBeInTheDocument();
    expect(container.textContent).not.toContain('Call +1 555 0100');
  });

  it('explains a known code with its own copy, whatever the description says', async () => {
    query.value = new URLSearchParams({
      error: 'auth_route_removed',
      error_description: PLANTED,
    }).toString();
    const { container } = render(<AuthErrorPage />);

    expect(await screen.findByText(AUTH_ERROR_COPY.auth_route_removed)).toBeInTheDocument();
    expect(container.textContent).not.toContain('Call +1 555 0100');
  });

  it('the retired callback sends only a code', async () => {
    const response = await retiredCallback(new NextRequest('http://localhost:3000/auth/callback'));
    const location = new URL(response.headers.get('location') ?? '');

    expect(location.pathname).toBe('/auth/error');
    expect([...location.searchParams.keys()]).toEqual(['error']);
    expect(location.searchParams.get('error')).toBe('auth_route_removed');
  });
});
