import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MANAGED_CLOUD_DRAFT_SAVE_DEBOUNCE_MS } from '@agiworkforce/cloud-contracts';
import {
  __resetConversationListLoadForTests,
  useConversations,
} from '@/lib/hooks/useConversations';
import { useConversationDraftSync } from '@/features/chat/hooks/use-conversation-draft-sync';
import { __resetSavedCopiesForTests } from '@/features/chat/lib/cached-transcript';
import { parkUnsentDraft, parkUnsentWords } from '@/features/chat/lib/parked-draft';
import {
  __resetUnsentQuestionsForTests,
  takeUnsentQuestions,
} from '@/features/chat/lib/unsent-questions';
import { clearObservedConversationDraftRevisions } from '@/features/chat/services/conversation-draft';
import { useChatStore } from '@shared/stores/web-chat-store';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { __resetComposerDraftStorageForTests } from './composer-draft-storage';

/**
 * A saved chat's draft is kept twice, in this browser at once and on the server a moment later.
 * Every case here ends the page in between and asks what the next one shows.
 */
vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(
    () => ({
      getToken: async () => 'fixture-token',
      isLoaded: true,
      userId: 'fixture-user',
      isSignedIn: true,
      sessionId: 'fixture-session',
    }),
    { signOut: vi.fn() },
  );
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => headers,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));

const CHAT = '00000000-0000-4000-8000-0000000000d1';
const NEXT = 'next words';
const REFUSED = 'refused words';
const MESSAGE = {
  parent_id: null,
  role: 'user',
  model: null,
  provider: null,
  input_tokens: 0,
  output_tokens: 0,
  metadata: {},
};

/** What the server holds of the draft, and whether an answer to a save still reaches the page. */
const server = {
  draft: '',
  revision: 0,
  saves: 0,
  answers: true,
  /** How long ago the draft was saved, by a clock that has nothing to do with the page's. */
  draftAgeMs: 0,
  messages: [] as object[],
  time: () => new Date(Date.parse(revision()) + server.draftAgeMs).toUTCString(),
};

const revision = () => new Date(Date.UTC(2031, 0, 1) + server.revision * 1_000).toISOString();
const changedElsewhere = (draft: string) => {
  server.draft = draft;
  server.revision += 1;
};
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { date: server.time() } });

let readAgain: () => Promise<boolean>;

function Chat() {
  const { loadConversation, refreshOpenConversation } = useConversations();
  useEffect(() => {
    readAgain = () => refreshOpenConversation(CHAT);
  }, [refreshOpenConversation]);
  useConversationDraftSync();
  const [read, setRead] = useState(false);
  useEffect(() => {
    let left = false;
    void loadConversation(CHAT).then(() => !left && setRead(true));
    return () => {
      left = true;
    };
  }, [loadConversation]);
  return read ? <ChatComposerNew onSend={vi.fn()} conversationId={CHAT} /> : null;
}

const box = () => screen.findByRole('textbox', { name: /message input/i });
const type = async (value: string) => fireEvent.change(await box(), { target: { value } });

async function open(): Promise<void> {
  await act(async () => {
    render(<Chat />);
  });
  await box();
}

/** The page ends without any cleanup of its own, as a reload or a crash ends it. */
async function reload(): Promise<void> {
  const stored = { ...window.localStorage };
  const tab = { ...window.sessionStorage };
  cleanup();
  await act(async () => undefined);
  window.localStorage.clear();
  window.sessionStorage.clear();
  Object.entries(stored).forEach(([key, value]) => window.localStorage.setItem(key, value));
  Object.entries(tab).forEach(([key, value]) => window.sessionStorage.setItem(key, value));
  forgetPage();
  await open();
}

function forgetPage(): void {
  __resetComposerDraftStorageForTests();
  __resetUnsentQuestionsForTests();
  __resetSavedCopiesForTests();
  __resetConversationListLoadForTests();
  clearObservedConversationDraftRevisions();
  useChatStore.getState().reset();
  resetSendPendingFlagForTests();
}

const saved = (draft: string) =>
  waitFor(() => expect(server.draft).toBe(draft), {
    timeout: MANAGED_CLOUD_DRAFT_SAVE_DEBOUNCE_MS + 3_000,
  });

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  forgetPage();
  Object.assign(server, {
    draft: '',
    revision: 0,
    saves: 0,
    answers: true,
    draftAgeMs: 0,
    messages: [],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes(CHAT)) {
        return json({ conversations: [], hasMore: false, nextOffset: 0 });
      }
      if (init?.method === 'PUT') {
        const { draft } = JSON.parse(String(init.body)) as { draft: string | null };
        changedElsewhere(draft ?? '');
        server.saves += 1;
        if (!server.answers) return new Promise<Response>(() => undefined);
        return json({ saved: true, draftUpdatedAt: revision() });
      }
      return json({
        conversation: {
          id: CHAT,
          title: 'Iron and gold',
          model: 'auto',
          project_id: null,
          pinned: false,
          starred: false,
          archived: false,
          is_temporary: false,
          created_at: '2026-12-27T00:00:00.000Z',
          updated_at: '2026-12-27T00:00:00.000Z',
          draft: server.draft || null,
          draft_updated_at: server.revision > 0 ? revision() : null,
        },
        messages: server.messages,
        total: server.messages.length,
        hasMore: false,
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the draft of a saved chat after a reload', () => {
  const refuseAndPutBack = async () => {
    await type(NEXT);
    await saved(NEXT);
    act(() => parkUnsentDraft(CHAT, REFUSED));
    fireEvent.click(await screen.findByRole('button', { name: /^Put in the message box/ }));
    expect(await box()).toHaveValue(`${NEXT}\n\n${REFUSED}`);
  };

  it('still has the refused words that were just put back', async () => {
    await open();
    await refuseAndPutBack();
    expect(server.draft).toBe(NEXT);

    await reload();

    expect(await box()).toHaveValue(`${NEXT}\n\n${REFUSED}`);
    expect(takeUnsentQuestions(CHAT, () => false)).toEqual([]);
    await saved(`${NEXT}\n\n${REFUSED}`);
  });

  it('is saved for the other devices once the words are put back, without another key', async () => {
    await open();
    await refuseAndPutBack();

    await saved(`${NEXT}\n\n${REFUSED}`);
  });

  it('is saved as well when refused words are put into an emptied box', async () => {
    await open();
    await type(NEXT);
    act(() => parkUnsentDraft(CHAT, REFUSED));
    await type('');
    fireEvent.click(await screen.findByRole('button', { name: /^Put in the message box/ }));

    await saved(REFUSED);
  });

  it.each([
    ['added', `${NEXT} and more`],
    ['changed', 'other words'],
  ])('has the words %s since the last save', async (_name, words) => {
    await open();
    await type(NEXT);
    await saved(NEXT);
    await type(words);

    await reload();

    expect(await box()).toHaveValue(words);
  });

  it('has the words typed anew after the old ones were deleted', async () => {
    await open();
    await type(NEXT);
    await saved(NEXT);
    await type('');
    await type('a new start');

    await reload();

    expect(await box()).toHaveValue('a new start');
  });

  it('has the words written while a save was still unanswered', async () => {
    await open();
    server.answers = false;
    await type(NEXT);
    await saved(NEXT);
    await type('other words');

    await reload();

    expect(await box()).toHaveValue('other words');
  });

  it('is the other device its version when that one wrote last', async () => {
    await open();
    await type(NEXT);
    await saved(NEXT);
    changedElsewhere('from the phone');

    await reload();
    expect(await box()).toHaveValue('from the phone');
    await reload();
    expect(await box()).toHaveValue('from the phone');
    expect(screen.queryByTestId('unsent-waiting')).toBeNull();
  });

  it('has the words typed last when another tab wrote before them, with that draft above', async () => {
    await open();
    await type(NEXT);
    await saved(NEXT);
    changedElsewhere('beta');
    await type('gamma');
    server.draftAgeMs = 60_000;

    await reload();

    expect(await box()).toHaveValue('gamma');
    expect(await screen.findByTestId('unsent-waiting')).toHaveTextContent('Not sent: beta');
    await saved('gamma');
    await reload();
    expect(await box()).toHaveValue('gamma');
    expect(takeUnsentQuestions(CHAT, () => false)).toMatchObject([{ text: 'beta' }]);
  });

  it('has the draft of the other tab when that one was written last, with its own above', async () => {
    await open();
    await type(NEXT);
    await saved(NEXT);
    await type('gamma');
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    changedElsewhere('beta');

    await reload();

    expect(await box()).toHaveValue('beta');
    expect(await screen.findByTestId('unsent-waiting')).toHaveTextContent('Not sent: gamma');
  });

  describe('that lost to another one and waits above the box', () => {
    /** A message of the person, `seconds` after the server's draft was saved. */
    const sentElsewhere = (content: string, seconds: number, role = 'user') => {
      const sentAt = new Date(Date.parse(revision()) + seconds * 1_000).toISOString();
      server.messages.push({
        ...MESSAGE,
        id: crypto.randomUUID(),
        role,
        content,
        created_at: sentAt,
      });
    };
    const withBetaWaiting = async () => {
      await open();
      await type(NEXT);
      await saved(NEXT);
      changedElsewhere('beta');
      await type('gamma');
      server.draftAgeMs = 60_000;
      await reload();
      expect(await screen.findByTestId('unsent-waiting')).toHaveTextContent('Not sent: beta');
    };

    it('is no longer called not sent once the other tab has sent it', async () => {
      await withBetaWaiting();

      sentElsewhere('beta', 30);
      await act(async () => void (await readAgain()));

      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(await box()).toHaveValue('gamma');
      await reload();
      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(takeUnsentQuestions(CHAT, () => false)).toEqual([]);
    });

    it('does not come back on the next page when it was sent in between', async () => {
      await withBetaWaiting();
      sentElsewhere('beta', 30);

      await reload();

      expect(await box()).toHaveValue('gamma');
      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(takeUnsentQuestions(CHAT, () => false)).toEqual([]);
    });

    it('goes as well when it was the one written here', async () => {
      await open();
      await type(NEXT);
      await saved(NEXT);
      await type('gamma');
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      changedElsewhere('beta');
      await reload();
      expect(await screen.findByTestId('unsent-waiting')).toHaveTextContent('Not sent: gamma');

      sentElsewhere('gamma', 30);
      await act(async () => void (await readAgain()));

      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(await box()).toHaveValue('beta');
    });

    it('stays while the same words are only in an older message or in an answer', async () => {
      await withBetaWaiting();

      sentElsewhere('beta', -30);
      sentElsewhere('beta', 30, 'assistant');
      sentElsewhere('beta and more', 40);
      await act(async () => void (await readAgain()));

      expect(screen.getByTestId('unsent-waiting')).toHaveTextContent('Not sent: beta');
      await reload();
      expect(takeUnsentQuestions(CHAT, () => false)).toMatchObject([{ text: 'beta' }]);
    });

    it('goes for good when the person removes it', async () => {
      await withBetaWaiting();

      fireEvent.click(screen.getByRole('button', { name: 'Remove: beta' }));

      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(await box()).toHaveValue('gamma');
      await reload();
      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(takeUnsentQuestions(CHAT, () => false)).toEqual([]);
    });
  });

  describe('that a message came back into, although the server turns out to hold it', () => {
    const QUESTION = { id: '00000000-0000-4000-8000-0000000000e1', text: REFUSED };
    const question = () => ({
      ...MESSAGE,
      id: QUESTION.id,
      content: REFUSED,
      created_at: revision(),
    });

    it.each([
      ['empties the box that has only its words', '', '', null],
      ['takes its row away and leaves the words of the box', NEXT, NEXT, REFUSED],
    ])('%s', async (_name, written, left, row) => {
      await open();
      if (written) await type(written);
      act(() => parkUnsentWords(CHAT, [QUESTION]));
      if (row) expect(await screen.findByTestId('unsent-waiting')).toHaveTextContent(row);
      else expect(await box()).toHaveValue(REFUSED);

      server.messages.push(question());
      await act(async () => void (await readAgain()));

      expect(await box()).toHaveValue(left);
      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
      expect(screen.queryByText(/Couldn't send/)).toBeNull();
      await reload();
      expect(await box()).toHaveValue(left);
      expect(screen.queryByTestId('unsent-waiting')).toBeNull();
    });

    it('leaves the box alone once the person has changed its words', async () => {
      await open();
      act(() => parkUnsentWords(CHAT, [QUESTION]));
      await type(`${REFUSED}, shorter`);

      server.messages.push(question());
      await act(async () => void (await readAgain()));

      expect(await box()).toHaveValue(`${REFUSED}, shorter`);
    });

    it.each([
      ['were deleted or sent', ''],
      ['were changed', `${REFUSED}, shorter`],
    ])(
      'leaves the same words alone when they are written anew after they %s',
      async (_n, since) => {
        await open();
        act(() => parkUnsentWords(CHAT, [QUESTION]));
        expect(await box()).toHaveValue(REFUSED);
        await type(since);
        await type(REFUSED);

        server.messages.push(question());
        await act(async () => void (await readAgain()));

        expect(await box()).toHaveValue(REFUSED);
        await reload();
        expect(await box()).toHaveValue(REFUSED);
      },
    );
  });
});
