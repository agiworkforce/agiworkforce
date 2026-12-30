import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from '@/app/i18n/index';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '@shared/stores/web-chat-store';
import { ChatsAndTasksList, formatListTime } from '../ChatsAndTasksList';

type UseConversationsModule = typeof import('@/lib/hooks/useConversations');
type UseConversationTitleSearchModule = typeof import('../../hooks/use-conversation-title-search');

const NOW = new Date('2026-10-22T12:00:00Z').getTime();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const state = vi.hoisted(() => ({
  push: vi.fn(),
  conversations: [] as Array<Record<string, unknown>>,
  isLoading: false,
  listError: null as string | null,
  hasMore: false,
  fetchConversations: vi.fn(),
  loadMoreConversations: vi.fn(),
  updateConversation: vi.fn<(id: string, updates: unknown) => Promise<boolean>>(),
  deleteConversation: vi.fn<(id: string) => Promise<boolean>>(),
  unread: new Set<string>(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  projects: [] as Array<{ id: string; name: string; isArchived?: boolean }>,
  searchQueries: [] as string[],
  search: {
    status: 'idle' as 'idle' | 'searching' | 'ready' | 'failed' | 'rate-limited',
    conversations: [] as Array<Record<string, unknown>>,
    hasMore: false,
    isLoadingMore: false,
    loadMore: vi.fn(),
    refresh: vi.fn(),
  },
}));

vi.mock('@shared/hooks/use-guarded-router', () => ({
  useGuardedRouter: () => ({ push: state.push }),
}));

vi.mock('@/lib/hooks/useConversations', async (importOriginal) => ({
  ...(await importOriginal<UseConversationsModule>()),
  useConversations: () => ({
    conversations: state.conversations,
    isLoading: state.isLoading,
    listError: state.listError,
    fetchConversations: state.fetchConversations,
    hasMoreConversations: state.hasMore,
    isLoadingMoreConversations: false,
    loadMoreConversations: state.loadMoreConversations,
    updateConversation: state.updateConversation,
    deleteConversation: state.deleteConversation,
  }),
}));

vi.mock('@shared/hooks/use-unread-conversations', () => ({
  useUnreadConversations: () => ({
    isUnread: (id: string) => state.unread.has(id),
    toggleUnread: vi.fn(),
  }),
}));

vi.mock('sonner', () => ({ toast: { error: state.toastError, success: state.toastSuccess } }));

vi.mock('../../hooks/use-conversation-title-search', async (importOriginal) => ({
  ...(await importOriginal<UseConversationTitleSearchModule>()),
  useConversationTitleSearch: (query: string) => {
    state.searchQueries.push(query);
    return query.trim() ? state.search : { ...state.search, status: 'idle', conversations: [] };
  },
}));

vi.mock('@/features/projects', () => ({
  useManagedCloudProjects: () => ({ projects: state.projects }),
}));

function at(offsetMs: number): string {
  return new Date(NOW - offsetMs).toISOString();
}

function seed() {
  state.conversations = [
    { id: 'chat-old', title: 'Budget review', updatedAt: at(40 * DAY), createdAt: at(40 * DAY) },
    {
      id: 'task-recent',
      title: 'Compile vendor list',
      updatedAt: at(17 * MINUTE),
      createdAt: at(17 * MINUTE),
      workMode: 'agiwork',
      needsYou: true,
    },
    { id: 'chat-greeting', title: 'Greeting', updatedAt: at(DAY), createdAt: at(DAY) },
    {
      id: 'task-quiet',
      title: 'Draft launch email',
      updatedAt: at(21 * 60 * MINUTE),
      createdAt: at(21 * 60 * MINUTE),
    },
    {
      id: 'chat-archived',
      title: 'Archived thread',
      updatedAt: at(MINUTE),
      createdAt: at(MINUTE),
      isArchived: true,
    },
  ];
}

function rowTitles(): string[] {
  return within(screen.getByRole('list'))
    .getAllByRole('link')
    .map((link) => link.querySelector('span')?.firstChild?.textContent ?? '');
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  state.push.mockReset();
  state.isLoading = false;
  state.listError = null;
  state.hasMore = false;
  state.unread = new Set();
  state.updateConversation.mockReset().mockResolvedValue(true);
  state.deleteConversation.mockReset().mockResolvedValue(true);
  state.toastError.mockReset();
  state.toastSuccess.mockReset();
  state.projects = [
    { id: 'project-site', name: 'Website redesign' },
    { id: 'project-ops', name: 'Operations' },
  ];
  state.fetchConversations.mockReset();
  state.searchQueries = [];
  state.search = {
    status: 'ready',
    conversations: [],
    hasMore: false,
    isLoadingMore: false,
    loadMore: vi.fn(),
    refresh: vi.fn(),
  };
  seed();
  useChatStore.setState({
    workModeByConversation: { 'task-quiet': 'agiwork' },
    loadingConversationIds: [],
    streamingConversationIds: [],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Chats and tasks page', () => {
  it('heads the page and orders Select, Filter by and New in the header', () => {
    render(<ChatsAndTasksList />);

    expect(screen.getByRole('heading', { level: 1, name: 'Chats and tasks' })).toBeTruthy();
    const select = screen.getByRole('button', { name: 'Select' });
    const filter = screen.getByRole('button', { name: /Filter by All/ });
    const create = screen.getByRole('button', { name: 'New' });
    expect(select.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filter.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(create);
    expect(state.push).toHaveBeenCalledWith('/chat');
  });

  const stubPointer = (fine: boolean) =>
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(pointer: fine)' ? fine : false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

  it('focuses the inline search on load with a mouse or trackpad', () => {
    stubPointer(true);
    render(<ChatsAndTasksList />);
    const search = screen.getByRole('searchbox', { name: 'Search chats and tasks' });
    expect(document.activeElement).toBe(search);
    vi.unstubAllGlobals();
  });

  it('leaves the inline search unfocused on a touch screen, so the keyboard does not open over the list', () => {
    stubPointer(false);
    render(<ChatsAndTasksList />);
    const search = screen.getByRole('searchbox', { name: 'Search chats and tasks' });
    expect(document.activeElement).not.toBe(search);
    vi.unstubAllGlobals();
  });

  it('lists chats and tasks together, newest first, without archived ones', () => {
    render(<ChatsAndTasksList />);
    expect(rowTitles()).toEqual([
      'Compile vendor list',
      'Draft launch email',
      'Greeting',
      'Budget review',
    ]);
    expect(screen.queryByText('Archived thread')).toBeNull();
  });

  it('marks task rows with the task glyph name and an activity dot only when a task needs attention', () => {
    render(<ChatsAndTasksList />);

    const recent = screen.getByRole('link', { name: /Compile vendor list/ });
    expect(recent.textContent).toContain('Task');
    expect(recent.textContent).toContain('Needs you');
    expect(screen.getByTestId('chats-activity-task-recent')).toBeTruthy();

    const quiet = screen.getByRole('link', { name: /Draft launch email/ });
    expect(quiet.textContent).toContain('Task');
    expect(screen.queryByTestId('chats-activity-task-quiet')).toBeNull();

    const chat = screen.getByRole('link', { name: /Greeting/ });
    expect(chat.textContent).not.toContain('Task');
    expect(chat.getAttribute('href')).toBe('/chat/chat-greeting');
  });

  it('says how long ago each chat was last used', () => {
    expect(formatListTime(at(17 * MINUTE), NOW)).toBe('17 minutes ago');
    expect(formatListTime(at(DAY), NOW)).toBe('1 day ago');
    expect(formatListTime(at(40 * DAY), NOW)).toBe('1 month ago');
    expect(formatListTime('not a date', NOW)).toBe('');
  });

  it('says it in the language of the reader', async () => {
    await i18n.changeLanguage('es');
    try {
      expect(formatListTime(at(17 * MINUTE), NOW)).toBe('hace 17 minutos');
      expect(formatListTime(at(40 * DAY), NOW)).toBe('hace 1 mes');
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  const typeSearch = (value: string) =>
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search chats and tasks' }), {
      target: { value },
    });

  it('shows loaded matches at once and sends the search to the server', () => {
    render(<ChatsAndTasksList />);
    typeSearch('greet');
    expect(rowTitles()).toEqual(['Greeting']);
    expect(state.searchQueries.at(-1)).toBe('greet');

    typeSearch('nothing like this');
    expect(screen.getByText('Nothing matches “nothing like this”.')).toBeTruthy();
  });

  it('lists an older chat the server found that the loaded page does not hold', () => {
    state.hasMore = true;
    state.search.conversations = [
      {
        id: 'chat-ancient',
        title: 'Tax filing 2024',
        updatedAt: at(400 * DAY),
        createdAt: at(400 * DAY),
      },
    ];
    render(<ChatsAndTasksList />);
    typeSearch('tax');
    expect(rowTitles()).toEqual(['Tax filing 2024']);
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
  });

  it('waits for the server before saying nothing matches', () => {
    state.search.status = 'searching';
    const { rerender } = render(<ChatsAndTasksList />);
    typeSearch('tax');
    expect(screen.getByText('Searching chats and tasks')).toBeTruthy();
    expect(screen.queryByText(/Nothing matches/)).toBeNull();

    state.search.status = 'ready';
    state.search.hasMore = true;
    rerender(<ChatsAndTasksList />);
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    expect(screen.getByText(/No matches in what has loaded so far/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(state.search.loadMore).toHaveBeenCalledTimes(1);
    expect(state.loadMoreConversations).not.toHaveBeenCalled();

    state.search.hasMore = false;
    rerender(<ChatsAndTasksList />);
    expect(screen.getByText('Nothing matches “tax”.')).toBeTruthy();
  });

  it('offers Retry when the server search fails, and says when searches are rate limited', () => {
    state.search.status = 'failed';
    const { rerender } = render(<ChatsAndTasksList />);
    typeSearch('tax');
    expect(screen.getByText('Couldn’t search all of your chats and tasks.')).toBeTruthy();
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(state.search.refresh).toHaveBeenCalledTimes(1);

    state.search.status = 'rate-limited';
    rerender(<ChatsAndTasksList />);
    expect(screen.getByText('Too many searches. Try again in a moment.')).toBeTruthy();
  });

  it('filters by All, Chats or Tasks from the Filter by menu', async () => {
    render(<ChatsAndTasksList />);
    const trigger = screen.getByRole('button', { name: /Filter by All/ });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });

    const menu = await screen.findByRole('menu');
    const options = within(menu)
      .getAllByRole('menuitemradio')
      .map((item) => item.textContent);
    expect(options).toEqual(['All', 'Chats', 'Tasks']);

    fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Tasks' }));
    await waitFor(() => expect(rowTitles()).toEqual(['Compile vendor list', 'Draft launch email']));
    expect(screen.getByRole('button', { name: /Filter by Tasks/ })).toBeTruthy();
  });

  it('opens a row through the router on a plain click', () => {
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('link', { name: /Greeting/ }));
    expect(state.push).toHaveBeenCalledWith('/chat/chat-greeting');
  });

  it('archives the selected rows in Select mode', async () => {
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Greeting/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Budget review/ }));
    expect(screen.getByText('2 selected')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    });

    expect(state.updateConversation).toHaveBeenCalledWith('chat-greeting', { archived: true });
    expect(state.updateConversation).toHaveBeenCalledWith('chat-old', { archived: true });
    expect(screen.getByRole('button', { name: 'Select' })).toBeTruthy();
  });

  it('moves every selected row into the project picked from Move to project', async () => {
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Greeting/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Budget review/ }));

    const trigger = screen.getByRole('button', { name: 'Move to project' });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Website redesign', 'Operations']);

    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Website redesign' }));
    });

    expect(state.updateConversation).toHaveBeenCalledTimes(2);
    expect(state.updateConversation).toHaveBeenCalledWith('chat-greeting', {
      projectId: 'project-site',
    });
    expect(state.updateConversation).toHaveBeenCalledWith('chat-old', {
      projectId: 'project-site',
    });
    expect(state.toastSuccess).toHaveBeenCalledWith('Moved 2 conversations to Website redesign');
    expect(screen.getByRole('button', { name: 'Select' })).toBeTruthy();
  });

  it('offers no archived project to move to', () => {
    state.projects = [{ id: 'project-away', name: 'Put away', isArchived: true }];
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.queryByRole('button', { name: 'Move to project' })).toBeNull();
  });

  it('reports the rows that could not be moved and still confirms the ones that were', async () => {
    state.updateConversation.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Greeting/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Budget review/ }));

    const trigger = screen.getByRole('button', { name: 'Move to project' });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    const menu = await screen.findByRole('menu');
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Operations' }));
    });

    expect(state.toastError).toHaveBeenCalledWith('Could not move 1 of 2 conversations');
    expect(state.toastSuccess).toHaveBeenCalledWith('Moved 1 conversation to Operations');
  });

  it('keeps Move to project disabled until something is selected and absent without projects', () => {
    const { unmount } = render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByRole('button', { name: 'Move to project' })).toBeDisabled();
    unmount();

    state.projects = [];
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.queryByRole('button', { name: 'Move to project' })).toBeNull();
  });

  it('asks before deleting selected rows, naming that they can be restored', async () => {
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Greeting/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Budget review/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    const confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('Delete 2 chats?');
    expect(confirm.textContent).toContain('These 2 chats move to Recently deleted for 30 days.');
    expect(confirm.textContent).not.toContain('be undone');
    expect(state.deleteConversation).not.toHaveBeenCalled();

    state.deleteConversation.mockResolvedValueOnce(false);
    await act(async () => {
      fireEvent.click(within(confirm).getByRole('button', { name: 'Delete chats' }));
    });

    expect(state.deleteConversation).toHaveBeenCalledTimes(2);
    expect(state.toastError).toHaveBeenCalledWith('Could not delete 1 of 2 conversations');
  });

  it('says so when the account has nothing yet', () => {
    state.conversations = [];
    render(<ChatsAndTasksList />);
    expect(screen.getByText('No chats or tasks yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  });

  it('shows loading and a retryable failure instead of an empty claim', () => {
    state.conversations = [];
    state.isLoading = true;
    const { rerender } = render(<ChatsAndTasksList />);
    expect(screen.getByText('Loading chats and tasks')).toBeTruthy();
    expect(screen.queryByText(/No chats or tasks yet/)).toBeNull();

    state.isLoading = false;
    state.listError = 'Network down';
    rerender(<ChatsAndTasksList />);
    expect(screen.getByText("Couldn't load your chats and tasks.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(state.fetchConversations).toHaveBeenCalledTimes(1);
  });

  it('keeps Load more and does not claim an empty account when a page holds only archived chats', () => {
    state.conversations = [
      {
        id: 'a1',
        title: 'Old archived',
        updatedAt: at(MINUTE),
        createdAt: at(MINUTE),
        isArchived: true,
      },
    ];
    state.hasMore = true;
    render(<ChatsAndTasksList />);
    expect(screen.queryByText(/No chats or tasks yet/)).toBeNull();
    expect(screen.getByText(/Nothing in the chats loaded so far\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(state.loadMoreConversations).toHaveBeenCalledTimes(1);
  });

  it('says nothing is left once an archived-only history has no further page', () => {
    state.conversations = [
      {
        id: 'a1',
        title: 'Old archived',
        updatedAt: at(MINUTE),
        createdAt: at(MINUTE),
        isArchived: true,
      },
    ];
    state.hasMore = false;
    render(<ChatsAndTasksList />);
    expect(screen.getByText('No chats or tasks yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('does not claim there are no tasks while older history is still unloaded', async () => {
    state.conversations = [
      { id: 'chat-only', title: 'Greeting', updatedAt: at(DAY), createdAt: at(DAY) },
    ];
    useChatStore.setState({ workModeByConversation: {} });
    state.hasMore = true;
    render(<ChatsAndTasksList />);
    const trigger = screen.getByRole('button', { name: /Filter by All/ });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(
      within(await screen.findByRole('menu')).getByRole('menuitemradio', { name: 'Tasks' }),
    );

    await waitFor(() =>
      expect(screen.getByText(/No tasks in what has loaded so far/)).toBeTruthy(),
    );
    expect(screen.queryByText('No tasks yet.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Load more' })).toBeTruthy();
  });

  it('loads the next page when more history exists', () => {
    state.hasMore = true;
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(state.loadMoreConversations).toHaveBeenCalledTimes(1);
  });

  it('says when the next page did not come', async () => {
    state.hasMore = true;
    state.loadMoreConversations.mockResolvedValueOnce(false);
    render(<ChatsAndTasksList />);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(state.toastError).toHaveBeenCalledWith("Couldn't load chats"));
  });
});
