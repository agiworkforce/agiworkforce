'use client';

import type { MouseEvent, ReactNode, Ref } from 'react';
import { PanelLeft, SquarePen } from '@agiworkforce/icons';
import { useUiTranslation } from '../i18n';
import { isApplePlatform, useApplePlatform } from '../platformKeys';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';
import { SurfaceSwitch, type ProductSurface } from './SurfaceSwitch';
import { TOGGLE_SIDEBAR_SHORTCUT } from './searchShortcut';
import type { SidebarSession } from './types';

// Long enough not to flash on a sweep across the row, short enough to read.
export const SIDEBAR_TOOLTIP_DELAY_MS = 200;

const HEAD_BUTTON =
  'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] pointer-coarse:h-11 pointer-coarse:w-11';

export function ariaChords(isMac: boolean | null, chord: string): string {
  if (isMac === null) return `Meta+${chord} Control+${chord}`;
  return `${isMac ? 'Meta' : 'Control'}+${chord}`;
}

export function toggleSidebarShortcutLabel(isMac: boolean = isApplePlatform()): string {
  return isMac ? `⌘${TOGGLE_SIDEBAR_SHORTCUT.key}` : `Ctrl+${TOGGLE_SIDEBAR_SHORTCUT.key}`;
}

export function toggleSidebarAriaKeyShortcuts(isMac: boolean | null = isApplePlatform()): string {
  return ariaChords(isMac, TOGGLE_SIDEBAR_SHORTCUT.key);
}

export function chatsWaiting(sessions: readonly SidebarSession[], openId?: string): number {
  return sessions.filter((s) => s.needsYou && !s.archived && s.id !== openId).length;
}

export function TooltipLabel({ label, shortcut }: { label: string; shortcut?: string }) {
  if (!shortcut) return <>{label}</>;
  return (
    <span className="flex items-center gap-2">
      <span>{label}</span>
      <kbd className="font-sans text-sm leading-none text-muted-foreground">{shortcut}</kbd>
    </span>
  );
}

function FoldButton({
  label,
  onClick,
  waiting = false,
  ref,
  ...state
}: {
  label: string;
  onClick: (event: MouseEvent) => void;
  waiting?: boolean;
  ref?: Ref<HTMLButtonElement> | undefined;
  'aria-expanded'?: boolean;
  'aria-controls'?: string | undefined;
}) {
  const isMac = useApplePlatform();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          ref={ref}
          type="button"
          data-sidebar-fold=""
          onClick={onClick}
          aria-label={label}
          aria-keyshortcuts={toggleSidebarAriaKeyShortcuts(isMac)}
          className={HEAD_BUTTON}
          {...state}
        >
          <PanelLeft className="h-4 w-4" aria-hidden="true" />
          {waiting && (
            <span
              data-testid="list-waiting-dot"
              className="pointer-events-none absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-foreground"
              aria-hidden="true"
            />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" sideOffset={8}>
        <TooltipLabel label={label} shortcut={toggleSidebarShortcutLabel(isMac === true)} />
      </TooltipContent>
    </Tooltip>
  );
}

export interface SidebarTopRowProps {
  brand?: ReactNode;
  onFold?: (event: MouseEvent) => void;
  foldRef?: Ref<HTMLButtonElement> | undefined;
  surface?: ProductSurface;
  onHome?: () => void;
  onCode?: () => void;
}

/** The first row of the open list on Home and on Code: fold, name, and the switch between the two. */
export function SidebarTopRow({
  brand,
  onFold,
  foldRef,
  surface,
  onHome,
  onCode,
}: SidebarTopRowProps) {
  const { t } = useUiTranslation('chat');
  return (
    <div
      data-sidebar-region="header-first-row"
      className="flex h-11 shrink-0 items-center gap-0.5 ps-[var(--agi-window-fold-left,10px)] pe-2"
    >
      {onFold && (
        <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
          <FoldButton ref={foldRef} label={t('sidebar.closeList', 'Close list')} onClick={onFold} />
        </TooltipProvider>
      )}
      {brand && (
        <div data-sidebar-brand="" className="min-w-0 pointer-coarse:-ms-1.5">
          {brand}
        </div>
      )}
      {surface && onHome && onCode && (
        <SurfaceSwitch current={surface} onHome={onHome} onCode={onCode} className="ms-auto" />
      )}
    </div>
  );
}

export interface FoldedListRowProps {
  onOpen: (event: MouseEvent) => void;
  openRef?: Ref<HTMLButtonElement> | undefined;
  /** The chats in the hidden list that wait for the person. */
  waiting?: number;
  onNewChat?: (() => void) | undefined;
  /** Where the list opens over the page: whether it is open, and its id. */
  expanded?: boolean;
  controls?: string;
}

/** What stays of a folded list: the same button in the same place, then New chat. */
export function FoldedListRow({
  onOpen,
  openRef,
  waiting = 0,
  onNewChat,
  expanded = false,
  controls,
}: FoldedListRowProps) {
  const { t, plural } = useUiTranslation('chat');
  const newChatLabel = t('sidebar.newChatAction', 'New chat');
  const openLabel =
    waiting > 0
      ? plural('sidebar.openListWaiting', waiting, {
          one: 'Open list, {{count}} chat needs you',
          other: 'Open list, {{count}} chats need you',
        })
      : t('sidebar.openList', 'Open list');
  return (
    <TooltipProvider delayDuration={SIDEBAR_TOOLTIP_DELAY_MS}>
      <div
        data-folded-list=""
        className="absolute start-[var(--agi-window-fold-left,10px)] top-0 z-[var(--z-control)] flex h-11 items-center gap-[var(--agi-window-history-width,0px)]"
      >
        <FoldButton
          ref={openRef}
          label={openLabel}
          onClick={onOpen}
          waiting={waiting > 0}
          aria-expanded={expanded}
          aria-controls={controls}
        />
        {onNewChat && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onNewChat}
                aria-label={newChatLabel}
                className={HEAD_BUTTON}
              >
                <SquarePen className="h-4 w-4" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" sideOffset={8}>
              {newChatLabel}
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </TooltipProvider>
  );
}
