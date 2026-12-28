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

/** The account that this browser's cookie names. */
function holdBrowserAs(account: string): void {
  document.cookie = `__session=h.${btoa(JSON.stringify({ sub: account }))}.s; path=/`;
}

function answerEveryList(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/support/conversations') && !url.includes('/conversations/')) {
        return Promise.resolve(listOf('conv-a', 'Refund for a duplicate charge'));
      }
      return Promise.resolve(jsonResponse({}, 404));
    }),
  );
}

describe('SupportConversationsPanel', () => {
  beforeEach(() => {
    resetMessengerStateForTests();
    window.localStorage.clear();
    holdBrowserAs('user_a');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = '__session=; path=/; max-age=0';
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
    const listReads = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/support/conversations'));

    render(<SupportConversationsPanel />);
    expect(
      await screen.findByRole('button', { name: /refund for a duplicate charge/i }),
    ).toBeVisible();
    expect(listReads()).toHaveLength(1);

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(
      screen.queryByRole('button', { name: /refund for a duplicate charge/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your conversations');
    // The spinner is a div, which a paragraph may not hold.
    expect(document.querySelector('p div')).toBeNull();
    expect(listReads()).toHaveLength(2);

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

  it('keeps keyboard focus on the same button when the account changes', async () => {
    answerEveryList();
    render(<SupportConversationsPanel />);
    await screen.findByRole('button', { name: /refund for a duplicate charge/i });
    screen.getByRole('button', { name: 'Report an accessibility barrier' }).focus();

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Report an accessibility barrier' }),
    );
  });

  it('moves focus from a conversation of the account that left to the first button of the new list', async () => {
    answerEveryList();
    render(<SupportConversationsPanel />);
    (await screen.findByRole('button', { name: /refund for a duplicate charge/i })).focus();

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(document.activeElement).toBe(screen.getByRole('button', { name: /message support/i }));
  });

  it('leaves focus where it is when the account changes and focus is outside the list', async () => {
    answerEveryList();
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Elsewhere';
    document.body.append(elsewhere);
    render(<SupportConversationsPanel />);
    await screen.findByRole('button', { name: /refund for a duplicate charge/i });
    elsewhere.focus();

    holdBrowserAs('user_b');
    act(() => {
      forgetSupportMessengerAccount();
    });

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
});
