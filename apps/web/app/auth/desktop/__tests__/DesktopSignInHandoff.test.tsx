import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';

type IdentityClientModule = typeof import('@/lib/identity/client');
type CsrfModule = typeof import('@/lib/client/csrf');

const session = vi.hoisted(() => ({ value: { isLoaded: true, isSignedIn: true } }));

vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useSession: () => session.value,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit) => headers,
}));

import { DesktopSignInHandoff } from '../DesktopSignInHandoff';

// Regression for desktop VQ-7: the hand-off page said "Return to Desktop" and
// "open Desktop" instead of naming the product, over three lines of 14px text.
describe('desktop sign-in hand-off page', () => {
  beforeEach(() => {
    session.value = { isLoaded: true, isSignedIn: true };
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
  });

  it('names the product in the heading and the one line under it', () => {
    render(<DesktopSignInHandoff challenge="c-1" />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: `Open ${PRODUCT_NAMES.desktop} to finish signing in`,
      }),
    ).toBeVisible();
    expect(
      screen.getByText(`Allow your browser to open ${PRODUCT_NAMES.desktop}, then close this tab.`),
    ).toBeVisible();
    expect(screen.queryByText(/Return to Desktop/)).toBeNull();
  });

  it('draws its progress line at body size, not small text', () => {
    render(<DesktopSignInHandoff challenge="c-1" />);

    const status = screen.getByText('Preparing your sign-in').parentElement!;
    expect(status.className).toContain('text-base');
    expect(status.className).not.toContain('text-sm');
  });
});
