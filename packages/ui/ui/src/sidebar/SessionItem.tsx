'use client';

import i18next from 'i18next';
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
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
import {
  carriedRename,
  dropRename,
  expectSecondPress,
  focusFoldedList,
  holdRename,
  holdsRename,
  leaveRename,
  noteTyped,
  offerRename,
} from './rename-draft';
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
  const [carried] = useState(() => carriedRename(session.id));
  const [isRenaming, setIsRenaming] = useState(carried !== null);
  const [typedName, setTypedName] = useState(carried?.typed ? carried.value : null);
  // Until the person types, the field follows a title that another device or the server changes.
  const shownName = typedName ?? session.title;
  const [menuOpen, setMenuOpen] = useState(false);
  const outlivesPageRef = useRef(carried !== null);
  const typedRef = useRef(typedName);
  const fieldOpenRef = useRef(carried !== null);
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

  const saveName = (value: string) => {
    const name = value.trim();
    if (name && name !== session.title) onRename(session.id, name);
  };

  const noteName = (typed: string | null) => {
    typedRef.current = typed;
    setTypedName(typed);
  };

  const startRename = () => {
    noteName(null);
    fieldOpenRef.current = true;
    setIsRenaming(true);
  };

  const renameByDoubleClick = () => {
    outlivesPageRef.current = !isActive;
    startRename();
  };

  const endRename = () => {
    outlivesPageRef.current = false;
    fieldOpenRef.current = false;
    dropRename(session.id);
    setIsRenaming(false);
  };

  const submitRename = () => {
    if (typedRef.current !== null) saveName(typedRef.current);
    endRename();
  };

  const latestRef = useRef({ saveName, renameByDoubleClick });
  useLayoutEffect(() => {
    latestRef.current = { saveName, renameByDoubleClick };
  });

  useLayoutEffect(
    () => offerRename(session.id, () => latestRef.current.renameByDoubleClick()),
    [session.id],
  );

  // Before the browser takes the next key: letters may have come since this row was rendered.
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!isRenaming || !field || !outlivesPageRef.current) return undefined;
    const waiting = carriedRename(session.id);
    holdRename(session.id, field, waiting?.typed ?? false, (name) =>
      latestRef.current.saveName(name),
    );
    if (waiting) {
      if (waiting.typed) {
        field.value = waiting.value;
        typedRef.current = waiting.value;
        setTypedName(waiting.value);
      }
      field.focus();
      if (field.value === waiting.value) field.setSelectionRange(waiting.start, waiting.end);
      else field.select();
    }
    return () => leaveRename(field);
  }, [isRenaming, session.id]);

  // A list that goes away is one more way of leaving the field of a chat that is open already.
  useLayoutEffect(() => {
    if (!isRenaming || outlivesPageRef.current) return undefined;
    return () => {
      if (!fieldOpenRef.current) return;
      fieldOpenRef.current = false;
      if (typedRef.current !== null) latestRef.current.saveName(typedRef.current);
      queueMicrotask(focusFoldedList);
    };
  }, [isRenaming]);

  useEffect(() => {
    const input = inputRef.current;
    if (isRenaming && input) {
      if (document.activeElement === input) return;
      input.focus();
      input.select();
      return;
    }
    if (returnFocusOnExitRef.current) {
      returnFocusOnExitRef.current = false;
      focusReturnsRef.current = true;
      selectButtonRef.current?.focus();
      focusReturnsRef.current = false;
    }
  }, [isRenaming]);

  const shownTitleRef = useRef(session.title);
  useEffect(() => {
    if (shownTitleRef.current === session.title) return;
    shownTitleRef.current = session.title;
    if (isRenaming && typedName === null) inputRef.current?.select();
  }, [isRenaming, typedName, session.title]);

  const fieldLabel = t('sidebar.chatName', 'Chat name');
  const rowLabel = session.title || t('sidebar.untitled', 'Untitled');

  const select = (event: MouseEvent) => {
    if (!isActive && event.detail === 1) {
      expectSecondPress(event.currentTarget, {
        sessionId: session.id,
        title: session.title,
        label: fieldLabel,
        maxLength: session.titleMaxLength,
        save: (name) => latestRef.current.saveName(name),
      });
    }
    onSelect(session.id);
  };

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
    onDoubleClick: renameByDoubleClick,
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
  const atTitleLimit = titleLimit !== undefined && shownName.length >= titleLimit;

  if (isRenaming) {
    return (
      <div className={cn('py-0.5', underProject && 'ps-7')}>
        <input
          ref={inputRef}
          {...{ [INLINE_EDIT_ATTRIBUTE]: '' }}
          aria-label={fieldLabel}
          value={shownName}
          maxLength={titleLimit}
          onChange={(e) => {
            noteName(e.target.value);
            noteTyped(e.currentTarget);
          }}
          onBlur={(e) => {
            // The name has gone on to the field that waits for the next page.
            if (outlivesPageRef.current && !holdsRename(e.currentTarget)) return;
            submitRename();
          }}
          onKeyDown={(e) => {
            if (isImeComposingKey(e.nativeEvent)) return;
            if (e.key === 'Enter') {
              returnFocusOnExitRef.current = true;
              submitRename();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              returnFocusOnExitRef.current = true;
              endRename();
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
                  onOpen={select}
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
                  onClick={select}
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
