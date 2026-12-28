import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAuthStore } from '@shared/stores/authentication-store';
import { noteLoggedOut, noteLogOutBegins } from '@shared/stores/session-over';
import { SupportWidgetMount } from '../components/SupportWidgetMount';
import {
  getMessengerState,
  openSupportMessenger,
  resetMessengerStateForTests,
  showMessengerView,
  type MessengerView,
} from '../lib/messenger-store';

type NavigationModule = typeof import('next/navigation');
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  usePathname: () => '/support',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const WORDS = 'I was charged twice';
const HALF_WRITTEN = 'and on the 3rd';
const ENDED = 'Your session has ended. Sign in again to see your conversations.';
const LOGGED_OUT = 'You are logged out. Sign in again to see your conversations.';
const NOT_AVAILABLE = 'This conversation is no longer available.';
const SIGN_IN = 'Sign in to see your conversations';
const OWNER = 'user_owner';
/** The clean-up first loads every part of the app that holds something of an account. */
const CLEANED_UP = { timeout: 20_000 };

let account: string | null = null;

function write(next: string | null): void {
  account = next;
  document.cookie = `__client_uat=${next ? '1760000000' : '0'}; path=/`;
  document.cookie = next
    ? `__session=h.${btoa(JSON.stringify({ sub: next, sid: `of-${next}` }))}.s; path=/`
    : '__session=; path=/; max-age=0';
}

const lookAgain = () => act(async () => void window.dispatchEvent(new Event('focus')));

function answer(url: string): Response {
  if (url.includes('/account/context')) return Response.json({}, { status: account ? 200 : 401 });
  if (url.endsWith('/claimable')) return Response.json({ conversations: [] });
  const createdAt = '2026-03-04T10:00:00.000Z';
  const conversation = {
    id: 'conv-1',
    referenceId: 'S-1',
    title: null,
    status: 'active',
    handler: 'human_requested',
    createdAt,
    lastActivityAt: createdAt,
    lastSeq: 1,
    case: null,
    assistantPending: false,
  };
  if (!url.startsWith('/api/support/conversations/conv-1')) {
    const mine = account === OWNER ? [{ ...conversation, lastMessagePreview: WORDS }] : [];
    return Response.json({ conversations: mine, nextCursor: null });
  }
  if (account !== OWNER) return Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
  return Response.json({
    conversation,
    messages: [
      {
        seq: 1,
        author: 'user',
        kind: 'message',
        eventType: null,
        authorDisplayName: null,
        clientMessageId: 'client-id-1',
        createdAt,
        payload: {},
        body: WORDS,
      },
    ],
    nextAfter: 1,
    hasMore: false,
    pollIntervalMs: 60_000,
  });
}

/** A page that knows its account, with this view of the messenger open. */
async function openViewAt(pathname: string, view: MessengerView) {
  window.history.pushState({}, '', pathname);
  write(OWNER);
  await lookAgain();
  act(() => useAuthStore.setState({ user: { id: OWNER, email: 'owner@example.com' } }));
  act(() => {
    openSupportMessenger();
    showMessengerView(view);
  });
  render(<SupportWidgetMount launcher />);
}

/** The same with the conversation open and a message half written. */
async function openAt(pathname: string) {
  await openViewAt(pathname, { kind: 'conversation', conversationId: 'conv-1' });
  expect(await screen.findByText(WORDS)).toBeInTheDocument();
  await userEvent.type(screen.getByRole('textbox', { name: 'Message support' }), HALF_WRITTEN);
}

async function sessionEnds() {
  write(null);
  await lookAgain();
}

beforeEach(() => {
  resetMessengerStateForTests();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => answer(String(input))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  write(null);
  window.history.pushState({}, '', '/');
});

it('says that the session is over, keeps no word, and leads back to the conversation', async () => {
  await openAt('/support');
  await sessionEnds();

  expect(await screen.findByText(ENDED, {}, CLEANED_UP)).toBeVisible();
  expect(screen.getByRole('link', { name: SIGN_IN })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/login\?redirectTo=.*conv-1$/u),
  );
  expect(document.body).not.toHaveTextContent(WORDS);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await waitFor(
    () => expect(JSON.stringify({ ...sessionStorage })).not.toContain(HALF_WRITTEN),
    CLEANED_UP,
  );
  expect(sessionStorage.getItem('agi.support.messenger.v1')).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Go to support home' }));
  expect(await screen.findByText('How can we help?')).toBeInTheDocument();
  expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
}, 60_000);

it('starts from the first view once it was closed', async () => {
  await openAt('/support');
  await sessionEnds();
  await screen.findByText(ENDED, {}, CLEANED_UP);
  await userEvent.click(screen.getByRole('button', { name: 'Close support' }));
  expect(getMessengerState()).toMatchObject({ open: false, view: { kind: 'home' } });
}, 60_000);

it('asks for the conversation as whoever signs in next', async () => {
  await openAt('/support');
  await sessionEnds();
  await screen.findByText(ENDED, {}, CLEANED_UP);
  write('user_next');
  await lookAgain();
  expect(await screen.findByText(NOT_AVAILABLE, {}, CLEANED_UP)).toBeInTheDocument();
  expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
}, 60_000);

it('closes on a page that is about to go itself', async () => {
  await openAt('/chat');
  await sessionEnds();
  await waitFor(() => expect(getMessengerState().open).toBe(false), CLEANED_UP);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
}, 60_000);

const LIST: MessengerView = { kind: 'conversations' };
const NEW_CONVERSATION: MessengerView = { kind: 'conversation', conversationId: null };

it('says so in place of the list, and shows the list of whoever signs in', async () => {
  const listed = { name: new RegExp(WORDS, 'u') };
  await openViewAt('/support', LIST);
  expect(await screen.findByRole('button', listed)).toBeInTheDocument();
  await sessionEnds();

  expect(await screen.findByText(ENDED, {}, CLEANED_UP)).toBeVisible();
  expect(document.body).not.toHaveTextContent(WORDS);
  expect(screen.getByRole('link', { name: SIGN_IN })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/login\?redirectTo=.*support-conversation%3Dlist$/u),
  );

  write(OWNER);
  await lookAgain();
  expect(await screen.findByRole('button', listed)).toBeInTheDocument();
  expect(getMessengerState().view).toEqual(LIST);
}, 60_000);

it('says so in place of a new conversation, whose words go', async () => {
  await openViewAt('/support', NEW_CONVERSATION);
  await userEvent.type(
    await screen.findByRole('textbox', { name: 'Message support' }),
    HALF_WRITTEN,
  );
  await sessionEnds();

  expect(await screen.findByText(ENDED, {}, CLEANED_UP)).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: SIGN_IN })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/login\?redirectTo=.*support-conversation%3Dnew$/u),
  );
  await waitFor(
    () => expect(JSON.stringify({ ...sessionStorage })).not.toContain(HALF_WRITTEN),
    CLEANED_UP,
  );

  write('user_next');
  await lookAgain();
  expect(await screen.findByRole('textbox', { name: 'Message support' })).toHaveValue('');
}, 60_000);

it.each<[string, () => void]>([
  [
    'another tab',
    () => {
      noteLogOutBegins(`of-${OWNER}`);
      noteLoggedOut(`of-${OWNER}`);
    },
  ],
  [
    'a tab loaded before the last release',
    () => {
      const newValue = JSON.stringify({ accountId: OWNER, at: Date.now() });
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'agi.logging-out',
          newValue,
          storageArea: localStorage,
        }),
      );
    },
  ],
])(
  'says that the person is logged out when they did it in %s',
  async (_where, logOut) => {
    await openAt('/support');
    logOut();
    await sessionEnds();
    expect(await screen.findByText(LOGGED_OUT, {}, CLEANED_UP)).toBeVisible();
    expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
  },
  60_000,
);
