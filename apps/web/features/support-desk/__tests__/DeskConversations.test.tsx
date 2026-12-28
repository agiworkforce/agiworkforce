import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  type SupportStaffConversationsResponse,
  type SupportStaffLiveConversationEntry,
} from '@agiworkforce/cloud-contracts/support';

import { DeskConversations } from '../components/DeskConversations';

const CONVERSATION = '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56';
const ENTRY: SupportStaffLiveConversationEntry = {
  conversationId: CONVERSATION,
  referenceId: 'AGI-20261213-ABCDEF12',
  title: 'Invoices',
  handler: 'ai',
  status: 'closed',
  customer: {
    userId: 'user_c',
    displayName: 'Casey',
    email: null,
    plan: null,
    isSender: true,
    senderEmail: null,
  },
  ticketId: null,
  lastMessagePreview: 'You can download it from Billing.',
  lastMessageAuthor: 'ai',
  lastMessageVia: null,
  lastActivityAt: '2026-12-13T11:00:00.000Z',
  lastSeq: 502,
};

const message = (seq: number, body: string) => ({
  seq,
  author: seq === 1 ? 'user' : 'ai',
  kind: 'message',
  eventType: null,
  body,
  payload: seq === 1 ? {} : EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  createdAt: '2026-12-13T11:00:00.000Z',
  authorDisplayName: null,
  authorUserId: null,
  clientMessageId: null,
});

const fetchMock = vi.fn();
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function answer(list: (url: string) => SupportStaffConversationsResponse) {
  fetchMock.mockImplementation(async (url: string) => {
    if (!url.startsWith('/api/support/staff/conversations/')) return json(list(url));
    const more = url.includes('after=500');
    return json({
      conversation: { id: CONVERSATION, messageSeq: 502, visitor: false },
      referenceId: ENTRY.referenceId,
      ticketId: null,
      messages: more
        ? [message(502, 'The very last answer.')]
        : [message(1, 'Where is my invoice?')],
      nextAfter: more ? 502 : 500,
      serverTime: ENTRY.lastActivityAt,
    });
  });
}

function renderPane(onOpenCase = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DeskConversations onOpenCase={onOpenCase} />
    </QueryClientProvider>,
  );
  return onOpenCase;
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  Element.prototype.scrollIntoView = vi.fn();
  answer(() => ({ conversations: [ENTRY], nextCursor: null, pollIntervalMs: 15_000 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('DeskConversations', () => {
  it('finds a finished conversation the assistant handled and reads the whole of it without a write', async () => {
    renderPane();
    fireEvent.click(await screen.findByRole('button', { name: 'Read the conversation' }));
    expect(await screen.findByText('Where is my invoice?')).toBeInTheDocument();
    expect(screen.getByText('The very last answer.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Take over' })).not.toBeInTheDocument();
  });

  it('names an account only as what it is about when nobody signed in wrote', async () => {
    answer(() => ({
      conversations: [
        {
          ...ENTRY,
          customer: { ...ENTRY.customer, isSender: false },
          lastMessagePreview: 'Please lift the suspension.',
          lastMessageAuthor: 'user',
          lastMessageVia: 'signed_out',
        },
      ],
      nextCursor: null,
      pollIntervalMs: 15_000,
    }));
    renderPane();
    expect(await screen.findByText('About Casey')).toBeInTheDocument();
    expect(screen.queryByText(/Customer/)).not.toBeInTheDocument();
    expect(
      screen.getByText('Sent while signed out, not verified: Please lift the suspension.'),
    ).toBeInTheDocument();
  });

  it('asks the server for every state first, and for the one chosen after', async () => {
    renderPane();
    await screen.findByText('Casey');
    expect(fetchMock.mock.calls[0]?.[0]).toContain('state=all');
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('state=finished'));
  });

  it('pages on, and opens the case of a conversation that has one', async () => {
    answer((url) =>
      url.includes('cursor=next')
        ? {
            conversations: [{ ...ENTRY, conversationId: 'c2', ticketId: 'ticket-2' }],
            nextCursor: null,
            pollIntervalMs: 15_000,
          }
        : { conversations: [ENTRY], nextCursor: 'next', pollIntervalMs: 15_000 },
    );
    const onOpenCase = renderPane();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open the case' }));
    expect(onOpenCase).toHaveBeenCalledWith('ticket-2');
    expect(screen.getAllByRole('button', { name: 'Read the conversation' })).toHaveLength(2);
  });
});
