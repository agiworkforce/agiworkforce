import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionAuthority } from '@/lib/identity/request-authority';

const mocks = vi.hoisted(() => ({ toastError: vi.fn() }));

const session: SessionAuthority = {
  userId: 'user-1',
  sessionId: 'session-1',
  isCurrent: () => true,
  getToken: async () => 'token',
};

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<UseSessionSnapshotModule>()),
  useSessionSnapshot: () => () => session,
}));
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }));

import {
  TITLE_SEARCH_DEBOUNCE_MS,
  useConversationTitleSearch,
} from './use-conversation-title-search';

type UseSessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');

function wire(id: string, title: string) {
  return {
    id,
    title,
    model: null,
    project_id: null,
    pinned: false,
    starred: false,
    archived: false,
    is_temporary: false,
    created_at: '2025-01-01T00:00:00.000Z',
    updated_at: '2025-01-01T00:00:00.000Z',
  };
}

function page(
  conversations: ReturnType<typeof wire>[],
  hasMore: boolean,
  nextCursor: string | null = null,
) {
  return new Response(
    JSON.stringify({ conversations, hasMore, nextOffset: conversations.length, nextCursor }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  mocks.toastError.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function requestedUrl(call: number): URL {
  return new URL(String(fetchMock.mock.calls[call]?.[0]), window.location.origin);
}

describe('useConversationTitleSearch', () => {
  it('stays idle and asks nothing for an empty query', async () => {
    const { result } = renderHook(() => useConversationTitleSearch('   '));
    await act(() => new Promise((resolve) => setTimeout(resolve, TITLE_SEARCH_DEBOUNCE_MS * 2)));
    expect(result.current.status).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks the server for every matching title, not only the loaded page', async () => {
    fetchMock.mockResolvedValueOnce(page([wire('c-old', 'Tax filing 2024')], false));
    const { result } = renderHook(() => useConversationTitleSearch(' tax '));
    expect(result.current.status).toBe('searching');

    await waitFor(() => expect(result.current.status).toBe('ready'));

    const url = requestedUrl(0);
    expect(url.pathname).toBe('/api/chat/conversations');
    expect(url.searchParams.get('q')).toBe('tax');
    expect(url.searchParams.get('archived')).toBe('exclude');
    expect(result.current.conversations.map((c) => c.title)).toEqual(['Tax filing 2024']);
    expect(result.current.hasMore).toBe(false);
  });

  it('pages through further matches with the cursor the server returned', async () => {
    fetchMock
      .mockResolvedValueOnce(page([wire('c1', 'Tax one')], true, 'cursor-1'))
      .mockResolvedValueOnce(page([wire('c2', 'Tax two')], false));
    const { result } = renderHook(() => useConversationTitleSearch('tax'));
    await waitFor(() => expect(result.current.hasMore).toBe(true));

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.conversations).toHaveLength(2));
    expect(requestedUrl(1).searchParams.get('cursor')).toBe('cursor-1');
    expect(result.current.hasMore).toBe(false);
  });

  it('reports a rate limit apart from other failures', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }));
    const { result } = renderHook(() => useConversationTitleSearch('tax'));
    await waitFor(() => expect(result.current.status).toBe('rate-limited'));

    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.status).toBe('failed'));
  });

  it('sends only the last query typed within the debounce window', async () => {
    fetchMock.mockResolvedValue(page([], false));
    const { rerender } = renderHook(({ q }) => useConversationTitleSearch(q), {
      initialProps: { q: 't' },
    });
    rerender({ q: 'ta' });
    rerender({ q: 'tax' });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(() => new Promise((resolve) => setTimeout(resolve, TITLE_SEARCH_DEBOUNCE_MS * 2)));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestedUrl(0).searchParams.get('q')).toBe('tax');
  });
});
