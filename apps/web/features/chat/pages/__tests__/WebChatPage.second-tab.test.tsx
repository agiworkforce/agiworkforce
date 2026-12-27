import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChatStreamRuntimeProvider } from '../../components/ChatStreamRuntimeProvider';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/cloud-contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000931';
const PLAN_ID = '00000000-0000-4000-8000-0000000009c2';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  useParams: () => ({ sessionId: CONVERSATION_ID }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => `/chat/${CONVERSATION_ID}`,
}));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  const session = createClerkSessionFixture(
    () => ({
      getToken: async () => 'fixture-token',
      isLoaded: true,
      userId: 'fixture-user',
      isSignedIn: true,
      sessionId: 'fixture-session',
    }),
    { signOut: vi.fn() },
  );
  return {
    ...session,
    useUser: () => ({ user: null }),
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string) => key,
      i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
  };
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => headers,
}));
vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  fetchPreferenceNamespace: async () => ({ browserReplyReady: true }),
  readAutonomousToolApprovalsAllowed: async () => false,
  PREFERENCE_NAMESPACE_SAVED_EVENT: 'agi:preference-namespace-saved',
}));

vi.mock('@/lib/hooks/useManagedUsageSummary', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getWorstUsagePercent: () => 0,
  readManagedUsageBuckets: () => [],
  useManagedUsageSummary: () => ({ usage: null, refresh: async () => undefined }),
}));

vi.mock('@/lib/hooks/useMediaGeneration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return {
    ...actual,
    useMediaGeneration: () => ({
      generateImage: vi.fn(),
      generateVideo: vi.fn(),
      startVideoGeneration: vi.fn(),
      watchVideoGeneration: vi.fn(),
    }),
  };
});

vi.mock('../../components/Composer/ChatComposerNew', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatComposerNew: ({ onSend }: { onSend: (words: string) => unknown }) => (
    <button type="button" onClick={() => void onSend('refused words')}>
      Send
    </button>
  ),
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ChatMessageList: ({
    onResearchPlanDecision,
  }: {
    onResearchPlanDecision?: (id: string, decision: 'start') => void;
  }) => (
    <button type="button" onClick={() => onResearchPlanDecision?.(PLAN_ID, 'start')}>
      Start
    </button>
  ),
}));
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => null,
}));
vi.mock('../../hooks/use-artifact-cloud-sync', () => ({ useArtifactCloudSync: vi.fn() }));
vi.mock('../../hooks/use-share-conversation', () => ({
  useShareConversation: () => ({
    share: vi.fn(),
    isSharing: false,
    view: null,
    isViewCurrent: () => false,
    workspacePending: false,
    workspaceUnavailable: false,
    inventoryIncomplete: false,
  }),
}));
vi.mock('../../hooks/use-conversation-branches', () => ({
  useConversationBranches: () => ({
    groupsByMessageId: {},
    branchingMessageId: null,
    createBranch: vi.fn(),
    switchBranch: vi.fn(),
  }),
}));
vi.mock('../../hooks/use-keyboard-shortcuts', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  findShortcutDoc: vi.fn(() => undefined),
  formatShortcutKeys: vi.fn(() => []),
  KEYBOARD_SHORTCUT_DOCS: [],
  useKeyboardShortcuts: vi.fn(),
  checkShortcutBinding: vi.fn(),
  chordFromKeyboardEvent: vi.fn(),
  isRebindableShortcut: vi.fn(() => false),
  withShortcutBindings: vi.fn((docs: unknown) => docs),
}));

vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettingsModal: () => ({ openSettings: vi.fn() }),
}));
vi.mock('@/features/connectors/stores/tool-permissions-store', async (importOriginal) => {
  const state = { hydrateFromServer: vi.fn() };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useToolPermissionsStore: Object.assign(
      (selector: (value: typeof state) => unknown) => selector(state),
      { getState: () => state },
    ),
  };
});

vi.mock('@features/projects', async (importOriginal) => {
  const projectState = {
    projects: [],
    activeProjectId: null,
    setActiveProject: vi.fn(),
    updateProject: vi.fn(),
    removeProject: vi.fn(),
    setProjects: vi.fn(),
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useManagedCloudProjects: () => ({ projects: [], isReady: true }),
    useProjectStore: (selector: (value: typeof projectState) => unknown) => selector(projectState),
    ProjectSettingsDialog: () => null,
  };
});
vi.mock('@features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: {
    updateProject: vi.fn(),
    deleteProject: vi.fn(),
    createProject: vi.fn(),
  },
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, Sidebar: () => null };
});
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return {
    ...actual,
    LocalByokHandoffDialog: () => null,
    UsageWarningBanner: () => null,
  };
});

vi.mock('../../components/dialogs/GlobalSearchDialog', () => ({ GlobalSearchDialog: () => null }));
vi.mock('../../components/dialogs/KeyboardShortcutsDialog', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  KeyboardShortcutsDialog: () => null,
}));
vi.mock('../../components/dialogs/CreateProjectDialog', () => ({
  CreateProjectDialog: () => null,
}));
vi.mock('../../components/dialogs/UpgradePlanDialog', () => ({
  UpgradePlanDialog: () => null,
}));
vi.mock('@features/billing/components/UpgradeConfirmDialog', () => ({
  UpgradeConfirmDialog: () => null,
}));
vi.mock('@/features/time-focus/TimeFocusReminder', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TimeFocusReminder: () => null,
}));
vi.mock('../../components/ConversationTitleMenu', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  ConversationTitleMenu: () => null,
}));
vi.mock('../../components/approvals/ApprovalInbox', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ApprovalInbox: () => null,
}));
vi.mock('../../components/work-session/WorkSessionPanel', () => ({
  hasWorkSession: () => false,
  WorkSessionPanel: () => null,
  WorkSessionToggleButton: () => null,
}));
vi.mock('../../components/artifacts/ArtifactsPanel', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ArtifactsPanel: () => null,
  ArtifactsToggleButton: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: ({ children }: { children?: ReactNode }) => <>{children}</>,
  ResearchToggleButton: () => null,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';

const workspaceFixture = createWebChatWorkspaceFixture();
import { useChatStore } from '@shared/stores/web-chat-store';
import { __resetSavedCopiesForTests, noteMessageSaved } from '../../lib/cached-transcript';
import {
  __resetUnsentQuestionsForTests,
  keepUnsentQuestion,
  takeUnsentQuestions,
} from '../../lib/unsent-questions';
import { __resetPageAccountForTests, notePageAccount } from '@shared/stores/page-account';
import { __resetComposerDraftStorageForTests } from '../../components/Composer/composer-draft-storage';

const QUESTION_ID = '00000000-0000-4000-8000-0000000009c1';
const OTHER_QUESTION_ID = '00000000-0000-4000-8000-0000000009d1';
const OTHER_ANSWER_ID = '44444444-4444-4444-8444-444444444444';
const RUN_ID = '11111111-1111-4111-8111-111111111111';
const RUNS_PATH = '/api/llm/v1/chat/completions/runs';
const STARTED_AT = '2026-12-27T01:00:00.000Z';

const conversation = {
  id: CONVERSATION_ID,
  title: 'Iron and gold',
  model: null,
  project_id: null,
  pinned: false,
  starred: false,
  archived: false,
  is_temporary: false,
  active_leaf_message_id: null,
  created_at: '2026-12-27T00:00:00.000Z',
  updated_at: '2026-12-27T00:00:00.000Z',
};
const message = (
  id: string,
  role: 'user' | 'assistant',
  minute: number,
  content: string,
  metadata: Record<string, unknown> = {},
) => ({
  id,
  parent_id: null,
  role,
  content,
  model: null,
  provider: null,
  input_tokens: 0,
  output_tokens: 0,
  created_at: new Date(Date.parse(conversation.created_at) + minute * 60_000).toISOString(),
  metadata,
});
const plan = {
  phase: 'awaiting_approval',
  label: 'Review the plan',
  steps: [{ id: 'step-1', type: 'search', description: 'Compare the prices', status: 'pending' }],
};
const PLANNED = [
  message(QUESTION_ID, 'user', 0, 'compare iron and gold'),
  message(PLAN_ID, 'assistant', 1, 'The plan.', { research: plan }),
];
const OTHER_QUESTION = message(OTHER_QUESTION_ID, 'user', 2, 'QA long', {
  answeringRunId: RUN_ID,
});
const run = {
  id: RUN_ID,
  userId: 'fixture-user',
  requestId: `agi.chat.web.send.${OTHER_ANSWER_ID}`,
  conversationId: CONVERSATION_ID,
  originSurface: 'web',
  workMode: 'chat',
  state: 'running',
  provider: 'qa-provider',
  model: 'qa-model',
  lastEventSequence: 1,
  cancellationRequestedAt: null,
  completedAt: null,
  createdAt: STARTED_AT,
  updatedAt: STARTED_AT,
  staleForMs: 0,
};
const events = [
  { type: 'lifecycle', phase: 'started' },
  { type: 'text-delta', delta: 'line 1' },
].map((event, sequence) => ({
  schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
  sessionId: CONVERSATION_ID,
  turnId: OTHER_ANSWER_ID,
  sequence,
  emittedAtMs: Date.parse(STARTED_AT) + sequence,
  event,
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function Wrapper({ children }: { children: ReactNode }) {
  const Base = workspaceFixture.wrapper;
  return (
    <Base>
      <ChatStreamRuntimeProvider>{children}</ChatStreamRuntimeProvider>
    </Base>
  );
}

/** The server while another tab's question is being answered; `rows` is what the chat holds. */
function serveAnswering(rows: unknown[], isAnswering: () => boolean, readMs = 0): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(String(input), 'http://localhost');
      if (pathname === '/api/llm/v1/chat/completions') {
        return json(
          {
            error: {
              code: 'conversation_run_in_progress',
              message: 'This conversation already has a response in progress.',
              run_id: RUN_ID,
              question_saved: false,
              question_being_answered: false,
            },
          },
          409,
        );
      }
      if (pathname === RUNS_PATH) return json({ runs: isAnswering() ? [run] : [] });
      if (pathname === `${RUNS_PATH}/${RUN_ID}`) {
        const after = Number(searchParams.get('afterSequence') ?? -1);
        return json({
          run,
          events: events.filter(({ sequence }) => sequence > after),
          nextAfterSequence: 1,
        });
      }
      if (pathname === `/api/chat/conversations/${CONVERSATION_ID}` && !init?.method) {
        const messages = [...rows];
        await new Promise((resolve) => setTimeout(resolve, isAnswering() ? readMs : 0));
        return json({ conversation, messages, total: messages.length, hasMore: false });
      }
      return json({});
    }),
  );
}

const shown = () => useChatStore.getState().messages.map(({ id }) => id);

async function openPage(ids: string[]): Promise<ReturnType<typeof render>> {
  let page!: ReturnType<typeof render>;
  await act(async () => {
    page = render(<WebChatPage />, { wrapper: Wrapper });
  });
  await vi.waitFor(() => expect(shown()).toEqual(ids), { timeout: 8_000 });
  return page;
}

describe('a page whose chat is being answered in another tab', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
    window.localStorage.clear();
    window.sessionStorage.clear();
    __resetComposerDraftStorageForTests();
    __resetUnsentQuestionsForTests();
    __resetSavedCopiesForTests();
    useChatStore.getState().reset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['at once', 0],
    ['slowly', 60],
  ])(
    'keeps a research plan it could not start, with the other question and its answer below it, when the chat is read %s',
    async (_name, readMs) => {
      const rows = [...PLANNED];
      let answering = false;
      serveAnswering(rows, () => answering, readMs);
      const page = await openPage([QUESTION_ID, PLAN_ID]);
      const start = await screen.findByRole('button', { name: 'Start' }, { timeout: 8_000 });

      rows.push(OTHER_QUESTION);
      answering = true;
      await userEvent.click(start);

      await vi.waitFor(
        () => expect(shown()).toEqual([QUESTION_ID, PLAN_ID, OTHER_QUESTION_ID, OTHER_ANSWER_ID]),
        { timeout: 8_000 },
      );
      await vi.waitFor(() =>
        expect(useChatStore.getState().messages.at(-1)).toMatchObject({
          content: 'line 1',
          isStreaming: true,
        }),
      );
      expect(useChatStore.getState().messages[1]?.metadata?.research?.phase).toBe(
        'awaiting_approval',
      );
      page.unmount();
    },
    30_000,
  );

  it('keeps the words that were refused while the next ones are written, also through a reload', async () => {
    const rows = [...PLANNED];
    let answering = false;
    serveAnswering(rows, () => answering);
    const page = await openPage([QUESTION_ID, PLAN_ID]);
    const send = await screen.findByRole('button', { name: 'Send' }, { timeout: 8_000 });

    rows.push(OTHER_QUESTION);
    answering = true;
    act(() => useChatStore.getState().setDraftContent('next words', CONVERSATION_ID));
    await userEvent.click(send);

    await vi.waitFor(
      () =>
        expect(useChatStore.getState().deferredUnsentDraftsByConversation).toEqual({
          [CONVERSATION_ID]: 'refused words',
        }),
      { timeout: 8_000 },
    );
    await vi.waitFor(() =>
      expect(shown()).toEqual([QUESTION_ID, PLAN_ID, OTHER_QUESTION_ID, OTHER_ANSWER_ID]),
    );
    page.unmount();
    __resetUnsentQuestionsForTests();
    __resetComposerDraftStorageForTests();
    expect(takeUnsentQuestions(CONVERSATION_ID, () => false)).toMatchObject([
      { text: 'refused words' },
    ]);
  }, 30_000);

  it('shows the words that waited in a tab which is closed now, without those the server holds', async () => {
    const closedTab = (unsent: { id: string; text: string }[]) =>
      window.localStorage.setItem(
        `agi-composer-draft:v2:closed-tab:${CONVERSATION_ID}`,
        JSON.stringify({ version: 2, text: '', unsent, accountId: 'fixture-user' }),
      );
    const locks = {
      request: async (_name: string, ...rest: unknown[]) =>
        (rest.at(-1) as (lock: object) => unknown)({}),
    };
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: locks });
    notePageAccount('fixture-user');
    closedTab([
      { id: QUESTION_ID, text: 'compare iron and gold' },
      { id: 'refused-1', text: 'QA echo koala' },
    ]);
    serveAnswering([...PLANNED], () => false);

    const page = await openPage([QUESTION_ID, PLAN_ID]);

    await vi.waitFor(
      () => expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe('QA echo koala'),
      { timeout: 8_000 },
    );
    expect(window.localStorage.getItem(`agi-composer-draft:v2:closed-tab:${CONVERSATION_ID}`)).toBe(
      null,
    );
    page.unmount();
    __resetPageAccountForTests();
    Reflect.deleteProperty(window.navigator, 'locks');
  }, 30_000);

  it('takes the words of a closed tab back when the server gets their message a moment later', async () => {
    const locks = {
      request: async (_name: string, ...rest: unknown[]) =>
        (rest.at(-1) as (lock: object) => unknown)({}),
    };
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: locks });
    notePageAccount('fixture-user');
    window.localStorage.setItem(
      `agi-composer-draft:v2:closed-tab:${CONVERSATION_ID}`,
      JSON.stringify({
        version: 2,
        text: '',
        unsent: [{ id: OTHER_QUESTION_ID, text: 'QA long' }],
        accountId: 'fixture-user',
      }),
    );
    const rows = [...PLANNED];
    serveAnswering(rows, () => false);
    const page = await openPage([QUESTION_ID, PLAN_ID]);
    const givenBack = () => useChatStore.getState().getDraftContent(CONVERSATION_ID);
    await vi.waitFor(() => expect(givenBack()).toBe('QA long'), { timeout: 8_000 });

    rows.push(message(OTHER_QUESTION_ID, 'user', 2, 'QA long'));
    act(() => void window.dispatchEvent(new Event('focus')));

    await vi.waitFor(() => expect(shown()).toEqual([QUESTION_ID, PLAN_ID, OTHER_QUESTION_ID]), {
      timeout: 8_000,
    });
    expect(givenBack()).toBe('');
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('QA long');
    page.unmount();
    __resetPageAccountForTests();
    Reflect.deleteProperty(window.navigator, 'locks');
  }, 30_000);

  it('gives words back only once the answer they may be the question of is over', async () => {
    notePageAccount('fixture-user');
    keepUnsentQuestion(CONVERSATION_ID, { id: crypto.randomUUID(), text: 'QA long, shorter' });
    // A reload: the words are kept, and this page knows nothing of their send.
    __resetUnsentQuestionsForTests();
    let answering = true;
    serveAnswering([...PLANNED], () => answering);
    const page = await openPage([QUESTION_ID, PLAN_ID]);
    const givenBack = () => [
      useChatStore.getState().getDraftContent(CONVERSATION_ID),
      ...Object.values(useChatStore.getState().deferredUnsentDraftsByConversation),
    ];
    await new Promise((resolve) => setTimeout(resolve, 7_000));
    expect(givenBack().join('')).toBe('');

    answering = false;
    await vi.waitFor(() => expect(givenBack().join('')).toBe('QA long, shorter'), {
      timeout: 15_000,
    });
    page.unmount();
    __resetPageAccountForTests();
  }, 30_000);

  it('follows the answer another tab asks again for a question this tab sent', async () => {
    const answered = [
      message(QUESTION_ID, 'user', 0, 'QA long'),
      message(PLAN_ID, 'assistant', 1, 'line 0', { finishReason: 'stopped' }),
    ];
    const rows = [...answered];
    let answering = false;
    serveAnswering(rows, () => answering);
    const page = await openPage([QUESTION_ID, PLAN_ID]);
    await screen.findByRole('button', { name: 'Send' }, { timeout: 8_000 });
    // Its own turn: the tab saved the question and has not read it back.
    act(() => answered.forEach(({ id }) => noteMessageSaved(id)));

    rows[0] = message(QUESTION_ID, 'user', 0, 'QA long', { answeringRunId: RUN_ID });
    answering = true;
    act(() => void window.dispatchEvent(new Event('focus')));

    await vi.waitFor(() => expect(shown()).toEqual([QUESTION_ID, OTHER_ANSWER_ID]), {
      timeout: 8_000,
    });
    await vi.waitFor(() =>
      expect(useChatStore.getState().messages.at(-1)).toMatchObject({
        content: 'line 1',
        isStreaming: true,
      }),
    );
    page.unmount();
  }, 30_000);
});
