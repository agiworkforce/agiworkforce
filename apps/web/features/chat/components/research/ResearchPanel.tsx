'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Brain, Globe, X, ExternalLink, Search, PanelRight, Telescope } from 'lucide-react';
import type { ManagedMemoryCitations, ResearchReport } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { Button, EmptyState, translateUiPlural } from '@agiworkforce/ui';
import {
  citationPublisherDomain,
  FaviconImage,
  safeExternalHref,
} from '@agiworkforce/unified-chat';
import { useResearchPanelStore, type ResearchSource } from '../../stores/research-panel-store';
import { formatSourceDate } from '../../utils/research-sources';
import {
  displaySourceSnippet,
  sourceFaviconPathFor,
} from '@agiworkforce/unified-chat/message-sources';
import {
  selectConversationMessages,
  useChatStore,
  type MessageResearchState,
} from '@shared/stores/web-chat-store';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { ResearchReportView, type ResearchFollowUpHandler } from './ResearchReportView';
import { ResearchActivityView } from './ResearchActivityView';
import type { ReportArtifactInput } from '@agiworkforce/unified-chat/research-report';
import {
  ReportsLoadFailed,
  ResearchReportsGallery,
  saveReportToLibrary,
} from './ResearchReportsGallery';
import { toUserMessage } from '@/lib/user-error-message';
import { useSettingsModal } from '@features/settings/components/SettingsModalProvider';
import { useOverlayDialog, useOverlayLayout } from '../../hooks/use-overlay-dialog';
import { SidePanelResizeHandle, useSidePanelWidth } from '../SidePanelResizeHandle';
import { dockedPanelStyle, useRoomToDock } from '../useRoomToDock';
import {
  PanelWindowButton,
  useDetachedWindowTitle,
} from '@/features/desktop-host/components/PanelWindow';
import type { PanelWindowControls } from '@/features/desktop-host/lib/panel-windows';

const TITLE_FALLBACK_MAX_LENGTH = 60;
const RESEARCH_WINDOW_TITLE = 'Research';
const RESEARCH_PANEL_LABEL = 'research panel';

function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.length > TITLE_FALLBACK_MAX_LENGTH
      ? `${url.slice(0, TITLE_FALLBACK_MAX_LENGTH - 1)}…`
      : url;
  }
}

const SLUG_EXTENSION_PATTERN = /\.\w{2,5}$/;
const SLUG_SEPARATOR_PATTERN = /[-_]+/g;
const WORD_START_PATTERN = /\b\w/g;
const LETTER_RUN_PATTERN = /[a-z]{3,}/i;
const MIN_LETTER_SHARE = 0.6;

function readsAsWords(slug: string): boolean {
  if (slug.includes('%') || !LETTER_RUN_PATTERN.test(slug)) return false;
  const alphanumeric = slug.replace(/[^a-z0-9]/gi, '');
  const letters = alphanumeric.replace(/[^a-z]/gi, '');
  return alphanumeric.length > 0 && letters.length / alphanumeric.length >= MIN_LETTER_SHARE;
}

export function humanizedPathTitle(url: string): string | undefined {
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean);
    const last = segments.at(-1);
    if (!last) return undefined;
    const words = last
      .replace(SLUG_EXTENSION_PATTERN, '')
      .replace(SLUG_SEPARATOR_PATTERN, ' ')
      .trim();
    if (!words || !readsAsWords(words)) return undefined;
    return words.replace(WORD_START_PATTERN, (char) => char.toUpperCase());
  } catch {
    return undefined;
  }
}

function inCitationOrder(sources: readonly ResearchSource[]): ResearchSource[] {
  if (!sources.every((source) => source.citationIndex !== undefined)) return [...sources];
  return [...sources].sort((a, b) => (a.citationIndex ?? 0) - (b.citationIndex ?? 0));
}

function SourceRow({ source, badge }: { source: ResearchSource; badge?: number }) {
  // The publisher, not the router: a grounded result's own host is the routing
  // vendor, so reading the URL here printed the same vendor under every source
  // in an answer while the favicon beside it already named the real publisher.
  const publisherDomain = citationPublisherDomain(source);
  const displayHost = publisherDomain ?? source.url;
  const href = safeExternalHref(source.url);

  const displayTitle =
    source.title && source.title !== source.url
      ? source.title
      : (humanizedPathTitle(source.url) ?? siteName(source.url));

  // A grounded result's title IS its publisher's domain, so printing the host
  // under it repeats the same word twice and says nothing.
  const retrievedOn = formatSourceDate(source.retrievedAt);
  const snippet = displaySourceSnippet(source.snippet);
  const subtitle = [
    displayTitle === displayHost ? null : displayHost,
    source.publishedDate,
    retrievedOn ? `Retrieved ${retrievedOn}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Fall back to this app's own favicon route when no favicon was provided, drawn
  // for the PUBLISHER's domain. A grounded result's URL host is the routing
  // vendor, so deriving from it drew the same icon for every source in an
  // answer and claimed Google had published all of them.
  const faviconSrc = href
    ? (source.favicon ?? (publisherDomain ? sourceFaviconPathFor(publisherDomain) : undefined))
    : undefined;

  const content = (
    <>
      {badge !== undefined && (
        <span className="mt-0.5 flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-compact bg-primary/10 px-1 text-caption font-semibold text-primary">
          {badge}
        </span>
      )}

      <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
        <FaviconImage
          src={faviconSrc}
          className="h-4 w-4 rounded-sm"
          fallbackClassName="h-3.5 w-3.5 text-muted-foreground"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <h4 className="line-clamp-2 text-[13px] font-medium leading-snug text-foreground transition-colors group-hover:text-primary">
          {displayTitle}
        </h4>
        {subtitle && <p className="truncate text-caption text-muted-foreground">{subtitle}</p>}
        {snippet && (
          <p className="line-clamp-2 text-caption leading-relaxed text-muted-foreground">
            {snippet}
          </p>
        )}
      </div>

      {href && (
        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-70 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      )}
    </>
  );

  if (!href) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-border/20 bg-muted/20 p-3">
        {content}
      </div>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'group flex items-start gap-3 rounded-lg p-3 no-underline',
        'bg-muted/20 hover:bg-muted/40',
        'border border-border/20 hover:border-border/50',
        'transition-colors duration-quick',
      )}
    >
      {content}
    </a>
  );
}

const MEMORY_SETTINGS_SECTION = 'memory';
const SECTION_HEADING_CLASS = 'px-1 text-caption font-semibold text-muted-foreground';

function MemorySources({ memories }: { memories: ManagedMemoryCitations }) {
  const { openSettings } = useSettingsModal();
  const unlisted = memories.count - memories.memories.length;
  return (
    <section className="space-y-2" aria-label="Memory">
      <h3 className={SECTION_HEADING_CLASS}>Memory · {memories.count}</h3>
      <ul className="space-y-2">
        {memories.memories.map((memory) => (
          <li
            key={memory.id}
            className="flex items-start gap-3 rounded-lg border border-border/20 bg-muted/20 p-3"
          >
            <Brain className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="line-clamp-3 min-w-0 flex-1 text-[13px] leading-snug text-foreground">
              {memory.excerpt}
            </p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        {unlisted > 0 && (
          <p className="text-caption text-muted-foreground">
            {translateUiPlural('chat', 'counts.moreSavedMemories', unlisted, {
              one: 'And {{count}} more',
              other: 'And {{count}} more',
            })}
          </p>
        )}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => openSettings(MEMORY_SETTINGS_SECTION)}
          className="ms-auto pointer-coarse:min-h-11"
        >
          Manage memory
        </Button>
      </div>
    </section>
  );
}

function SourcesEmptyState() {
  return (
    <EmptyState
      icon={Search}
      title="No sources yet"
      description="Web pages and memories an answer used will appear here"
      className="flex-1"
    />
  );
}

/**
 * Loads the durable reports this conversation produced and renders the newest
 * one as an artifact-style view. Nothing is rendered optimistically: until the
 * server confirms a persisted report exists, the tab says so plainly.
 */
function isLiveResearch(research: MessageResearchState): boolean {
  return (
    research.phase === 'planning' ||
    research.phase === 'searching' ||
    research.phase === 'synthesizing'
  );
}

function ReportTab({
  conversationId,
  requestId,
  onAskFollowUp,
  onRunAgain,
}: {
  conversationId: string | null;
  requestId?: string;
  onAskFollowUp?: ResearchFollowUpHandler;
  onRunAgain?: (query: string) => void;
}) {
  const [report, setReport] = useState<ResearchReport | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const addArtifact = useArtifactsStore((s) => s.addArtifact);
  const setArtifactsPanelOpen = useArtifactsStore((s) => s.setPanelOpen);
  const closePanel = useResearchPanelStore((s) => s.closePanel);

  // Both panels occupy the same right-hand slot, so the hand-off swaps them
  // rather than stacking two sidebars.
  const createArtifact = useCallback(
    (artifact: ReportArtifactInput) => {
      const id = addArtifact({
        id: `research-report-${report?.id ?? crypto.randomUUID()}`,
        type: 'document',
        title: artifact.title,
        language: artifact.language,
        content: artifact.content,
        messageId: '',
        ...(conversationId ? { conversationId } : {}),
      });
      useArtifactsStore.getState().selectArtifact(id);
      setArtifactsPanelOpen(true);
      closePanel();
    },
    [addArtifact, closePanel, conversationId, report?.id, setArtifactsPanelOpen],
  );

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!conversationId) {
        setState('loaded');
        setReport(null);
        return;
      }
      setState('loading');
      setError(null);
      try {
        const response = await fetch(
          requestId
            ? `/api/research/reports?requestId=${encodeURIComponent(requestId)}`
            : `/api/research/reports?conversationId=${encodeURIComponent(conversationId)}&limit=1`,
          { signal, credentials: 'same-origin' },
        );
        if (requestId && response.status === 404) {
          setReport(null);
          setState('loaded');
          return;
        }
        if (!response.ok) throw new Error(`Could not load reports (${response.status})`);
        const body = (await response.json()) as {
          report?: ResearchReport;
          reports?: ResearchReport[];
        };
        setReport(body.report ?? body.reports?.[0] ?? null);
        setState('loaded');
      } catch (fetchError) {
        if (signal.aborted) return;
        setError(toUserMessage(fetchError, 'Could not load reports'));
        setState('error');
      }
    },
    [conversationId, requestId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [attempt, load]);

  if (state === 'loading' || state === 'idle') {
    return (
      <p className="px-4 py-6 text-center text-xs text-muted-foreground">Loading saved report…</p>
    );
  }
  if (state === 'error') {
    return <ReportsLoadFailed message={error} onRetry={() => setAttempt((count) => count + 1)} />;
  }
  if (!report) {
    return (
      <EmptyState
        icon={Telescope}
        title="No saved report yet"
        description="Deep Research runs save their report here when they finish"
        className="flex-1"
      />
    );
  }
  return (
    <ResearchReportView
      report={report}
      onCreateArtifact={createArtifact}
      onSaveToLibrary={saveReportToLibrary}
      {...(onAskFollowUp ? { onAskFollowUp } : {})}
      {...(onRunAgain ? { onRunAgain } : {})}
    />
  );
}

interface ResearchPanelProps {
  /**
   * Send a grounded follow-up into the chat this panel sits beside. Supplied
   * only while the page can actually start a turn, so a report never shows a
   * composer whose question would go nowhere.
   */
  onAskFollowUp?: ResearchFollowUpHandler;
  /** Start a new Deep Research run on a report's question, when a turn can start. */
  onRunAgain?: (query: string) => void;
  onClose?: () => void;
  windowControls?: PanelWindowControls;
}

export function ResearchPanel({
  onAskFollowUp,
  onRunAgain,
  onClose,
  windowControls,
}: ResearchPanelProps) {
  const detached = windowControls?.detached === true;
  const panelOpen = useResearchPanelStore((s) => s.panelOpen);
  const closePanel = useResearchPanelStore((s) => s.closePanel);
  const sourcesFor = useResearchPanelStore((s) => s.sourcesFor);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const { cited, more, query, memories } = sourcesFor(activeConversationId);
  const sourceCount = cited.length + more.length + (memories?.count ?? 0);
  const usedCount = cited.length + (memories?.count ?? 0);
  const tab = useResearchPanelStore((s) => s.view);
  const setTab = useResearchPanelStore((s) => s.setView);
  const researchMessageId = useResearchPanelStore((s) => s.researchMessageId);
  const research = useChatStore((s) =>
    researchMessageId
      ? selectConversationMessages(activeConversationId ?? null)(s).find(
          (message) => message.id === researchMessageId,
        )?.metadata?.research
      : undefined,
  );

  // The follow-up lands in the transcript behind this panel, so the panel gets
  // out of the way to show it arriving.
  const close = onClose ?? closePanel;
  const askFollowUpAndClose: ResearchFollowUpHandler | undefined = onAskFollowUp
    ? (question, report) => {
        onAskFollowUp(question, report);
        if (!detached) closePanel();
      }
    : undefined;
  const runAgainAndClose = onRunAgain
    ? (query: string) => {
        onRunAgain(query);
        if (!detached) closePanel();
      }
    : undefined;

  const panelRef = useRef<HTMLDivElement>(null);
  const layout = useOverlayLayout();
  const roomToDock = useRoomToDock(panelRef, panelOpen && !detached);
  const docked = !detached && layout === 'desktop' && roomToDock;
  const isModalOverlay = !detached && !docked && layout !== 'unknown' && panelOpen;
  useOverlayDialog(panelRef, isModalOverlay, close);
  const panelWidth = useSidePanelWidth();
  useDetachedWindowTitle(panelRef, RESEARCH_WINDOW_TITLE, detached);

  if (!panelOpen && !detached) return null;

  return (
    <>
      {detached ? null : (
        <div
          className={cn(
            'fixed inset-0 z-[var(--z-panel-backdrop)] bg-[var(--scrim)]',
            !isModalOverlay && 'sm:hidden',
          )}
          onClick={close}
          aria-hidden="true"
        />
      )}

      <div
        ref={panelRef}
        className={
          detached
            ? 'flex min-h-0 flex-1 flex-col bg-card'
            : cn(
                'flex flex-col border-s border-border/30',
                'bg-card',
                'fixed inset-y-0 end-0 z-[var(--z-panel)] w-full',
                layout === 'unknown' || docked
                  ? 'sm:relative sm:inset-auto sm:z-auto sm:w-[360px] sm:min-w-[280px] sm:shrink'
                  : null,
                'animate-in slide-in-from-right duration-moved',
              )
        }
        style={
          docked
            ? dockedPanelStyle(panelWidth)
            : isModalOverlay && layout === 'desktop'
              ? { width: panelWidth, maxWidth: '100%' }
              : undefined
        }
        aria-label="Research panel"
        // Only the covering form is a dialog. Beside the conversation this is an
        // ordinary region and must not trap focus or swallow Escape.
        {...(isModalOverlay ? { role: 'dialog' as const, 'aria-modal': true, tabIndex: -1 } : {})}
      >
        {docked && <SidePanelResizeHandle label="Resize research panel" />}
        <div className="flex items-center justify-between border-b border-border/30 px-4 py-3">
          <div className="flex items-center gap-2">
            <PanelRight className="h-4 w-4 text-muted-foreground" />
            <div className="flex items-center gap-1" role="tablist" aria-label="Research views">
              {research ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'activity'}
                  onClick={() => setTab('activity')}
                  className={cn(
                    'rounded-md px-2 py-0.5 text-sm font-semibold transition-colors',
                    tab === 'activity'
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Activity
                </button>
              ) : null}
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'sources'}
                onClick={() => setTab('sources')}
                className={cn(
                  'rounded-md px-2 py-0.5 text-sm font-semibold transition-colors',
                  tab === 'sources'
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Sources
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'report'}
                onClick={() => setTab('report')}
                className={cn(
                  'rounded-md px-2 py-0.5 text-sm font-semibold transition-colors',
                  tab === 'report'
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Report
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'library'}
                onClick={() => setTab('library')}
                className={cn(
                  'rounded-md px-2 py-0.5 text-sm font-semibold transition-colors',
                  tab === 'library'
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Library
              </button>
            </div>
            {tab === 'sources' && usedCount > 0 && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-caption font-medium text-primary">
                {usedCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {windowControls ? (
              <PanelWindowButton
                controls={windowControls}
                panelLabel={RESEARCH_PANEL_LABEL}
                className="h-7 w-7 p-0"
              />
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={close}
              className="h-7 w-7 p-0"
              aria-label="Close sources panel"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {tab === 'activity' && research ? (
          <ResearchActivityView research={research} live={isLiveResearch(research)} />
        ) : tab === 'library' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <ResearchReportsGallery
              {...(askFollowUpAndClose ? { onAskFollowUp: askFollowUpAndClose } : {})}
            />
          </div>
        ) : tab === 'report' ? (
          <div className="min-h-0 flex-1">
            <ReportTab
              conversationId={activeConversationId}
              {...(research?.requestId ? { requestId: research.requestId } : {})}
              {...(askFollowUpAndClose ? { onAskFollowUp: askFollowUpAndClose } : {})}
              {...(runAgainAndClose ? { onRunAgain: runAgainAndClose } : {})}
            />
          </div>
        ) : (
          <>
            {query && (
              <div className="border-b border-border/20 px-4 py-2">
                <div className="inline-flex items-center gap-1.5 rounded-compact bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
                  <Search className="h-3 w-3 shrink-0" />
                  <span className="font-mono">{query}</span>
                </div>
              </div>
            )}

            {sourceCount === 0 ? (
              <SourcesEmptyState />
            ) : (
              <div className="flex-1 space-y-4 overflow-y-auto p-3 [scrollbar-width:thin]">
                {memories && <MemorySources memories={memories} />}
                {cited.length > 0 && (
                  <div className="space-y-2">
                    <h3 className={SECTION_HEADING_CLASS}>Citations</h3>
                    {inCitationOrder(cited).map((source, index) => (
                      <SourceRow
                        key={`${source.url}-${index}`}
                        source={source}
                        badge={source.citationIndex ?? index + 1}
                      />
                    ))}
                  </div>
                )}
                {more.length > 0 && (
                  <div className="space-y-2">
                    <h3 className={SECTION_HEADING_CLASS}>More</h3>
                    {more.map((source, index) => (
                      <SourceRow key={`${source.url}-${index}`} source={source} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export function ResearchToggleButton({ onToggle }: { onToggle?: () => void }) {
  const { panelOpen, togglePanel } = useResearchPanelStore();
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const count = useResearchPanelStore((s) =>
    s.conversationId === activeConversationId ? s.cited.length + (s.memories?.count ?? 0) : 0,
  );

  return (
    <button
      onClick={onToggle ?? togglePanel}
      className={cn(
        'relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
        panelOpen
          ? 'bg-primary/15 text-primary'
          : 'bg-card text-muted-foreground shadow-e1 hover:bg-muted/60 hover:text-foreground',
      )}
      aria-label={panelOpen ? 'Close sources panel' : 'Open sources panel'}
      title="Research sources"
    >
      <Globe className="h-4 w-4" />
      {count > 0 && !panelOpen && (
        <span className="absolute -end-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-caption font-bold text-primary-foreground">
          {count}
        </span>
      )}
    </button>
  );
}

function sourceDisplay(source: ResearchSource): { host: string; favicon?: string } {
  if (!safeExternalHref(source.url)) return { host: source.url };
  const domain = citationPublisherDomain(source);
  if (!domain) return { host: source.url, favicon: source.favicon };
  return {
    host: domain,
    favicon: source.favicon ?? sourceFaviconPathFor(domain),
  };
}

function SourceFavicon({ source }: { source: ResearchSource }) {
  return (
    <FaviconImage
      src={sourceDisplay(source).favicon}
      size={20}
      className="h-5 w-5 shrink-0 rounded-full ring-2 ring-background"
      fallbackClassName="h-5 w-5 shrink-0 rounded-full bg-muted p-1 text-muted-foreground ring-2 ring-background"
    />
  );
}

interface SourcesControlProps {
  messageId: string;
  cited: ResearchSource[];
  more: ResearchSource[];
  query?: string;
  memories?: ManagedMemoryCitations | null;
  countCitedOnly?: boolean;
}

export function SourcesControl({
  messageId,
  cited,
  more,
  query,
  memories,
  countCitedOnly = false,
}: SourcesControlProps) {
  const openPanel = useResearchPanelStore((s) => s.openPanel);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const total = cited.length + more.length;
  const shownCount = countCitedOnly ? cited.length : total;

  if (total === 0 || shownCount === 0) return null;

  const preview = (cited.length > 0 ? cited : more).slice(0, 3);

  return (
    <button
      type="button"
      onClick={() => openPanel(activeConversationId, messageId, cited, more, query, memories)}
      className="inline-flex items-center gap-2 rounded-full border border-border/30 bg-muted/20 py-1.5 ps-1.5 pe-3 text-[13px] text-muted-foreground transition-colors hover:border-border/60 hover:bg-muted/50 hover:text-foreground"
      aria-label={translateUiPlural('chat', 'counts.viewSources', shownCount, {
        one: 'View {{count}} source',
        other: 'View {{count}} sources',
      })}
    >
      <span className="flex items-center -space-x-2">
        {preview.map((source, index) => (
          <SourceFavicon key={`${source.url}-${index}`} source={source} />
        ))}
      </span>
      <span className="font-medium">Sources{shownCount > 1 ? ` · ${shownCount}` : ''}</span>
    </button>
  );
}
