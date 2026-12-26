import { hostBridgeStub } from '@/test/host-bridge-stub';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emitAppCommand } from '@shared/lib/app-commands';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { SideChatPane } from '../components/SideChatPane';
import { offerSideChatSlot } from '../lib/side-chat-slot';

const pathname = vi.hoisted(() => ({ current: '/chat' }));
const push = vi.hoisted(() => vi.fn());
const MAIN_ID = '3b9d6f2e-8c4a-4e1b-9a7d-5f2c8e6b1a3d';
const SIDE_ID = '5e0c1a52-7b1f-4c0a-8f6e-0c9a1d2b3e4f';
const CONVERSATION_PATH = `/chat/${MAIN_ID}`;

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.current,
  useRouter: () => ({ push }),
}));
vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: async (headers: HeadersInit) => headers }));
vi.mock('../lib/desktop-chat-model', () => ({ desktopChatModelId: () => 'picked-model' }));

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

const pane = () => <SideChatPane runtime={{ sendMessage, stopGeneration }} />;
const field = () => screen.getByRole('textbox', { name: 'Message' });

async function openAndAsk(text: string): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'New side chat' }));
  await userEvent.type(field(), text);
  await userEvent.click(screen.getByRole('button', { name: 'Send' }));
}

beforeEach(() => {
  pathname.current = CONVERSATION_PATH;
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

describe('Show Side Chat on the public window', () => {
  it('stays closed on a new chat', () => {
    pathname.current = '/chat';
    render(pane());

    expect(screen.queryByRole('complementary', { name: 'Side chat' })).toBeNull();
    expect(setSideChatState).toHaveBeenCalledWith({ available: false, open: false });
    act(() => {
      emitAppCommand('toggle-side-chat');
    });
    expect(screen.queryByRole('complementary', { name: 'Side chat' })).toBeNull();
  });

  // Regression for desktop VQ-4: a link to an address that is not a conversation
  // left a lone New side chat button over the not-found screen.
  it('offers nothing on an address that is not a conversation id', () => {
    pathname.current = '/chat/not-a-conversation';
    render(pane());

    expect(screen.queryByRole('button', { name: 'New side chat' })).toBeNull();
    expect(setSideChatState).toHaveBeenCalledWith({ available: false, open: false });
    expect(setSideChatState).not.toHaveBeenCalledWith({ available: true, open: false });
  });

  it('keeps a draft while the menu hides it, and drops it for a new or closed side chat', () => {
    render(pane());
    expect(setSideChatState).toHaveBeenCalledWith({ available: true, open: false });

    act(() => {
      emitAppCommand('toggle-side-chat');
    });
    expect(setSideChatState).toHaveBeenCalledWith({ available: true, open: true });
    fireEvent.change(field(), { target: { value: 'A note beside this chat' } });
    act(() => {
      emitAppCommand('toggle-side-chat');
    });
    expect(screen.queryByRole('complementary', { name: 'Side chat' })).toBeNull();
    act(() => {
      emitAppCommand('toggle-side-chat');
    });
    expect(field()).toHaveValue('A note beside this chat');

    fireEvent.click(screen.getByRole('button', { name: 'New side chat' }));
    expect(field()).toHaveValue('');

    fireEvent.change(field(), { target: { value: 'Another note' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close side chat' }));
    expect(setSideChatState).toHaveBeenLastCalledWith({ available: true, open: false });
    fireEvent.click(screen.getByRole('button', { name: 'New side chat' }));
    expect(field()).toHaveValue('');
  });
});

describe('asking in the side chat', () => {
  it('sends into a chat of its own, shows the answer, and goes on in that chat', async () => {
    render(pane());
    expect(createConversation).not.toHaveBeenCalled();

    await openAndAsk('What does idempotent mean?');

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
    expect(screen.queryByRole('complementary', { name: 'Side chat' })).toBeNull();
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
    await openAndAsk('Quietly');

    await waitFor(() =>
      expect(createConversation).toHaveBeenCalledWith({ model: 'picked-model', isTemporary: true }),
    );
  });

  it('gives the words back when nothing was sent', async () => {
    createConversation.mockImplementation(() => new Response(null, { status: 418 }));
    render(pane());
    await openAndAsk('Keep me');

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
    await openAndAsk('Keep me');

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
    await openAndAsk('Something long');

    await userEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(stopGeneration).toHaveBeenCalledWith(SIDE_ID);
    await userEvent.type(field(), 'Too early{Enter}');
    expect(sendMessage).toHaveBeenCalledOnce();

    await act(async () => finish(true));
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });

  it('says that a step waits for an answer, and where to give it', async () => {
    render(pane());
    await openAndAsk('Mail it');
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

  it('puts its button in the row under the message box, where it covers nothing', () => {
    const row = document.createElement('div');
    document.body.append(row);
    act(() => offerSideChatSlot(row));
    render(pane());

    const button = screen.getByRole('button', { name: 'New side chat' });
    expect(row).toContainElement(button);
    expect(button.className).not.toMatch(/fixed|absolute/);
    fireEvent.click(button);
    expect(screen.getByRole('complementary', { name: 'Side chat' })).toBeInTheDocument();

    act(() => offerSideChatSlot(null));
    row.remove();
  });
});
