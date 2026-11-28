import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, render } from '@testing-library/react';
import { useEffect } from 'react';
import {
  ChatStreamRuntimeProvider,
  useChatStreamRuntime,
} from '../../components/ChatStreamRuntimeProvider';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/cloud-contracts';
import { listCanonicalModels } from '@agiworkforce/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const CONVERSATION_ID = '00000000-0000-4000-8000-000000000931';
const USER_MESSAGE_ID = '00000000-0000-4000-8000-0000000009c1';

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

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => {
  const { useChatStore } = await import('@shared/stores/web-chat-store');
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useConversations: () => ({
      conversations: useChatStore((state) => state.conversations),
      isLoading: false,
      createConversation: vi.fn(),
      loadConversation: vi.fn(),
      refreshOpenConversation: vi.fn(async () => undefined),
      deleteConversation: vi.fn(),
      updateConversation: vi.fn(async () => true),
      setActiveConversation: vi.fn(),
    }),
  };
});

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
  ChatComposerNew: () => <div data-testid="chat-composer" />,
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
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

const RUN_MODEL = listCanonicalModels().find((model) => model.provider === 'openai')?.id ?? '';

const RUN_ID = '11111111-1111-4111-8111-111111111111';
const RUN_PATH = `/api/llm/v1/chat/completions/runs/${RUN_ID}`;
const ASSISTANT_ID = '44444444-4444-4444-8444-444444444444';

function Wrapper({ children }: { children: ReactNode }) {
  const Base = workspaceFixture.wrapper;
  return (
    <Base>
      <ChatStreamRuntimeProvider>{children}</ChatStreamRuntimeProvider>
    </Base>
  );
}

describe('reload mid-run on the real page', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('re-attaches without a render loop', async () => {
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a) => {
      errors.push(String(a[0]));
    });
    useChatStore.getState().reset();
    useChatStore.getState().setConversations([
      {
        id: CONVERSATION_ID,
        title: 'Bakery',
        createdAt: '2026-09-07T22:40:00.000Z',
        updatedAt: '2026-09-07T22:43:00.000Z',
      },
    ]);
    const startedAt = Date.now() - 45_000;
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, [
      {
        id: USER_MESSAGE_ID,
        role: 'user',
        content: 'bakery',
        createdAt: new Date(startedAt - 1000).toISOString(),
      },
    ]);
    const base = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: CONVERSATION_ID,
      turnId: ASSISTANT_ID,
    };
    const ev = (sequence: number, event: Record<string, unknown>) => ({
      ...base,
      sequence,
      emittedAtMs: startedAt + sequence * 100,
      event,
    });
    const events = [
      ev(0, { type: 'lifecycle', phase: 'started' }),
      ...Array.from({ length: 250 }, (_, i) =>
        ev(i + 1, { type: 'reasoning-delta', delta: `thinking ${i} ` }),
      ),
      ev(251, {
        type: 'tool-execution-start',
        toolCallId: 't1',
        name: 'skill',
        category: 'skill',
        summary: 'Loading skill',
        input: null,
      }),
      ev(252, {
        type: 'tool-execution-end',
        toolCallId: 't1',
        name: 'skill',
        output: null,
        isError: false,
        elapsedMs: 10,
      }),
      ev(253, { type: 'text-delta', delta: 'Here is' }),
    ];
    const run = {
      id: RUN_ID,
      userId: 'fixture-user',
      requestId: `agi.chat.web.send.${ASSISTANT_ID}`,
      conversationId: CONVERSATION_ID,
      originSurface: 'web',
      workMode: 'chat',
      state: 'running',
      provider: 'openai',
      model: RUN_MODEL,
      lastEventSequence: 253,
      cancellationRequestedAt: null,
      completedAt: null,
      createdAt: new Date(startedAt).toISOString(),
      updatedAt: new Date().toISOString(),
      staleForMs: 0,
    };
    let polls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/llm/v1/chat/completions/runs?'))
          return new Response(JSON.stringify({ runs: [run] }));
        if (url.startsWith(RUN_PATH)) {
          polls += 1;
          const q = new URL(url, 'http://x').searchParams;
          const after = Number(q.get('after') ?? -1);
          const limit = Number(q.get('limit') ?? 100);
          const page = events.filter((e) => e.sequence > after).slice(0, limit);
          const next = page.length ? page[page.length - 1]!.sequence : after;
          const done = next >= 253 && polls > 6;
          return new Response(
            JSON.stringify({
              run: {
                ...run,
                state: done ? 'ready_for_review' : 'running',
                completedAt: done ? new Date().toISOString() : null,
              },
              events: page,
              nextAfterSequence: next,
            }),
          );
        }
        return new Response('{}', { status: 200 });
      }),
    );

    await act(async () => {
      render(<WebChatPage />, { wrapper: Wrapper });
    });
    await vi.waitFor(
      () => expect(useChatStore.getState().messages.some((m) => m.id === ASSISTANT_ID)).toBe(true),
      { timeout: 8000 },
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 7000));
    });
    spy.mockRestore();
    const a = useChatStore.getState().messages.find((m) => m.id === ASSISTANT_ID);

    expect(errors.filter((e) => /Maximum update depth/.test(e))).toEqual([]);
    expect(a?.content).toBe('Here is');
  }, 40000);
});

function Driver() {
  const runtime = useChatStreamRuntime();
  useEffect(() => {
    void runtime.sendMessage('Build an Excel budget workbook', {
      conversationId: CONVERSATION_ID,
      workMode: 'agiwork',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

describe('function-budget detach on the real page', () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the journal after the detach and shows the whole answer and its file', async () => {
    useChatStore.getState().reset();
    useChatStore.getState().setConversations([
      {
        id: CONVERSATION_ID,
        title: 'Budget',
        createdAt: '2026-09-07T22:40:00.000Z',
        updatedAt: '2026-09-07T22:43:00.000Z',
      },
    ]);
    useChatStore.getState().setActiveConversationWithMessages(CONVERSATION_ID, []);
    const turnId = 'turn-detach';
    const base = { schemaVersion: AGENT_EVENT_SCHEMA_VERSION, sessionId: CONVERSATION_ID, turnId };
    const ev = (sequence: number, event: Record<string, unknown>) => ({
      ...base,
      sequence,
      emittedAtMs: 5_000 + sequence,
      event,
    });
    const later = [
      ...Array.from({ length: 250 }, (_, i) =>
        ev(i + 1, { type: 'reasoning-delta', delta: `r${i} ` }),
      ),
      ev(251, { type: 'text-delta', delta: 'the rest and how' }),
      ev(252, {
        type: 'artifact-produced',
        artifactId: 'file-1',
        name: 'Monthly_Budget.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        uri: '/api/files/file-1',
        sizeBytes: 9000,
      }),
      ev(253, { type: 'stop', reason: 'end-turn' }),
    ];
    const run = {
      id: RUN_ID,
      userId: 'fixture-user',
      requestId: 'req-detach-1',
      conversationId: CONVERSATION_ID,
      originSurface: 'web',
      workMode: 'agiwork',
      state: 'running',
      provider: 'openai',
      model: RUN_MODEL,
      lastEventSequence: 253,
      cancellationRequestedAt: null,
      completedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      staleForMs: 0,
    };
    const encoder = new TextEncoder();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/llm/v1/chat/completions') {
          const frames =
            `data: ${JSON.stringify({ choices: [{ delta: { content: 'Here is ', x_agent_event: ev(0, { type: 'lifecycle', phase: 'started' }) } }] })}\n\n` +
            `data: ${JSON.stringify({ choices: [{ delta: { x_run_detached: { reason: 'function_budget' } }, index: 0 }] })}\n\n` +
            'data: [DONE]\n\n';
          return new Response(
            new ReadableStream({
              start(c) {
                c.enqueue(encoder.encode(frames));
                c.close();
              },
            }),
            {
              status: 200,
              headers: new Headers({
                'X-AGI-Agent-Run-Id': RUN_ID,
                'X-AGI-Agent-Run-URL': RUN_PATH,
              }),
            },
          );
        }
        if (url.startsWith(RUN_PATH)) {
          const q = new URL(url, 'http://x').searchParams;
          const after = Number(q.get('after') ?? -1);
          const limit = Number(q.get('limit') ?? 100);
          const page = later.filter((e) => e.sequence > after).slice(0, limit);
          const next = page.length ? page[page.length - 1]!.sequence : after;
          const done = next >= 253;
          return new Response(
            JSON.stringify({
              run: {
                ...run,
                state: done ? 'ready_for_review' : 'running',
                completedAt: done ? new Date().toISOString() : null,
              },
              events: page,
              nextAfterSequence: next,
            }),
          );
        }
        return new Response('{}', { status: 200 });
      }),
    );

    await act(async () => {
      render(<WebChatPage />, {
        wrapper: (p: { children: ReactNode }) => {
          const Base = workspaceFixture.wrapper;
          return (
            <Base>
              <ChatStreamRuntimeProvider>
                <Driver />
                {p.children}
              </ChatStreamRuntimeProvider>
            </Base>
          );
        },
      });
    });
    await vi.waitFor(
      () => {
        const a = useChatStore.getState().messages.find((m) => m.role === 'assistant');
        expect(a?.content).toBe('Here is the rest and how');
      },
      { timeout: 15000 },
    );
    const a = useChatStore.getState().messages.find((m) => m.role === 'assistant');
    expect(a?.error).not.toBe(true);
    expect(a?.metadata?.generatedFiles?.map((f) => f.fileName)).toEqual(['Monthly_Budget.xlsx']);
  }, 40000);
});
