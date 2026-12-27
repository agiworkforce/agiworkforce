import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSessionReverification } from '@/lib/identity/client';
import { MessengerSession } from '../components/MessengerSession';
import { SupportWidgetEntry } from '../components/SupportWidgetEntry';
import { SupportWidgetMount } from '../components/SupportWidgetMount';
import {
  getMessengerState,
  openSupportMessenger,
  resetMessengerStateForTests,
} from '../lib/messenger-store';

type CsrfModule = typeof import('@/lib/client/csrf');
type HostModule = typeof import('@/features/desktop-host/lib/host');
type NavigationModule = typeof import('next/navigation');
type TokenModule = typeof import('@/lib/identity/token');

const identity = vi.hoisted(() => ({
  renew: vi.fn<() => Promise<'renewed' | 'ended' | 'unknown'>>(),
}));
vi.mock('@/lib/identity/token', async (importOriginal) => ({
  ...(await importOriginal<TokenModule>()),
  renewIdentitySession: identity.renew,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: HeadersInit = {}) => Promise.resolve(headers),
}));
vi.mock('@/features/desktop-host/lib/host', async (importOriginal) => ({
  ...(await importOriginal<HostModule>()),
  isDesktopHost: () => false,
}));
const page = vi.hoisted(() => ({ path: '/support' }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  usePathname: () => page.path,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const CONVERSATION = {
  id: 'conv-1',
  referenceId: 'S-1',
  title: null,
  status: 'active',
  handler: 'human_requested',
  createdAt: '2026-12-13T10:00:00.000Z',
  lastActivityAt: '2026-12-13T10:00:00.000Z',
  lastSeq: 1,
  case: null,
  assistantPending: false,
};
const WORDS = 'I was charged twice';
const THREAD = {
  conversation: CONVERSATION,
  messages: [
    {
      seq: 1,
      author: 'user',
      kind: 'message',
      eventType: null,
      authorDisplayName: null,
      clientMessageId: 'client-id-1',
      createdAt: CONVERSATION.createdAt,
      payload: {},
      body: WORDS,
    },
  ],
  nextAfter: 1,
  hasMore: false,
  pollIntervalMs: 4_000,
};
const NOT_AVAILABLE = 'This conversation is no longer available.';
const SIGN_IN = 'Sign in to see your conversations';

/** The session the browser's cookies name, and whether the server still takes it. */
const session = { account: null as string | null, expired: false };

function writeCookies(): void {
  if (session.account === null) {
    document.cookie = '__client_uat=; path=/; max-age=0';
    document.cookie = '__session=; path=/; max-age=0';
    return;
  }
  const exp = Date.now() / 1000 + (session.expired ? -60 : 3_600);
  document.cookie = '__client_uat=1700000000; path=/';
  document.cookie = `__session=h.${btoa(JSON.stringify({ sub: session.account, exp }))}.s; path=/`;
}
function signIn(account: string): void {
  Object.assign(session, { account, expired: false });
  writeCookies();
}
function expireToken(): void {
  session.expired = true;
  writeCookies();
}
function endSession(): void {
  Object.assign(session, { account: null, expired: false });
  writeCookies();
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

let serverDown = false;
let listed: unknown[] = [];
let listGate: Promise<void> = Promise.resolve();
/** Answers as the support routes do: an expired session is a visitor, not a 401. */
function installServer(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const asker = session.expired ? null : session.account;
      if (url.includes('/api/support/account/context')) return json({}, asker ? 200 : 401);
      if (serverDown) return json({}, 503);
      if (url.endsWith('/claimable')) {
        return asker ? json({ conversations: [] }) : json({}, 401);
      }
      if (url.startsWith('/api/support/conversations/conv-1')) {
        return asker === 'user_a' ? json(THREAD) : json({ error: { code: 'NOT_FOUND' } }, 404);
      }
      await listGate;
      return json({ conversations: asker === 'user_a' ? listed : [], nextCursor: null });
    }),
  );
}

const lookAgain = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(50);
  });

let today = Date.parse('2026-12-27T10:00:00.000Z');
/** React writes a script once per address and page, so every case has an address of its own. */
const signInHost = () => `clerk-${String(today)}.invalid`;
const loaderTag = () =>
  document.querySelector<HTMLScriptElement>(`script[data-clerk-js-script][src*="${signInHost()}"]`);

describe('the session behind an open support conversation', () => {
  beforeEach(() => {
    today += 24 * 60 * 60_000;
    vi.useFakeTimers({ shouldAdvanceTime: true, now: today });
    vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', `pk_test_${btoa(`${signInHost()}$`)}`);
    resetMessengerStateForTests();
    window.localStorage.clear();
    window.history.pushState({}, '', '/support');
    page.path = '/support';
    serverDown = false;
    listed = [];
    listGate = Promise.resolve();
    endSession();
    installServer();
    identity.renew.mockReset().mockImplementation(async () => {
      if (session.account === null) return 'ended';
      session.expired = false;
      writeCookies();
      return 'renewed';
    });
  });

  afterEach(() => {
    endSession();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    window.history.pushState({}, '', '/');
  });

  async function openOn(conversationId: string) {
    act(() => openSupportMessenger({ conversationId }));
    render(<SupportWidgetMount launcher />);
    expect(await screen.findByText(WORDS)).toBeInTheDocument();
  }

  it('stays while the token expires again and again under a signed-in customer', async () => {
    signIn('user_a');
    await openOn('conv-1');
    for (let minute = 0; minute < 3; minute += 1) {
      expireToken();
      await lookAgain();
      expect(screen.getByText(WORDS)).toBeInTheDocument();
      expect(screen.queryByText(NOT_AVAILABLE)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: SIGN_IN })).not.toBeInTheDocument();
    }
    expect(identity.renew).toHaveBeenCalledTimes(3);
  });

  it('is found again after a reload that comes with an expired token', async () => {
    signIn('user_a');
    expireToken();
    await openOn('conv-1');
  });

  it('stays, and says why no reply comes, while the session cannot be asked about', async () => {
    signIn('user_a');
    await openOn('conv-1');
    identity.renew.mockResolvedValue('unknown');
    expireToken();
    await lookAgain();
    expect(await screen.findByText(/Support could not be reached just now/u)).toBeInTheDocument();
    expect(screen.getByText(WORDS)).toBeInTheDocument();
    expect(screen.queryByText(NOT_AVAILABLE)).not.toBeInTheDocument();
  });

  it('goes when another account has the browser, also when nothing can be renewed', async () => {
    signIn('user_a');
    await openOn('conv-1');
    identity.renew.mockResolvedValue('unknown');
    signIn('user_b');
    await lookAgain();
    expect(await screen.findByText(NOT_AVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
  });

  it('goes when another account has the browser and the server cannot say so', async () => {
    signIn('user_a');
    await openOn('conv-1');
    serverDown = true;
    await lookAgain();
    expect(screen.getByText(WORDS)).toBeInTheDocument();
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .type(screen.getByRole('textbox', { name: 'Message support' }), 'On my other card{Enter}');
    expect(await screen.findByText('On my other card')).toBeInTheDocument();

    signIn('user_b');
    await lookAgain();
    await waitFor(() => expect(screen.queryByText(WORDS)).not.toBeInTheDocument());
    expect(screen.queryByText('On my other card')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('takes the list of an account away as well, also when it was read behind a conversation', async () => {
    signIn('user_a');
    listed.push({ ...CONVERSATION, title: 'Refund', lastMessagePreview: WORDS });
    act(() => openSupportMessenger());
    render(<SupportWidgetMount launcher />);
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(await screen.findByRole('button', { name: /Refund/u }));
    expect(await screen.findByText(WORDS)).toBeInTheDocument();

    signIn('user_b');
    let answer = () => {};
    listGate = new Promise((resolve) => (answer = () => resolve()));
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Back to support home' }));
    expect(await screen.findByText('Loading your conversations')).toBeInTheDocument();
    expect(screen.queryByText('Refund')).not.toBeInTheDocument();
    answer();
    await screen.findByText('How can we help?');
    expect(screen.queryByText('Refund')).not.toBeInTheDocument();
  });

  it('goes when the session is over, with a way to sign in that leads back to it', async () => {
    window.history.pushState({}, '', '/support?topic=billing');
    signIn('user_a');
    await openOn('conv-1');
    endSession();
    await lookAgain();
    const link = await screen.findByRole('link', { name: SIGN_IN });
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
    const target = new URL(link.getAttribute('href') ?? '', window.location.origin);
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('redirectTo')).toBe(
      '/support?topic=billing&support-conversation=conv-1',
    );
  });

  it.each(['/support', '/docs/start'])(
    'opens on the conversation again on %s after signing in, and clears the address',
    async (path) => {
      page.path = path;
      window.history.pushState({}, '', `${path}?topic=billing&support-conversation=conv-1`);
      signIn('user_a');
      render(<SupportWidgetEntry />);
      expect(await screen.findByText(WORDS)).toBeInTheDocument();
      expect(getMessengerState().view).toEqual({ kind: 'conversation', conversationId: 'conv-1' });
      expect(window.location.search).toBe('?topic=billing');
    },
  );

  it('shows nothing of it to another account that signs in from there', async () => {
    window.history.pushState({}, '', '/support?support-conversation=conv-1');
    signIn('user_b');
    render(<SupportWidgetEntry />);
    expect(await screen.findByText(NOT_AVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
  });

  describe('the sign-in client on a public page', () => {
    const settle = () => act(() => vi.advanceTimersByTimeAsync(200));

    it('is not loaded for a visitor, with the messenger closed or open', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<SupportWidgetMount launcher nonce="page-nonce" />);
      await user.click(screen.getByRole('button', { name: /open product support/i }));
      await screen.findByText('How can we help?');
      await settle();
      expect(loaderTag()).toBeNull();
      expect(identity.renew).not.toHaveBeenCalled();
    });

    it('is loaded for a signed-in customer once the messenger is open, not before', async () => {
      signIn('user_a');
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<SupportWidgetMount launcher nonce="page-nonce" />);
      await settle();
      expect(loaderTag()).toBeNull();
      await user.click(screen.getByRole('button', { name: /open product support/i }));
      await waitFor(() => expect(loaderTag()).not.toBeNull());
      expect(loaderTag()?.nonce).toBe('page-nonce');
    });

    it('is there for the prompt that asks a customer to confirm it is them', async () => {
      function Prompt() {
        const { requiredLevel } = useSessionReverification();
        return <p>{typeof requiredLevel === 'function' ? 'Confirm it is you' : ''}</p>;
      }
      signIn('user_a');
      render(
        <MessengerSession nonce="">
          <Prompt />
        </MessengerSession>,
      );
      expect(await screen.findByText('Confirm it is you')).toBeInTheDocument();
    });
  });
});
