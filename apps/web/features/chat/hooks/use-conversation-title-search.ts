'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE,
  ManagedCloudConversationListResponseSchema,
} from '@agiworkforce/cloud-contracts';
import {
  createRequestAuthority,
  type RequestAuthority,
  type SessionAuthority,
} from '@/lib/identity/request-authority';
import { useSessionSnapshot } from '@/lib/identity/useSessionSnapshot';
import { toWebConversation } from '@/lib/hooks/useConversations';
import type { Conversation } from '@shared/stores/web-chat-store';

export const TITLE_SEARCH_DEBOUNCE_MS = 250;
const TITLE_SEARCH_PAGE_SIZE = MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE;
const RATE_LIMITED_STATUS = 429;
export const TITLE_SEARCH_RATE_LIMITED_MESSAGE = 'Too many searches. Try again in a moment.';
const TITLE_SEARCH_MORE_FAILED_MESSAGE = 'Couldn’t load more results. Try again.';

export type TitleSearchStatus = 'idle' | 'searching' | 'ready' | 'failed' | 'rate-limited';

export interface ConversationTitleSearch {
  status: TitleSearchStatus;
  conversations: readonly Conversation[];
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
  refresh: () => void;
}

interface SearchPage {
  conversations: Conversation[];
  hasMore: boolean;
  nextOffset: number;
  nextCursor: string | null;
}

interface SearchState {
  query: string;
  status: Exclude<TitleSearchStatus, 'idle'>;
  page: SearchPage;
  loadingMore: boolean;
}

const EMPTY_PAGE: SearchPage = {
  conversations: [],
  hasMore: false,
  nextOffset: 0,
  nextCursor: null,
};

class TitleSearchHttpError extends Error {
  constructor(readonly status: number) {
    super('');
  }
}

function failureStatus(error: unknown): 'failed' | 'rate-limited' {
  return error instanceof TitleSearchHttpError && error.status === RATE_LIMITED_STATUS
    ? 'rate-limited'
    : 'failed';
}

async function fetchTitleSearchPage(
  authority: RequestAuthority,
  query: string,
  after: Pick<SearchPage, 'nextOffset' | 'nextCursor'> | null,
): Promise<SearchPage> {
  const params = new URLSearchParams({
    q: query,
    archived: 'exclude',
    limit: String(TITLE_SEARCH_PAGE_SIZE),
  });
  if (after?.nextCursor) params.set('cursor', after.nextCursor);
  else params.set('offset', String(after?.nextOffset ?? 0));
  const response = await authority.fetch(`/api/chat/conversations?${params.toString()}`, {
    headers: { 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new TitleSearchHttpError(response.status);
  }
  const body: unknown = await response.json();
  authority.assertCurrent();
  const data = ManagedCloudConversationListResponseSchema.parse(body);
  return {
    conversations: data.conversations.map(toWebConversation),
    hasMore: data.hasMore,
    nextOffset: data.nextOffset,
    nextCursor: data.nextCursor ?? null,
  };
}

/**
 * Searches every chat title on the server, not only the page the list has
 * loaded, so an empty answer means nothing matches anywhere.
 */
export function useConversationTitleSearch(rawQuery: string): ConversationTitleSearch {
  const query = rawQuery.trim();
  const capture = useSessionSnapshot();
  const sessionRef = useRef<SessionAuthority | null>(null);
  if (!sessionRef.current?.isCurrent()) sessionRef.current = capture();
  const session = sessionRef.current;

  const [state, setState] = useState<SearchState | null>(null);
  const [generation, setGeneration] = useState(0);
  const searchOwnerRef = useRef<RequestAuthority | null>(null);
  const moreOwnerRef = useRef<RequestAuthority | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    searchOwnerRef.current?.retire();
    moreOwnerRef.current?.retire();
    searchOwnerRef.current = null;
    moreOwnerRef.current = null;
    if (!query) return;
    if (!session) {
      setState({ query, status: 'failed', page: EMPTY_PAGE, loadingMore: false });
      return;
    }
    setState((previous) =>
      previous?.query === query && previous.status === 'ready'
        ? previous
        : { query, status: 'searching', page: EMPTY_PAGE, loadingMore: false },
    );
    const authority = createRequestAuthority(session, () => searchOwnerRef.current === authority);
    searchOwnerRef.current = authority;
    const timer = setTimeout(() => {
      fetchTitleSearchPage(authority, query, null).then(
        (page) => {
          if (!authority.isCurrent()) return;
          setState({ query, status: 'ready', page, loadingMore: false });
        },
        (error: unknown) => {
          if (!authority.isCurrent()) return;
          setState({ query, status: failureStatus(error), page: EMPTY_PAGE, loadingMore: false });
        },
      );
    }, TITLE_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      authority.retire();
    };
  }, [query, session, generation]);

  const loadMore = useCallback(() => {
    const current = stateRef.current;
    if (!session || !current || current.query !== query) return;
    if (current.status !== 'ready' || !current.page.hasMore || current.loadingMore) return;
    const authority = createRequestAuthority(session, () => moreOwnerRef.current === authority);
    moreOwnerRef.current = authority;
    setState({ ...current, loadingMore: true });
    fetchTitleSearchPage(authority, query, current.page).then(
      (page) => {
        if (!authority.isCurrent()) return;
        moreOwnerRef.current = null;
        setState((previous) => {
          if (!previous || previous.query !== query) return previous;
          const seen = new Set(previous.page.conversations.map((conversation) => conversation.id));
          return {
            query,
            status: 'ready',
            loadingMore: false,
            page: {
              ...page,
              conversations: [
                ...previous.page.conversations,
                ...page.conversations.filter((conversation) => !seen.has(conversation.id)),
              ],
            },
          };
        });
      },
      (error: unknown) => {
        if (!authority.isCurrent()) return;
        moreOwnerRef.current = null;
        setState((previous) =>
          previous && previous.query === query ? { ...previous, loadingMore: false } : previous,
        );
        toast.error(
          failureStatus(error) === 'rate-limited'
            ? TITLE_SEARCH_RATE_LIMITED_MESSAGE
            : TITLE_SEARCH_MORE_FAILED_MESSAGE,
        );
      },
    );
  }, [query, session]);

  const refresh = useCallback(() => setGeneration((value) => value + 1), []);

  if (!query) {
    return {
      status: 'idle',
      conversations: [],
      hasMore: false,
      isLoadingMore: false,
      loadMore,
      refresh,
    };
  }
  const settled = state?.query === query ? state : null;
  return {
    status: settled?.status ?? 'searching',
    conversations: settled?.page.conversations ?? [],
    hasMore: settled?.status === 'ready' && settled.page.hasMore,
    isLoadingMore: settled?.loadingMore ?? false,
    loadMore,
    refresh,
  };
}
