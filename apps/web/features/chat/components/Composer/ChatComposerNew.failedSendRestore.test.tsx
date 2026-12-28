import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatComposerNew, resetSendPendingFlagForTests } from './ChatComposerNew';
import { useChatStore } from '@shared/stores/web-chat-store';
import { parkUnsentDraft } from '@/features/chat/lib/parked-draft';
import {
  __resetUnsentQuestionsForTests,
  takeUnsentQuestions,
} from '@/features/chat/lib/unsent-questions';
import { __resetComposerDraftStorageForTests, readPersistedDraft } from './composer-draft-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

const CONVERSATION_ID = 'server-conversation-id';
const OUTGOING = 'summarise the attached report';
const ATTACHMENT_NAME = 'report.txt';
const TYPED_SINCE = 'actually, hold on';

function input() {
  return screen.getByRole('textbox', { name: /message input/i });
}

function makeFile(): File {
  return new File(['quarterly numbers'], ATTACHMENT_NAME, { type: 'text/plain' });
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetComposerDraftStorageForTests();
  __resetUnsentQuestionsForTests();
  useChatStore.getState().reset();
  resetSendPendingFlagForTests();
});

describe('WEB-CHAT-COMPOSER-NEW-WIPES-USER-MESSAGE-01', () => {
  it('hands the attachments back, not only the text, when the send never reached a model', () => {
    const file = makeFile();
    const onSend = vi.fn();
    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId={CONVERSATION_ID} droppedFiles={[file]} />,
    );

    fireEvent.change(input(), { target: { value: OUTGOING } });
    expect(screen.getByText(ATTACHMENT_NAME)).toBeInTheDocument();

    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]![0]).toBe(OUTGOING);
    expect(onSend.mock.calls[0]![1]).toEqual([file]);
    expect(input()).toHaveValue('');
    expect(screen.queryByText(ATTACHMENT_NAME)).not.toBeInTheDocument();

    const outgoingAttachments = onSend.mock.calls[0]![1] as File[];
    parkUnsentDraft(CONVERSATION_ID, OUTGOING);
    rerender(
      <ChatComposerNew
        onSend={onSend}
        conversationId={CONVERSATION_ID}
        droppedFiles={outgoingAttachments}
      />,
    );

    expect(input()).toHaveValue(OUTGOING);
    expect(screen.getByText(ATTACHMENT_NAME)).toBeInTheDocument();
  });

  it('holds a handback that live typing displaced until the person asks for it', () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <ChatComposerNew onSend={onSend} conversationId={CONVERSATION_ID} />,
    );

    fireEvent.change(input(), { target: { value: TYPED_SINCE } });
    parkUnsentDraft(CONVERSATION_ID, OUTGOING);
    rerender(<ChatComposerNew onSend={onSend} conversationId={CONVERSATION_ID} />);

    expect(input()).toHaveValue(TYPED_SINCE);

    fireEvent.change(input(), { target: { value: '' } });
    expect(input()).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: /^Put in the message box/ }));
    expect(input()).toHaveValue(OUTGOING);
  });

  it('does not resurrect a draft that belonged to the surface the user just left', () => {
    parkUnsentDraft(CONVERSATION_ID, OUTGOING);
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} emptyState conversationId={null} />);

    fireEvent.change(input(), { target: { value: TYPED_SINCE } });
    fireEvent.change(input(), { target: { value: '' } });

    expect(input()).toHaveValue('');
  });
});

describe('words that wait while the next ones are being written', () => {
  const chat = (isTemporary = false) => {
    useChatStore.setState({
      activeConversationId: CONVERSATION_ID,
      conversations: [{ id: CONVERSATION_ID, isTemporary }] as never,
    });
  };
  /** What a page loaded after this one finds: the draft, and the words it has to give back. */
  const afterReload = () => {
    __resetUnsentQuestionsForTests();
    __resetComposerDraftStorageForTests();
    return {
      draft: readPersistedDraft(CONVERSATION_ID),
      unsent: takeUnsentQuestions(CONVERSATION_ID, () => false).map(({ text }) => text),
    };
  };
  const refuseWhileTyping = (...refused: string[]) => {
    render(<ChatComposerNew onSend={vi.fn()} conversationId={CONVERSATION_ID} />);
    fireEvent.change(input(), { target: { value: TYPED_SINCE } });
    act(() => refused.forEach((words) => parkUnsentDraft(CONVERSATION_ID, words)));
  };

  it('are shown as not sent, and are there after a reload', () => {
    chat();
    refuseWhileTyping(OUTGOING);

    expect(input()).toHaveValue(TYPED_SINCE);
    expect(screen.getByTestId('unsent-waiting')).toHaveTextContent(`Not sent: ${OUTGOING}`);
    expect(afterReload()).toEqual({ draft: TYPED_SINCE, unsent: [OUTGOING] });
  });

  it('come into the box under the new ones when asked for, and wait no longer', () => {
    chat();
    refuseWhileTyping(OUTGOING);

    fireEvent.click(screen.getByRole('button', { name: `Put in the message box: ${OUTGOING}` }));

    const both = `${TYPED_SINCE}\n\n${OUTGOING}`;
    expect(input()).toHaveValue(both);
    expect(screen.queryByTestId('unsent-waiting')).toBeNull();
    expect(afterReload()).toEqual({ draft: both, unsent: [] });
  });

  it('stay in their row when the next message is sent, apart from what is typed then', () => {
    chat();
    const onSend = vi.fn();
    render(<ChatComposerNew onSend={onSend} conversationId={CONVERSATION_ID} />);
    fireEvent.change(input(), { target: { value: TYPED_SINCE } });
    act(() => parkUnsentDraft(CONVERSATION_ID, OUTGOING));

    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSend.mock.calls[0]?.[0]).toBe(TYPED_SINCE);
    expect(input()).toHaveValue('');
    fireEvent.change(input(), { target: { value: 'And tea' } });

    expect(input()).toHaveValue('And tea');
    expect(screen.getByTestId('unsent-waiting')).toHaveTextContent(`Not sent: ${OUTGOING}`);
    expect(afterReload()).toEqual({ draft: 'And tea', unsent: [OUTGOING] });
  });

  it('stay in their row when the box is emptied, and come into it when asked for', () => {
    chat();
    refuseWhileTyping(OUTGOING);

    fireEvent.change(input(), { target: { value: '' } });
    expect(input()).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: `Put in the message box: ${OUTGOING}` }));
    expect(input()).toHaveValue(OUTGOING);
    expect(screen.queryByTestId('unsent-waiting')).toBeNull();
    expect(afterReload()).toEqual({ draft: OUTGOING, unsent: [] });
  });

  it('all wait when a second message is refused too', () => {
    chat();
    refuseWhileTyping(OUTGOING, 'and this one');

    fireEvent.click(screen.getByRole('button', { name: /^Put in the message box/ }));

    expect(input()).toHaveValue(`${TYPED_SINCE}\n\n${OUTGOING}\n\nand this one`);
    expect(afterReload().unsent).toEqual([]);
  });

  it('stay stored for a chat that is not on screen', () => {
    chat();
    parkUnsentDraft(CONVERSATION_ID, OUTGOING);
    expect(afterReload().unsent).toEqual([OUTGOING]);
  });

  it('leave nothing behind for a temporary chat', () => {
    chat(true);
    refuseWhileTyping(OUTGOING);

    expect(screen.getByTestId('unsent-waiting')).toHaveTextContent(OUTGOING);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(OUTGOING);
  });

  it('go with a chat that gets its id', () => {
    chat();
    refuseWhileTyping(OUTGOING);
    act(() => useChatStore.getState().renameConversationId(CONVERSATION_ID, 'saved-id'));
    expect(useChatStore.getState().deferredUnsentDraftsByConversation).toEqual({
      'saved-id': OUTGOING,
    });
  });

  it('are kept for a new chat as well', () => {
    render(<ChatComposerNew onSend={vi.fn()} emptyState conversationId={null} />);
    fireEvent.change(input(), { target: { value: TYPED_SINCE } });
    act(() => parkUnsentDraft(null, OUTGOING));

    expect(screen.getByTestId('unsent-waiting')).toHaveTextContent(OUTGOING);
    __resetUnsentQuestionsForTests();
    __resetComposerDraftStorageForTests();
    expect(takeUnsentQuestions(null, () => false)).toMatchObject([{ text: OUTGOING }]);
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));
