import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';

type IdentityClientModule = typeof import('@/lib/identity/client');
type CsrfModule = typeof import('@/lib/client/csrf');

const csrf = vi.hoisted(() => ({ clear: vi.fn() }));
const session = vi.hoisted(() => ({ value: { isLoaded: true, isSignedIn: true } }));

vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useSession: () => session.value,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit) => headers,
  clearCsrfToken: csrf.clear,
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

describe('desktop sign-in hand-off once the session has ended', () => {
  const SIGN_IN = '/login?redirectTo=%2Fauth%2Fdesktop%3Fchallenge%3Dc-1';
  const assign = vi.fn();
  const fetchMock = vi.fn<typeof fetch>();
  const OPEN = { name: `Open ${PRODUCT_NAMES.desktop}` };

  function answer(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), { status });
  }

  const staleToken = () =>
    answer(403, { error: 'Invalid or missing CSRF token', code: 'CSRF_VALIDATION_FAILED' });

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    session.value = { isLoaded: true, isSignedIn: true };
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('location', { ...window.location, assign });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('goes to sign-in from the button when the browser knows it is signed out', async () => {
    fetchMock.mockResolvedValue(answer(503, { error: 'Try again in a moment.' }));
    const view = render(<DesktopSignInHandoff challenge="c-1" />);
    await screen.findByRole('button', OPEN);
    session.value = { isLoaded: true, isSignedIn: false };
    view.rerender(<DesktopSignInHandoff challenge="c-1" />);

    fireEvent.click(screen.getByRole('button', OPEN));

    await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith(SIGN_IN));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('goes to sign-in when only the server knows, and never shows the token refusal', async () => {
    fetchMock
      .mockResolvedValueOnce(staleToken())
      .mockResolvedValueOnce(answer(401, { error: { message: 'Not signed in' } }));
    render(<DesktopSignInHandoff challenge="c-1" />);

    await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith(SIGN_IN));
    expect(csrf.clear).toHaveBeenCalledOnce();
    expect(screen.queryByText(/CSRF/)).toBeNull();
  });

  it('asks once more with a new token when the session is still good', async () => {
    fetchMock.mockResolvedValueOnce(staleToken()).mockResolvedValueOnce(answer(200, { code: 'g' }));
    render(<DesktopSignInHandoff challenge="c-1" />);

    await screen.findByRole('button', OPEN);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(assign).toHaveBeenCalledOnce();
    expect(assign.mock.calls[0]![0]).not.toContain('/login');
  });
});
