import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSessionReverification } from '@/lib/identity/client';
import { MessengerSession } from '../components/MessengerSession';
import { SupportWidgetEntry } from '../components/SupportWidgetEntry';
import { SupportWidgetMount } from '../components/SupportWidgetMount';
import { useSupportConversations } from '../hooks/useSupportConversations';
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
const session = { account: null as string | null, expired: false, readable: true, signIns: 0 };

function writeCookies(): void {
  if (session.account === null) {
    document.cookie = '__client_uat=; path=/; max-age=0';
    document.cookie = '__session=; path=/; max-age=0';
    return;
  }
  const exp = Date.now() / 1000 + (session.expired ? -60 : 3_600);
  document.cookie = `__client_uat=${1_700_000_000 + session.signIns}; path=/`;
  document.cookie = session.readable
    ? `__session=h.${btoa(JSON.stringify({ sub: session.account, exp }))}.s; path=/`
    : '__session=unreadable; path=/';
}
function signIn(account: string): void {
  Object.assign(session, {
    account,
    expired: false,
    readable: true,
    signIns: session.signIns + 1,
  });
  writeCookies();
}
/** Somebody is signed in, and nothing in the browser says who. */
function signInUnread(account: string): void {
  signIn(account);
  Object.assign(session, { expired: true, readable: false });
  writeCookies();
}
/** The token of that same sign-in arrives. */
function readToken(): void {
  Object.assign(session, { expired: false, readable: true });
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
let threadGate: Promise<void> = Promise.resolve();
let older: Record<string, unknown[]> = {};
/** Whom the server took each request that writes something for. */
let written: { url: string; asker: string | null; body: unknown }[] = [];
/** Answers as the support routes do: an expired session is a visitor, not a 401. */
function installServer(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const asker = session.expired ? null : session.account;
      if (url.includes('/api/support/account/context')) return json({}, asker ? 200 : 401);
      if (init?.method === 'POST')
        written.push({ url, asker, body: JSON.parse(String(init.body)) });
      if (serverDown) return json({}, 503);
      if (init?.method === 'POST' && url === '/api/support/conversations') {
        return json({ conversation: CONVERSATION, replayed: false });
      }
      if (url.endsWith('/claimable')) {
        return asker ? json({ conversations: [] }) : json({}, 401);
      }
      if (url.startsWith('/api/support/conversations/conv-1')) {
        if (asker !== 'user_a') return json({ error: { code: 'NOT_FOUND' } }, 404);
        if (!url.endsWith('/messages')) {
          await threadGate;
          return json(THREAD);
        }
        const sent = JSON.parse(String(init?.body)) as { clientMessageId: string; body: string };
        const message = { ...THREAD.messages[0], ...sent, seq: 2 };
        return json({ conversation: CONVERSATION, message, replies: [], replayed: false });
      }
      const page = url.includes('cursor=') ? (older[asker ?? ''] ?? []) : null;
      await listGate;
      if (page) return json({ conversations: page, nextCursor: null });
      if (older[asker ?? '']) {
        return json({
          conversations: [{ ...CONVERSATION, id: `${String(asker)}-1` }],
          nextCursor: 'next',
        });
      }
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
    threadGate = Promise.resolve();
    older = {};
    written = [];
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

  describe('a message that was not sent', () => {
    const UNSENT = 'On my other card';
    const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const writtenAs = (account: string | null) => written.filter(({ asker }) => asker === account);

    async function failToSend(where: 'an existing' | 'a new') {
      if (where === 'an existing') await openOn('conv-1');
      else {
        act(() => openSupportMessenger({ newConversation: true }));
        render(<SupportWidgetMount launcher />);
      }
      serverDown = true;
      await user().type(
        await screen.findByRole('textbox', { name: 'Message support' }),
        `${UNSENT}{Enter}`,
      );
      expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
      expect(screen.getByText(UNSENT)).toBeInTheDocument();
      serverDown = false;
      written = [];
    }

    it.each(['an existing', 'a new'] as const)(
      'goes when another account signs in after a log out, in %s conversation',
      async (where) => {
        signIn('user_a');
        await failToSend(where);
        endSession();
        await lookAgain();
        signIn('user_b');
        await lookAgain();
        await waitFor(() => expect(screen.queryByText(UNSENT)).not.toBeInTheDocument());
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        expect(written).toEqual([]);
      },
    );

    it.each([
      ['sees', lookAgain],
      ['saw', () => Promise.resolve()],
    ])('is not sent for a visitor, and goes once the messenger %s the end', async (_when, look) => {
      signIn('user_a');
      await failToSend('a new');
      const retry = screen.getByRole('button', { name: 'Retry' });
      endSession();
      await look();
      if (retry.isConnected) await user().click(retry);
      expect(written).toEqual([]);

      await lookAgain();
      expect(await screen.findByText(/Your session has ended/u)).toBeInTheDocument();
      expect(screen.queryByText(UNSENT)).not.toBeInTheDocument();
      signIn('user_a');
      await lookAgain();
      expect(await screen.findByRole('textbox', { name: 'Message support' })).toHaveValue('');
      expect(written).toEqual([]);
    });

    it('is not sent by a press that comes before the messenger saw the other account', async () => {
      signIn('user_a');
      await failToSend('a new');
      signIn('user_b');
      await user().click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(screen.queryByText(UNSENT)).not.toBeInTheDocument());
      expect(written).toEqual([]);
    });

    it('does not follow when the account changes between the conversation and its first message', async () => {
      signIn('user_a');
      const server = vi.mocked(fetch).getMockImplementation();
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        const answer = await server?.(input, init);
        if (init?.method === 'POST' && String(input) === '/api/support/conversations') {
          signIn('user_b');
        }
        return answer ?? json({}, 500);
      });
      act(() => openSupportMessenger({ newConversation: true }));
      render(<SupportWidgetMount launcher />);
      await user().type(
        await screen.findByRole('textbox', { name: 'Message support' }),
        `${UNSENT}{Enter}`,
      );
      await waitFor(() => expect(writtenAs('user_a')).toHaveLength(1));
      await lookAgain();
      expect(screen.queryByText(UNSENT)).not.toBeInTheDocument();
      expect(written).toHaveLength(1);
    });

    it('goes along with a visitor who signs in, and stays with that account from then on', async () => {
      await failToSend('a new');
      signIn('user_a');
      await lookAgain();
      expect(screen.getByText(UNSENT)).toBeInTheDocument();
      endSession();
      await lookAgain();
      signIn('user_b');
      await lookAgain();
      expect(screen.queryByText(UNSENT)).not.toBeInTheDocument();
    });
  });

  describe('words that were never sent, on a page without the clean-up of the account', () => {
    const HALF_WRITTEN = 'On my other card';
    const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const box = () => screen.findByRole('textbox', { name: 'Message support' });
    const stored = () => JSON.stringify({ ...window.sessionStorage });

    async function write(conversationId: string | null) {
      act(() =>
        openSupportMessenger(conversationId ? { conversationId } : { newConversation: true }),
      );
      const { unmount } = render(<SupportWidgetMount launcher />);
      if (conversationId) await screen.findByText(WORDS);
      await user().type(await box(), HALF_WRITTEN);
      expect(stored()).toContain(HALF_WRITTEN);
      return unmount;
    }

    /** The next page of this tab, as the tab's storage was left. */
    async function openNextPage() {
      const left = { ...window.sessionStorage };
      resetMessengerStateForTests();
      for (const [name, value] of Object.entries(left)) window.sessionStorage.setItem(name, value);
      render(<SupportWidgetMount launcher />);
      return waitFor(() => screen.getByRole('button', { name: /product support$/u }));
    }

    it.each([['a new conversation', null] as const, ['an existing one', 'conv-1'] as const])(
      'go at once with the session, and the next account finds none, in %s',
      async (_where, conversationId) => {
        signIn('user_a');
        await write(conversationId);
        endSession();
        await lookAgain();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.getByText(/^Your session has ended/u)).toBeInTheDocument();
        expect(stored()).not.toContain(HALF_WRITTEN);

        signIn('user_b');
        await lookAgain();
        act(() => openSupportMessenger({ newConversation: true }));
        expect(await box()).toHaveValue('');
      },
    );

    it('go when another account takes the place of theirs at once, details for a person too', async () => {
      signIn('user_a');
      await write(null);
      await user().click(screen.getByRole('button', { name: 'Talk to a person' }));
      const details = /^Anything the specialist should know/u;
      await user().type(screen.getByRole('textbox', { name: details }), 'My tax number');
      signIn('user_b');
      await lookAgain();
      expect(screen.queryByRole('textbox', { name: details })).not.toBeInTheDocument();
      expect(await box()).toHaveValue('');
      expect(stored()).not.toContain(HALF_WRITTEN);
    });

    it('are still there on the next page of the same account', async () => {
      signIn('user_a');
      const leave = await write(null);
      leave();
      expireToken();
      await openNextPage();
      expect(await box()).toHaveValue(HALF_WRITTEN);
    });

    it.each([
      ['a visitor', null],
      ['another account', 'user_b'],
    ])('are gone on the next page when it is opened by %s', async (_who, next) => {
      signIn('user_a');
      const leave = await write(null);
      leave();
      endSession();
      if (next) signIn(next);
      expect(await openNextPage()).toHaveAccessibleName('Open product support');
      act(() => openSupportMessenger({ newConversation: true }));
      expect(await box()).toHaveValue('');
      expect(stored()).not.toContain(HALF_WRITTEN);
    });

    it('go along with a visitor who signs in, and are that account’s from then on', async () => {
      const leave = await write(null);
      signIn('user_a');
      await lookAgain();
      expect(await box()).toHaveValue(HALF_WRITTEN);
      leave();
      signIn('user_b');
      await openNextPage();
      act(() => openSupportMessenger({ newConversation: true }));
      expect(await box()).toHaveValue('');
    });

    it('are kept back while nobody can say whose they are', async () => {
      signIn('user_a');
      const leave = await write(null);
      leave();
      signInUnread('user_b');
      await openNextPage();
      act(() => openSupportMessenger({ newConversation: true }));
      expect(await box()).toHaveValue('');
      readToken();
      await lookAgain();
      expect(stored()).not.toContain(HALF_WRITTEN);
    });
  });

  describe('a message written while nobody could tell who is signed in', () => {
    const UNSENT = 'My card was stolen';
    const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const openUnread = async () => {
      identity.renew.mockResolvedValue('unknown');
      signInUnread('user_a');
      act(() => openSupportMessenger({ newConversation: true }));
      render(<SupportWidgetMount launcher />);
      const box = await screen.findByRole('textbox', { name: 'Message support' });
      await user().type(box, UNSENT);
      return box;
    };
    const failToSend = async () => {
      await user().type(await openUnread(), '{Enter}');
      expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
      expect(written).toEqual([]);
    };
    const retry = () => user().click(screen.getByRole('button', { name: 'Retry' }));

    it('goes when the next account can be read', async () => {
      await failToSend();
      signIn('user_b');
      await lookAgain();
      expect(screen.queryByText(UNSENT)).not.toBeInTheDocument();
      expect(written).toEqual([]);
    });

    it('is not sent by a press that comes before the messenger saw the next account', async () => {
      await failToSend();
      signIn('user_b');
      await retry();
      await waitFor(() => expect(screen.queryByText(UNSENT)).not.toBeInTheDocument());
      expect(written).toEqual([]);
    });

    it('is not sent for the account that a renewal brings up', async () => {
      const box = await openUnread();
      identity.renew.mockImplementationOnce(async () => {
        signIn('user_b');
        return 'renewed';
      });
      await user().type(box, '{Enter}');
      await waitFor(() => expect(session.account).toBe('user_b'));
      await lookAgain();
      expect(screen.queryByText(UNSENT)).not.toBeInTheDocument();
      expect(written).toEqual([]);
    });

    it('is not sent when nobody is signed in any more, and goes', async () => {
      await failToSend();
      endSession();
      await retry();
      expect(written).toEqual([]);
      await lookAgain();
      expect(await screen.findByText(/Your session has ended/u)).toBeInTheDocument();
      expect(screen.queryByText(UNSENT)).not.toBeInTheDocument();
    });

    it('is sent for its author once the token of that sign-in can be read', async () => {
      await failToSend();
      readToken();
      await lookAgain();
      await retry();
      await waitFor(() => expect(written).toHaveLength(2));
      expect(written.map(({ asker }) => asker)).toEqual(['user_a', 'user_a']);
      expect(written[1]?.body).toMatchObject({ body: UNSENT });
    });
  });

  describe('an answer that comes after the account changed', () => {
    const gate = () => {
      let open = () => {};
      const closed = new Promise<void>((resolve) => (open = resolve));
      return { closed, open: () => act(async () => open()) };
    };
    const mine = { ...CONVERSATION, title: 'Refund', lastMessagePreview: WORDS };

    it.each([
      ['nobody', null],
      ['another account', 'user_b'],
    ])('does not show the list to %s', async (_who, next) => {
      signIn('user_a');
      listed.push(mine);
      const list = gate();
      listGate = list.closed;
      act(() => openSupportMessenger());
      render(<SupportWidgetMount launcher />);
      await waitFor(() =>
        expect(
          vi.mocked(fetch).mock.calls.some(([url]) => url === '/api/support/conversations'),
        ).toBe(true),
      );
      if (next) signIn(next);
      else endSession();
      await lookAgain();
      await list.open();
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(screen.queryByText('Refund')).not.toBeInTheDocument();
      expect(screen.queryByText('Loading your conversations')).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.queryByText('Refund')).not.toBeInTheDocument();
    });

    it('does not show a conversation, also when the server fails from then on', async () => {
      signIn('user_a');
      const thread = gate();
      threadGate = thread.closed;
      act(() => openSupportMessenger({ conversationId: 'conv-1' }));
      render(<SupportWidgetMount launcher />);
      await waitFor(() =>
        expect(
          vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith('conv-1?after=0')),
        ).toBe(true),
      );
      signIn('user_b');
      serverDown = true;
      await lookAgain();
      await thread.open();
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
    });

    it.each([
      ['nobody', endSession],
      ['another account', () => signIn('user_b')],
      [
        'nobody, while another tab writes the old cookies back,',
        async () => {
          const old = { ...session };
          endSession();
          await lookAgain();
          Object.assign(session, old);
          writeCookies();
        },
      ],
    ])('does not lead %s to the conversation its first message started', async (_who, change) => {
      signIn('user_a');
      const created = gate();
      const server = vi.mocked(fetch).getMockImplementation();
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        const answer = await server?.(input, init);
        if (init?.method === 'POST' && String(input) === '/api/support/conversations')
          await created.closed;
        return answer ?? json({}, 500);
      });
      act(() => openSupportMessenger({ newConversation: true }));
      render(<SupportWidgetMount launcher />);
      await userEvent
        .setup({ advanceTimers: vi.advanceTimersByTime })
        .type(await screen.findByRole('textbox', { name: 'Message support' }), 'Hello{Enter}');
      await waitFor(() => expect(written).toHaveLength(1));
      await change();
      await lookAgain();
      await created.open();
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(getMessengerState().view).toEqual({ kind: 'conversation', conversationId: null });
    });

    it('does not add the older conversations of one account to the list of the next', async () => {
      older = {
        user_a: [{ ...CONVERSATION, id: 'user_a-2' }],
        user_b: [{ ...CONVERSATION, id: 'user_b-2' }],
      };
      signIn('user_a');
      const { result } = renderHook(() => useSupportConversations(true));
      const ids = () =>
        result.current.state.kind === 'ready'
          ? result.current.state.conversations.map(({ id }) => id)
          : [];
      await waitFor(() => expect(ids()).toEqual(['user_a-1']));
      const page = gate();
      listGate = page.closed;
      act(() => result.current.loadMore());
      signIn('user_b');
      listGate = Promise.resolve();
      await lookAgain();
      await waitFor(() => expect(ids()).toEqual(['user_b-1']));
      expect(result.current.loadingMore).toBe(false);
      await page.open();
      expect(ids()).toEqual(['user_b-1']);
      act(() => result.current.loadMore());
      await waitFor(() => expect(ids()).toEqual(['user_b-1', 'user_b-2']));
    });
  });

  describe('while an expired session cannot be renewed', () => {
    beforeEach(() => {
      signIn('user_a');
      expireToken();
      identity.renew.mockResolvedValue('unknown');
    });

    it('says that the list could not be loaded, not that there is none', async () => {
      listed.push({ ...CONVERSATION, title: 'Refund', lastMessagePreview: WORDS });
      const { result } = renderHook(() => useSupportConversations(true));
      await waitFor(() => expect(result.current.state.kind).toBe('error'));
      act(() => openSupportMessenger());
      render(<SupportWidgetMount launcher />);
      expect(
        await screen.findByText('Your conversations could not be loaded just now.'),
      ).toBeInTheDocument();
    });

    it('starts no conversation in the name of a visitor, and starts it once it can', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      act(() => openSupportMessenger({ newConversation: true }));
      render(<SupportWidgetMount launcher />);
      await user.type(
        await screen.findByRole('textbox', { name: 'Message support' }),
        'Hello there{Enter}',
      );
      const retry = await screen.findByRole('button', { name: 'Retry' });
      expect(screen.getByText(/Support could not be reached just now/u)).toBeInTheDocument();
      expect(written).toEqual([]);

      signIn('user_a');
      await user.click(retry);
      await waitFor(() => expect(written.map(({ asker }) => asker)).toEqual(['user_a', 'user_a']));
    });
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

  it.each([
    ['list', { kind: 'conversations' }],
    ['new', { kind: 'conversation', conversationId: null }],
  ])('opens again on what is not one conversation: %s', async (value, view) => {
    window.history.pushState({}, '', `/support?support-conversation=${value}`);
    signIn('user_a');
    render(<SupportWidgetEntry />);
    expect(await screen.findByRole('dialog', { name: 'Product support' })).toBeInTheDocument();
    expect(getMessengerState().view).toEqual(view);
    expect(window.location.search).toBe('');
  });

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
