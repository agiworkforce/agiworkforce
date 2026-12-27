import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import type { SearchResult, SearchStats } from '@/features/chat/services/global-search-service';
import { CommandPalette } from './CommandPalette';
import { SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER } from '@agiworkforce/types';
import { useBillingStore } from '@shared/stores/web-auth-store';
import i18n from '@/app/i18n/index';

const TOP_SELF_SERVE_TIER = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.at(-1)!;

type ScanModule0 = typeof import('@/features/chat/services/global-search-service');
type ScanModule1 = typeof import('@agiworkforce/ui');
type ModelStoreModule = typeof import('@/shared/stores/model-store');

const modelFixtureIds = vi.hoisted(() => ({
  primary: 'test-command-model-primary',
  secondary: 'test-command-model-secondary',
}));

const navigationState = vi.hoisted(() => ({
  pathname: '/',
}));

const modelStoreMocks = vi.hoisted(() => ({
  setSelectedModelId: vi.fn(),
}));

const mockPush = vi.fn();
const EMPTY_SEARCH_STATS: SearchStats = {
  totalResults: 0,
  sessionMatches: 0,
  messageMatches: 0,
  projectMatches: 0,
  fileMatches: 0,
  documentMatches: 0,
  searchTime: 0,
};
const globalSearch = vi.fn(
  async (..._args: unknown[]): Promise<{ results: SearchResult[]; stats: SearchStats }> => ({
    results: [],
    stats: EMPTY_SEARCH_STATS,
  }),
);

vi.mock('@/features/chat/services/global-search-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  globalSearchService: { search: (...args: unknown[]) => globalSearch(...args) },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => navigationState.pathname,
}));

const mockSetTheme = vi.fn();
vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'dark', setTheme: mockSetTheme }),
}));

const chatStoreState = vi.hoisted(() => ({
  conversations: [] as unknown[],
  setComposerToggles: vi.fn(),
}));
vi.mock('@shared/stores/web-chat-store', () => ({
  PENDING_CONVERSATION_KEY: '__new_conversation__',
  useChatStore: Object.assign(
    (selector: (state: typeof chatStoreState) => unknown) => selector(chatStoreState),
    { getState: () => chatStoreState },
  ),
}));

vi.mock('@/lib/identity/client', () => ({
  useSession: () => ({
    isLoaded: true,
    isSignedIn: true,
    userId: 'user-command-palette',
    getToken: vi.fn(),
  }),
  useCurrentUser: () => ({
    isLoaded: true,
    isSignedIn: true,
    user: { id: 'user-command-palette', publicMetadata: {} },
  }),
}));

vi.mock('@/shared/stores/model-store', async (importOriginal) => {
  const actual = await importOriginal<ModelStoreModule>();
  const { SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER: ladder } = await import('@agiworkforce/types');
  const { modelLock } = await import('@/features/chat/lib/model-plan-admission');
  // Real catalog rows the top plan admits, so the palette's plan locks pass them
  // exactly as the composer picker would.
  const [primary, secondary] = actual.AVAILABLE_MODELS.filter(
    (model) => !modelLock(model, ladder.at(-1)!).locked && model.providerKey !== 'managed_cloud',
  );
  if (!primary || !secondary) throw new Error('the catalog has no two models the top plan admits');
  modelFixtureIds.primary = primary.id;
  modelFixtureIds.secondary = secondary.id;
  return {
    ...actual,
    AVAILABLE_MODELS: [
      {
        ...primary,
        name: 'Fixture Primary Model',
        provider: 'Provider A',
        description: 'Primary command palette fixture model',
      },
      {
        ...secondary,
        name: 'Fixture Secondary Model',
        provider: 'Provider B',
        description: 'Secondary command palette fixture model',
      },
    ],
    useModelStore: (
      selector: (state: {
        selectedModelId: string;
        setSelectedModelId: typeof modelStoreMocks.setSelectedModelId;
      }) => unknown,
    ) =>
      selector({
        selectedModelId: modelFixtureIds.primary,
        setSelectedModelId: modelStoreMocks.setSelectedModelId,
      }),
  };
});

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
      open ? <div data-testid="dialog">{children}</div> : null,
    DialogContent: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="dialog-content">{children}</div>
    ),
    DialogTitle: ({ children, className }: { children: React.ReactNode; className?: string }) => (
      <h2 className={className}>{children}</h2>
    ),
    DialogDescription: ({
      children,
      className,
    }: {
      children: React.ReactNode;
      className?: string;
    }) => <p className={className}>{children}</p>,
  };
});

function renderPalette(open = true, onOpenChange = vi.fn()) {
  return render(<CommandPalette open={open} onOpenChange={onOpenChange} />);
}

describe('CommandPalette', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalSearch.mockResolvedValue({ results: [], stats: EMPTY_SEARCH_STATS });
    navigationState.pathname = '/';
    useBillingStore.setState({
      subscription: {
        tier: TOP_SELF_SERVE_TIER,
        display_name: TOP_SELF_SERVE_TIER,
        status: 'active',
        current_period_end: null,
        plan_name: TOP_SELF_SERVE_TIER,
      },
    });
  });

  describe('visibility', () => {
    it('renders when open=true', () => {
      renderPalette(true);
      expect(screen.getByTestId('dialog')).toBeInTheDocument();
    });

    it('does not render when open=false', () => {
      renderPalette(false);
      expect(screen.queryByTestId('dialog')).not.toBeInTheDocument();
    });
  });

  describe('search input', () => {
    it('renders the search input', () => {
      renderPalette();
      expect(screen.getByLabelText('Command palette search')).toBeInTheDocument();
    });

    it('renders accessible dialog title and description', () => {
      renderPalette();
      expect(screen.getByText('Command palette')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Search commands, navigate the app, change preferences, and switch AI models.',
        ),
      ).toBeInTheDocument();
    });

    it('has the correct placeholder', () => {
      renderPalette();
      expect(screen.getByPlaceholderText('Search chats and actions')).toBeInTheDocument();
    });

    it('filters commands based on query', () => {
      renderPalette();
      const input = screen.getByPlaceholderText('Search chats and actions');

      fireEvent.change(input, { target: { value: 'settings' } });

      expect(screen.getByText('Go to Settings')).toBeInTheDocument();
      expect(screen.queryByText('New chat')).not.toBeInTheDocument();
    });

    it('shows "No commands found." only once the search has answered', async () => {
      renderPalette();
      const input = screen.getByPlaceholderText('Search chats and actions');

      fireEvent.change(input, { target: { value: 'zzzzzzz_impossible' } });

      expect(screen.queryByText('No commands found.')).toBeNull();
      expect(screen.getByText('Searching conversations…')).toBeInTheDocument();
      expect(await screen.findByText('No commands found.')).toBeInTheDocument();
    });

    it('finds a conversation outside the five in-memory recents', async () => {
      globalSearch.mockResolvedValueOnce({
        results: [
          {
            type: 'session',
            sessionId: 'older-conversation',
            sessionTitle: 'An older matching conversation',
            content: 'needle',
            matchedText: 'needle in an older chat',
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          },
        ],
        stats: { ...EMPTY_SEARCH_STATS, totalResults: 1, sessionMatches: 1 },
      });
      renderPalette();

      fireEvent.change(screen.getByPlaceholderText('Search chats and actions'), {
        target: { value: 'needle' },
      });

      expect(await screen.findByText('An older matching conversation')).toBeInTheDocument();
      expect(globalSearch).toHaveBeenCalledWith(
        'user-command-palette',
        { query: 'needle', limit: 10 },
        expect.objectContaining({ trackSearch: false }),
      );

      fireEvent.click(screen.getByText('An older matching conversation'));
      await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/chat/older-conversation'));
    });

    describe('result type filters', () => {
      const AT = new Date('2026-01-01T00:00:00.000Z');
      const MIXED_RESULTS: SearchResult[] = [
        {
          type: 'session',
          sessionId: 'chat-1',
          sessionTitle: 'Launch plan chat',
          content: 'launch',
          matchedText: 'launch plan',
          createdAt: AT,
          updatedAt: AT,
        },
        {
          type: 'project',
          sessionId: 'project-1',
          sessionTitle: 'Launch project',
          content: 'launch',
          matchedText: 'launch project',
          createdAt: AT,
          updatedAt: AT,
        },
        {
          type: 'file',
          sessionId: 'file-1',
          sessionTitle: 'launch-brief.pdf',
          content: 'launch',
          matchedText: 'launch brief',
          createdAt: AT,
          updatedAt: AT,
        },
      ];

      async function searchFor(term: string) {
        globalSearch.mockResolvedValueOnce({
          results: MIXED_RESULTS,
          stats: { ...EMPTY_SEARCH_STATS, totalResults: MIXED_RESULTS.length },
        });
        renderPalette();
        fireEvent.change(screen.getByPlaceholderText('Search chats and actions'), {
          target: { value: term },
        });
        await screen.findByText('Launch plan chat');
      }

      it('offers no type filter until a search is under way', () => {
        renderPalette();
        expect(screen.queryByRole('group', { name: 'Search result type' })).toBeNull();

        fireEvent.change(screen.getByPlaceholderText('Search chats and actions'), {
          target: { value: 's' },
        });
        expect(screen.queryByRole('group', { name: 'Search result type' })).toBeNull();
      });

      it('lists every type under All, with All pressed', async () => {
        await searchFor('launch');

        expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Launch project')).toBeInTheDocument();
        expect(screen.getByText('launch-brief.pdf')).toBeInTheDocument();
      });

      it.each([
        ['Chats', 'Launch plan chat', ['Launch project', 'launch-brief.pdf']],
        ['Projects', 'Launch project', ['Launch plan chat', 'launch-brief.pdf']],
        ['Files', 'launch-brief.pdf', ['Launch plan chat', 'Launch project']],
      ])('narrows to %s only', async (label, shown, hidden) => {
        await searchFor('launch');

        fireEvent.click(screen.getByRole('button', { name: label }));

        expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText(shown)).toBeInTheDocument();
        for (const title of hidden) expect(screen.queryByText(title)).toBeNull();
        expect(screen.queryByText('New chat')).toBeNull();
      });

      it('says which type came back empty and returns to All', async () => {
        globalSearch.mockResolvedValueOnce({
          results: [MIXED_RESULTS[0]!],
          stats: { ...EMPTY_SEARCH_STATS, totalResults: 1 },
        });
        renderPalette();
        fireEvent.change(screen.getByPlaceholderText('Search chats and actions'), {
          target: { value: 'launch' },
        });
        await screen.findByText('Launch plan chat');

        fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
        expect(screen.getByText('No projects found.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        expect(screen.getByText('Launch plan chat')).toBeInTheDocument();
      });
    });

    it('does not run a command when Enter confirms an input-method composition', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);
      const input = screen.getByPlaceholderText('Search chats and actions');

      fireEvent.change(input, { target: { value: 'new' } });
      fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });

      expect(mockPush).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();

      fireEvent.keyDown(input, { key: 'Enter' });

      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('shows a Close button in the field, not an ESC chip', () => {
      renderPalette();
      expect(screen.getByLabelText('Close')).toBeInTheDocument();
      expect(screen.queryByText('ESC')).not.toBeInTheDocument();
    });

    it('clicking Close closes the palette regardless of query', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);
      const input = screen.getByPlaceholderText('Search chats and actions') as HTMLInputElement;

      fireEvent.change(input, { target: { value: 'chat' } });
      fireEvent.click(screen.getByLabelText('Close'));

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('command groups', () => {
    it('shows Actions group', () => {
      renderPalette();
      expect(screen.getByText('Actions')).toBeInTheDocument();
    });

    it('shows Quick actions group', () => {
      renderPalette();
      expect(screen.getByText('Quick actions')).toBeInTheDocument();
    });

    it('shows Preferences group', () => {
      renderPalette();
      expect(screen.getByText('Preferences')).toBeInTheDocument();
    });

    it('renders New chat command', () => {
      renderPalette();
      expect(screen.getByText('New chat')).toBeInTheDocument();
    });

    it('renders Search Conversations command', () => {
      renderPalette();
      expect(screen.getByText('Search Conversations')).toBeInTheDocument();
    });

    it('renders Switch AI Model command', () => {
      renderPalette();
      expect(screen.getByText('Switch AI Model')).toBeInTheDocument();
    });

    it('names the chosen model and never shows its internal id', () => {
      renderPalette();
      expect(screen.getByRole('option', { name: /^Switch AI Model/ })).toHaveTextContent(
        'Fixture Primary Model',
      );
      expect(screen.getByTestId('dialog').textContent).not.toContain(modelFixtureIds.primary);
    });

    it('speaks the language the person chose, for the eye and for a screen reader', async () => {
      await i18n.changeLanguage('es');
      try {
        renderPalette();
        expect(screen.getByRole('listbox', { name: 'Comandos' })).toBeInTheDocument();
        expect(
          screen.getByRole('combobox', { name: 'Búsqueda en la paleta de comandos' }),
        ).toHaveAttribute('placeholder', 'Buscar chats y acciones');
        for (const words of ['Acciones rápidas', 'Nuevo chat', 'Cambiar de modelo de IA']) {
          expect(screen.getByText(words)).toBeInTheDocument();
        }
        expect(screen.queryByText('Quick actions')).toBeNull();
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'configu' } });
        expect(screen.getByText('Ir a Configuración')).toBeInTheDocument();
      } finally {
        await i18n.changeLanguage('en');
      }
    });

    it('renders Go to Settings command', () => {
      renderPalette();
      expect(screen.getByText('Go to Settings')).toBeInTheDocument();
    });

    it('never renders the chat sidebar command (removed: unreachable + wrong state)', () => {
      navigationState.pathname = '/chat';
      renderPalette();
      expect(screen.queryByText('Collapse Chat Sidebar')).not.toBeInTheDocument();
    });

    it('renders toggle theme command when theme is dark', () => {
      renderPalette();
      expect(screen.getByText('Switch to System Theme')).toBeInTheDocument();
    });
  });

  describe('navigation commands', () => {
    it('navigates to /chat on New chat click', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      fireEvent.click(screen.getByText('New chat'));
      expect(mockPush).toHaveBeenCalledWith('/chat');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('navigates to /billing on Go to Billing click', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      fireEvent.click(screen.getByText('Go to Billing'));
      expect(mockPush).toHaveBeenCalledWith('/billing');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('navigates to /settings/general on Go to Settings click', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      fireEvent.click(screen.getByText('Go to Settings'));
      expect(mockPush).toHaveBeenCalledWith('/settings/general');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('reaches Tasks, which has no rail entry by design', () => {
      renderPalette();

      fireEvent.click(screen.getByText('Tasks'));
      expect(mockPush).toHaveBeenCalledWith('/tasks');
    });

    it('offers a new chat and no separate way to start a task', () => {
      renderPalette();

      expect(screen.getByText('New chat')).toBeInTheDocument();
      expect(screen.queryByText(/^New (AGI )?(Work|task)$/i)).toBeNull();
    });
  });

  describe('preferences commands', () => {
    it('calls setTheme with next theme when theme toggle is clicked', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      fireEvent.click(screen.getByText('Switch to System Theme'));
      expect(mockSetTheme).toHaveBeenCalledWith('system');
    });
  });

  describe('model sub-menu', () => {
    it('opens model sub-menu when Switch AI Model is clicked', () => {
      renderPalette();
      fireEvent.click(screen.getByText('Switch AI Model'));

      expect(screen.getByText('Switch AI Model')).toBeInTheDocument();
      expect(screen.getByText('Fixture Primary Model')).toBeInTheDocument();
      expect(screen.getByText('Fixture Secondary Model')).toBeInTheDocument();
    });

    it('closes palette when a model is selected', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      fireEvent.click(screen.getByText('Switch AI Model'));
      fireEvent.click(screen.getByText('Fixture Primary Model'));

      expect(modelStoreMocks.setSelectedModelId).toHaveBeenCalledWith(modelFixtureIds.primary);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('pressing Escape in sub-menu returns to main menu', () => {
      renderPalette();
      const input = screen.getByPlaceholderText('Search chats and actions');

      fireEvent.click(screen.getByText('Switch AI Model'));

      expect(screen.getByText('Fixture Primary Model')).toBeInTheDocument();

      fireEvent.keyDown(input, { key: 'Escape' });

      expect(screen.queryByText('Fixture Secondary Model')).not.toBeInTheDocument();
      expect(screen.getByText('New chat')).toBeInTheDocument();
    });

    it('shows "Back to main menu" button in sub-menu', () => {
      renderPalette();
      fireEvent.click(screen.getByText('Switch AI Model'));
      expect(screen.getByLabelText('Back to main menu')).toBeInTheDocument();
    });

    it('back button returns to main menu', () => {
      renderPalette();
      fireEvent.click(screen.getByText('Switch AI Model'));

      fireEvent.click(screen.getByLabelText('Back to main menu'));

      expect(screen.queryByText('Fixture Secondary Model')).not.toBeInTheDocument();
      expect(screen.getByText('New chat')).toBeInTheDocument();
    });
  });

  describe('keyboard navigation', () => {
    it('pressing Escape closes the palette', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      const input = screen.getByPlaceholderText('Search chats and actions');
      fireEvent.keyDown(input, { key: 'Escape' });

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('pressing Enter executes the selected command', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      const input = screen.getByPlaceholderText('Search chats and actions');
      fireEvent.change(input, { target: { value: 'New Chat' } });

      fireEvent.keyDown(input, { key: 'Enter' });

      expect(mockPush).toHaveBeenCalledWith('/chat');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('ArrowDown and Enter selects next item', () => {
      const onOpenChange = vi.fn();
      renderPalette(true, onOpenChange);

      const input = screen.getByPlaceholderText('Search chats and actions');
      fireEvent.change(input, { target: { value: 'Go to' } });

      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(mockPush).toHaveBeenCalled();
    });
  });

  describe('footer', () => {
    it('renders no footer hint row or result count, matching the leaders', () => {
      renderPalette();
      expect(screen.queryByText(/results$/)).not.toBeInTheDocument();
      expect(screen.queryByText('navigate')).not.toBeInTheDocument();
      expect(screen.queryByText('select')).not.toBeInTheDocument();
    });
  });

  describe('section labels', () => {
    it('renders group labels in sentence case, not tracked uppercase', () => {
      renderPalette();
      const label = screen.getByText('Quick actions');
      expect(label.className).not.toMatch(/uppercase|tracking-/);
    });
  });
});
