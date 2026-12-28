import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResponse } from '@shared/services/authentication-manager';

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: async (): Promise<AuthResponse> => {
      const id = subjectInCookie();
      await whileTheServerAnswers;
      return id
        ? {
            user: { id, email: `${id}@example.com`, name: id, plan: 'max' },
            error: null,
            ...(serverSession ? { session: serverSession } : {}),
          }
        : ({ user: null, error: 'none' } as AuthResponse);
    },
    logout: async ({ onEnded }: { onEnded?: () => void } = {}) => {
      signOutCookies();
      if (whileThePageLeaves) {
        onEnded?.();
        await whileThePageLeaves();
      }
      return { error: null };
    },
    isSessionSuperseded: () => false,
  },
}));
type ClerkSessionModule = typeof import('@/lib/clerk-session');
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
vi.mock('@/features/notifications/lib/web-push-client', () => ({
  disableWebPush: async () => true,
}));
vi.mock('../query-client', () => ({
  queryClient: {
    cancelQueries: async () => undefined,
    resetQueries: async () => undefined,
    refetchQueries: async () => undefined,
  },
  retireAccountMutations: () => undefined,
  forgetAccountQueries: async () => undefined,
}));

vi.setConfig({ testTimeout: 60_000 });

/** What the server says of the session with the account; nothing unless a test sets it. */
let serverSession: AuthResponse['session'];
/** What happens between the end of the session and the clean-up; the page may not live to see that. */
let whileThePageLeaves: (() => Promise<void>) | undefined;
/** How long the server takes to say whose session it is; it answers for the one it was asked about. */
let whileTheServerAnswers: Promise<void> | undefined;
const KEPT_KEY = 'agi.unsent-work-kept:v1';
const DAY = 24 * 60 * 60 * 1000;
const CONVERSATION = '00000000-0000-4000-8000-00000000c001';
const ARTIFACT = '00000000-0000-4000-8000-00000000a001';
const ASKED = '00000000-0000-4000-8000-00000000a002';
const HOUR = 60 * 60 * 1000;
/** How long the sign-in service lets a session live in these tests. */
const SESSION_LASTS = 12 * HOUR;

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signInCookies(subject: string, sessionId?: string): void {
  document.cookie = `__client_uat=100; path=/`;
  document.cookie = `__session=${base64Url({ alg: 'none' })}.${base64Url({ sub: subject, sid: sessionId })}.x; path=/`;
}

function providerSession(subject: string | null): void {
  Object.assign(window, {
    Clerk: subject
      ? {
          session: {
            ...(serverSession ? { id: serverSession.id } : {}),
            user: { id: subject },
            expireAt: new Date(Date.now() + SESSION_LASTS),
            abandonAt: new Date(Date.now() + 2 * SESSION_LASTS),
          },
        }
      : undefined,
  });
}

function signOutCookies(): void {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
  document.cookie = '__session=; Max-Age=0; path=/';
}

function subjectInCookie(): string | null {
  const payload = document.cookie.match(/(?:^|;\s*)__session=([^;]*)/)?.[1]?.split('.')[1];
  return payload
    ? (JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { sub: string }).sub
    : null;
}

/** What each tab keeps to itself: its sessionStorage, put in place while that tab acts. */
let tabStorage: Record<string, string> = {};
function enterTab(storage: Record<string, string>): void {
  tabStorage = storage;
  sessionStorage.clear();
  for (const [key, value] of Object.entries(storage)) sessionStorage.setItem(key, value);
}
function leaveTab(): void {
  for (const key of Object.keys(tabStorage)) delete tabStorage[key];
  Object.assign(tabStorage, { ...sessionStorage });
}

/** A page of its own: every module afresh, and whoever the cookies name resolved. */
async function openPage(storage: Record<string, string> = {}) {
  vi.resetModules();
  enterTab(storage);
  if (subjectInCookie()) providerSession(subjectInCookie());
  const { useAuthStore } = await import('../authentication-store');
  const artifacts = await import('@/features/chat/stores/artifacts-store');
  const artifactDrafts = await import('@/features/chat/lib/artifact-drafts');
  const composer = await import('@/features/chat/components/Composer/composer-draft-storage');
  const kept = await import('../kept-unsent-work');
  const sessionNote = await import('../session-note');
  await useAuthStore.getState().resyncSession();
  await vi.waitFor(() => expect(useAuthStore.getState().user?.id ?? null).toBe(subjectInCookie()), {
    timeout: 10_000,
  });
  const accountId = subjectInCookie();
  if (accountId) artifacts.bindArtifactAccount(accountId);
  composer.readPersistedDraft(null);
  leaveTab();
  const inTab = async <T>(act: () => T | Promise<T>): Promise<T> => {
    enterTab(storage);
    const result = await act();
    leaveTab();
    return result;
  };
  const noticesTheEnd = () =>
    inTab(async () => {
      signOutCookies();
      providerSession(null);
      await useAuthStore.getState().resyncSession();
    });
  return {
    auth: useAuthStore,
    artifacts,
    artifactDrafts,
    composer,
    kept,
    sessionNote,
    storage,
    inTab,
    noticesTheEnd,
    /** The session runs out by itself. */
    sessionEnds: async () => {
      vi.setSystemTime(Date.now() + SESSION_LASTS);
      await noticesTheEnd();
    },
  };
}

type Page = Awaited<ReturnType<typeof openPage>>;

function leaveWorkBehind({ artifacts, artifactDrafts, composer }: Page): void {
  const store = artifacts.useArtifactsStore.getState();
  for (const [id, text] of [
    [ARTIFACT, 'first text'],
    [ASKED, 'asked first'],
  ] as const) {
    store.addArtifactForMessage(
      '00000000-0000-4000-8000-00000000d001',
      { id, type: 'document', title: 'Plan', language: 'markdown', content: text },
      CONVERSATION,
    );
  }
  store.addArtifactForMessage(
    '00000000-0000-4000-8000-00000000d001',
    {
      id: '00000000-0000-4000-8000-00000000a003',
      type: 'document',
      title: 'Saved',
      language: 'markdown',
      content: 'nothing unsent here',
    },
    CONVERSATION,
  );
  store.saveArtifactEdit(ARTIFACT, 'unsent edit');
  store.saveArtifactEdit(ASKED, 'refused edit');
  store.collectArtifactPushBatch();
  store.applyArtifactPushResult({
    protocolVersion: 2,
    applied: { conversations: [], messages: [], artifacts: [] },
    conflicts: {
      conversations: [],
      messages: [],
      artifacts: [
        {
          id: ASKED,
          current: {
            id: ASKED,
            conversation_id: CONVERSATION,
            message_id: null,
            title: 'Plan',
            artifact_type: 'document',
            language: 'markdown',
            content: 'their text',
            current_version: 2,
            pinned: false,
            tags: [],
            created_at: '2026-12-01T00:00:00.000Z',
            updated_at: '2026-12-01T00:00:00.000Z',
            deleted_at: null,
            server_version: '9',
          },
        },
      ],
    },
    cursor: '9',
  });
  artifactDrafts.writeArtifactDraft(ARTIFACT, 'half a sentence', 'first text');
  composer.writePersistedDraft(null, 'an unsent question');
  composer.writePersistedQueue(CONVERSATION, [{ id: 'q1', text: 'a waiting message' }]);
  localStorage.setItem('agi-response-style', 'private');
}

/** Without what names no account and goes by itself: the scope of nobody, and that a session is over. */
const NAMES_NO_ACCOUNT = ['agi.cache-scope', 'agi.notice.session-over'];

function appKeys(): string[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith('agi') && !NAMES_NO_ACCOUNT.includes(key))
    .sort();
}

function shownIn({ artifacts }: Page, id: string): string | undefined {
  return artifacts.useArtifactsStore.getState().artifacts.find((artifact) => artifact.id === id)
    ?.content;
}

// The first load of these modules must not eat a test's wait budget.
beforeAll(async () => void (await openPage()), 120_000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  localStorage.clear();
  sessionStorage.clear();
  signInCookies('user-1');
});

afterEach(() => {
  serverSession = undefined;
  whileThePageLeaves = undefined;
  whileTheServerAnswers = undefined;
  signOutCookies();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function endedSession(): Promise<Page> {
  const page = await openPage();
  leaveWorkBehind(page);
  await page.sessionEnds();
  return page;
}

describe('a session that ends by itself', () => {
  it('leaves only the unsent work, out of the sight of whoever uses the browser next', async () => {
    const page = await endedSession();

    expect(appKeys()).toEqual([KEPT_KEY]);
    expect(localStorage.getItem(KEPT_KEY)).not.toContain('nothing unsent here');
    expect(page.kept.hasKeptUnsentWork()).toBe(true);
    expect(page.artifacts.useArtifactsStore.getState().artifacts).toEqual([]);

    const visitor = await openPage();
    expect(visitor.artifacts.useArtifactsStore.getState().artifacts).toEqual([]);
    expect(visitor.composer.readPersistedDraft(null)).toBe('');
    expect(appKeys()).toEqual([KEPT_KEY]);
  });

  it('gives all of it back to the same account, and sends no waiting message by itself', async () => {
    await endedSession();
    vi.setSystemTime(Date.now() + 6 * DAY);
    signInCookies('user-1');
    const back = await openPage();

    expect(shownIn(back, ARTIFACT)).toBe('unsent edit');
    expect(back.artifacts.unsentArtifactEdits().map(({ id }) => id)).toEqual(
      expect.arrayContaining([ARTIFACT, ASKED]),
    );
    expect(back.artifacts.useArtifactsStore.getState().artifactConflicts[ASKED]).toMatchObject({
      localContent: 'refused edit',
      serverContent: 'their text',
    });
    expect(back.artifactDrafts.readArtifactDraft(ARTIFACT)).toBe('half a sentence');
    expect(back.composer.readPersistedDraft(null)).toBe('an unsent question');
    expect(back.composer.readPersistedQueue(CONVERSATION)).toEqual([
      { id: 'q1', text: 'a waiting message', held: true },
    ]);
    expect(localStorage.getItem(KEPT_KEY)).toBeNull();
  });

  it('gives back feedback that had not been sent, and none of what a visitor wrote', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    const mine = JSON.stringify({ format: 'agi-feedback-report/1', accountId: 'user-1' });
    const visitors = JSON.stringify({ format: 'agi-feedback-report/1', accountId: null });
    localStorage.setItem('agi.feedback-report:mine', mine);
    localStorage.setItem('agi.feedback-report:visitors', visitors);
    await page.sessionEnds();
    expect(appKeys()).toEqual([KEPT_KEY]);

    signInCookies('user-1');
    await openPage();
    expect(localStorage.getItem('agi.feedback-report:mine')).toBe(mine);
    expect(localStorage.getItem('agi.feedback-report:visitors')).toBeNull();
  });

  it('gives it back into a page that was already open, beside what was typed since', async () => {
    const page = await endedSession();
    page.composer.writePersistedDraft(null, 'typed as a visitor');
    const told = vi.fn();
    page.composer.onKeptDraftsAdopted(told);
    signInCookies('user-1');
    providerSession('user-1');
    await page.auth.getState().resyncSession();

    expect(told).toHaveBeenCalled();
    expect(page.composer.readPersistedDraft(null)).toBe('an unsent question\n\ntyped as a visitor');
    expect(shownIn(page, ARTIFACT)).toBe('unsent edit');
  });

  it('erases it at once when another account signs in', async () => {
    await endedSession();
    signInCookies('user-2');
    const other = await openPage();

    expect(other.artifacts.useArtifactsStore.getState().artifacts).toEqual([]);
    expect(other.composer.readPersistedDraft(null)).toBe('');
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/unsent edit|an unsent question/);

    signOutCookies();
    signInCookies('user-1');
    expect(shownIn(await openPage(), ARTIFACT)).toBeUndefined();
  });

  it.each([
    ['after seven days', () => vi.setSystemTime(Date.now() + 7 * DAY)],
    ['when its time lies in the future', () => vi.setSystemTime(Date.now() - DAY)],
    ['when its note is damaged', () => localStorage.setItem(KEPT_KEY, '{"ownerId":"user-1"')],
    [
      'when its note has no time',
      () => localStorage.setItem(KEPT_KEY, '{"ownerId":"user-1","entries":{}}'),
    ],
  ])('erases it %s', async (_when, meanwhile) => {
    await endedSession();
    meanwhile();
    const page = await openPage();
    expect(localStorage.getItem(KEPT_KEY)).toBeNull();
    expect(page.kept.hasKeptUnsentWork()).toBe(false);
    signInCookies('user-1');
    expect(shownIn(await openPage(), ARTIFACT)).toBeUndefined();
  });

  it('keeps the first end as the start of the time when it is noticed again before the return', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    vi.setSystemTime(Date.now() + SESSION_LASTS);
    expect(page.kept.keepUnsentWork('user-1', 'gone')).toBe(true);
    const first = (JSON.parse(localStorage.getItem(KEPT_KEY)!) as { endedAt: number }).endedAt;
    vi.setSystemTime(Date.now() + 3 * DAY);
    page.artifactDrafts.writeArtifactDraft(ARTIFACT, 'half a sentence more', 'first text');
    expect(page.kept.keepUnsentWork('user-1', 'gone')).toBe(true);
    const note = JSON.parse(localStorage.getItem(KEPT_KEY)!) as {
      endedAt: number;
      entries: Record<string, string>;
    };
    expect(note.endedAt).toBe(first);
    expect(note.entries[`agi.artifact-draft:${ARTIFACT}`]).toContain('half a sentence more');
    expect(Object.keys(note.entries)).toContain('agi-artifacts-store');
  });

  it('keeps nothing when the note cannot be written down', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === KEPT_KEY) throw new DOMException('Full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    await page.sessionEnds();
    expect(appKeys()).toEqual([]);
    expect(page.kept.hasKeptUnsentWork()).toBe(false);
  });

  it('keeps nothing when nothing was unsent', async () => {
    const page = await openPage();
    await page.sessionEnds();
    expect(appKeys()).toEqual([]);
  });

  it('is what the inactivity limit is, too', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    const saidSo = vi.fn(() => expect(page.kept.hasKeptUnsentWork()).toBe(true));
    await page.auth.getState().logout({ endedByItself: true, onEnded: saidSo });
    expect(saidSo).toHaveBeenCalledOnce();
    expect(appKeys()).toEqual([KEPT_KEY]);
  });

  it('is that also on a page loaded again, which never learned whose session it was', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    page.auth.setState({ user: null, isAuthenticated: false });
    await page.auth.getState().logout({ endedByItself: true });
    expect(appKeys()).toEqual([KEPT_KEY]);
  });
});

describe('a person who logs out', () => {
  it('leaves nothing, whether or not something was kept before', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    await page.auth.getState().logout();
    expect(appKeys()).toEqual([]);
  });

  it.each(['logs out everywhere from another device', 'deletes the account on another device'])(
    'or %s leaves nothing: the session is gone before its time',
    async () => {
      const page = await openPage();
      leaveWorkBehind(page);
      vi.setSystemTime(Date.now() + SESSION_LASTS / 2);
      await page.noticesTheEnd();
      expect(appKeys()).toEqual([]);
    },
  );

  it('leaves nothing through another tab that sees the session go first', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    vi.setSystemTime(Date.now() + SESSION_LASTS);
    page.kept.noteLoggingOut('user-1', 'session-1');
    await page.noticesTheEnd();
    expect(appKeys()).toEqual([]);
  });

  it('leaves nothing when an account switch follows without a sign-out', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    signInCookies('user-2');
    await page.auth.getState().resyncSession();
    await vi.waitFor(() => expect(page.auth.getState().user?.id).toBe('user-2'));
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/unsent edit|an unsent question/);
  });
});

function words(page: Page): string {
  return [
    page.composer.readPersistedDraft(null),
    page.composer.readPersistedDraft(CONVERSATION),
    ...page.composer.readPersistedQueue(CONVERSATION).map((message) => message.text),
    page.artifactDrafts.readArtifactDraft(ARTIFACT),
    shownIn(page, ARTIFACT),
  ].join(' | ');
}

describe('a page that is gone before the clean-up has run', () => {
  // Every page of this file lives in one window, so a page that is gone has to take these with it.
  let ofThisPage: AbortController;
  beforeEach(() => {
    ofThisPage = new AbortController();
    const listen = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject) =>
        listen(type, listener, type === 'pagehide' ? { signal: ofThisPage.signal } : undefined),
    );
  });
  afterEach(() => ofThisPage.abort());

  const accountInBrowser = () =>
    /user-1|private|sentence|question|message|edit/.exec(
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    )?.[0] ?? null;

  /** Ends the session, and stops there: the next page has taken the place of this one. */
  async function goneWhileLeaving(page: Page, scope?: { endedByItself: boolean }) {
    let left: () => void = () => undefined;
    const leaving = new Promise<void>((resolve) => (left = resolve));
    whileThePageLeaves = () => {
      left();
      return new Promise(() => undefined);
    };
    void page.auth.getState().logout(scope);
    await leaving;
  }

  it('leaves nothing after a log out, also not what it wrote on its way out', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    expect(accountInBrowser()).not.toBeNull();
    await goneWhileLeaving(page);
    expect(appKeys()).toEqual(['agi.logging-out']);

    page.artifacts.useArtifactsStore.setState({ ownerId: 'user-1' } as never);
    page.composer.writePersistedDraft(null, 'an unsent question');
    expect(accountInBrowser()).not.toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(Object.keys(localStorage).filter((key) => key.startsWith('agi'))).toEqual([
      'agi.notice.session-over',
    ]);
    expect(accountInBrowser()).toBeNull();
  });

  it('leaves only the unsent work after the inactivity limit, for its own account', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    await goneWhileLeaving(page, { endedByItself: true });
    window.dispatchEvent(new Event('pagehide'));
    expect(
      Object.keys(localStorage)
        .filter((key) => key.startsWith('agi'))
        .sort(),
    ).toEqual(['agi.notice.session-over', KEPT_KEY]);

    whileThePageLeaves = undefined;
    signInCookies('user-1');
    const back = await openPage();
    expect(back.composer.readPersistedDraft(null)).toBe('an unsent question');
  });

  it('keeps that work when a second tab ends the same session a moment later', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    const second = await openPage();
    signInCookies('user-1');
    await goneWhileLeaving(page, { endedByItself: true });
    window.dispatchEvent(new Event('pagehide'));
    whileThePageLeaves = async () => undefined;
    await second.auth.getState().logout({ endedByItself: true });
    expect(appKeys()).toEqual([KEPT_KEY]);
    expect(localStorage.getItem(KEPT_KEY)).toContain('an unsent question');
  });

  it('takes nothing of somebody who signed in before it was gone', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    await goneWhileLeaving(page);
    signInCookies('user-2');
    document.cookie = `__session=${base64Url({})}.${base64Url({ sub: 'user-2', sid: 'theirs' })}.x; path=/`;
    localStorage.setItem('agi-response-style', 'theirs');
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('agi-response-style')).toBe('theirs');
  });

  it('takes what the account wrote to support, and nothing a visitor writes there since', async () => {
    const page = await openPage();
    const messenger = await import('@/features/support/lib/messenger-store');
    const { readDraft, writeDraft } = await import('@/features/support/lib/written-here');
    messenger.openSupportMessenger({ newConversation: true });
    writeDraft('new', 'of the account');
    await goneWhileLeaving(page);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('of the account');

    messenger.forgetSupportMessengerAccount();
    writeDraft('new', 'of a visitor');
    window.dispatchEvent(new Event('pagehide'));
    expect(readDraft('new')).toBe('of a visitor');
  });

  it('waits no longer for the page to go once the clean-up is done', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    await page.auth.getState().logout();
    localStorage.setItem('agi-response-style', 'a visitor');
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('agi-response-style')).toBe('a visitor');
  });

  it('forgets the words on the page after a log out, and not after the inactivity limit', async () => {
    const page = await openPage();
    const forgotten = vi.fn();
    const { onPageLoggedOut } = await import('../page-account');
    onPageLoggedOut(forgotten);
    await page.auth.getState().logout({ endedByItself: true });
    expect(forgotten).not.toHaveBeenCalled();

    signInCookies('user-1');
    const again = await openPage();
    (await import('../page-account')).onPageLoggedOut(forgotten);
    await again.auth.getState().logout();
    expect(forgotten).toHaveBeenCalledOnce();
  });
});

describe('the inactivity limit, while the next page is slow to come', () => {
  const signInWithSession = () => {
    signInCookies('user-1');
    document.cookie = `__session=${base64Url({})}.${base64Url({ sub: 'user-1', sid: 'session-1' })}.x; path=/`;
  };

  async function pageAtItsLimit(): Promise<Page> {
    signInWithSession();
    const page = await openPage();
    leaveWorkBehind(page);
    page.sessionNote.noteInactivityLimitPassed('user-1');
    expect(page.sessionNote.usedUpSessionId()).toBe('session-1');
    return page;
  }

  async function expectWorkWaits() {
    expect(appKeys()).toEqual([KEPT_KEY]);
    whileThePageLeaves = undefined;
    whileTheServerAnswers = undefined;
    signInWithSession();
    const back = await openPage();
    expect(back.composer.readPersistedDraft(null)).toBe('an unsent question');
    expect(back.artifactDrafts.readArtifactDraft(ARTIFACT)).toBe('half a sentence');
  }

  it('keeps the unsent work when the same tab notices that the session is gone', async () => {
    const page = await pageAtItsLimit();
    whileThePageLeaves = () => page.auth.getState().resyncSession();
    await page.auth.getState().logout({ endedByItself: true });
    await expectWorkWaits();
  });

  it('leaves the word about it to the notice of the limit, also for a page loaded anew', async () => {
    const page = await pageAtItsLimit();
    let saidOnTheWay: string | null = 'nothing looked yet';
    whileThePageLeaves = async () => {
      await page.auth.getState().resyncSession();
      saidOnTheWay = sessionStorage.getItem('agi.notice.session-ended');
    };
    await page.auth.getState().logout({ endedByItself: true });
    expect(saidOnTheWay).toBeNull();
  });

  it('keeps it when a second tab notices first', async () => {
    const page = await pageAtItsLimit();
    const second = await openPage();
    whileThePageLeaves = () => second.auth.getState().resyncSession();
    await page.auth.getState().logout({ endedByItself: true });
    await expectWorkWaits();
  });

  it('keeps it when the browser died before the page was gone', async () => {
    const page = await pageAtItsLimit();
    await new Promise<void>((left) => {
      whileThePageLeaves = () => {
        left();
        return new Promise(() => undefined);
      };
      void page.auth.getState().logout({ endedByItself: true });
    });
    expect(localStorage.getItem('agi.cache-scope')).toContain('user-1');
    await openPage();
    await vi.waitFor(() => expect(localStorage.getItem('agi.cache-scope')).toBeNull());
    await expectWorkWaits();
  });

  it('keeps it when the server says only then whose session it was', async () => {
    const page = await pageAtItsLimit();
    let answer: () => void = () => undefined;
    whileTheServerAnswers = new Promise((resolve) => (answer = resolve));
    const lookup = page.auth.getState().fetchUser();
    whileThePageLeaves = async () => {
      answer();
      await lookup;
    };
    await page.auth.getState().logout({ endedByItself: true });
    await expectWorkWaits();
  });

  it('leaves nothing of an earlier end when somebody ends the session before its time', async () => {
    signInWithSession();
    const page = await openPage();
    // What could not be put back when the account signed in again.
    localStorage.setItem(
      KEPT_KEY,
      JSON.stringify({
        ownerId: 'user-1',
        endedAt: Date.now() - HOUR,
        seenAt: Date.now(),
        entries: { 'agi.artifact-draft:a1': '{"accountId":"user-1","text":"an old sentence"}' },
      }),
    );
    await page.noticesTheEnd();
    expect(appKeys()).toEqual([]);
  });
});

describe('whose words they are', () => {
  it('a tab that is behind keeps nothing of the account that signed in since', async () => {
    const behind = await openPage();
    signInCookies('user-2');
    const two = await openPage();
    two.composer.writePersistedDraft(null, 'account 2: private question');
    two.composer.writePersistedQueue(CONVERSATION, [{ id: 'q9', text: 'account 2: waiting' }]);
    two.artifactDrafts.writeArtifactDraft(ARTIFACT, 'account 2: half a sentence', 'x');

    expect(behind.auth.getState().user?.id).toBe('user-1');
    await behind.inTab(() => behind.auth.getState().logout({ endedByItself: true }));

    expect(localStorage.getItem(KEPT_KEY)).toBeNull();
    expect(subjectInCookie()).toBe('user-2');
    expect(words(two)).toContain('account 2: private question');
    signInCookies('user-1');
    const one = await openPage();
    expect(words(one)).not.toContain('account 2');
    expect(JSON.stringify({ ...localStorage })).not.toContain('account 2');
  });

  it('keeps no record that names nobody or somebody else, and nothing in a mixed browser', async () => {
    const page = await openPage();
    localStorage.setItem('agi.artifact-draft:bare', 'text of an earlier release');
    localStorage.setItem(
      'agi-composer-draft:v2:x:new-chat',
      JSON.stringify({ version: 2, text: 'of user 2', accountId: 'user-2' }),
    );
    expect(page.kept.keepUnsentWork('user-1', 'inactivity')).toBe(false);
    expect(page.kept.keepUnsentWork('user-2', 'inactivity')).toBe(false);

    page.composer.writePersistedDraft(null, 'mine');
    const { noteSignedInAccount } = await import('../session-note');
    noteSignedInAccount('user-2');
    noteSignedInAccount('user-1');
    expect(page.kept.keepUnsentWork('user-1', 'inactivity')).toBe(false);
  });

  it('gives back only what is its own from an entry that holds two accounts', async () => {
    await endedSession();
    const note = JSON.parse(localStorage.getItem(KEPT_KEY)!) as {
      entries: Record<string, string>;
    };
    const foreign = JSON.stringify({ version: 2, text: 'words of user 2', accountId: 'user-2' });
    note.entries['agi-composer-draft:v2:other:new-chat'] = foreign;
    note.entries['agi.artifact-draft:other'] = JSON.stringify({
      format: 'agi-artifact-draft/1',
      accountId: 'user-2',
      text: 'draft of user 2',
      base: '',
    });
    note.entries['agi-artifacts-store#9'] = note.entries['agi-artifacts-store']!.replaceAll(
      'user-1',
      'user-2',
    ).replaceAll('unsent edit', 'edit of user 2');
    localStorage.setItem(KEPT_KEY, JSON.stringify(note));

    signInCookies('user-1');
    const back = await openPage();
    expect(shownIn(back, ARTIFACT)).toBe('unsent edit');
    expect(back.composer.readPersistedDraft(null)).toBe('an unsent question');
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/of user 2/);
  });

  it('shows a draft of another account to nobody, whatever tab it was typed in', async () => {
    const page = await openPage();
    page.composer.writePersistedDraft(null, 'typed by user 1');
    page.artifactDrafts.writeArtifactDraft(ARTIFACT, 'draft of user 1', 'x');
    const copied = { ...page.storage };
    signInCookies('user-2');

    localStorage.setItem('agi.cache-scope', 'user-2/personal');
    const two = await openPage(copied);
    expect(words(two)).not.toContain('user 1');
  });
});

describe('an artifact draft of the release before, which names nobody', () => {
  const key = `agi.artifact-draft:${ARTIFACT}`;

  it('is kept once it is read as surely theirs', async () => {
    localStorage.setItem(key, 'typed in the release before');
    const page = await openPage();
    expect(page.artifactDrafts.readArtifactDraft(ARTIFACT)).toBe('typed in the release before');
    await page.sessionEnds();
    expect(localStorage.getItem(KEPT_KEY)).toContain('typed in the release before');
    signInCookies('user-1');
    const back = await openPage();
    expect(back.artifactDrafts.readArtifactDraft(ARTIFACT)).toBe('typed in the release before');
  });

  it('is given to nobody where two accounts were seen', async () => {
    const page = await openPage();
    localStorage.setItem('agi.session-note', JSON.stringify({ accountId: 'user-1', shared: true }));
    localStorage.setItem(key, 'of nobody knows whom');
    expect(page.artifactDrafts.readArtifactDraft(ARTIFACT)).toBeNull();
    expect(localStorage.getItem(key)).toBe('of nobody knows whom');
  });
});

describe('several tabs', () => {
  const ORDERS = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];

  async function threeTabs(): Promise<Page[]> {
    const tabs: Page[] = [];
    for (const name of ['one', 'two', 'three']) {
      const tab = await openPage();
      await tab.inTab(() => {
        tab.composer.writePersistedDraft(null, `new chat of tab ${name}`);
        tab.composer.writePersistedDraft(`conversation-${name}`, `words of tab ${name}`);
      });
      tabs.push(tab);
    }
    return tabs;
  }

  const drafts = (page: Page) =>
    ['one', 'two', 'three'].map((name) => page.composer.readPersistedDraft(`conversation-${name}`));

  it.each(ORDERS)(
    'of one account all find all drafts again, whichever notices the end first (%i, %i, %i)',
    async (...order) => {
      const tabs = await threeTabs();
      vi.setSystemTime(Date.now() + SESSION_LASTS);
      for (const index of order) await tabs[index]!.noticesTheEnd();
      signInCookies('user-1');

      const background = await openPage();
      const used = await openPage();
      for (const page of [background, used]) {
        expect(drafts(page)).toEqual([
          'words of tab one',
          'words of tab two',
          'words of tab three',
        ]);
        for (const name of ['one', 'two', 'three']) {
          expect(page.composer.readPersistedDraft(null)).toContain(`new chat of tab ${name}`);
        }
      }

      used.composer.clearPersistedDraft('conversation-one');
      const later = await openPage();
      expect(drafts(later)).toEqual(['', 'words of tab two', 'words of tab three']);
    },
  );

  it.each(ORDERS)(
    'of one account take nothing of another that signed in meanwhile (%i, %i, %i)',
    async (...order) => {
      const tabs = await threeTabs();
      signInCookies('user-2');
      const two = await openPage();
      two.composer.writePersistedDraft(null, 'question of account 2');
      for (const [step, index] of order.entries()) {
        const tab = tabs[index]!;
        await tab.inTab(() =>
          step === 1
            ? tab.auth.getState().logout({ endedByItself: true })
            : tab.auth.getState().resyncSession(),
        );
      }
      expect(two.composer.readPersistedDraft(null)).toBe('question of account 2');
      expect(localStorage.getItem(KEPT_KEY)).toBeNull();
      signInCookies('user-1');
      const one = await openPage();
      expect(one.composer.readPersistedDraft(null)).not.toContain('account 2');
    },
  );
});

describe('between the end and the return', () => {
  it('words typed on in the same tab come back once, with the ones before', async () => {
    const page = await openPage();
    await page.inTab(() => page.composer.writePersistedDraft(CONVERSATION, 'words before the end'));
    await page.sessionEnds();
    await page.inTab(() =>
      page.composer.writePersistedDraft(CONVERSATION, 'words before the end and words after it'),
    );
    const visitor = await openPage(page.storage);
    expect(visitor.composer.readPersistedDraft(CONVERSATION)).toBe('');

    signInCookies('user-1');
    const back = await openPage(page.storage);
    expect(back.composer.readPersistedDraft(CONVERSATION)).toBe(
      'words before the end and words after it',
    );
  });

  it('they are removed when another account signs in first', async () => {
    const page = await openPage();
    await page.sessionEnds();
    await page.inTab(() => page.composer.writePersistedDraft(CONVERSATION, 'typed after the end'));
    signInCookies('user-2');
    const two = await openPage(page.storage);
    expect(two.composer.readPersistedDraft(CONVERSATION)).toBe('');
    expect(JSON.stringify({ ...localStorage })).not.toContain('typed after the end');
  });

  it('a page that goes away while the work is put back loses none of it', async () => {
    await endedSession();
    signInCookies('user-1');
    localStorage.setItem('agi.cache-scope', 'user-1/personal');
    vi.resetModules();
    const { settleKeptUnsentWork } = await import('../kept-unsent-work');
    void settleKeptUnsentWork('user-1');
    const left = localStorage.getItem(KEPT_KEY) ?? '';
    expect(left).toContain('unsent edit');
    expect(left).toContain('an unsent question');

    const back = await openPage();
    expect(words(back)).toBe(
      'an unsent question |  | a waiting message | half a sentence | unsent edit',
    );
    expect(localStorage.getItem(KEPT_KEY)).toBeNull();
  });

  it('a clock set back does not make an expired entry valid again', async () => {
    const page = await endedSession();
    const end = Date.now();
    vi.setSystemTime(end + 6 * DAY);
    expect(page.kept.hasKeptUnsentWork()).toBe(true);
    vi.setSystemTime(end + 8 * DAY);
    const stored = localStorage.getItem(KEPT_KEY)!;
    expect(page.kept.hasKeptUnsentWork()).toBe(false);
    expect(localStorage.getItem(KEPT_KEY)).toBeNull();

    const seen = JSON.parse(stored) as { seenAt: number };
    localStorage.setItem(KEPT_KEY, JSON.stringify({ ...seen, seenAt: end + 8 * DAY }));
    vi.setSystemTime(end + DAY);
    expect(page.kept.hasKeptUnsentWork()).toBe(false);
  });
});

describe('what is remembered of the session', () => {
  it('erases when the end of the session was never learned, or cannot be read', async () => {
    for (const note of [null, '{"accountId":"user-1"}', '{damaged']) {
      signInCookies('user-1');
      const page = await openPage();
      leaveWorkBehind(page);
      if (note === null) localStorage.removeItem('agi.session-note');
      else localStorage.setItem('agi.session-note', note);
      await page.sessionEnds();
      expect(appKeys()).toEqual([]);
    }
  });

  it('moves the end only forward within one session, whichever tab holds the older copy', async () => {
    await openPage();
    const { noteSessionEnd } = await import('../session-note');
    const note = () => JSON.parse(localStorage.getItem('agi.session-note')!) as object;
    const { session } = (window as unknown as { Clerk: { session: Record<string, unknown> } })
      .Clerk;
    const older = new Date(Date.now() + HOUR);
    const newer = new Date(Date.now() + 2 * HOUR);
    const tabHolds = (id: string, expireAt: Date) => {
      Object.assign(session, { id, expireAt });
      noteSessionEnd();
    };
    tabHolds('sess-1', older);
    expect(note()).toMatchObject({ endsAt: older.getTime(), sessionId: 'sess-1' });
    tabHolds('sess-1', newer);
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    for (const end of [older, newer, older, newer, older]) tabHolds('sess-1', end);
    expect(writes).not.toHaveBeenCalled();
    expect(note()).toMatchObject({ endsAt: newer.getTime(), sessionId: 'sess-1' });

    tabHolds('sess-2', older);
    expect(note()).toMatchObject({ endsAt: older.getTime(), sessionId: 'sess-2' });

    document.cookie = `__session=x.${base64Url({ sub: 'user-1', sid: 'sess-2' })}.x; path=/`;
    tabHolds('sess-1', newer);
    expect(note()).toMatchObject({ endsAt: older.getTime(), sessionId: 'sess-2' });
  });

  it.each([
    ['keeps the words when the session reaches the longest life this product allows', 0, true],
    ['erases when somebody ended it before that', 10 * 60_000, false],
  ])('%s', async (_what, before, kept) => {
    const endsAt = Date.now() + HOUR;
    serverSession = { id: 'sess-1', endsAt };
    const page = await openPage();
    await vi.waitFor(() => expect(localStorage.getItem('agi.session-note')).toContain(`${endsAt}`));
    leaveWorkBehind(page);
    const { noteSessionEnd } = await import('../session-note');
    noteSessionEnd();
    vi.setSystemTime(endsAt - before);
    await page.noticesTheEnd();
    expect(localStorage.getItem(KEPT_KEY) !== null).toBe(kept);
  });

  it('knows the inactivity limit the server applies to a closed browser', async () => {
    const page = await openPage();
    leaveWorkBehind(page);
    const { noteInactivityLimit } = await import('../session-note');
    noteInactivityLimit('user-1', 30);
    localStorage.setItem('agi_last_activity', String(Date.now()));
    vi.setSystemTime(Date.now() + HOUR);
    await page.noticesTheEnd();
    expect(appKeys()).toEqual([KEPT_KEY]);
  });

  it('a log-out mark left by a tab that died does not count days later', async () => {
    const page = await openPage();
    page.kept.noteLoggingOut('user-1', 'session-1');
    leaveWorkBehind(page);
    await page.sessionEnds();
    expect(appKeys()).toEqual([KEPT_KEY]);
  });
});

describe('what the sign-in screen may say of a session that is over', () => {
  const said = async () => {
    const { takeSessionEndedWhileShown } = await import('../session-note');
    return takeSessionEndedWhileShown();
  };

  it('is told once when the session was ended elsewhere while this page showed the account', async () => {
    const page = await openPage();
    await page.noticesTheEnd();
    expect(await said()).toBe(true);
    expect(await said()).toBe(false);
  });

  it('is not told when the person logged out here, or signed in again since', async () => {
    const loggedOut = await openPage();
    await loggedOut.inTab(() => loggedOut.auth.getState().logout());
    expect(await said()).toBe(false);

    signInCookies('user-1');
    const back = await openPage();
    await back.noticesTheEnd();
    signInCookies('user-1');
    providerSession('user-1');
    await back.inTab(() => back.auth.getState().resyncSession());
    expect(await said()).toBe(false);
  });

  /** Tells every open page what another one wrote or took out of the browser. */
  const tellOthers = (key: string, newValue: string | null) =>
    window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }));

  describe('with several tabs open when it is ended elsewhere', () => {
    it('is told in a tab whose sign-in screen opens after another tab has cleaned up', async () => {
      const tab = await openPage();
      const first = await openPage();
      await first.noticesTheEnd();
      expect(tab.kept.holdsAccountOfEndedSession()).toBe(false);

      tellOthers('agi.cache-scope', null);

      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(true);
    });

    it('is not told when that other tab is where the person logged out', async () => {
      const tab = await openPage();
      const first = await openPage();
      await first.inTab(() => first.auth.getState().logout());

      tellOthers('agi.notice.session-over', localStorage.getItem('agi.notice.session-over'));
      tellOthers('agi.cache-scope', null);

      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(false);
    });

    it.each([
      ['finds the session over', (page: Page) => page.noticesTheEnd()],
      [
        'reached the inactivity limit',
        (page: Page) => page.inTab(() => page.auth.getState().logout({ endedByItself: true })),
      ],
    ])('is passed on by the tab that %s, as no log out of the person', async (_what, end) => {
      await end(await openPage());
      const mark: unknown = JSON.parse(localStorage.getItem('agi.notice.session-over') ?? 'null');
      expect(mark).toMatchObject({ why: 'ended' });
    });

    it('is told when the server says so before the cookies are gone', async () => {
      const tab = await openPage();
      document.cookie = '__session=; Max-Age=0; path=/';
      await tab.inTab(() => tab.auth.getState().resyncSession());
      expect(tab.auth.getState().user).toBeNull();
      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(true);
    });
  });

  describe('in a tab whose person logged out in another one', () => {
    /** Logs out in a second tab, clean-up included. The first tab hears of it when `heard` runs. */
    const twoTabs = async () => {
      const tab = await openPage();
      const other = await openPage();
      const written = vi.spyOn(Storage.prototype, 'setItem');
      await other.inTab(() => other.auth.getState().logout());
      const notes = written.mock.calls.filter(([key]) => key === 'agi.notice.session-over');
      written.mockRestore();
      expect(localStorage.getItem('agi.logging-out')).toBeNull();
      const heard = () => {
        for (const [key, newValue] of notes) {
          window.dispatchEvent(
            new StorageEvent('storage', { key, newValue, storageArea: localStorage }),
          );
        }
      };
      return { tab, heard };
    };

    it.each([
      ['at once', 0],
      ['a day later', DAY],
    ])('nothing is said when it notices %s', async (_when, later) => {
      const { tab, heard } = await twoTabs();
      heard();
      vi.setSystemTime(Date.now() + later);
      await tab.noticesTheEnd();
      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(false);
    });

    it('nothing is said when it notices before it hears of the log-out', async () => {
      const { tab, heard } = await twoTabs();
      await tab.noticesTheEnd();
      heard();
      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(false);
    });

    it('nothing is said when that tab was loaded before the last release', async () => {
      const tab = await openPage();
      tellOthers('agi.logging-out', JSON.stringify({ accountId: 'user-1', at: Date.now() }));
      await tab.noticesTheEnd();
      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(false);

      const late = await openPage();
      expect(late.sessionNote.sessionEndIsExplained()).toBe(true);
    });

    it('what a tab from before the last release says late does not end the next session', async () => {
      await openPage();
      signInCookies('user-1', 'session-2');
      tellOthers('agi.logging-out', JSON.stringify({ accountId: 'user-1', at: Date.now() }));
      const { heldSessionIsOver, personIsLoggingOut } = await import('../session-over');
      expect(heldSessionIsOver()).toBe(false);
      expect(personIsLoggingOut()).toBe(false);
    });

    it('it is said of a later session that ends elsewhere', async () => {
      const { tab, heard } = await twoTabs();
      heard();
      signInCookies('user-1', 'session-2');
      document.cookie = '__client_uat=200; path=/';
      providerSession('user-1');
      await tab.inTab(() => tab.auth.getState().resyncSession());
      await tab.noticesTheEnd();
      expect(tab.sessionNote.takeSessionEndedWhileShown()).toBe(true);
    });
  });

  it('knows the account of a page that went away before it could notice', async () => {
    const page = await openPage();
    signOutCookies();
    expect(page.kept.holdsAccountOfEndedSession()).toBe(true);
    page.kept.noteLoggingOut('user-1', 'session-1');
    expect(page.kept.holdsAccountOfEndedSession()).toBe(false);
  });
});
