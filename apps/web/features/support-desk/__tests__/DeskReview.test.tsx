import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
type ModuleLibClientCsrf = typeof import('@/lib/client/csrf');
import type {
  SupportReviewItem,
  SupportReviewListResponse,
} from '@agiworkforce/cloud-contracts/support';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibClientCsrf>()),
  addCsrfHeaders: async (headers: Record<string, string>) => ({ ...headers, 'x-csrf-token': 't' }),
}));

import { DeskReview } from '../components/DeskReview';

const CONVERSATION = '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56';
const ITEM: SupportReviewItem = {
  id: '7c4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c57',
  conversationId: CONVERSATION,
  referenceId: 'AGI-20261213-ABCDEF12',
  ticketId: null,
  kind: 'abstention',
  reason: 'no_relevant_source',
  question: 'Can I pay by invoice?',
  questionVia: null,
  assistantSeq: 2,
  createdAt: '2026-12-13T11:00:00.000Z',
  status: 'open',
  reviewedBy: null,
  reviewedAt: null,
  note: null,
};
const LIST: SupportReviewListResponse = {
  items: [ITEM],
  nextCursor: null,
  counts: {
    abstention: 1,
    negative_feedback: 0,
    ai_unable_escalation: 0,
    knowledge_conflict: 0,
    tool_failure: 0,
  },
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderReview(onOpenCase = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DeskReview onOpenCase={onOpenCase} />
    </QueryClientProvider>,
  );
  return onOpenCase;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DeskReview', () => {
  it('lists open items with their reason and reads a caseless conversation read-only', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.startsWith('/api/support/staff/conversations/')
        ? json({
            conversation: { id: CONVERSATION },
            referenceId: ITEM.referenceId,
            ticketId: null,
            messages: [
              {
                seq: 1,
                author: 'customer',
                kind: 'message',
                eventType: null,
                body: 'Can I pay by invoice?',
                createdAt: ITEM.createdAt,
                authorDisplayName: null,
                authorUserId: null,
                clientMessageId: null,
                payload: {},
              },
            ],
            nextAfter: 1,
            serverTime: ITEM.createdAt,
          })
        : json(LIST),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderReview();
    expect(await screen.findByText('Can I pay by invoice?')).toBeTruthy();
    expect(screen.getByText(/, no relevant source/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open (1)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Read the conversation' }));
    const preview = await screen.findByRole('region', { name: 'Conversation, read only' });
    await within(preview).findAllByText('Can I pay by invoice?');
    expect(within(preview).queryByRole('textbox')).toBeNull();
  });

  it('asks before marking reviewed, sends the note, and reports when someone was first', async () => {
    let posted: unknown = null;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posted = JSON.parse(String(init.body));
        return json({ error: { message: 'x', details: { reason: 'invalid_transition' } } }, 409);
      }
      return json(LIST);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderReview();
    await screen.findByText('Can I pay by invoice?');
    fireEvent.change(screen.getByLabelText('Note (optional, staff only)'), {
      target: { value: 'Add an invoicing article.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark reviewed' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(posted).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark reviewed' }));
    await waitFor(() =>
      expect(posted).toEqual({
        expectedStatus: 'open',
        status: 'reviewed',
        note: 'Add an invoicing article.',
      }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Someone has already reviewed this item.',
    );
  });

  it('filters by kind and opens the case when an item has one', async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      json({ ...LIST, items: [{ ...ITEM, ticketId: 'ticket-1' }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const onOpenCase = renderReview();
    await screen.findByText('Can I pay by invoice?');
    fireEvent.click(screen.getByRole('button', { name: 'Open the case' }));
    expect(onOpenCase).toHaveBeenCalledWith('ticket-1');
    fireEvent.click(screen.getByRole('button', { name: /An account check failed/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('kind=tool_failure'))).toBe(
        true,
      ),
    );
  });
});
