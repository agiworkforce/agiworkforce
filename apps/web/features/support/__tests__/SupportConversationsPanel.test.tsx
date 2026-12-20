import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { SupportConversationsPanel } from '../components/SupportConversationsPanel';
import { forgetSupportMessengerAccount, resetMessengerStateForTests } from '../lib/messenger-store';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function summaryOf(id: string, title: string) {
  return {
    id,
    referenceId: 'S-100',
    title,
    status: 'active',
    handler: 'ai',
    createdAt: '2026-12-12T10:00:00.000Z',
    lastActivityAt: '2026-12-12T10:05:00.000Z',
    lastSeq: 6,
    assistantPending: false,
    case: null,
    lastMessagePreview: 'Could you confirm the last four digits?',
    lastMessageAuthor: 'agent',
  };
}

function listOf(id: string, title: string): Response {
  return jsonResponse({ conversations: [summaryOf(id, title)], nextCursor: null });
}

describe('SupportConversationsPanel', () => {
  beforeEach(() => {
    resetMessengerStateForTests();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("drops the previous account's conversations as soon as the account changes, before the next list answers", async () => {
    let answerNextList: (response: Response) => void = () => undefined;
    const lists: Promise<Response>[] = [
      Promise.resolve(listOf('conv-a', 'Refund for a duplicate charge')),
      new Promise<Response>((resolve) => {
        answerNextList = resolve;
      }),
    ];
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/support/conversations') && !url.includes('/conversations/')) {
        return lists.shift() ?? Promise.resolve(jsonResponse({}, 404));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<SupportConversationsPanel />);
    expect(
      await screen.findByRole('button', { name: /refund for a duplicate charge/i }),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(
      screen.queryByRole('button', { name: /refund for a duplicate charge/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your conversations');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => {
      answerNextList(listOf('conv-b', 'A question about an invoice'));
    });
    expect(
      await screen.findByRole('button', { name: /a question about an invoice/i }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /refund for a duplicate charge/i }),
    ).not.toBeInTheDocument();
  });
});
