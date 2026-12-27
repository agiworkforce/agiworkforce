import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MessengerClaimable } from '../components/MessengerClaimable';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: Record<string, string> = {}) => Promise.resolve(headers),
  clearCsrfToken: () => undefined,
}));

const SUMMARY = {
  id: 'conv-anon',
  referenceId: 'S-9',
  title: 'Asked before signing in',
  status: 'active',
  handler: 'ai',
  createdAt: '2026-12-13T09:00:00.000Z',
  lastActivityAt: '2026-12-13T09:05:00.000Z',
  lastSeq: 2,
  assistantPending: false,
  case: null,
  lastMessagePreview: 'Asked before signing in',
  lastMessageAuthor: 'user',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MessengerClaimable', () => {
  it('adds a conversation from this browser to the account only after a confirmation that says what happens', async () => {
    const calls: { url: string; method: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? 'GET' });
        if (url === '/api/support/conversations/claimable')
          return json({ conversations: [SUMMARY] });
        if (url === '/api/support/conversations/conv-anon/claim') {
          return json({ conversation: { ...SUMMARY } });
        }
        return json({}, 404);
      }),
    );
    const onClaimed = vi.fn();
    render(<MessengerClaimable onClaimed={onClaimed} />);
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', {
        name: 'Conversations from this browser while signed out',
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add to my account' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('attached to the account you are signed in to');
    expect(calls.some((call) => call.url.endsWith('/claim'))).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Add to my account' }));
    await waitFor(() => {
      expect(onClaimed).toHaveBeenCalledWith('conv-anon');
    });
    expect(calls.filter((call) => call.url.endsWith('/claim'))).toEqual([
      { url: '/api/support/conversations/conv-anon/claim', method: 'POST' },
    ]);
    expect(screen.queryByText('Asked before signing in')).not.toBeInTheDocument();
  });

  it('takes one that can no longer be added off the list and says why, and keeps one that only failed', async () => {
    let answer = json({}, 503);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/claim') ? answer : json({ conversations: [SUMMARY] }),
      ),
    );
    render(<MessengerClaimable onClaimed={vi.fn()} />);
    const user = userEvent.setup();
    const add = async () => {
      await user.click(await screen.findByRole('button', { name: 'Add to my account' }));
      const question = await screen.findByRole('alertdialog');
      await user.click(within(question).getByRole('button', { name: 'Add to my account' }));
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      });
    };
    await add();
    expect(screen.getByRole('alert')).toHaveTextContent('Support could not be reached');
    expect(screen.getByText('Asked before signing in')).toBeInTheDocument();

    answer = json({}, 404);
    await add();
    expect(screen.getByRole('alert')).toHaveTextContent('no longer available');
    expect(screen.queryByText('Asked before signing in')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to my account' })).not.toBeInTheDocument();
  });

  it('shows nothing when this browser has no signed-out conversations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ conversations: [] })),
    );
    const { container } = render(<MessengerClaimable onClaimed={vi.fn()} />);
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });
    expect(container).toBeEmptyDOMElement();
  });
});
