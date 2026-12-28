import { createWebChatWorkspaceFixture } from './WebChatWorkspaceFixture';
import type { ReactNode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RESEARCH_PLAN_CANCELLED_LABEL } from '@agiworkforce/cloud-contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('react-i18next');
type ScanModule1 = typeof import('@/app/settings/_lib/preferences-client');
type ScanModule2 = typeof import('@/lib/hooks/useMediaGeneration');
type ScanModule3 = typeof import('@agiworkforce/ui');
type ScanModule4 = typeof import('@agiworkforce/unified-chat');
type ScanModule5 = typeof import('../../components/ConversationTitleMenu');

const mockPathname = vi.hoisted(() => ({ current: '/chat' }));
const resume = vi.hoisted(() => ({
  results: [] as boolean[],
  offers: [] as boolean[],
  sendMessage: vi.fn(
    async (
      _content?: string,
      _options?: { userMessageId?: string; onTurnCommitted?: (replacedOnServer: boolean) => void },
    ) => true,
  ),
  toastError: vi.fn(),
  refreshOpenConversation: vi.fn(async () => true),
}));

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    error: resume.toastError,
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
const EDITED_QUESTION = vi.hoisted(() => 'research the topic in much more detail');
const mockRouter = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => mockPathname.current,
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
      refreshOpenConversation: resume.refreshOpenConversation,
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
  useManagedUsageSummary: () => ({ usage: null }),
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
  ChatComposerNew: ({ emptyState }: { emptyState?: boolean }) => (
    <div data-testid="chat-composer" data-empty={String(Boolean(emptyState))} />
  ),
  SEND_GUARD_BLOCKED: 'fixture-send-guard-blocked',
}));
vi.mock('../../components/messages/ChatMessageList', async (importOriginal) => {
  const { useResearchRunControls } =
    await import('../../components/research/research-run-controls');
  const { useMessageInlineEdit } = await import('../../components/messages/MessageBubble');
  function ResumeProbe() {
    const controls = useResearchRunControls();
    return (
      <button
        type="button"
        data-testid="probe-resume"
        onClick={() => {
          void controls?.act('m2', { kind: 'resume' }).then((result) => {
            resume.results.push(result);
          });
        }}
      >
        Resume
      </button>
    );
  }
  function OfferProbe() {
    const controls = useResearchRunControls();
    return (
      <button
        type="button"
        data-testid="probe-offer"
        onClick={() => {
          void controls?.runOffered?.('m2').then((result) => {
            resume.offers.push(result);
          });
        }}
      >
        Run Deep Research
      </button>
    );
  }
  function EditProbe() {
    const edit = useMessageInlineEdit();
    return (
      <button
        type="button"
        data-testid="probe-edit"
        onClick={() => edit?.submitEdit('m1', EDITED_QUESTION)}
      >
        Save the edit
      </button>
    );
  }
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    ChatMessageList: (props: {
      onSelectVariant?: (id: string) => void;
      onRegenerate?: (id: string) => void;
      onResearchPlanDecision?: (id: string, decision: 'cancel' | 'start') => void;
    }) => (
      <>
        {(['cancel', 'start'] as const).map((decision) => (
          <button
            key={decision}
            type="button"
            data-testid={`probe-plan-${decision}`}
            onClick={() => props.onResearchPlanDecision?.('m2', decision)}
          >
            {decision}
          </button>
        ))}
        <ResumeProbe />
        <OfferProbe />
        <EditProbe />
        <button
          type="button"
          data-testid="probe-version"
          onClick={() => props.onSelectVariant?.('old-question')}
        >
          Previous version
        </button>
        <button
          type="button"
          data-testid="probe-regenerate"
          onClick={() => props.onRegenerate?.('m2')}
        >
          Regenerate
        </button>
      </>
    ),
  };
});
vi.mock('../../components/GreetingBanner/GreetingBanner', () => ({
  GreetingBanner: () => <div data-testid="greeting" />,
}));
vi.mock('../../components/NewChat/NewChatConnectorSuggestions', () => ({
  NewChatConnectorSuggestions: ({ show }: { show: boolean }) =>
    show ? <div data-testid="connector-suggestions" /> : null,
}));
vi.mock('../../components/ChatStreamRuntimeProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useChatStreamRuntime: () => ({
    sendMessage: resume.sendMessage,
    stopGeneration: vi.fn(),
    continueGeneration: vi.fn(),
    resolveToolApproval: vi.fn(),
  }),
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
vi.mock('../../components/work-session/WorkSessionPanel', () => ({
  WorkSessionPanel: () => null,
}));
vi.mock('../../components/artifacts/ArtifactsPanel', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ArtifactsPanel: () => null,
}));
vi.mock('../../components/research/ResearchPanel', async (importOriginal) => ({
  ...(await importOriginal()),
  ResearchPanel: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@shared/components/agi/SidebarWordmark', () => ({ SidebarWordmark: () => null }));

import WebChatPage from '../WebChatPage';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { __resetComposerDraftStorageForTests } from '../../components/Composer/composer-draft-storage';
import { __resetSavedCopiesForTests, noteMessageHeld } from '../../lib/cached-transcript';
import {
  __resetUnsentQuestionsForTests,
  keepUnsentQuestion,
  takeUnsentQuestions,
} from '../../lib/unsent-questions';

const workspaceFixture = createWebChatWorkspaceFixture();

const CONVERSATION_ID = 'conv-r';

function pausedResearchTurn(): Message[] {
  const createdAt = new Date('2026-09-01T10:00:00.000Z');
  return [
    {
      id: 'm1',
      role: 'user',
      content: 'research the topic',
      createdAt,
      sessionId: CONVERSATION_ID,
    },
    {
      id: 'm2',
      role: 'assistant',
      content: '',
      createdAt,
      sessionId: CONVERSATION_ID,
      metadata: {
        research: { phase: 'paused', label: 'Paused', steps: [] },
      },
    },
  ] as unknown as Message[];
}

describe('WebChatPage research Resume while another reply streams', () => {
  beforeEach(async () => {
    mockPathname.current = `/chat/${CONVERSATION_ID}`;
    resume.results.length = 0;
    resume.sendMessage.mockClear();
    resume.toastError.mockClear();
    resume.refreshOpenConversation.mockClear();
    useChatStore.getState().reset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    await act(async () => {
      useChatStore.getState().setActiveConversation(CONVERSATION_ID);
      useChatStore.getState().setMessages(pausedResearchTurn(), CONVERSATION_ID);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.removeItem('agi.message-variants');
    window.history.replaceState(null, '', '/');
  });

  it('refuses visibly and reports that nothing resumed', async () => {
    await act(async () => {
      useChatStore.setState({ streamingConversationIds: [CONVERSATION_ID] });
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await userEvent.click(await screen.findByTestId('probe-resume'));

    await waitFor(() => expect(resume.results).toEqual([false]));
    expect(resume.toastError).toHaveBeenCalledWith(
      'Wait for the current reply to finish, then resume this research.',
      { id: expect.any(String) },
    );
    expect(resume.sendMessage).not.toHaveBeenCalled();
  });

  it('replaces the refusal notice on a repeat click instead of stacking another', async () => {
    await act(async () => {
      useChatStore.setState({ streamingConversationIds: [CONVERSATION_ID] });
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    const probe = await screen.findByTestId('probe-resume');
    await userEvent.click(probe);
    await userEvent.click(probe);

    await waitFor(() => expect(resume.results).toEqual([false, false]));
    expect(resume.toastError).toHaveBeenCalledTimes(2);
    const [first, second] = resume.toastError.mock.calls.map((call) => call[1]?.id);
    expect(first).toEqual(expect.any(String));
    expect(second).toBe(first);
    expect(resume.sendMessage).not.toHaveBeenCalled();
  });

  it('sends the resume when nothing else is streaming', async () => {
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await userEvent.click(await screen.findByTestId('probe-resume'));

    await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
    expect(resume.sendMessage).toHaveBeenCalledWith(
      'research the topic',
      expect.objectContaining({ research: true, conversationId: CONVERSATION_ID }),
    );
    expect(resume.toastError).not.toHaveBeenCalled();
  });

  it('puts the paused run back and asks the server which turn it kept when no answer came', async () => {
    resume.sendMessage.mockResolvedValueOnce(false);
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    const saved = () =>
      useChatStore.getState().messagesByConversation[CONVERSATION_ID]?.map(({ id }) => id);

    await userEvent.click(await screen.findByTestId('probe-resume'));

    await waitFor(() =>
      expect(resume.refreshOpenConversation).toHaveBeenCalledWith(CONVERSATION_ID, ['m1', 'm2']),
    );
    expect(saved()).toEqual(['m1', 'm2']);
  });

  const refuseReplacement = () =>
    resume.sendMessage.mockImplementationOnce(async () => {
      useChatStore.getState().setError('The server is busy.', CONVERSATION_ID);
      return false;
    });

  it('says why the research did not start without offering to ask for an ordinary answer', async () => {
    refuseReplacement();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await userEvent.click(await screen.findByTestId('probe-resume'));

    await waitFor(() => expect(resume.results).toEqual([false]));
    expect(resume.toastError).toHaveBeenCalledWith('The server is busy.', {
      id: 'message-action:m2',
    });
    expect(useChatStore.getState().error).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry this turn' })).toBeNull();
  });

  it('keeps the failure with its Retry when the turn that stands was cut short', async () => {
    await act(async () => {
      useChatStore.getState().updateMessage(
        'm2',
        {
          metadata: {
            ...pausedResearchTurn()[1]?.metadata,
            truncated: true,
          } as Message['metadata'],
        },
        CONVERSATION_ID,
      );
    });
    refuseReplacement();
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await userEvent.click(await screen.findByTestId('probe-resume'));

    await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('button', { name: 'Retry this turn' })).toBeVisible();
    expect(useChatStore.getState().error).toBe('The server is busy.');
  });

  it('says why an answer whose question was deleted cannot be made again', async () => {
    await act(async () => {
      useChatStore.getState().deleteMessage('m1', CONVERSATION_ID, { askedFor: true });
    });
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await userEvent.click(await screen.findByTestId('probe-regenerate'));

    expect(resume.toastError).toHaveBeenCalledWith(
      'The question for this answer was deleted, so it cannot be answered again.',
    );
    expect(resume.sendMessage).not.toHaveBeenCalled();
  });

  it('gives an edited question back to the composer when its replacement did not start', async () => {
    window.localStorage.setItem('agi.message-variants', 'off');
    resume.sendMessage.mockResolvedValueOnce(false);
    render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

    await userEvent.click(await screen.findByTestId('probe-edit'));
    await userEvent.click(await screen.findByRole('button', { name: 'Replace' }));

    await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(useChatStore.getState().getDraftContent(CONVERSATION_ID)).toBe(EDITED_QUESTION),
    );
  });

  describe('a plan that waits for its Start', () => {
    const phase = () =>
      useChatStore.getState().messagesByConversation[CONVERSATION_ID]?.find(({ id }) => id === 'm2')
        ?.metadata?.research?.phase;
    const steps = [
      { id: 'plan-1', type: 'search' as const, description: 'prices', status: 'pending' as const },
    ];

    async function openPlan(research: Record<string, unknown> = { phase: 'awaiting_approval' }) {
      await act(async () => {
        const [question, answer] = pausedResearchTurn();
        useChatStore
          .getState()
          .setMessages(
            [question!, { ...answer!, metadata: { research: { steps, ...research } } } as Message],
            CONVERSATION_ID,
          );
      });
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
    }

    it('is shown as cancelled only once the server has it so', async () => {
      let answer: (response: Response) => void = () => {};
      const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'PATCH'
          ? new Promise<Response>((resolve) => (answer = resolve))
          : Promise.resolve(new Response('{}', { status: 200 })),
      );
      vi.stubGlobal('fetch', fetchMock);
      await openPlan();

      await userEvent.click(await screen.findByTestId('probe-plan-cancel'));
      await waitFor(() =>
        expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
      );
      expect(phase()).toBe('awaiting_approval');

      await act(async () => answer(Response.json({ research: { phase: 'interrupted', steps } })));
      await waitFor(() => expect(phase()).toBe('interrupted'));
    });

    it('stays a plan, and is read again, when the server did not cancel it', async () => {
      const message = 'This research plan was already started or replaced.';
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
          init?.method === 'PATCH'
            ? Response.json({ error: { message } }, { status: 409 })
            : new Response('{}', { status: 200 }),
        ),
      );
      await openPlan();
      await userEvent.click(await screen.findByTestId('probe-plan-cancel'));

      await waitFor(() =>
        expect(resume.toastError).toHaveBeenCalledWith(message, { id: expect.any(String) }),
      );
      expect(phase()).toBe('awaiting_approval');
      expect(resume.refreshOpenConversation).toHaveBeenCalledWith(CONVERSATION_ID);
    });

    it('names its message when it is started', async () => {
      await openPlan();
      await userEvent.click(await screen.findByTestId('probe-plan-start'));
      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledOnce());
      const { researchResume } = resume.sendMessage.mock.calls[0]![1] as {
        researchResume?: Record<string, unknown>;
      };
      expect(researchResume).toMatchObject({ planMessageId: 'm2' });
      expect(researchResume).not.toHaveProperty('retriesRun');
    });

    it('says that a cancelled one is started again', async () => {
      await openPlan({ phase: 'interrupted', label: RESEARCH_PLAN_CANCELLED_LABEL });
      await userEvent.click(await screen.findByTestId('probe-resume'));
      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledOnce());
      expect(resume.sendMessage.mock.calls[0]![1]).toMatchObject({
        researchResume: { planMessageId: 'm2', retriesRun: true },
      });
    });

    it('is no plan any more once its research was interrupted before the first search', async () => {
      await openPlan({ phase: 'interrupted', label: 'Research stopped' });
      await userEvent.click(await screen.findByTestId('probe-resume'));
      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledOnce());
      const { researchResume } = resume.sendMessage.mock.calls[0]![1] as {
        researchResume?: Record<string, unknown>;
      };
      expect(researchResume).toMatchObject({ retriesRun: true });
      expect(researchResume).not.toHaveProperty('planMessageId');
    });
  });

  describe('the offer to research an answer', () => {
    const offered = () =>
      useChatStore.getState().messages.find(({ id }) => id === 'm2')?.metadata?.researchOffer;

    beforeEach(async () => {
      resume.offers.length = 0;
      await act(async () => {
        useChatStore
          .getState()
          .updateMessage('m2', { content: 'short', metadata: { researchOffer: true } });
      });
    });

    it.each([
      ['goes once the research began', true],
      ['stays when another turn of the chat refused it', false],
    ])('%s', async (_name, began) => {
      resume.sendMessage.mockImplementationOnce(async () => {
        expect(offered()).toBe(false);
        return began;
      });
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-offer'));

      await waitFor(() => expect(resume.offers).toEqual([began]));
      expect(offered()).toBe(!began);
    });

    it('is saved as used, so a reload does not make it again', async () => {
      resume.sendMessage.mockImplementationOnce(async (_content, options) => {
        options!.onTurnCommitted!(false);
        return true;
      });
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-offer'));

      await waitFor(() => {
        const saves = vi
          .mocked(fetch)
          .mock.calls.filter(([path]) => String(path).endsWith(`${CONVERSATION_ID}/messages`))
          .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
        expect(saves).toEqual([
          expect.objectContaining({
            role: 'assistant',
            content: 'short',
            metadata: { researchOffer: false },
          }),
        ]);
      });
    });
  });

  describe('a message that was corrected before the server had it', () => {
    const afterReload = () => {
      __resetUnsentQuestionsForTests();
      __resetComposerDraftStorageForTests();
      return takeUnsentQuestions(CONVERSATION_ID, () => false).map(({ text }) => text);
    };

    beforeEach(() => {
      __resetComposerDraftStorageForTests();
      __resetUnsentQuestionsForTests();
      __resetSavedCopiesForTests();
      window.localStorage.removeItem('agi.message-variants');
      keepUnsentQuestion(CONVERSATION_ID, { id: 'm1', text: 'wrong words' });
    });

    it('does not come back once its correction has arrived', async () => {
      resume.sendMessage.mockImplementationOnce(async (_content, options) => {
        noteMessageHeld(options!.userMessageId!);
        return true;
      });
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-edit'));

      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
      expect(afterReload()).toEqual([]);
    });

    it('does not come back once a message took its place', async () => {
      window.localStorage.setItem('agi.message-variants', 'off');
      resume.sendMessage.mockImplementationOnce(async (_content, options) => {
        options!.onTurnCommitted!(true);
        return true;
      });
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-edit'));
      await userEvent.click(await screen.findByRole('button', { name: 'Replace' }));

      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
      expect(afterReload()).toEqual([]);
    });

    it('is still there when the correction did not arrive', async () => {
      resume.sendMessage.mockResolvedValueOnce(true);
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-edit'));

      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
      expect(afterReload()).toEqual(['wrong words']);
    });
  });

  describe('of an edited opening message', () => {
    const VERSION_IDS = ['old-question', 'old-answer', 'm1', 'm2'];

    function versionedResearchTurn(): Message[] {
      const at = (minute: number) => new Date(`2026-09-01T09:0${minute}:00.000Z`).toISOString();
      const [question, answer] = pausedResearchTurn();
      return [
        { id: 'old-question', role: 'user', content: 'old wording', parentId: null },
        { id: 'old-answer', role: 'assistant', content: 'old', parentId: 'old-question' },
        { ...question, parentId: null },
        { ...answer, parentId: 'm1' },
      ].map((row, index) => ({ ...row, createdAt: at(index) })) as unknown as Message[];
    }

    beforeEach(async () => {
      await act(async () => {
        useChatStore
          .getState()
          .setActiveConversationWithMessages(CONVERSATION_ID, versionedResearchTurn(), 'm2');
      });
    });

    it('leaves the red line of a failed regenerate behind with the version it belongs to', async () => {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });
      act(() => useChatStore.getState().setError('The server is busy.', CONVERSATION_ID));
      expect(await screen.findByRole('button', { name: 'Retry this turn' })).toBeVisible();

      await userEvent.click(await screen.findByTestId('probe-version'));

      expect(useChatStore.getState().messages.map((row) => row.id)).toEqual([
        'old-question',
        'old-answer',
      ]);
      expect(screen.queryByRole('button', { name: 'Retry this turn' })).toBeNull();
      expect(useChatStore.getState().error).toBeNull();
    });

    it('puts the new question where the replaced one stood, not behind the old version', async () => {
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-resume'));

      await waitFor(() => expect(resume.sendMessage).toHaveBeenCalledTimes(1));
      expect(resume.sendMessage).toHaveBeenCalledWith(
        'research the topic',
        expect.objectContaining({
          replacesMessageIds: ['m1', 'm2'],
          userMessageParentId: null,
        }),
      );
    });

    it('puts every version and the reader back when the resume is refused', async () => {
      resume.sendMessage.mockResolvedValueOnce(false);
      render(<WebChatPage />, { wrapper: workspaceFixture.wrapper });

      await userEvent.click(await screen.findByTestId('probe-resume'));

      await waitFor(() => expect(resume.results).toEqual([false]));
      const state = useChatStore.getState();
      expect(state.messagesByConversation[CONVERSATION_ID]?.map((row) => row.id)).toEqual(
        VERSION_IDS,
      );
      expect(state.messages.map((row) => row.id)).toEqual(['m1', 'm2']);
    });
  });
});
