import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

type NavigationModule = typeof import('next/navigation');
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => router,
}));

import { subscribeToClerkSessionChange } from '@/lib/clerk-session';
import { noteLoggedOutByPerson } from '@shared/stores/kept-unsent-work';
import {
  noteSessionEndedWhileShown,
  noteSignedInAccount,
  takeSessionEndedWhileShown,
} from '@shared/stores/session-note';
import { EndedSessionSignIn } from '../EndedSessionSignIn';

const signOutCookies = () => {
  document.cookie = '__client_uat=; path=/; max-age=0';
};

beforeEach(() => {
  router.replace.mockClear();
  window.history.replaceState(null, '', '/agi-work?m=1');
  noteSignedInAccount('user-1');
});

afterEach(() => {
  cleanup();
  signOutCookies();
  takeSessionEndedWhileShown();
  localStorage.clear();
});

it('leaves a visitor on the page', () => {
  render(<EndedSessionSignIn />);
  expect(router.replace).not.toHaveBeenCalled();
});

it('goes on to the sign-in page, which still has to say that the session ended', () => {
  noteSessionEndedWhileShown();
  render(<EndedSessionSignIn />);
  expect(router.replace).toHaveBeenCalledExactlyOnceWith('/login?redirectTo=%2Fagi-work%3Fm%3D1');
  expect(takeSessionEndedWhileShown()).toBe(true);
});

it('asks for the end at once when nobody has noticed it yet', () => {
  document.cookie = '__client_uat=1760000000; path=/';
  const stop = subscribeToClerkSessionChange(() => undefined);
  window.dispatchEvent(new Event('focus'));
  // What the account store of the page that was here does when it hears of the end.
  const stopStore = subscribeToClerkSessionChange(noteSessionEndedWhileShown);
  signOutCookies();
  render(<EndedSessionSignIn />);
  expect(router.replace).toHaveBeenCalledOnce();
  stop();
  stopStore();
});

it('goes on when the end is noticed after the page has opened', () => {
  render(<EndedSessionSignIn />);
  act(() => noteSessionEndedWhileShown());
  expect(router.replace).toHaveBeenCalledOnce();
});

it('stays after a log out by the person', () => {
  render(<EndedSessionSignIn />);
  noteLoggedOutByPerson('user-1', 'session-1');
  act(() => noteSessionEndedWhileShown());
  expect(router.replace).not.toHaveBeenCalled();
});
