'use client';

import { settingsSectionPath } from '@/features/settings/lib/web-settings-sections';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHealthSpaceAvailable } from '@/features/health/hooks/use-health-space-available';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Bot,
  CalendarClock,
  ChevronRight,
  CreditCard,
  DollarSign,
  FileText,
  FolderOpen,
  ListChecks,
  Lock,
  MessageSquare,
  Monitor,
  Moon,
  Search,
  Settings,
  Shapes,
  SquarePen,
  SquareTerminal,
  Sun,
  Telescope,
  TerminalSquare,
  X,
} from 'lucide-react';
import { cn } from '@shared/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  useCombobox,
} from '@agiworkforce/ui';
import { AVAILABLE_MODELS, useModelStore } from '@/shared/stores/model-store';
import type { AIModel } from '@/shared/stores/model-store';
import { normalizeModelId } from '@agiworkforce/types';
import {
  PENDING_CONVERSATION_KEY,
  useChatStore,
  type Conversation,
} from '@shared/stores/web-chat-store';
import {
  AGI_WORK_LABEL,
  WORK_HISTORY_LABEL,
  WORK_HISTORY_ROUTE,
} from '@/features/chat/lib/agi-work';
import { agiWorkLowestPlan, agiWorkUpgradeReason } from '@/features/chat/lib/agiwork-access';
import { useAgiWorkAccess } from '@/features/chat/lib/use-agi-work-access';
import { planLockRowLabel } from '@/features/chat/lib/model-plan-admission';
import { useModelPlanAdmission } from '@/features/chat/lib/use-model-plan-admission';
import { resolvePlanLockLabel } from '@agiworkforce/unified-chat/model-picker';
import { formatRelativeTime } from '@shared/utils/format';
import { useIsWorkspaceAdmin } from '@shared/hooks/use-workspace-admin';
import { useDisabledWorkspaceFeatures } from '@shared/hooks/use-workspace-policy';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { buildAppNavItems } from '@shared/components/layout/app-nav-items';
import { useTranslation } from 'react-i18next';
import { CODE_COPY, CODE_ROUTES } from '@/features/code/code-surface';
import {
  globalSearchResultHref,
  globalSearchService,
  type SearchResult,
} from '@/features/chat/services/global-search-service';
import { useSession } from '@/lib/identity/client';
import { openUpgrade } from '@shared/lib/app-commands';

export interface CommandOption {
  id: string;
  title: string;
  subtitle?: string;
  group: string;
  icon: React.ElementType;
  typeLabel?: string;
  hasSubMenu?: boolean;
  subCommands?: CommandOption[];
  action: () => void;
}

type ActiveSubMenu = 'model' | null;

const SEARCH_RESULT_TYPES: Readonly<
  Record<SearchResult['type'], { icon: React.ElementType; label: string }>
> = {
  session: { icon: MessageSquare, label: 'Chat' },
  message: { icon: MessageSquare, label: 'Message in a chat' },
  project: { icon: FolderOpen, label: 'Project' },
  file: { icon: FileText, label: 'File' },
  project_knowledge: { icon: FileText, label: 'Project source' },
  artifact: { icon: Shapes, label: 'Artifact' },
  research_report: { icon: Telescope, label: 'Research report' },
  developer_session: { icon: SquareTerminal, label: 'Code session' },
  schedule: { icon: CalendarClock, label: 'Scheduled' },
};

type SearchTypeFilterId = 'all' | 'chats' | 'projects' | 'files';

const SEARCH_TYPE_FILTERS: ReadonlyArray<{
  id: SearchTypeFilterId;
  label: string;
  types: ReadonlySet<SearchResult['type']> | null;
}> = [
  { id: 'all', label: 'All', types: null },
  { id: 'chats', label: 'Chats', types: new Set(['session', 'message', 'developer_session']) },
  { id: 'projects', label: 'Projects', types: new Set(['project']) },
  {
    id: 'files',
    label: 'Files',
    types: new Set(['file', 'project_knowledge', 'artifact', 'research_report']),
  },
];

const MIN_SEARCH_QUERY_LENGTH = 2;
const COMMAND_PALETTE_LISTBOX_ID = 'command-palette-listbox';
const RECENTS_LIMIT = 5;
const EMPTY_HIDDEN_NAV_IDS: string[] = [];
const optionElementId = (commandId: string): string => `command-palette-option-${commandId}`;

function recentConversationCommands(
  conversations: Conversation[],
  router: ReturnType<typeof useRouter>,
): CommandOption[] {
  return [...conversations]
    .filter((conversation) => !conversation.isArchived && !conversation.isTemporary)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, RECENTS_LIMIT)
    .map((conversation) => ({
      id: `recent-${conversation.id}`,
      title: conversation.title || 'Untitled chat',
      subtitle: formatRelativeTime(conversation.updatedAt),
      group: 'Recents',
      icon: conversation.workMode === 'agiwork' ? ListChecks : MessageSquare,
      typeLabel: conversation.workMode === 'agiwork' ? 'Work' : 'Chat',
      action: () => router.push(`/chat/${encodeURIComponent(conversation.id)}`),
    }));
}

function useCommands(
  onOpenSubMenu: (menu: ActiveSubMenu) => void,
  currentModelId: string,
  setModelId: (id: string) => void,
): { top: CommandOption[]; modelCommands: CommandOption[] } {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const conversations = useChatStore((state) => state.conversations);
  const isWorkspaceAdmin = useIsWorkspaceAdmin();
  const disabledFeatures = useDisabledWorkspaceFeatures();
  const hiddenNavIds = useSettingsStore((state) => state.hiddenNavIds) ?? EMPTY_HIDDEN_NAV_IDS;
  const healthSpaceAvailable = useHealthSpaceAvailable();
  const admission = useModelPlanAdmission();
  // The free plan is the composer's free trial, so New Work is judged the same way.
  const agiWork = useAgiWorkAccess(admission.freePlan);
  const upgrade = (detail?: Parameters<typeof openUpgrade>[1]) =>
    openUpgrade((href) => router.push(href), detail);

  const themeLabel = theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'System';
  const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  const preferences: CommandOption[] = [
    {
      id: 'toggle-theme',
      title: `Switch to ${nextTheme.charAt(0).toUpperCase() + nextTheme.slice(1)} Theme`,
      subtitle: `Currently: ${themeLabel}`,
      group: 'Preferences',
      icon: ThemeIcon,
      action: () => setTheme(nextTheme),
    },
  ];

  // Quick actions match the leaders' shape: starting a fresh chat or task is
  // the first thing either palette offers, ahead of navigation.
  const quickActions: CommandOption[] = [
    {
      id: 'new-chat',
      title: 'New chat',
      group: 'Quick actions',
      icon: SquarePen,
      action: () => router.push('/chat'),
    },
    ...(disabledFeatures.includes('work') || !(agiWork.canUse || agiWork.needsUpgrade)
      ? []
      : [
          agiWork.canUse
            ? {
                id: 'new-agi-work',
                title: `New ${AGI_WORK_LABEL}`,
                group: 'Quick actions',
                icon: ListChecks,
                action: () => {
                  useChatStore
                    .getState()
                    .setComposerToggles({ workMode: 'agiwork' }, PENDING_CONVERSATION_KEY);
                  router.push('/chat');
                },
              }
            : {
                id: 'new-agi-work',
                title: `New ${AGI_WORK_LABEL}`,
                subtitle: agiWorkUpgradeReason(),
                group: 'Quick actions',
                icon: Lock,
                action: () => {
                  const targetTier = agiWorkLowestPlan();
                  upgrade({
                    ...(targetTier ? { targetTier } : {}),
                    reason: agiWorkUpgradeReason(),
                  });
                },
              },
        ]),
  ];

  const recents = recentConversationCommands(conversations, router);

  // The rail (`buildAppNavItems`) is the one place page destinations are
  // defined, so this list reuses it.
  const { t } = useTranslation('common');
  const pageActions: CommandOption[] = buildAppNavItems({
    pathname: pathname ?? '/chat',
    navigate: (href) => router.push(href),
    isAdmin: isWorkspaceAdmin,
    hiddenIds: hiddenNavIds,
    disabledFeatures,
    healthSpaceAvailable,
    translate: (key, fallback) => t(key, { defaultValue: fallback }),
  }).map((item) => ({
    id: `nav-${item.id}`,
    title: item.label,
    group: 'Actions',
    icon: item.icon,
    action: item.onClick,
  }));

  const actions: CommandOption[] = [
    ...pageActions,
    // Code is not on the rail, so `pageActions` does not carry it and the
    // palette names it itself.
    ...(disabledFeatures.includes('code')
      ? []
      : [
          {
            id: 'go-code',
            title: CODE_COPY.surface,
            group: 'Actions',
            icon: TerminalSquare,
            action: () => router.push(CODE_ROUTES.root),
          },
        ]),
    {
      id: 'go-work-history',
      title: WORK_HISTORY_LABEL,
      group: 'Actions',
      icon: ListChecks,
      action: () => router.push(WORK_HISTORY_ROUTE),
    },
    {
      id: 'go-settings',
      title: 'Go to Settings',
      group: 'Actions',
      icon: Settings,
      action: () => router.push(settingsSectionPath('general')),
    },
    {
      id: 'go-billing',
      title: 'Go to Billing',
      group: 'Actions',
      icon: CreditCard,
      action: () => router.push('/billing'),
    },
    {
      id: 'go-pricing',
      title: 'View Pricing',
      group: 'Actions',
      icon: DollarSign,
      action: () => openUpgrade((href) => router.push(href)),
    },
    {
      id: 'search-conversations',
      title: 'Search Conversations',
      subtitle: 'Find past chats',
      group: 'Actions',
      icon: Search,
      action: () => router.push('/chat?search=true'),
    },
    // Until the plan is known no model can be offered, so the way in waits too.
    ...(admission.knownTier === null
      ? []
      : [
          {
            id: 'switch-model',
            title: 'Switch AI Model',
            subtitle: currentModelId,
            group: 'Actions',
            icon: Bot,
            hasSubMenu: true,
            action: () => onOpenSubMenu('model'),
          },
        ]),
  ];

  // No command carries a keybinding hint: KEYBOARD_SHORTCUT_DOCS is the only
  // registry, and its bindings live on the chat page.
  const top: CommandOption[] = [...quickActions, ...recents, ...actions, ...preferences];

  // The composer picker's locks: nothing is offered until the plan is known, a
  // model the plan does not include asks for an upgrade instead of being chosen,
  // and one that cannot run yet is left out.
  const modelCommands: CommandOption[] =
    admission.knownTier === null
      ? []
      : AVAILABLE_MODELS.flatMap((model: AIModel): CommandOption[] => {
          const lock = admission.lockFor(model);
          if (lock.locked && lock.kind !== 'tier') return [];
          const planLabel = lock.locked ? resolvePlanLockLabel(model.id) : null;
          return [
            {
              id: `model-${model.id}`,
              title: model.name,
              subtitle: planLabel
                ? planLockRowLabel(planLabel)
                : `${model.provider} · ${model.description}`,
              group: model.provider,
              icon: lock.locked ? Lock : Bot,
              action: lock.locked ? () => upgrade() : () => setModelId(model.id),
            },
          ];
        });

  return { top, modelCommands };
}

function groupCommands(commands: CommandOption[]): Record<string, CommandOption[]> {
  return commands.reduce<Record<string, CommandOption[]>>((acc, cmd) => {
    const list = acc[cmd.group] ?? [];
    list.push(cmd);
    acc[cmd.group] = list;
    return acc;
  }, {});
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: Props) {
  const [query, setQuery] = useState('');
  const [activeSubMenu, setActiveSubMenu] = useState<ActiveSubMenu>(null);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [typeFilter, setTypeFilter] = useState<SearchTypeFilterId>('all');
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { userId } = useSession();
  const currentModelId = useModelStore((state) => state.selectedModelId);
  const setSelectedModelId = useModelStore((state) => state.setSelectedModelId);

  const handleModelSwitch = useCallback(
    (modelId: string) => {
      const nextModelId = normalizeModelId(modelId) ?? modelId;
      setSelectedModelId(nextModelId);
    },
    [setSelectedModelId],
  );

  const { top: topCommands, modelCommands } = useCommands(
    setActiveSubMenu,
    currentModelId,
    (modelId) => {
      handleModelSwitch(modelId);
      onOpenChange(false);
    },
  );

  const activeCommands = activeSubMenu === 'model' ? modelCommands : topCommands;

  const searchable = query.trim().length >= MIN_SEARCH_QUERY_LENGTH && Boolean(userId);
  const showTypeFilters = open && !activeSubMenu && searchable;
  const activeTypeFilter =
    SEARCH_TYPE_FILTERS.find((option) => option.id === typeFilter) ?? SEARCH_TYPE_FILTERS[0]!;
  const typeFilterActive = showTypeFilters && activeTypeFilter.types !== null;

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!open || activeSubMenu || normalizedQuery.length < MIN_SEARCH_QUERY_LENGTH || !userId) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchError(false);
      return;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setIsSearching(true);
      setSearchError(false);
      void globalSearchService
        .search(
          userId,
          { query: normalizedQuery, limit: 10 },
          { trackSearch: false, signal: controller.signal },
        )
        .then(({ results }) => {
          if (!controller.signal.aborted) setSearchResults(results);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchResults([]);
            setSearchError(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsSearching(false);
        });
    }, 200);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [activeSubMenu, open, query, userId]);

  const searchCommands = useMemo<CommandOption[]>(
    () =>
      searchResults
        .filter((result) => !typeFilterActive || activeTypeFilter.types?.has(result.type))
        .map((result, index) => ({
          id: `search-${result.type}-${result.sessionId}-${result.messageId ?? index}`,
          title: result.sessionTitle || 'Untitled chat',
          subtitle: result.matchedText,
          group: 'Search results',
          icon: SEARCH_RESULT_TYPES[result.type].icon,
          typeLabel: SEARCH_RESULT_TYPES[result.type].label,
          action: () => router.push(globalSearchResultHref(result, query)),
        })),
    [activeTypeFilter, query, router, searchResults, typeFilterActive],
  );

  const filtered = useMemo(() => {
    if (!query.trim()) return activeCommands;
    if (typeFilterActive) return searchCommands;
    const q = query.toLowerCase();
    const localMatches = activeCommands.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.subtitle?.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q),
    );
    return activeSubMenu ? localMatches : [...searchCommands, ...localMatches];
  }, [query, activeCommands, activeSubMenu, searchCommands, typeFilterActive]);

  const groups = useMemo(() => groupCommands(filtered), [filtered]);

  const execute = useCallback(
    (cmd: CommandOption) => {
      if (cmd.hasSubMenu) {
        cmd.action();
        return;
      }
      onOpenChange(false);
      setActiveSubMenu(null);
      cmd.action();
    },
    [onOpenChange],
  );

  const handleEscape = useCallback(() => {
    if (activeSubMenu) {
      setActiveSubMenu(null);
      setQuery('');
    } else {
      onOpenChange(false);
    }
  }, [activeSubMenu, onOpenChange]);

  const {
    setActiveIndex,
    inputProps: comboboxInputProps,
    getOptionProps,
  } = useCombobox({
    items: filtered,
    listboxId: COMMAND_PALETTE_LISTBOX_ID,
    expanded: open,
    getOptionId: (cmd) => optionElementId(cmd.id),
    onSelect: execute,
    onEscape: handleEscape,
  });

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setActiveSubMenu(null);
      setTypeFilter('all');
    }
  }, [open, setActiveIndex]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, activeSubMenu, typeFilter, setActiveIndex]);

  const subMenuTitle = activeSubMenu === 'model' ? 'Switch AI Model' : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="p-0 overflow-hidden bg-popover text-popover-foreground border border-border shadow-e4 max-w-xl [&>button]:hidden"
        onOpenAutoFocus={(event) => {
          // React applies `autoFocus` during commit, before DialogContent reads
          // what to restore on close, so an autofocused field would be recorded
          // as the opener and focus would fall to <body> on Escape.
          event.preventDefault();
          inputRef.current?.focus();
        }}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search commands, navigate the app, change preferences, and switch AI models.
        </DialogDescription>
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          {activeSubMenu ? (
            <button
              onClick={() => {
                setActiveSubMenu(null);
                setQuery('');
              }}
              className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring shrink-0"
              aria-label="Back to main menu"
              type="button"
            >
              <ChevronRight className="w-4 h-4 rotate-180" />
            </button>
          ) : (
            <Search className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          )}
          {subMenuTitle && (
            <span className="text-xs font-medium text-muted-foreground shrink-0">
              {subMenuTitle}
            </span>
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={activeSubMenu === 'model' ? 'Filter models…' : 'Search chats and actions'}
            name="command-palette-search"
            autoComplete="off"
            spellCheck={false}
            className="chat-quiet-field flex-1 text-foreground placeholder:text-muted-foreground text-sm"
            aria-label="Command palette search"
            {...comboboxInputProps}
          />
          <button
            onClick={() => onOpenChange(false)}
            className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring shrink-0"
            aria-label="Close"
            type="button"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showTypeFilters && (
          <div
            role="group"
            aria-label="Search result type"
            className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2"
          >
            {SEARCH_TYPE_FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={typeFilter === option.id}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setTypeFilter(option.id)}
                className={cn(
                  'rounded-full px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
                  typeFilter === option.id
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}

        {/* Command list */}
        <div
          id={COMMAND_PALETTE_LISTBOX_ID}
          className="max-h-[360px] overflow-y-auto py-2"
          role="listbox"
          aria-label="Commands"
        >
          {isSearching && filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground" role="status">
              Searching conversations…
            </p>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {searchError
                ? 'Conversation search is temporarily unavailable.'
                : typeFilterActive
                  ? `No ${activeTypeFilter.label.toLowerCase()} found.`
                  : 'No commands found.'}
            </p>
          ) : (
            <>
              {Object.entries(groups).map(([group, items]) => (
                <div key={group}>
                  <p className="px-4 py-1.5 text-caption font-semibold text-muted-foreground">
                    {group}
                  </p>
                  {items.map((cmd) => {
                    const optionProps = getOptionProps(cmd);
                    const isSelected = optionProps['aria-selected'];
                    const Icon = cmd.icon;
                    return (
                      <button
                        key={cmd.id}
                        {...optionProps}
                        onClick={() => execute(cmd)}
                        className={cn(
                          'w-full flex items-center gap-3 px-4 py-2.5 text-sm transition-colors text-start focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                          isSelected
                            ? 'bg-accent text-accent-foreground'
                            : 'text-foreground hover:bg-accent/60',
                        )}
                        type="button"
                      >
                        <Icon
                          className="w-4 h-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <div className="flex-1 min-w-0">
                          <span className="font-medium">{cmd.title}</span>
                          {cmd.typeLabel ? (
                            <span className="sr-only">, {cmd.typeLabel}</span>
                          ) : null}
                          {cmd.subtitle && (
                            <span className="ms-2 text-xs text-muted-foreground truncate">
                              {cmd.subtitle}
                            </span>
                          )}
                        </div>
                        {cmd.hasSubMenu && (
                          <ChevronRight
                            className="w-3.5 h-3.5 text-muted-foreground shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
              {isSearching ? (
                <p className="px-4 py-2 text-xs text-muted-foreground" role="status">
                  Searching conversations…
                </p>
              ) : searchError ? (
                <p className="px-4 py-2 text-xs text-muted-foreground" role="status">
                  Conversation search is temporarily unavailable.
                </p>
              ) : null}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
