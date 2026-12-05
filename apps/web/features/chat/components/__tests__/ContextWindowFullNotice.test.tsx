import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTEXT_WINDOW_FULL_CODE } from '@agiworkforce/types';
import { managedCloudConversationContinuationsPath } from '@agiworkforce/cloud-contracts';
import { useChatStore } from '@shared/stores/web-chat-store';
import { resolveQuotaPaywallSlot } from '../../lib/quotaPaywallSlot';
import type { TurnMessage } from '../../lib/turn-error-notice';
import { ContextWindowFullNotice } from '../ContextWindowFullNotice';

type IdentityClientModule = typeof import('@/lib/identity/client');
type CsrfModule = typeof import('@/lib/client/csrf');

const boundary = vi.hoisted(() => ({
  fetch: vi.fn<typeof fetch>(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useSession: () => ({
    isLoaded: true,
    isSignedIn: true,
    getToken: async () => 'token_test',
  }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => ({
    ...headers,
    'X-CSRF-Token': 'csrf_test',
  }),
}));
vi.mock('sonner', () => ({ toast: { error: boundary.toastError, success: vi.fn() } }));

const SOURCE = '11111111-1111-4111-8111-111111111111';
const CREATED = '22222222-2222-4222-8222-222222222222';
const FULL_TURN: TurnMessage = {
  id: 'assistant-1',
  role: 'assistant',
  content: 'Error: This chat is full. Start a new chat to keep going.',
  error: true,
  metadata: { errorCode: CONTEXT_WINDOW_FULL_CODE },
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createdBody(id: string) {
  return {
    conversation: {
      id,
      title: null,
      model: null,
      project_id: null,
      pinned: false,
      starred: false,
      archived: false,
      is_temporary: false,
      continued_from: { conversation_id: SOURCE, title: 'Trip plan' },
      continuation_summary: 'The user is planning a trip.',
      created_at: '2026-12-05T00:00:00.000Z',
      updated_at: '2026-12-05T00:00:00.000Z',
    },
  };
}

function renderNotice(overrides: Partial<Parameters<typeof ContextWindowFullNotice>[0]> = {}) {
  const props = {
    lastMessage: FULL_TURN,
    refusedText: 'And what about day three?',
    conversationId: SOURCE,
    isTemporary: false,
    holdsLocalOrOwnKeyMessages: false,
    planTier: 'free',
    onUpgrade: vi.fn(),
    onOpenConversation: vi.fn(),
    onStartTemporaryChat: vi.fn(),
    ...overrides,
  };
  render(<ContextWindowFullNotice {...props} />);
  return props;
}

function requestBody(call: number): { id: string; draft?: string } {
  return JSON.parse(String(boundary.fetch.mock.calls[call]?.[1]?.body)) as {
    id: string;
    draft?: string;
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', boundary.fetch);
  boundary.fetch.mockReset();
  boundary.toastError.mockReset();
  useChatStore.setState({ conversations: [], accountUsageBlock: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ContextWindowFullNotice', () => {
  it('shows nothing for a turn that failed any other way', () => {
    renderNotice({
      lastMessage: { ...FULL_TURN, metadata: { errorCode: 'message_too_long' } },
    });
    expect(screen.queryByTestId('context-window-full-card')).toBeNull();
  });

  it('is not claimed first by the paywall resolver', () => {
    expect(
      resolveQuotaPaywallSlot({
        code: CONTEXT_WINDOW_FULL_CODE,
        message: 'This chat is full. Start a new chat to keep going.',
        planTier: 'free',
        subscriptionSource: null,
      }),
    ).toBeNull();
  });

  it('offers New chat and Upgrade on Free, and Upgrade opens the dialog', () => {
    const props = renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    expect(props.onUpgrade).toHaveBeenCalledOnce();
  });

  it('offers no New chat on a chat holding own-key messages, says why, and never calls the route', () => {
    renderNotice({ holdsLocalOrOwnKeyMessages: true });
    expect(screen.getByRole('status').textContent).toBe(
      "This chat is full. Chats with own-key or local messages can't be summarized.",
    );
    expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Upgrade' })).toBeTruthy();
    expect(boundary.fetch).not.toHaveBeenCalled();
  });

  it('creates the continuation with the refused text as its draft and opens it', async () => {
    boundary.fetch.mockResolvedValueOnce(json(201, createdBody(CREATED)));
    const props = renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));

    await waitFor(() => expect(props.onOpenConversation).toHaveBeenCalledWith(CREATED));
    const [url, init] = boundary.fetch.mock.calls[0]!;
    expect(url).toBe(managedCloudConversationContinuationsPath(SOURCE));
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf_test');
    expect(requestBody(0).draft).toBe('And what about day three?');
    expect(useChatStore.getState().conversations[0]).toMatchObject({
      id: CREATED,
      continuedFrom: { conversationId: SOURCE, title: 'Trip plan' },
      continuationSummary: 'The user is planning a trip.',
    });
  });

  it('sends one request for a double click', async () => {
    let answer: (response: Response) => void = () => {};
    boundary.fetch.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
    );
    const props = renderNotice();
    const newChat = screen.getByRole('button', { name: 'New chat' });
    fireEvent.click(newChat);
    fireEvent.click(newChat);
    await waitFor(() => expect(boundary.fetch).toHaveBeenCalledTimes(1));
    await act(async () => answer(json(201, createdBody(CREATED))));
    await waitFor(() => expect(props.onOpenConversation).toHaveBeenCalledOnce());
    expect(boundary.fetch).toHaveBeenCalledTimes(1);
  });

  it('offers Try again after the summary failed, with a new id', async () => {
    boundary.fetch.mockResolvedValueOnce(
      json(503, {
        error: {
          code: 'continuation_summary_failed',
          message: "Couldn't summarize this chat. Try again.",
        },
      }),
    );
    boundary.fetch.mockResolvedValueOnce(json(201, createdBody(CREATED)));
    const props = renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    fireEvent.click(retry);
    await waitFor(() => expect(props.onOpenConversation).toHaveBeenCalledWith(CREATED));
    expect(requestBody(1).id).not.toBe(requestBody(0).id);
  });

  it('resends the same id after a success it could not read, so no second chat is billed', async () => {
    boundary.fetch.mockResolvedValueOnce(json(201, { conversation: { id: CREATED } }));
    boundary.fetch.mockResolvedValueOnce(json(200, createdBody(CREATED)));
    const props = renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await waitFor(() => expect(boundary.toastError).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await waitFor(() => expect(props.onOpenConversation).toHaveBeenCalledWith(CREATED));
    expect(requestBody(1).id).toBe(requestBody(0).id);
  });

  it('resends the same id only when no answer arrived', async () => {
    boundary.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    boundary.fetch.mockResolvedValueOnce(json(201, createdBody(CREATED)));
    const props = renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await waitFor(() => expect(boundary.toastError).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await waitFor(() => expect(props.onOpenConversation).toHaveBeenCalledWith(CREATED));
    expect(requestBody(1).id).toBe(requestBody(0).id);
  });

  it('raises a Free usage refusal to the composer, not to the summary copy', async () => {
    boundary.fetch.mockResolvedValueOnce(
      json(429, {
        error: {
          code: 'free_trial_token_budget_reached',
          message: 'You have reached the Free limit for now.',
          resets_at: '2026-12-05T05:00:00.000Z',
        },
      }),
    );
    renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    await waitFor(() => expect(boundary.fetch).toHaveBeenCalledOnce());
    await waitFor(() => expect(useChatStore.getState().accountUsageBlock).not.toBeNull());
    expect(boundary.toastError).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('opens a blank temporary chat for a temporary source and never calls the route', () => {
    const props = renderNotice({ isTemporary: true });
    expect(screen.getByText('This chat is full.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(props.onStartTemporaryChat).toHaveBeenCalledWith('And what about day three?');
    expect(boundary.fetch).not.toHaveBeenCalled();
  });
});
