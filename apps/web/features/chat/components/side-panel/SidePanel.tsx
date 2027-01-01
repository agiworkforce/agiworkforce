'use client';

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  BookOpen,
  Bot,
  File,
  Globe,
  Maximize2,
  MessageSquareText,
  Minimize2,
  PanelRight,
  Plus,
  Scale,
  X,
} from '@agiworkforce/icons';
import { interactionMode } from '@agiworkforce/types';
import { TOUCH_TARGET_CLASS, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { useOverlayDialog } from '../../hooks/use-overlay-dialog';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { TypeIcon } from '../artifacts/ArtifactLabels';
import { HeaderIconButton } from './HeaderIconButton';
import { markPanelPress, panelPressLostFocus } from './panel-press';
import { SidePanelResizeHandle } from './SidePanelResizeHandle';
import {
  MIN_CHAT_BESIDE_PANEL,
  MIN_PANEL_WIDTH,
  SidePanelCoversChatProvider,
} from './side-panel-place';
import { MAX_SIDE_PANEL_SHARE, useSidePanelStore, type SidePanelTab } from './side-panel-store';
import type { SidePanelControls } from './use-side-panel';

export const SIDE_PANEL_ID = 'chat-side-panel';
const tabElementId = (id: string) => `side-panel-tab-${id}`;

const PAGE_ICONS = {
  files: File,
  research: BookOpen,
  agent: Bot,
  'side-chat': MessageSquareText,
  browser: Globe,
  council: Scale,
} as const;

interface TabFace {
  icon: ReactNode;
  title: string;
}

function useTabFaces(agentName: string | null): (tab: SidePanelTab) => TabFace {
  const { t } = useUiTranslation('chat');
  const { artifacts } = useArtifactsStore();
  const streaming = useStreamingArtifactStore((state) => state.streaming);
  const researchView = useResearchPanelStore((state) => state.view);
  const pageTitles = {
    files: t('sidePanel.files', 'Files'),
    research:
      researchView === 'sources'
        ? t('sidePanel.sources', 'Sources')
        : t('sidePanel.research', 'Research'),
    agent: agentName ?? t('sidePanel.activity', 'Activity'),
    'side-chat': t('sidePanel.sideChat', 'Side chat'),
    browser: t('sidePanel.browser', 'Browser'),
    council: interactionMode('council').label,
  };
  return (tab) => {
    if (tab.kind !== 'file') {
      const Glyph = PAGE_ICONS[tab.kind];
      return { icon: <Glyph className="h-4 w-4" />, title: pageTitles[tab.kind] };
    }
    const file = artifacts.find((artifact) => artifact.id === tab.artifactId);
    const live = streaming?.artifactId === tab.artifactId ? streaming : null;
    return {
      icon: (
        <TypeIcon
          type={file?.type ?? live?.type ?? 'document'}
          language={file?.language}
          className="h-4 w-4"
        />
      ),
      title: file?.title || live?.title || t('sidePanel.untitledFile', 'Untitled file'),
    };
  };
}

function PanelTab({
  tab,
  face,
  selected,
  focusable,
  onSelect,
  onClose,
}: {
  tab: SidePanelTab;
  face: TabFace;
  selected: boolean;
  focusable: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const { t } = useUiTranslation('chat');
  return (
    <div
      className={cn(
        'group/tab relative flex h-7 min-w-0 max-w-[184px] shrink-0 items-center rounded-md transition-colors pointer-coarse:h-9',
        selected
          ? 'bg-[var(--chat-surface-hover)] text-[var(--chat-text-primary)]'
          : 'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-primary)]',
      )}
      onAuxClick={(event) => {
        if (event.button === 1) onClose();
      }}
    >
      <button
        type="button"
        role="tab"
        id={tabElementId(tab.id)}
        aria-selected={selected}
        aria-controls={SIDE_PANEL_ID}
        aria-keyshortcuts="Delete"
        tabIndex={focusable ? 0 : -1}
        title={face.title}
        onClick={onSelect}
        className={cn(
          'flex h-full min-w-0 items-center gap-1.5 rounded-md ps-2 pe-7 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:pe-9',
        )}
      >
        <span className="flex shrink-0 items-center" aria-hidden="true">
          {face.icon}
        </span>
        <span className="truncate">{face.title}</span>
      </button>
      <button
        type="button"
        tabIndex={selected ? 0 : -1}
        aria-label={t('sidePanel.closeTab', 'Close {{name}}', { name: face.title })}
        title={t('sidePanel.close', 'Close')}
        onClick={onClose}
        className={cn(
          TOUCH_TARGET_CLASS,
          'absolute end-0.5 flex h-6 w-6 items-center justify-center rounded-control hover:bg-[var(--chat-surface-selected)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-8 pointer-coarse:w-8',
          !selected &&
            'opacity-0 group-hover/tab:opacity-100 group-focus-within/tab:opacity-100 pointer-coarse:hidden',
        )}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function SidePanel({
  panel,
  coversChat,
  agentName = null,
  children,
}: {
  panel: SidePanelControls;
  /** The row has no room for both, so the panel lies over the chat. */
  coversChat: boolean;
  agentName?: string | null;
  children: ReactNode;
}) {
  const { t } = useUiTranslation('chat');
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fullViewRef = useRef<HTMLButtonElement>(null);
  const share = useSidePanelStore((state) => state.share);
  const setFullView = useSidePanelStore((state) => state.setFullView);
  const { active, fullView, hide, open, tabs } = panel;
  const faceOf = useTabFaces(agentName);
  const activeId = active?.id ?? null;
  const label = t('sidePanel.label', 'Side panel');
  useOverlayDialog(rootRef, open && coversChat, hide);

  const before = useRef<{ fullView: boolean } | null>(null);
  useLayoutEffect(() => {
    const opened = before.current === null;
    const resized = before.current !== null && before.current.fullView !== fullView;
    before.current = { fullView };
    if (!panelPressLostFocus() || (opened && coversChat)) return;
    if (opened) closeRef.current?.focus();
    else if (resized) fullViewRef.current?.focus();
    else if (activeId) document.getElementById(tabElementId(activeId))?.focus();
    else rootRef.current?.querySelector('input')?.focus();
  }, [activeId, coversChat, fullView, tabs.length]);

  useEffect(() => {
    const tab = activeId ? document.getElementById(tabElementId(activeId)) : null;
    tab?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  useEffect(() => {
    if (!fullView) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setFullView(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullView, setFullView]);

  const onTabKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const index = tabs.findIndex((tab) => tabElementId(tab.id) === document.activeElement?.id);
    const tab = tabs[index];
    if (!tab) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      panel.close(tab.id);
      return;
    }
    const target = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    const next = target === undefined ? undefined : tabs[target];
    if (!next) return;
    event.preventDefault();
    panel.select(next.id);
    document.getElementById(tabElementId(next.id))?.focus();
  };

  const closedByScrim = open && coversChat;
  return (
    <SidePanelCoversChatProvider value={coversChat}>
      {closedByScrim ? (
        <div
          className="fixed inset-0 z-[var(--z-panel-backdrop)] bg-[var(--scrim)]"
          onClick={hide}
          aria-hidden="true"
        />
      ) : null}
      <div
        ref={rootRef}
        hidden={!open}
        aria-label={label}
        data-testid="side-panel"
        onClickCapture={markPanelPress}
        onKeyDownCapture={markPanelPress}
        {...(closedByScrim
          ? { role: 'dialog', 'aria-modal': true, tabIndex: -1 }
          : { role: 'complementary' })}
        style={
          coversChat || fullView
            ? undefined
            : {
                width: `${share * 100}%`,
                minWidth: MIN_PANEL_WIDTH,
                maxWidth: `min(${MAX_SIDE_PANEL_SHARE * 100}%, calc(100% - ${MIN_CHAT_BESIDE_PANEL}px))`,
              }
        }
        className={cn(
          'min-h-0 flex-col bg-[var(--chat-bg)] text-[var(--chat-text-primary)] outline-none',
          open && 'flex',
          coversChat
            ? 'fixed inset-y-0 end-0 z-[var(--z-panel)] w-full border-s border-[var(--chat-border)] sm:w-[min(100%,480px)]'
            : fullView
              ? 'min-w-0 flex-1'
              : 'relative shrink-0 border-s border-[var(--chat-border)]',
        )}
      >
        {coversChat || fullView ? null : <SidePanelResizeHandle />}
        <div
          data-window-edge={fullView ? 'offset' : undefined}
          className="flex h-11 shrink-0 items-center gap-1 border-b border-[var(--chat-border)] ps-3 pe-[calc(0.625rem+var(--agi-window-buttons-end,0px))]"
        >
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {tabs.length > 0 ? (
              <div
                onKeyDown={onTabKeyDown}
                className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] pointer-coarse:h-11"
              >
                <div
                  role="tablist"
                  aria-label={label}
                  aria-owns={tabs.map((tab) => tabElementId(tab.id)).join(' ')}
                  className="contents"
                />
                {tabs.map((tab, index) => (
                  <PanelTab
                    key={tab.id}
                    tab={tab}
                    face={faceOf(tab)}
                    selected={tab.id === activeId}
                    focusable={activeId === null ? index === 0 : tab.id === activeId}
                    onSelect={() => panel.select(tab.id)}
                    onClose={() => panel.close(tab.id)}
                  />
                ))}
              </div>
            ) : null}
            {activeId !== null ? (
              <HeaderIconButton
                icon={Plus}
                label={t('sidePanel.newTab', 'New tab')}
                onClick={panel.openStart}
              />
            ) : null}
          </div>
          {coversChat ? null : fullView ? (
            <button
              ref={fullViewRef}
              type="button"
              onClick={() => setFullView(false)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-[var(--chat-surface-hover)] px-2.5 text-[13px] font-medium text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
            >
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
              {t('sidePanel.exitFullView', 'Exit full view')}
            </button>
          ) : (
            <HeaderIconButton
              ref={fullViewRef}
              icon={Maximize2}
              label={t('sidePanel.fullView', 'Full view')}
              onClick={() => setFullView(true)}
              className="-me-1"
            />
          )}
          <HeaderIconButton
            ref={closeRef}
            icon={PanelRight}
            label={t('sidePanel.hide', 'Close side panel')}
            open
            onClick={hide}
            data-testid="side-panel-close"
          />
        </div>
        <div
          id={SIDE_PANEL_ID}
          {...(activeId
            ? { role: 'tabpanel', 'aria-labelledby': tabElementId(activeId) }
            : { role: 'region', 'aria-label': t('sidePanel.newTab', 'New tab') })}
          className="flex min-h-0 flex-1 flex-col"
        >
          {children}
        </div>
      </div>
    </SidePanelCoversChatProvider>
  );
}
