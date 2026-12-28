import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cleanupAllStores, useAuthStore } from '@shared/stores/authentication-store';
import { noteLoggedOut, noteLogOutBegins, SESSION_OVER_KEY } from '@shared/stores/session-over';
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
const LEFT_FOR_THE_CLEAN_UP = 'agi.left-for-the-clean-up';

let account: string | null = null;
let signIns = 0;

const sessionOf = (who: string) => `of-${who}-${String(signIns)}`;

function writeCookies(): void {
  document.cookie = `__client_uat=${account ? String(1_760_000_000 + signIns) : '0'}; path=/`;
  document.cookie = account
    ? `__session=h.${btoa(JSON.stringify({ sub: account, sid: sessionOf(account) }))}.s; path=/`
    : '__session=; path=/; max-age=0';
}

function write(next: string | null): void {
  account = next;
  if (next) signIns += 1;
  writeCookies();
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
  sessionStorage.setItem(LEFT_FOR_THE_CLEAN_UP, 'x');
  write(null);
  await lookAgain();
}

async function sessionPassesTo(next: string) {
  sessionStorage.setItem(LEFT_FOR_THE_CLEAN_UP, 'x');
  write(next);
  await lookAgain();
}

const messageBox = () => screen.findByRole('textbox', { name: 'Message support' });

/** The message box after a reload, which only has what the tab's storage kept. */
async function onTheNextPage() {
  const left = { ...sessionStorage };
  cleanup();
  resetMessengerStateForTests();
  for (const [name, value] of Object.entries(left)) sessionStorage.setItem(name, value);
  render(<SupportWidgetMount launcher />);
  return messageBox();
}

/** The clean-up of the whole page, which comes later than the messenger's own. */
const cleanedUp = () =>
  waitFor(() => expect(sessionStorage.getItem(LEFT_FOR_THE_CLEAN_UP)).toBeNull(), CLEANED_UP);

beforeEach(() => {
  resetMessengerStateForTests();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => answer(String(input))),
  );
});

afterEach(async () => {
  // Else it runs into the next case.
  await cleanedUp();
  vi.unstubAllGlobals();
  write(null);
  window.history.pushState({}, '', '/');
});

it('says that the session is over, keeps no word, and leads back to the conversation', async () => {
  await openAt('/support');
  await sessionEnds();

  expect(await screen.findByText(ENDED)).toBeVisible();
  expect(screen.getByRole('link', { name: SIGN_IN })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/login\?redirectTo=.*conv-1$/u),
  );
  expect(document.body).not.toHaveTextContent(WORDS);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(HALF_WRITTEN);
  expect(sessionStorage.getItem('agi.support.messenger.v1')).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Go to support home' }));
  expect(await screen.findByText('How can we help?')).toBeInTheDocument();
  expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
}, 60_000);

it('starts from the first view once it was closed', async () => {
  await openAt('/support');
  await sessionEnds();
  await screen.findByText(ENDED);
  await userEvent.click(screen.getByRole('button', { name: 'Close support' }));
  expect(getMessengerState()).toMatchObject({ open: false, view: { kind: 'home' } });
}, 60_000);

it('asks for the conversation as whoever signs in next', async () => {
  await openAt('/support');
  await sessionEnds();
  await screen.findByText(ENDED);
  await cleanedUp();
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

  expect(await screen.findByText(ENDED)).toBeVisible();
  expect(document.body).not.toHaveTextContent(WORDS);
  expect(screen.getByRole('link', { name: SIGN_IN })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/login\?redirectTo=.*support-conversation%3Dlist$/u),
  );

  await cleanedUp();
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

  expect(await screen.findByText(ENDED)).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: SIGN_IN })).toHaveAttribute(
    'href',
    expect.stringMatching(/^\/login\?redirectTo=.*support-conversation%3Dnew$/u),
  );
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(HALF_WRITTEN);
  await cleanedUp();

  write('user_next');
  await lookAgain();
  expect(await screen.findByRole('textbox', { name: 'Message support' })).toHaveValue('');
}, 60_000);

it.each<[string, () => void]>([
  [
    'another tab',
    () => {
      noteLogOutBegins(sessionOf(OWNER));
      noteLoggedOut(sessionOf(OWNER));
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
    expect(await screen.findByText(LOGGED_OUT)).toBeVisible();
    expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
  },
  60_000,
);

it.each<[string, MessengerView]>([
  ['the list', LIST],
  ['a conversation', { kind: 'conversation', conversationId: 'conv-1' }],
])(
  'stays said in place of %s while another tab writes the cookies of that session back',
  async (_what, view) => {
    await openViewAt('/support', view);
    expect(await screen.findAllByText(new RegExp(WORDS, 'u'))).not.toHaveLength(0);
    noteLogOutBegins(sessionOf(OWNER));
    noteLoggedOut(sessionOf(OWNER));
    await sessionEnds();
    expect(await screen.findByText(LOGGED_OUT)).toBeVisible();
    await cleanedUp();
    vi.mocked(fetch).mockClear();

    account = OWNER;
    writeCookies();
    await lookAgain();
    expect(screen.getByText(LOGGED_OUT)).toBeVisible();
    account = null;
    writeCookies();
    await lookAgain();
    expect(screen.getByText(LOGGED_OUT)).toBeVisible();
    expect(document.body).not.toHaveTextContent(WORDS);
    expect(
      vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/conversations')),
    ).toEqual([]);
  },
  60_000,
);

it('forgets as soon as another tab says that the session is over, before its cookies are gone', async () => {
  await openAt('/support');
  noteLoggedOut(sessionOf(OWNER));
  act(() => {
    window.dispatchEvent(
      new StorageEvent('storage', { key: SESSION_OVER_KEY, storageArea: localStorage }),
    );
  });
  expect(screen.getByText(LOGGED_OUT)).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(HALF_WRITTEN);
}, 60_000);

it.each<[string, () => Promise<void>]>([
  ['a visitor', sessionEnds],
  ['the next account', () => sessionPassesTo('user_next')],
  [
    'the same person, signed in again,',
    async () => {
      await sessionEnds();
      await sessionPassesTo(OWNER);
    },
  ],
])(
  'leaves what %s writes alone when the clean-up for the account before comes late',
  async (_who, leave) => {
    await openViewAt('/support', NEW_CONVERSATION);
    await userEvent.type(await messageBox(), 'of the account before');
    await leave();
    act(() => showMessengerView(NEW_CONVERSATION));
    expect(await messageBox()).toHaveValue('');
    await userEvent.type(await messageBox(), HALF_WRITTEN);
    await act(() => cleanupAllStores());
    expect(sessionStorage.getItem(LEFT_FOR_THE_CLEAN_UP)).toBeNull();
    expect(await messageBox()).toHaveValue(HALF_WRITTEN);
    expect(await onTheNextPage()).toHaveValue(HALF_WRITTEN);
  },
  60_000,
);

it('leaves what a visitor writes alone on a page that still has to clean up for an account', async () => {
  window.history.pushState({}, '', '/support');
  sessionStorage.setItem(LEFT_FOR_THE_CLEAN_UP, 'x');
  localStorage.setItem('agi.cache-scope', `${OWNER}/personal`);
  render(<SupportWidgetMount launcher />);
  act(() => showMessengerView(NEW_CONVERSATION));
  act(() => openSupportMessenger());
  await userEvent.type(await messageBox(), HALF_WRITTEN);
  await act(() => useAuthStore.getState().resyncSession());
  await act(() => cleanupAllStores());
  expect(sessionStorage.getItem(LEFT_FOR_THE_CLEAN_UP)).toBeNull();
  expect(await messageBox()).toHaveValue(HALF_WRITTEN);
  expect(await onTheNextPage()).toHaveValue(HALF_WRITTEN);
}, 60_000);
