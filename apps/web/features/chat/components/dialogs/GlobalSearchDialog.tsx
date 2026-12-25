import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { SEARCH_INPUT_DEBOUNCE_MS } from '@agiworkforce/utils';
import { localSessionPath, sessionTitleMatches } from '@agiworkforce/local-runtime-contract';
import {
  Badge,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Input,
  Button,
  ScrollArea,
  SectionErrorBoundary,
  Spinner,
  useConfirmAction,
  useUiTranslation,
} from '@agiworkforce/ui';
import { Label } from '@agiworkforce/ui';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@agiworkforce/ui';
import { Calendar } from '@agiworkforce/ui';
import { Popover, PopoverContent, PopoverTrigger } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { toast } from 'sonner';
import {
  Search,
  X,
  MessageSquare,
  FolderOpen,
  Calendar as CalendarIcon,
  Filter,
  FileText,
  User,
  Bot,
  Clock,
  History,
  TrendingUp,
  Trash2,
  Shapes,
  Telescope,
  SquareTerminal,
} from 'lucide-react';
import {
  globalSearchResultHref,
  globalSearchService,
  type SearchResult,
  type SearchFilters,
  type SearchStats,
  type RecentSearch,
  type PopularSearch,
} from '../../services/global-search-service';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { safePlatform } from '@shared/utils/browser-utils';
import { findShortcutDoc, formatShortcutKeys } from '../../hooks/use-keyboard-shortcuts';
import { format } from 'date-fns';
import { memoWhenClosed } from '@shared/lib/memo-when-closed';
import { listDeveloperSessions, useDesktopHost } from '@/features/desktop-host';
import {
  GLOBAL_SEARCH_CATEGORIES,
  type GlobalSearchCategory,
} from '../../lib/global-search-categories';

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EMPTY_SHORTCUT_IDS: string[] = [];
const LOCAL_CODE_CATEGORY = { id: 'local-code', label: 'Local Code' } as const;

const ROLE_LABELS: Readonly<Record<string, string>> = {
  user: 'Your message',
  assistant: 'Reply',
  system: 'System',
};
const SEARCH_RESULT_LIMIT = 50;
type SearchCategory = GlobalSearchCategory | typeof LOCAL_CODE_CATEGORY.id;

const FOOTER_KEY_CLASS =
  'rounded-compact border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold text-foreground';

const RESULT_TYPE_LABELS: Partial<Record<SearchResult['type'], string>> = {
  project: 'Project',
  file: 'File',
  session: 'Chat title',
  artifact: 'Artifact',
  research_report: 'Report',
  developer_session: 'Code session',
  project_knowledge: 'Project source',
  schedule: 'Scheduled',
};

function GlobalSearchDialogImpl({ open, onOpenChange }: GlobalSearchDialogProps) {
  const { plural } = useUiTranslation('chat');
  // Radix hides a modal dialog's siblings, but which nodes that reaches depends
  // on where the Dialog root sits, and here it does not reach the app's main
  // region: measured with this dialog open, #main-content kept 90 focusable
  // controls and no aria-hidden, behind content declaring aria-modal="true".
  // The settings modal is marked correctly, so this is specific to where this
  // one mounts rather than a gap in the shared primitive - hiding it there made
  // every control unreachable to getByRole on pages with no dialog open.
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const main = document.getElementById('main-content');
    if (!main) return;
    const previous = main.getAttribute('aria-hidden');
    main.setAttribute('aria-hidden', 'true');
    return () => {
      if (previous === null) main.removeAttribute('aria-hidden');
      else main.setAttribute('aria-hidden', previous);
    };
  }, [open]);

  const router = useRouter();
  const desktopHost = useDesktopHost();
  const { user } = useAuthStore();
  const disabledShortcutIds =
    useSettingsStore((state) => state.disabledShortcutIds) ?? EMPTY_SHORTCUT_IDS;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchCategory>('all');
  const localCode = category === LOCAL_CODE_CATEGORY.id;
  const categories = desktopHost
    ? [...GLOBAL_SEARCH_CATEGORIES, LOCAL_CODE_CATEGORY]
    : GLOBAL_SEARCH_CATEGORIES;
  const canFilterConversations = category === 'all' || category === 'sessions';
  const [results, setResults] = useState<SearchResult[]>([]);
  const [stats, setStats] = useState<SearchStats | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [answeredQuery, setAnsweredQuery] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const [roleFilter, setRoleFilter] = useState<'all' | 'user' | 'assistant' | 'system'>('all');
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [includeArchived, setIncludeArchived] = useState(false);

  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);
  const [popularSearches, setPopularSearches] = useState<PopularSearch[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const loadSearchHistory = useCallback(async () => {
    if (!user?.id) return;

    setIsLoadingHistory(true);
    try {
      const [recent, popular] = await Promise.all([
        globalSearchService.getRecentSearches(user.id, 10),
        globalSearchService.getPopularSearches(10, 7),
      ]);
      setRecentSearches(recent);
      setPopularSearches(popular);
    } catch (error) {
      console.error('[GlobalSearch] Failed to load search history:', error);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (open && !localCode && user?.id) {
      loadSearchHistory();
    }
  }, [open, localCode, user?.id, loadSearchHistory]);

  const { confirm: confirmClearHistory, dialog: clearHistoryDialog } = useConfirmAction();

  const handleClearHistory = useCallback(async () => {
    if (!user?.id) return;

    try {
      const deletedCount = await globalSearchService.clearSearchHistory(user.id);
      setRecentSearches([]);
      setPopularSearches([]);
      toast.success(
        plural('counts.searchHistoryCleared', deletedCount, {
          one: 'Cleared {{count}} search from history',
          other: 'Cleared {{count}} searches from history',
        }),
      );
    } catch (error) {
      console.error('[GlobalSearch] Failed to clear history:', error);
      toast.error('Failed to clear search history');
    }
  }, [plural, user?.id]);

  const requestClearHistory = useCallback(() => {
    confirmClearHistory({
      title: 'Clear search history?',
      description: 'This removes your recent searches. This cannot be undone.',
      confirmLabel: 'Clear',
      onConfirm: handleClearHistory,
    });
  }, [confirmClearHistory, handleClearHistory]);

  const handleSuggestionClick = useCallback((suggestion: string) => {
    setQuery(suggestion);
    setShowSuggestions(false);
  }, []);

  const handleSearch = useCallback(async () => {
    if (!open || !query.trim() || (localCode ? !desktopHost : !user?.id)) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    setSearchFailed(false);
    setShowSuggestions(false);

    try {
      if (category === LOCAL_CODE_CATEGORY.id) {
        const { groups } = await listDeveloperSessions({ titleQuery: query.trim() });
        if (searchAbortRef.current !== controller || controller.signal.aborted) return;
        const matches = groups.flatMap((group) =>
          group.sessions
            .filter(
              (session) =>
                session.location !== 'cloud' &&
                session.status !== 'archived' &&
                session.archivedAt === undefined &&
                sessionTitleMatches(session.title, query),
            )
            .map((session) => ({ session, folder: group.name })),
        );
        if (
          matches.length === 0 &&
          groups.some((group) => group.unavailable || group.worktreesUnavailable)
        ) {
          setResults([]);
          setSearchFailed(true);
          return;
        }
        matches.sort((a, b) => b.session.updatedAt.localeCompare(a.session.updatedAt));
        setResults(
          matches.slice(0, SEARCH_RESULT_LIMIT).map(({ session, folder }) => ({
            type: 'developer_session',
            href: localSessionPath(session.rootId, session.id),
            sessionId: session.id,
            sessionTitle: session.title,
            content: folder,
            matchedText: folder,
            createdAt: new Date(session.createdAt),
            updatedAt: new Date(session.updatedAt),
          })),
        );
        setAnsweredQuery(query.trim());
        return;
      }

      if (!user?.id) return;
      const filters: SearchFilters = {
        query: query.trim(),
        category,
        ...(canFilterConversations
          ? {
              role: roleFilter === 'all' ? undefined : roleFilter,
              startDate,
              endDate,
              includeArchived,
            }
          : {}),
        limit: SEARCH_RESULT_LIMIT,
      };

      const searchResults = await globalSearchService.search(user.id, filters, {
        signal: controller.signal,
      });
      if (searchAbortRef.current !== controller) return;
      setResults(searchResults.results);
      setStats(searchResults.stats);
      setAnsweredQuery(query.trim());
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('[GlobalSearch] Search failed:', error);
      setResults([]);
      setStats(null);
      setSearchFailed(true);
    } finally {
      if (searchAbortRef.current === controller) setIsSearching(false);
    }
  }, [
    open,
    localCode,
    desktopHost,
    user?.id,
    query,
    category,
    canFilterConversations,
    roleFilter,
    startDate,
    endDate,
    includeArchived,
  ]);

  useEffect(() => {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    if (!query.trim() || query.length < 2) {
      setIsSearching(false);
      setAnsweredQuery(null);
      setResults([]);
      setStats(null);
      setSearchFailed(false);
      return;
    }

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    setIsSearching(open && (localCode ? Boolean(desktopHost) : Boolean(user?.id)));
    searchTimeoutRef.current = setTimeout(() => {
      handleSearch();
    }, SEARCH_INPUT_DEBOUNCE_MS);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      if (localCode) searchAbortRef.current?.abort();
    };
  }, [
    query,
    roleFilter,
    startDate,
    endDate,
    includeArchived,
    handleSearch,
    localCode,
    open,
    desktopHost,
    user?.id,
  ]);

  useEffect(() => {
    if (!open) {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = null;
      }
      searchAbortRef.current?.abort();
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      searchAbortRef.current?.abort();
    };
  }, [open]);

  const handleResultClick = (result: SearchResult) => {
    onOpenChange(false);
    const href = globalSearchResultHref(result, query);
    if (localCode) window.location.assign(href);
    else router.push(href);
  };

  const handleClearFilters = () => {
    setRoleFilter('all');
    setStartDate(undefined);
    setEndDate(undefined);
    setIncludeArchived(false);
  };

  const handleCategoryChange = (next: SearchCategory) => {
    if (next === category) return;
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setCategory(next);
    setAnsweredQuery(null);
    setResults([]);
    setStats(null);
    setSearchFailed(false);
    if (localCode || next === LOCAL_CODE_CATEGORY.id) {
      setQuery('');
      setIsSearching(false);
      setShowSuggestions(true);
      searchInputRef.current?.focus();
    } else {
      setIsSearching(Boolean(user?.id) && query.trim().length >= 2);
    }
  };

  const handleClear = () => {
    setQuery('');
    setResults([]);
    setStats(null);
    setSearchFailed(false);
    setShowSuggestions(true);
    handleClearFilters();
  };

  const highlightMatch = (text: string, match: string) => {
    if (!match) return text;

    try {
      const escapedMatch = match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const parts = text.split(new RegExp(`(${escapedMatch})`, 'gi'));
      return (
        <>
          {parts.map((part, partIndex) =>
            part.toLowerCase() === match.toLowerCase() ? (
              <mark
                key={`highlight-${partIndex}-${part.slice(0, 10)}`}
                className="bg-warning-fill/30 font-semibold text-foreground"
              >
                {part}
              </mark>
            ) : (
              <span key={`text-${partIndex}`}>{part}</span>
            ),
          )}
        </>
      );
    } catch (error) {
      console.warn('[GlobalSearch] Highlight failed:', error);
      return text;
    }
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'user':
        return <User className="h-3.5 w-3.5" />;
      case 'assistant':
        return <Bot className="h-3.5 w-3.5" />;
      case 'system':
        return <FileText className="h-3.5 w-3.5" />;
      default:
        return <MessageSquare className="h-3.5 w-3.5" />;
    }
  };

  // A binding the user switched off in Settings is not a binding to advertise.
  const openShortcutKeys = useMemo(() => {
    if (disabledShortcutIds.includes('open-search')) return [];
    const doc = findShortcutDoc('open-search');
    return doc ? formatShortcutKeys(doc, safePlatform.isMac()) : [];
  }, [disabledShortcutIds]);

  const activeFilterCount = [
    roleFilter !== 'all',
    startDate !== undefined,
    endDate !== undefined,
    includeArchived,
  ].filter(Boolean).length;

  return (
    <SectionErrorBoundary
      sectionName="Search"
      fallback={
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent className="max-h-[80vh] max-w-3xl p-0">
            {/* a11y: a Radix DialogContent requires a DialogTitle (and benefits
                from a DialogDescription) for an accessible name even on the
                error path. Visually hidden so the centered message stays the
                only visible content. */}
            <DialogHeader className="sr-only">
              <DialogTitle>Search unavailable</DialogTitle>
              <DialogDescription>Close search and try again.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center justify-center p-8 text-center">
              <Search className="mb-3 h-12 w-12 text-muted-foreground opacity-30" />
              <p className="text-sm font-medium">Search unavailable</p>
              <p className="mt-1 text-xs text-muted-foreground">Close search and try again.</p>
            </div>
          </DialogContent>
        </Dialog>
      }
    >
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="top-[10dvh] max-h-[80dvh] max-w-3xl translate-y-0 p-0"
          onOpenAutoFocus={(event) => {
            // React applies `autoFocus` during commit, before DialogContent
            // reads what to restore on close, so the field autofocused itself
            // and the dialog recorded its own input as the opener. That node is
            // gone by the time Escape lands, and focus fell to <body>.
            event.preventDefault();
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          }}
        >
          <DialogHeader className="border-b px-6 pb-4 pt-6">
            <DialogTitle className="flex items-center gap-2">
              <Search className="h-5 w-5" />
              Search
            </DialogTitle>
            {/* a11y: gives Radix DialogContent an aria-describedby target and
                describes the dialog for assistive tech (silences the Radix
                "Missing Description" warning). */}
            <DialogDescription className="sr-only">
              Search chats, code, artifacts, projects and schedules.
            </DialogDescription>
          </DialogHeader>

          <div className="border-b bg-muted/30 px-6 py-4">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  aria-label={
                    localCode ? 'Search Local Code session titles' : 'Search your workspace'
                  }
                  placeholder={
                    localCode ? 'Search Local Code session titles' : 'Search your workspace'
                  }
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !isImeComposingKey(event.nativeEvent)) {
                      event.preventDefault();
                      void handleSearch();
                    }
                  }}
                  className="ps-9 pe-9"
                />
                {query && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute end-1 top-1/2 h-7 w-7 -translate-y-1/2"
                    onClick={handleClear}
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
              {canFilterConversations && (
                <Button
                  variant={showFilters ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setShowFilters(!showFilters)}
                  className="relative"
                >
                  <Filter className="me-2 h-4 w-4" />
                  Filters
                  {activeFilterCount > 0 && (
                    <Badge
                      variant="destructive"
                      className="absolute -end-2 -top-2 flex h-5 w-5 items-center justify-center p-0 text-xs"
                    >
                      {activeFilterCount}
                    </Badge>
                  )}
                </Button>
              )}
            </div>

            <div role="group" aria-label="Search category" className="mt-3 flex flex-wrap gap-1">
              {categories.map((option) => (
                <Button
                  key={option.id}
                  type="button"
                  variant={category === option.id ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={category === option.id}
                  onClick={() => handleCategoryChange(option.id)}
                >
                  {option.label}
                </Button>
              ))}
            </div>

            {canFilterConversations && showFilters && (
              <div className="mt-4 space-y-4 rounded-lg border bg-background p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-2">
                    <Label className="text-xs">Message type</Label>
                    <Select
                      value={roleFilter}
                      onValueChange={(value: 'all' | 'user' | 'assistant' | 'system') =>
                        setRoleFilter(value)
                      }
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="All messages" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All messages</SelectItem>
                        <SelectItem value="user">My messages</SelectItem>
                        <SelectItem value="assistant">AI responses</SelectItem>
                        <SelectItem value="system">System messages</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">From Date</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            'h-9 w-full justify-start text-start font-normal',
                            !startDate && 'text-muted-foreground',
                          )}
                        >
                          <CalendarIcon className="me-2 h-3.5 w-3.5" />
                          {startDate ? format(startDate, 'MMM d, yyyy') : 'Select date'}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={startDate}
                          onSelect={setStartDate}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">To Date</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            'h-9 w-full justify-start text-start font-normal',
                            !endDate && 'text-muted-foreground',
                          )}
                        >
                          <CalendarIcon className="me-2 h-3.5 w-3.5" />
                          {endDate ? format(endDate, 'MMM d, yyyy') : 'Select date'}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={endDate}
                          onSelect={setEndDate}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t pt-2">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={includeArchived}
                      onChange={(e) => setIncludeArchived(e.target.checked)}
                      className="rounded-compact"
                    />
                    <span className="text-sm">Include archived conversations</span>
                  </label>
                  {activeFilterCount > 0 && (
                    <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                      Clear Filters
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {stats && (
            <div className="border-b bg-muted/20 px-6 py-2 text-xs text-muted-foreground">
              Found {stats.totalResults} {stats.totalResults === 1 ? 'result' : 'results'}
              {canFilterConversations && (
                <>
                  {' '}
                  ({stats.sessionMatches}{' '}
                  {stats.sessionMatches === 1 ? 'conversation' : 'conversations'}
                  {stats.messageMatches > 0
                    ? `, ${stats.messageMatches} ${stats.messageMatches === 1 ? 'message' : 'messages'}`
                    : ''}
                  {stats.projectMatches > 0
                    ? `, ${stats.projectMatches} ${stats.projectMatches === 1 ? 'project' : 'projects'}`
                    : ''}
                  {stats.fileMatches > 0
                    ? `, ${stats.fileMatches} ${stats.fileMatches === 1 ? 'file' : 'files'}`
                    : ''}
                  {stats.documentMatches > 0
                    ? `, ${stats.documentMatches} project ${stats.documentMatches === 1 ? 'source' : 'sources'}`
                    : ''}
                  {stats.scheduleMatches
                    ? `, ${stats.scheduleMatches} ${stats.scheduleMatches === 1 ? 'schedule' : 'schedules'}`
                    : ''}
                  )
                </>
              )}
            </div>
          )}

          <ScrollArea className="flex-1 max-h-[400px] px-6 py-4">
            {isSearching ? (
              <div className="flex items-center justify-center py-12">
                <Spinner aria-label="Searching workspace…" />
              </div>
            ) : results.length === 0 && !query.trim() && showSuggestions && !localCode ? (
              <div className="space-y-6">
                {recentSearches.length > 0 && (
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <History className="h-4 w-4" />
                        Recent Searches
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={requestClearHistory}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-danger"
                      >
                        <Trash2 className="me-1 h-3 w-3" />
                        Clear
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((search, index) => (
                        <button
                          key={`recent-${index}-${search.query}`}
                          onClick={() => handleSuggestionClick(search.query)}
                          className="group flex items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent hover:border-primary/20"
                        >
                          <Clock className="h-3 w-3 text-muted-foreground group-hover:text-primary" />
                          <span className="max-w-[150px] truncate">{search.query}</span>
                          {search.resultCount > 0 && (
                            <Badge variant="secondary" className="ms-1 px-1.5 py-0 text-caption">
                              {search.resultCount}
                            </Badge>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {popularSearches.length > 0 && (
                  <div>
                    <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground">
                      <TrendingUp className="h-4 w-4" />
                      Your frequent searches
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {popularSearches.map((search, index) => (
                        <button
                          key={`popular-${index}-${search.query}`}
                          onClick={() => handleSuggestionClick(search.query)}
                          className="group flex items-center gap-1.5 rounded-full border border-primary/10 bg-primary/5 px-3 py-1.5 text-sm transition-colors hover:bg-primary/10 hover:border-primary/30"
                        >
                          <TrendingUp className="h-3 w-3 text-primary" />
                          <span className="max-w-[150px] truncate">{search.query}</span>
                          <Badge
                            variant="outline"
                            className="ms-1 border-primary/20 px-1.5 py-0 text-caption text-muted-foreground"
                          >
                            {search.searchCount} searches
                          </Badge>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {recentSearches.length === 0 &&
                  popularSearches.length === 0 &&
                  !isLoadingHistory && (
                    <div className="flex flex-col items-center justify-center py-8 text-center">
                      <Search className="mb-3 h-12 w-12 text-muted-foreground opacity-30" />
                      <p className="text-sm text-muted-foreground">Start typing to search</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Your search history will appear here
                      </p>
                    </div>
                  )}

                {isLoadingHistory && (
                  <div className="flex items-center justify-center py-8">
                    <Spinner size="sm" aria-label="Loading search history…" />
                  </div>
                )}
              </div>
            ) : searchFailed ? (
              <div
                role="alert"
                className="flex flex-col items-center justify-center gap-3 py-12 text-center"
              >
                <Search className="h-12 w-12 text-muted-foreground opacity-30" />
                <p className="text-sm text-muted-foreground">Search could not be completed</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleSearch()}
                >
                  Retry
                </Button>
              </div>
            ) : results.length === 0 && query.trim() && answeredQuery === query.trim() ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Search className="mb-3 h-12 w-12 text-muted-foreground opacity-30" />
                <p className="text-sm text-muted-foreground">No results found</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {localCode
                    ? 'Try a different session title'
                    : 'Try different keywords or clear filters'}
                </p>
              </div>
            ) : results.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Search className="mb-3 h-12 w-12 text-muted-foreground opacity-30" />
                <p className="text-sm text-muted-foreground">Start typing to search</p>
              </div>
            ) : (
              <div className="space-y-2">
                {results.map((result) => (
                  <button
                    key={`search-result-${result.type}-${result.href ?? result.sessionId}-${result.messageId || result.matchedText.slice(0, 20)}`}
                    onClick={() => handleResultClick(result)}
                    className="group w-full rounded-lg border p-3 text-start transition-colors hover:bg-accent"
                  >
                    <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {result.type === 'project' ? (
                          <FolderOpen className="h-4 w-4 shrink-0 text-primary" />
                        ) : result.type === 'artifact' ? (
                          <Shapes className="h-4 w-4 shrink-0 text-primary" />
                        ) : result.type === 'research_report' ? (
                          <Telescope className="h-4 w-4 shrink-0 text-primary" />
                        ) : result.type === 'developer_session' ? (
                          <SquareTerminal className="h-4 w-4 shrink-0 text-primary" />
                        ) : result.type === 'schedule' ? (
                          <Clock className="h-4 w-4 shrink-0 text-primary" />
                        ) : result.type === 'file' || result.type === 'project_knowledge' ? (
                          <FileText className="h-4 w-4 shrink-0 text-primary" />
                        ) : result.type === 'session' ? (
                          <MessageSquare className="h-4 w-4 shrink-0 text-primary" />
                        ) : (
                          getRoleIcon(result.role || 'assistant')
                        )}
                        <span className="line-clamp-2 break-words text-sm font-medium">
                          {result.sessionTitle}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">
                          {format(result.createdAt, 'MMM d, yyyy')}
                        </span>
                      </div>
                    </div>

                    <div className="line-clamp-2 text-xs text-muted-foreground">
                      {result.contextBefore && (
                        <span className="opacity-70">...{result.contextBefore}</span>
                      )}
                      {highlightMatch(result.matchedText, query.trim())}
                      {result.contextAfter && (
                        <span className="opacity-70">{result.contextAfter}...</span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <Badge variant="outline" className="px-1.5 py-0 text-caption">
                        {localCode
                          ? LOCAL_CODE_CATEGORY.label
                          : (RESULT_TYPE_LABELS[result.type] ??
                            (result.role ? (ROLE_LABELS[result.role] ?? result.role) : 'Message'))}
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>

          <div className="border-t bg-muted/20 px-6 py-3">
            <p className="text-center text-xs text-muted-foreground">
              Press <kbd className={FOOTER_KEY_CLASS}>Enter</kbd> to search,{' '}
              <kbd className={FOOTER_KEY_CLASS}>Esc</kbd> to close
              {openShortcutKeys.length > 0 && (
                <>
                  , and{' '}
                  {openShortcutKeys.map((key, index) => (
                    <span key={key}>
                      {index > 0 && ' '}
                      <kbd className={FOOTER_KEY_CLASS}>{key}</kbd>
                    </span>
                  ))}{' '}
                  to reopen search
                </>
              )}
            </p>
          </div>
          {clearHistoryDialog}
        </DialogContent>
      </Dialog>
    </SectionErrorBoundary>
  );
}

export const GlobalSearchDialog = memoWhenClosed(GlobalSearchDialogImpl);
