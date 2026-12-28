import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Header } from './Header';
import { noteLoggedOut, SESSION_OVER_KEY } from '@shared/stores/session-over';
import { PRODUCT_BRAND } from '@agiworkforce/types';

function clearCookies() {
  document.cookie.split(';').forEach((entry) => {
    const name = entry.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });
}

describe('Header', () => {
  afterEach(() => {
    clearCookies();
    localStorage.clear();
  });

  it('renders the system marketing header with primary navigation and sign-in actions', () => {
    render(<Header />);

    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Try chat' })).toHaveAttribute(
      'href',
      '/login?redirectTo=%2F',
    );
  });

  it('shows no navigation in the minimal variant', () => {
    render(<Header minimal />);

    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Try chat' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: PRODUCT_BRAND })).toHaveAttribute('href', '/');
  });

  it('flips the actions to Open chat once a signed-in session cookie is read', async () => {
    document.cookie = '__client_uat=1700000000';

    render(<Header />);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Open chat' })).toHaveAttribute('href', '/chat');
    });
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Try chat' })).not.toBeInTheDocument();
  });

  it('follows the session while the page is open, whichever tab ends or starts it', async () => {
    const lookAgain = () => act(async () => void window.dispatchEvent(new Event('focus')));
    const token = `h.${btoa(JSON.stringify({ sub: 'user-a', sid: 'session-a' }))}.s`;
    document.cookie = '__client_uat=1700000000; path=/';
    document.cookie = `__session=${token}; path=/`;
    render(<Header />);
    expect(screen.getByRole('link', { name: 'Open chat' })).toBeInTheDocument();

    noteLoggedOut('session-a');
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: SESSION_OVER_KEY, storageArea: localStorage }),
      );
    });
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    clearCookies();
    await lookAgain();
    expect(screen.getByRole('link', { name: 'Try chat' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open chat' })).not.toBeInTheDocument();

    document.cookie = '__client_uat=1700000001; path=/';
    await lookAgain();
    expect(screen.getByRole('link', { name: 'Open chat' })).toBeInTheDocument();
  });

  it('does not treat an anonymous clerk dev-browser cookie as signed in', async () => {
    document.cookie = '__clerk_db_jwt=anonymous-dev-browser-token';

    render(<Header />);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Open chat' })).not.toBeInTheDocument();
  });
});
