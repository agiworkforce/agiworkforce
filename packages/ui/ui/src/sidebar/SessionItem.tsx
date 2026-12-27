'use client';

import i18next from 'i18next';
import { memo, useEffect, useId, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CircleDot,
  Folder,
  Minus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Share2,
  Star,
  Trash2,
} from '@agiworkforce/icons';
import { cn } from '../cn';
import { RunningRing } from '../primitives/RunningRing';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';
import { useUiTranslation } from '../i18n';
import { isImeComposingKey } from '../lib/ime-composition';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from './Menu';
import { RowLink } from './RowLink';
import { INLINE_EDIT_ATTRIBUTE } from './escape-guard';
import { resolveProjectIcon, resolveProjectAccentHex, hasKnownProjectIcon } from './project-icons';
import { timeAgo, toSafeDate } from './temporal';
import type { SidebarProject, SidebarSession } from './types';

function ProjectFlyoutIcon({ project }: { project: SidebarProject }) {
  if (!hasKnownProjectIcon(project.iconEmoji)) {
    return <Folder className="h-4 w-4" />;
  }
  const Icon = resolveProjectIcon(project.iconEmoji);
  return (
    <span
      className="flex h-4 w-4 items-center justify-center"
      style={{ color: resolveProjectAccentHex(project.accentColor) }}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

const ROW_FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

export interface SessionItemHandlers {
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onArchive?: (id: string) => void;
  onRestore?: (id: string) => void;
  onShare?: (id: string) => void;
  onMoveToProject?: (id: string, projectId: string | null) => void;
  onMarkUnread?: (id: string) => void;
}

export interface SessionItemProps extends SessionItemHandlers {
  session: SidebarSession;
  isActive: boolean;
  projectName?: string;
  projects?: SidebarProject[];
  simple?: boolean;
  href?: string;
  /** The row stands under its project, its words in line with the project's name. */
  underProject?: boolean;
}

const ROW_TOOLTIP_DELAY_MS = 500;

// What the chat asks for stands at the end of its row and gives its place to the row's buttons.
const ROW_STATE_CLASS =
  'ms-auto shrink-0 text-xs text-foreground group-focus-within:hidden group-hover:hidden [@media(hover:none)]:!block';

export function RunningState({ className, testId }: { className?: string; testId?: string }) {
  const { t } = useUiTranslation('chat');
  return (
    <span data-testid={testId} className={className}>
      <RunningRing />
      <span className="sr-only">{t('sidebar.running', 'Running')}</span>
    </span>
  );
}

/**
 * The name being edited, kept outside the row: every page builds the list anew, and the first press
 * of a double press opens a page. The row that takes over goes on with the field and its words.
 */
let openName: { id: string; value: string; typed: boolean; field: object | null } | null = null;
const openNameOf = (id: string) => (openName?.id === id ? openName.value : null);

function SessionItemBase({
  session,
  isActive,
  projectName,
  projects,
  simple = false,
  href,
  underProject = false,
  onSelect,
  onRename,
  onDelete,
  onTogglePin,
  onArchive,
  onRestore,
  onShare,
  onMoveToProject,
  onMarkUnread,
}: SessionItemProps) {
  const { t } = useUiTranslation('chat');
  const [isRenaming, setIsRenaming] = useState(() => openNameOf(session.id) !== null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(() => openNameOf(session.id) ?? session.title);
  const inputRef = useRef<HTMLInputElement>(null);
  const agoId = useId();
  // The row this instance renders for is tied to session.id, not to its index
  // in the list (the parent keys it by id), so a ref here keeps pointing at
  // the right row even when a rename reorders the visible list out from
  // under it, unlike the sidebar's own index-based keyboard-focus tracking,
  // which is exactly what went stale and left the ring on a neighboring row.
  const selectButtonRef = useRef<HTMLAnchorElement | HTMLButtonElement>(null);
  const returnFocusOnExitRef = useRef(false);
  const focusReturnsRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (isRenaming && input) {
      input.focus();
      if (openName?.typed) input.setSelectionRange(input.value.length, input.value.length);
      else input.select();
      return;
    }
    if (returnFocusOnExitRef.current) {
      returnFocusOnExitRef.current = false;
      focusReturnsRef.current = true;
      selectButtonRef.current?.focus();
      focusReturnsRef.current = false;
    }
  }, [isRenaming]);

  // Every way into rename starts from the title the row shows now. The field's
  // first value is the title the row mounted with, which a rename from another
  // tab, the server's auto-title or an earlier rename has since replaced.
  const startRename = () => {
    openName = { id: session.id, value: session.title, typed: false, field: null };
    setRenameValue(session.title);
    setIsRenaming(true);
  };

  const typeName = (value: string) => {
    if (openName) {
      openName.value = value;
      openName.typed = true;
    }
    setRenameValue(value);
  };

  const submitRename = () => {
    openName = null;
    const next = renameValue.trim();
    if (next && next !== session.title) {
      onRename(session.id, next);
    }
    setIsRenaming(false);
  };

  const cancelRename = () => {
    openName = null;
    setIsRenaming(false);
  };

  // A list that goes away with no other in its place is one more way of leaving the field.
  const leaveRef = useRef(submitRename);
  leaveRef.current = submitRename;
  useEffect(() => {
    if (!isRenaming || !openName) return undefined;
    const field = {};
    openName.field = field;
    return () =>
      queueMicrotask(() => {
        if (openName?.field === field) leaveRef.current();
        // Folding the list takes the field with it; the keyboard goes on at the button that stays.
        if (!openName && document.activeElement === document.body)
          document.querySelector<HTMLElement>('[data-folded-list] button')?.focus();
      });
  }, [isRenaming]);

  const rowLabel = session.title || t('sidebar.untitled', 'Untitled');

  const rowContent = (
    <div className="flex w-full min-w-0 items-center gap-1.5">
      {session.starred && <Star className="h-3 w-3 shrink-0 fill-warning-fill text-warning-text" />}
      <span
        dir="auto"
        className={cn(
          'fade-end min-w-0 flex-1 text-sm leading-5 text-foreground',
          session.unread ? 'font-semibold' : 'font-normal',
        )}
      >
        {rowLabel}
      </span>
      {session.needsYou && (
        <span
          data-testid={`session-needs-you-${session.id}`}
          className={ROW_STATE_CLASS}
          aria-hidden="true"
        >
          {t('sidebar.needsYou', 'Needs you')}
        </span>
      )}
      {session.runState === 'running' && !session.needsYou && (
        <RunningState testId={`session-running-${session.id}`} className={ROW_STATE_CLASS} />
      )}
      {session.runState === 'failed' && !session.needsYou && (
        <span className={ROW_STATE_CLASS} aria-hidden="true">
          {t('sidebar.failed', 'Failed')}
        </span>
      )}
    </div>
  );

  // The row shows one state at most and shows unread by weight alone, so its
  // accessible name carries every one of them in words.
  const rowNameParts = [
    rowLabel,
    session.agiWork ? t('sidebar.agiWork', 'Task') : null,
    session.needsYou ? t('sidebar.needsYou', 'Needs you') : null,
    session.runState === 'running' ? t('sidebar.running', 'Running') : null,
    session.runState === 'failed' ? t('sidebar.failed', 'Failed') : null,
    session.unread ? t('sidebar.unread', 'Unread') : null,
  ].filter((part): part is string => Boolean(part));
  const rowAccessibleName = rowNameParts.length > 1 ? rowNameParts.join(', ') : undefined;
  const updatedAt = toSafeDate(session.updatedAt);
  const usedAt = updatedAt.getTime() > 0;
  const inProject = projectName
    ? t('sidebar.inProject', 'in {{name}}', { name: projectName })
    : null;
  const ago = usedAt ? timeAgo(updatedAt, Date.now(), i18next.resolvedLanguage) : null;

  const rowProps = {
    onDoubleClick: startRename,
    'aria-current': isActive ? ('page' as const) : undefined,
    'aria-label': rowAccessibleName,
    'aria-describedby': usedAt || inProject ? agoId : undefined,
    className: cn(
      'flex h-8 min-w-0 flex-1 items-center overflow-hidden rounded-md px-2.5 text-start focus-visible:ring-inset pointer-coarse:h-11',
      underProject && 'ps-9',
      ROW_FOCUS_RING,
    ),
  };

  const titleLimit = session.titleMaxLength;
  const atTitleLimit = titleLimit !== undefined && renameValue.length >= titleLimit;

  if (isRenaming) {
    return (
      <div className={cn('py-0.5', underProject && 'ps-7')}>
        <input
          ref={inputRef}
          {...{ [INLINE_EDIT_ATTRIBUTE]: '' }}
          aria-label={t('sidebar.chatName', 'Chat name')}
          value={renameValue}
          maxLength={titleLimit}
          onChange={(e) => typeName(e.target.value)}
          onBlur={submitRename}
          onKeyDown={(e) => {
            if (isImeComposingKey(e.nativeEvent)) return;
            if (e.key === 'Enter') {
              returnFocusOnExitRef.current = true;
              submitRename();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              returnFocusOnExitRef.current = true;
              cancelRename();
            }
          }}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'h-7 w-full rounded-md border bg-background px-2 text-sm pointer-coarse:h-10',
            'border-border text-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
          )}
        />
        {atTitleLimit ? (
          <p role="status" className="px-1 pt-1 text-xs text-muted-foreground">
            {t('sidebar.nameLimit', 'A name can hold {{limit}} characters.', { limit: titleLimit })}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative rounded-md transition-colors',
        isActive ? 'bg-[var(--chat-surface-selected)]' : 'hover:bg-accent',
        session.incognito && 'ring-1 ring-border',
      )}
    >
      <div className="flex items-center">
        <TooltipProvider delayDuration={ROW_TOOLTIP_DELAY_MS}>
          <Tooltip>
            <TooltipTrigger
              asChild
              // Opened by the focus that comes back from a rename, it would take the next Escape.
              onFocus={(event) => {
                if (focusReturnsRef.current) event.preventDefault();
              }}
            >
              {href ? (
                <RowLink
                  ref={(el) => {
                    selectButtonRef.current = el;
                  }}
                  href={href}
                  onOpen={() => onSelect(session.id)}
                  {...rowProps}
                >
                  {rowContent}
                </RowLink>
              ) : (
                <button
                  ref={(el) => {
                    selectButtonRef.current = el;
                  }}
                  type="button"
                  onClick={() => onSelect(session.id)}
                  {...rowProps}
                >
                  {rowContent}
                </button>
              )}
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={44} className="max-w-80">
              <span className="block">{rowLabel}</span>
              {(inProject || ago) && (
                <span className="block text-muted-foreground">
                  {[inProject, ago].filter(Boolean).join(', ')}
                </span>
              )}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        {(usedAt || inProject) && (
          <span id={agoId} className="sr-only">
            {inProject}{' '}
            {usedAt && (
              <time dateTime={updatedAt.toISOString()} suppressHydrationWarning>
                {ago}
              </time>
            )}
          </span>
        )}

        {/*
         * Revealed on hover OR focus-within OR on any device that cannot hover.
         * Keyboard users were already covered by group-focus-within, but a phone
         * has no hover state at all: rename / pin / archive / delete were simply
         * unreachable, while the invisible 0-opacity strip still absorbed taps
         * meant for the conversation row. `(hover: none)` is the correct query.
         * `pointer: coarse` also matches some hybrid laptops that DO hover.
         */}
        <div
          className={cn(
            'flex w-0 shrink-0 items-center gap-1 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:px-1 group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:px-1 group-focus-within:opacity-100 [@media(hover:none)]:w-auto [@media(hover:none)]:overflow-visible [@media(hover:none)]:pe-1 [@media(hover:none)]:opacity-100',
            menuOpen && 'w-auto overflow-visible px-1 opacity-100',
          )}
        >
          <Menu
            align="end"
            onOpenChange={setMenuOpen}
            trigger={({ toggle }) => (
              <button
                type="button"
                title={t('sidebar.moreOptions', 'More options')}
                aria-label={t('sidebar.moreOptionsFor', 'More options for {{name}}', {
                  name: rowLabel,
                })}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle();
                }}
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
                  ROW_FOCUS_RING,
                )}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            )}
          >
            {({ close }) => (
              <>
                {/* Order: Share, Rename, then a separator, Pin, Mark as
                    unread, Archive, Delete, then a separator, Move to
                    project last as a flyout, matching both leaders' row
                    menus (Star and Copy link dropped, Claude's mark-as-unread
                    kept). */}
                {!simple && onShare && (
                  <MenuItem
                    close={close}
                    onSelect={() => onShare(session.id)}
                    icon={<Share2 className="h-4 w-4" />}
                  >
                    {t('sidebar.share', 'Share')}
                  </MenuItem>
                )}
                {!simple && (
                  <MenuItem
                    close={close}
                    onSelect={startRename}
                    icon={<Pencil className="h-4 w-4" />}
                  >
                    {t('sidebar.rename', 'Rename')}
                  </MenuItem>
                )}
                {!simple && <MenuSeparator />}
                {!simple && onTogglePin && (
                  <MenuItem
                    close={close}
                    onSelect={() => onTogglePin(session.id)}
                    icon={
                      session.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />
                    }
                  >
                    {session.pinned ? t('sidebar.unpin', 'Unpin') : t('sidebar.pin', 'Pin')}
                  </MenuItem>
                )}
                {!simple && onMarkUnread && (
                  <MenuItem
                    close={close}
                    onSelect={() => onMarkUnread(session.id)}
                    icon={<CircleDot className="h-4 w-4" />}
                  >
                    {session.unread
                      ? t('sidebar.markRead', 'Mark as read')
                      : t('sidebar.markUnread', 'Mark as unread')}
                  </MenuItem>
                )}
                {!simple &&
                  onMoveToProject &&
                  ((projects?.length ?? 0) > 0 || Boolean(session.projectId)) && (
                    <MenuSubmenu
                      label={t('sidebar.moveToProject', 'Move to project')}
                      icon={<Folder className="h-4 w-4" />}
                    >
                      {projects?.map((project) => (
                        <MenuItem
                          key={project.id}
                          close={close}
                          onSelect={() => {
                            if (session.projectId !== project.id) {
                              onMoveToProject(session.id, project.id);
                            }
                          }}
                          icon={<ProjectFlyoutIcon project={project} />}
                          active={session.projectId === project.id}
                        >
                          {project.name}
                        </MenuItem>
                      ))}
                      {session.projectId && (
                        <>
                          {(projects?.length ?? 0) > 0 && <MenuSeparator />}
                          <MenuItem
                            close={close}
                            onSelect={() => onMoveToProject(session.id, null)}
                            icon={<Minus className="h-4 w-4" />}
                          >
                            {t('sidebar.removeFromProject', 'Remove from project')}
                          </MenuItem>
                        </>
                      )}
                    </MenuSubmenu>
                  )}
                {!simple &&
                  (session.archived
                    ? onRestore && (
                        <MenuItem
                          close={close}
                          onSelect={() => onRestore(session.id)}
                          icon={<ArchiveRestore className="h-4 w-4" />}
                        >
                          {t('sidebar.restore', 'Restore')}
                        </MenuItem>
                      )
                    : onArchive && (
                        <MenuItem
                          close={close}
                          onSelect={() => onArchive(session.id)}
                          icon={<Archive className="h-4 w-4" />}
                        >
                          {t('sidebar.archive', 'Archive')}
                        </MenuItem>
                      ))}
                {/* Delete is the one row here that cannot be taken back, so it
                    does not sit flush against Archive, one row above it. */}
                {!simple && <MenuSeparator />}
                <MenuItem
                  close={close}
                  onSelect={() => onDelete(session.id)}
                  icon={<Trash2 className="h-4 w-4" />}
                  destructive
                >
                  {t('sidebar.delete', 'Delete')}
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </div>
    </div>
  );
}

export const SessionItem = memo(SessionItemBase);
SessionItem.displayName = 'SessionItem';
