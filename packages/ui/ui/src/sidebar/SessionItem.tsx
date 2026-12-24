'use client';

import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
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
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
} from '@agiworkforce/icons';
import { cn } from '../cn';
import { useUiTranslation } from '../i18n';
import { isImeComposingKey } from '../lib/ime-composition';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from './Menu';
import { INLINE_EDIT_ATTRIBUTE } from './escape-guard';
import { resolveProjectIcon, resolveProjectAccentHex, hasKnownProjectIcon } from './project-icons';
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
  onOpenCustomInstructions?: (id: string) => void;
  onMarkUnread?: (id: string) => void;
}

export interface SessionItemProps extends SessionItemHandlers {
  session: SidebarSession;
  isActive: boolean;
  isKeyboardFocused?: boolean;
  projectName?: string;
  projects?: SidebarProject[];
  simple?: boolean;
  href?: string;
}

function SessionItemBase({
  session,
  isActive,
  isKeyboardFocused = false,
  projectName,
  projects,
  simple = false,
  href,
  onSelect,
  onRename,
  onDelete,
  onTogglePin,
  onArchive,
  onRestore,
  onShare,
  onMoveToProject,
  onOpenCustomInstructions,
  onMarkUnread,
}: SessionItemProps) {
  const { t } = useUiTranslation('chat');
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(session.title);
  const inputRef = useRef<HTMLInputElement>(null);
  // The row this instance renders for is tied to session.id, not to its index
  // in the list (the parent keys it by id), so a ref here keeps pointing at
  // the right row even when a rename reorders the visible list out from
  // under it, unlike the sidebar's own index-based keyboard-focus tracking,
  // which is exactly what went stale and left the ring on a neighboring row.
  const selectButtonRef = useRef<HTMLAnchorElement | HTMLButtonElement>(null);
  const returnFocusOnExitRef = useRef(false);

  useEffect(() => {
    if (isRenaming && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
      return;
    }
    if (returnFocusOnExitRef.current) {
      returnFocusOnExitRef.current = false;
      selectButtonRef.current?.focus();
    }
  }, [isRenaming]);

  // Every way into rename starts from the title the row shows now. The field's
  // first value is the title the row mounted with, which a rename from another
  // tab, the server's auto-title or an earlier rename has since replaced.
  const startRename = () => {
    setRenameValue(session.title);
    setIsRenaming(true);
  };

  const submitRename = () => {
    const next = renameValue.trim();
    if (next && next !== session.title) {
      onRename(session.id, next);
    }
    setIsRenaming(false);
  };

  const cancelRename = () => {
    setIsRenaming(false);
  };

  const rowLabel = session.title || t('sidebar.untitled', 'Untitled');
  const rowTitle = projectName
    ? `${rowLabel} (${t('sidebar.inProject', 'in {{name}}', { name: projectName })})`
    : rowLabel;

  const handleRowActivate = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onSelect(session.id);
  };

  const rowContent = (
    <div className="flex min-w-0 items-center gap-1.5">
      {session.starred && <Star className="h-3 w-3 shrink-0 fill-warning-fill text-warning-text" />}
      {session.runState === 'running' && (
        <span
          data-testid={`session-running-${session.id}`}
          className="relative flex h-2 w-2 shrink-0"
        >
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
          <span className="sr-only">{t('sidebar.running', 'Running')}</span>
        </span>
      )}
      {session.needsYou && (
        <span
          data-testid={`session-needs-you-${session.id}`}
          className="h-2 w-2 shrink-0 rounded-full bg-[var(--chat-warning-fg)]"
          aria-hidden="true"
        />
      )}
      {session.agiWork && (
        <span
          data-testid={`session-agi-work-${session.id}`}
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
          aria-hidden="true"
        />
      )}
      <span
        className={cn(
          'truncate text-sm text-foreground',
          session.unread ? 'font-semibold' : 'font-medium',
        )}
      >
        {rowLabel}
      </span>
      {session.unread && (
        <span
          data-testid={`session-unread-${session.id}`}
          className="pointer-events-none absolute end-3 top-1/2 h-1.5 w-1.5 shrink-0 -translate-y-1/2 rounded-full bg-[var(--chat-info)] transition-opacity group-focus-within:opacity-0 group-hover:opacity-0 [@media(hover:none)]:static [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100"
          aria-hidden="true"
        />
      )}
    </div>
  );

  // The dot is the only thing separating a task from a chat, so the row's
  // accessible name has to carry the mode rather than leave it to colour.
  const rowNameParts = [
    rowLabel,
    session.agiWork ? t('sidebar.agiWork', 'Task') : null,
    session.needsYou ? t('sidebar.needsYou', 'Needs you') : null,
    session.runState === 'running' ? t('sidebar.running', 'Running') : null,
    session.unread ? t('sidebar.unread', 'Unread') : null,
  ].filter((part): part is string => Boolean(part));
  const rowAccessibleName = rowNameParts.length > 1 ? rowNameParts.join(', ') : undefined;

  const rowClassName = cn(
    'flex h-[34px] min-w-0 flex-1 items-center overflow-hidden px-3 text-start pointer-coarse:h-11',
    ROW_FOCUS_RING,
  );

  if (isRenaming) {
    return (
      <div className="mb-1 rounded-lg px-2 py-1.5">
        <input
          ref={inputRef}
          {...{ [INLINE_EDIT_ATTRIBUTE]: '' }}
          aria-label={t('sidebar.chatName', 'Chat name')}
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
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
            'w-full rounded-md border bg-background px-2 py-1 text-sm',
            'border-border text-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
          )}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative mb-1 rounded-lg transition-colors',
        isActive ? 'bg-accent' : 'hover:bg-accent',
        isKeyboardFocused && 'ring-2 ring-[var(--focus-ring)] ring-offset-1',
        session.incognito && 'ring-1 ring-border',
      )}
    >
      <div className="flex items-center">
        {href ? (
          <a
            ref={(el) => {
              selectButtonRef.current = el;
            }}
            href={href}
            onClick={handleRowActivate}
            onDoubleClick={startRename}
            aria-current={isActive ? 'page' : undefined}
            aria-label={rowAccessibleName}
            title={rowTitle}
            className={rowClassName}
          >
            {rowContent}
          </a>
        ) : (
          <button
            ref={(el) => {
              selectButtonRef.current = el;
            }}
            type="button"
            onClick={() => onSelect(session.id)}
            onDoubleClick={startRename}
            aria-current={isActive ? 'page' : undefined}
            aria-label={rowAccessibleName}
            title={rowTitle}
            className={rowClassName}
          >
            {rowContent}
          </button>
        )}

        {/*
         * Revealed on hover OR focus-within OR on any device that cannot hover.
         * Keyboard users were already covered by group-focus-within, but a phone
         * has no hover state at all: rename / pin / archive / delete were simply
         * unreachable, while the invisible 0-opacity strip still absorbed taps
         * meant for the conversation row. `(hover: none)` is the correct query.
         * `pointer: coarse` also matches some hybrid laptops that DO hover.
         */}
        <div className="flex items-center gap-0.5 pe-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
          {session.hasCustomInstructions && onOpenCustomInstructions && (
            <button
              type="button"
              title={t('sidebar.customInstructions', 'Custom instructions')}
              onClick={(e) => {
                e.stopPropagation();
                onOpenCustomInstructions(session.id);
              }}
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-md text-warning-text hover:bg-muted pointer-coarse:h-11 pointer-coarse:w-11',
                ROW_FOCUS_RING,
              )}
            >
              <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <Menu
            align="end"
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
                    icon={<Upload className="h-4 w-4" />}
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
                {!simple &&
                  onMoveToProject &&
                  ((projects?.length ?? 0) > 0 || Boolean(session.projectId)) && (
                    <>
                      <MenuSeparator />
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
                    </>
                  )}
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
