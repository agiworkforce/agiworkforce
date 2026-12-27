import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

type SonnerModule = typeof import('sonner');
type IdentityModule = typeof import('@/lib/server/identity');
type AuthFlowModule = typeof import('@/features/auth/AuthFlow');
type NavigationModule = typeof import('next/navigation');
type LandingModule = typeof import('@/features/marketing/components/MarketingLanding');

vi.mock('sonner', async (importOriginal) => {
  const original = await importOriginal<SonnerModule>();
  return { ...original, toast: Object.assign(vi.fn(), original.toast, { info: vi.fn() }) };
});
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => router,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getRequestIdentity: async () => ({ subject: null }),
}));
vi.mock('@/features/auth/AuthFlow', async (importOriginal) => ({
  ...(await importOriginal<AuthFlowModule>()),
  AuthFlow: () => null,
}));
vi.mock('@/features/marketing/components/MarketingLanding', async (importOriginal) => ({
  ...(await importOriginal<LandingModule>()),
  MarketingLanding: () => null,
}));

import { toast } from 'sonner';
import { endedSessionNotice } from '@shared/lib/ended-session-notice';
import { AuthEntryScreen } from '../login/AuthEntryScreen';
import AgiCodePage from '../agi-code/page';
import AgiWorkPage from '../agi-work/page';
import Home from '../page';
import {
  noteSessionEndedWhileShown,
  takeSessionEndedWhileShown,
} from '@shared/stores/session-note';

const KEPT_WORK = JSON.stringify({
  ownerId: 'user-1',
  endedAt: Date.now() - 60_000,
  seenAt: Date.now() - 60_000,
  entries: { 'agi.artifact-draft:a1': 'half a sentence' },
});

const PAGES: ReadonlyArray<[string, () => ReactNode | Promise<ReactNode>]> = [
  ['home page', () => Home()],
  ['sign-in page', () => AuthEntryScreen({ params: {} })],
];

async function open(page: () => ReactNode | Promise<ReactNode>) {
  const shown = await page();
  render(<>{shown}</>);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

beforeEach(() => {
  vi.mocked(toast.info).mockClear();
  router.replace.mockClear();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it.each(PAGES)(
  'the %s says why the person was signed out and what was kept',
  async (_name, page) => {
    endedSessionNotice('agi.notice.signed-out-inactivity').keep(String(Date.now()), 'session-1');
    localStorage.setItem('agi.unsent-work-kept:v1', KEPT_WORK);
    await open(page);
    expect(toast.info).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^Signed out due to inactivity\. Anything you had not sent stays on this device for 7 days/,
      ),
      expect.objectContaining({ duration: Infinity }),
    );
  },
);

it.each(PAGES)('the %s says nothing of it to anybody else', async (_name, page) => {
  await open(page);
  expect(toast.info).not.toHaveBeenCalled();
});

it.each([
  ['/', () => Home()],
  ['/agi-work', () => AgiWorkPage()],
  ['/agi-code', () => AgiCodePage()],
])('%s sends a chat whose session was ended elsewhere on to sign-in', async (address, page) => {
  window.history.replaceState(null, '', address);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  noteSessionEndedWhileShown();
  await open(page);
  expect(router.replace).toHaveBeenCalledExactlyOnceWith(
    `/login?redirectTo=${encodeURIComponent(address)}`,
  );
  takeSessionEndedWhileShown();
});
