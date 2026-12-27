import { hostBridgeStub } from '@/test/host-bridge-stub';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emitAppCommand } from '@shared/lib/app-commands';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { SideChat } from './SideChat';
import { useSidePanelStore } from './side-panel-store';
import { useSideChatCommand } from './use-side-chat-command';

const push = vi.hoisted(() => vi.fn());
const MAIN_ID = '3b9d6f2e-8c4a-4e1b-9a7d-5f2c8e6b1a3d';
const SIDE_ID = '5e0c1a52-7b1f-4c0a-8f6e-0c9a1d2b3e4f';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: async (headers: HeadersInit) => headers }));
vi.mock('@/features/desktop-host/lib/desktop-chat-model', () => ({
  desktopChatModelId: () => 'picked-model',
}));

const createConversation = vi.fn<(body: Record<string, unknown>) => Response>();
const sendMessage = vi.fn<(text: string, options?: object) => Promise<boolean>>();
const stopGeneration = vi.fn();
const setSideChatState = vi.fn();

function message(role: Message['role'], content: string, extra: Partial<Message> = {}): Message {
  return { id: `${role}-${content}`, role, content, createdAt: '2026-12-25T10:00:00Z', ...extra };
}

function put(...messages: Message[]): void {
  useChatStore.setState((state) => ({
    messagesByConversation: { ...state.messagesByConversation, [SIDE_ID]: messages },
  }));
}

vi.mock('./SideChatRuntimeHost', () => ({
  sideChatRuntime: () => ({ sendMessage, stopGeneration }),
}));

const onClose = vi.fn();
const pane = () => <SideChat parentId={MAIN_ID} onClose={onClose} onWriteFirst={vi.fn()} />;
const field = () => screen.getByRole('textbox', { name: 'Message' });

async function ask(text: string): Promise<void> {
  await userEvent.type(field(), text);
  await userEvent.click(screen.getByRole('button', { name: 'Send' }));
}

beforeEach(() => {
  useSidePanelStore.getState().reset();
  push.mockReset();
  setSideChatState.mockReset();
  stopGeneration.mockReset();
  sendMessage.mockReset().mockResolvedValue(true);
  createConversation.mockReset().mockImplementation(() =>
    Response.json({
      conversation: {
        id: SIDE_ID,
        title: 'New Chat',
        model: 'picked-model',
        project_id: null,
        pinned: false,
        starred: false,
        archived: false,
        is_temporary: false,
        created_at: '2026-12-25T10:00:00Z',
        updated_at: '2026-12-25T10:00:00Z',
      },
    }),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) =>
      createConversation(JSON.parse(String(init?.body)) as Record<string, unknown>),
    ),
  );
  useChatStore.setState({
    conversations: [],
    messagesByConversation: {},
    activeLeafByConversation: {},
    streamingConversationIds: [],
    loadingConversationIds: [],
  });
  useSettingsStore.setState({ newChatsTemporary: false });
  window.agiHost = hostBridgeStub({ setSideChatState });
});

describe('a side chat beside the open chat', () => {
  it('asks for a first message where there is no chat to sit beside', async () => {
    const onWriteFirst = vi.fn();
    render(<SideChat parentId={null} onClose={vi.fn()} onWriteFirst={onWriteFirst} />);

    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Write a message' }));
    expect(onWriteFirst).toHaveBeenCalledOnce();
  });

  it('keeps the draft and the chat while its tab is away', async () => {
    const { unmount } = render(pane());
    fireEvent.change(field(), { target: { value: 'A note beside this chat' } });
    unmount();
    render(pane());
    expect(field()).toHaveValue('A note beside this chat');

    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledOnce());
    act(() => put(message('user', 'A note beside this chat')));
    cleanup();
    render(pane());
    expect(screen.getByRole('log')).toHaveTextContent('A note beside this chat');
    expect(useSidePanelStore.getState().sideChats[MAIN_ID]).toEqual([SIDE_ID]);
  });

  it('starts another one and leaves the first in the list of its chat', async () => {
    render(pane());
    await ask('First');
    act(() => put(message('user', 'First'), message('assistant', 'Yes.')));
    await userEvent.click(await screen.findByRole('button', { name: 'New side chat' }));

    expect(screen.queryByRole('log')).toBeNull();
    expect(field()).toHaveValue('');
    expect(useSidePanelStore.getState().sideChats[MAIN_ID]).toEqual([SIDE_ID]);
  });
});

describe('the View menu of the desktop app', () => {
  function Command({ available, open }: { available: boolean; open: boolean }) {
    useSideChatCommand({ available, open, toggle });
    return null;
  }
  const toggle = vi.fn();

  it('says whether a side chat can open, and opens it', () => {
    const { rerender } = render(<Command available={false} open={false} />);
    expect(setSideChatState).toHaveBeenLastCalledWith({ available: false, open: false });
    act(() => {
      emitAppCommand('toggle-side-chat');
    });
    expect(toggle).not.toHaveBeenCalled();

    rerender(<Command available open />);
    expect(setSideChatState).toHaveBeenLastCalledWith({ available: true, open: true });
    act(() => {
      emitAppCommand('toggle-side-chat');
    });
    expect(toggle).toHaveBeenCalledOnce();
  });
});

describe('asking in the side chat', () => {
  it('sends into a chat of its own, shows the answer, and goes on in that chat', async () => {
    render(pane());
    expect(createConversation).not.toHaveBeenCalled();

    await ask('What does idempotent mean?');

    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith('What does idempotent mean?', {
        conversationId: SIDE_ID,
        model: 'picked-model',
      }),
    );
    expect(createConversation).toHaveBeenCalledWith({ model: 'picked-model' });
    expect(field()).toHaveValue('');
    expect(useChatStore.getState().conversations[0]?.title).toBe('What does idempotent mean?');

    act(() => {
      put(
        message('user', 'What does idempotent mean?'),
        message('assistant', 'Doing it twice changes nothing.'),
      );
    });
    expect(await screen.findByText('Doing it twice changes nothing.')).toBeVisible();

    await userEvent.type(field(), 'An example?{Enter}');
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
    expect(createConversation).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole('button', { name: 'Open as full chat' }));
    expect(push).toHaveBeenCalledWith(`/chat/${SIDE_ID}`);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('is temporary beside a temporary chat', async () => {
    useChatStore.setState({
      conversations: [
        {
          id: MAIN_ID,
          title: 'Private',
          createdAt: '2026-12-25T10:00:00Z',
          updatedAt: '2026-12-25T10:00:00Z',
          isTemporary: true,
        },
      ],
    });
    render(pane());
    await ask('Quietly');

    await waitFor(() =>
      expect(createConversation).toHaveBeenCalledWith({ model: 'picked-model', isTemporary: true }),
    );
  });

  it('gives the words back when nothing was sent', async () => {
    createConversation.mockImplementation(() => new Response(null, { status: 418 }));
    render(pane());
    await ask('Keep me');

    expect(await screen.findByRole('alert')).toBeVisible();
    expect(field()).toHaveValue('Keep me');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('says why the server refused the chat, and gives the words back', async () => {
    createConversation.mockImplementation(() =>
      Response.json(
        {
          error: {
            code: 'workspace_changed',
            message: 'Your workspace changed. Reload this page.',
          },
        },
        { status: 409 },
      ),
    );
    render(pane());
    await ask('Keep me');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your workspace changed. Reload this page.',
    );
    expect(field()).toHaveValue('Keep me');
  });

  it('stops an answer, and sends nothing else while one is coming', async () => {
    let finish: (sent: boolean) => void = () => undefined;
    sendMessage.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(pane());
    await ask('Something long');

    await userEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(stopGeneration).toHaveBeenCalledWith(SIDE_ID);
    await userEvent.type(field(), 'Too early{Enter}');
    expect(sendMessage).toHaveBeenCalledOnce();

    await act(async () => finish(true));
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('says that a step waits for an answer, and where to give it', async () => {
    render(pane());
    await ask('Mail it');
    act(() => {
      put(
        message('user', 'Mail it'),
        message('assistant', '', {
          metadata: { tools: [{ name: 'send_mail', status: 'awaiting_approval' }] },
        } as Partial<Message>),
      );
    });

    expect(await screen.findByText(/It waits for your answer/u)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });
});
