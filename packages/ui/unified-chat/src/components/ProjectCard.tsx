import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { FolderOpen, MoreHorizontal, Share2, Star } from 'lucide-react';
import {
  hasKnownProjectIcon,
  resolveProjectAccentHex,
  resolveProjectIcon,
  useConfirmAction,
  useMenuKeyboard,
  useUiTranslation,
} from '@agiworkforce/ui';
import { managedCloudProjectAccess } from '@agiworkforce/cloud-contracts';
import { cn } from '../lib/utils';
import { useProjectStore } from '../stores/projectStore';
import type { Project } from '../lib/types';

export interface ProjectCardProps {
  project: Project;
  active?: boolean;
  onSelect?: (project: Project) => void;
  /**
   * Where opening this project goes, so the row is a real link: middle-click,
   * cmd-click and "open in new tab" all work, and the status bar shows the
   * destination before the click. Surface-neutral, the host supplies the URL.
   * Without it the row stays a button and only `onSelect` opens it.
   */
  href?: string;
  onShare?: (project: Project) => void;
  onEdit?: (project: Project) => void;
  onArchive?: (project: Project) => void;
  onUnarchive?: (project: Project) => void;
  onDelete?: (project: Project) => void;
  onStarChange?: (projectId: string, starred: boolean) => void;
  formatRelativeDate?: (iso: string) => string;
  className?: string;
}

function defaultFormatRelativeDate(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'just now';
  const diff = Date.now() - then;
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function ProjectCardIcon({ project }: { project: Project }) {
  if (!hasKnownProjectIcon(project.iconEmoji)) {
    return (
      <FolderOpen
        size={16}
        strokeWidth={1.75}
        className="shrink-0 text-[var(--chat-accent-secondary)]"
        aria-hidden="true"
      />
    );
  }
  const Icon = resolveProjectIcon(project.iconEmoji);
  return (
    <span
      className="flex h-4 w-4 shrink-0 items-center justify-center"
      style={{ color: resolveProjectAccentHex(project.accentColor) }}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}

export function ProjectCard({
  project,
  active = false,
  onSelect,
  href,
  onShare,
  onEdit,
  onArchive,
  onUnarchive,
  onStarChange,
  onDelete,
  formatRelativeDate = defaultFormatRelativeDate,
  className,
}: ProjectCardProps) {
  const { plural, t } = useUiTranslation('chat');
  const access = managedCloudProjectAccess(project);
  const isOwner = access === 'owner';
  const editAction = access === 'viewer' ? undefined : onEdit;
  const deleteAction = isOwner ? onDelete : undefined;
  const toggleStar = useProjectStore((s) => s.toggleStar);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirmAction();

  const handleStarClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      toggleStar(project.id);
      onStarChange?.(project.id, !project.starred);
    },
    [toggleStar, project.id, project.starred, onStarChange],
  );

  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);
  // role="menu" promises the keyboard contract; this panel had outside-click
  // dismissal only, so a keyboard user could open it and reach nothing.
  useMenuKeyboard({
    open: menuOpen && !confirmDialog,
    onClose: closeMenu,
    panelRef: menuPanelRef,
    triggerRef: menuTriggerRef,
  });

  useEffect(() => {
    if (!menuOpen || confirmDialog) return;
    function handleOutside(e: globalThis.MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen, confirmDialog]);

  const conversationCount = project.conversationCount ?? project.conversationIds?.length ?? 0;

  const menuItemCls =
    'flex w-full items-center gap-2 px-3 py-1.5 text-sm text-start text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] transition-colors';

  const ownerArchiveAction = project.isArchived ? onUnarchive : onArchive;
  const archiveAction = isOwner ? ownerArchiveAction : undefined;
  const hasMenu = !!(onShare || editAction || archiveAction || deleteAction);

  return (
    <>
      {confirmDialog}
      {/* The card used to BE the button, with the star and menu buttons nested
      inside it. A control cannot contain other controls: assistive tech has no
      way to represent it, and axe reports nested-interactive. The open action
      is now its own element stretched over the card, so the row still clicks
      anywhere while the action buttons stay siblings rather than descendants. */}
      <div
        aria-current={active ? 'true' : undefined}
        className={cn(
          'group relative flex w-full flex-col gap-2 rounded-xl border bg-[var(--chat-surface-elevated)] p-4 text-start transition-colors',
          'hover:bg-[var(--chat-surface-hover)] focus-within:ring-2 focus-within:ring-[var(--chat-focus-ring)]',
          active
            ? 'border-[var(--chat-accent-primary)] shadow-[0_0_0_2px_color-mix(in_srgb,var(--chat-accent-primary)_18%,transparent)]'
            : 'border-[var(--chat-border)]',
          className,
        )}
      >
        {href ? (
          // A modified click is the browser's to handle: preventing it here is
          // what made middle-click and cmd-click do nothing. Only a plain left
          // click is taken over, so the host still gets client-side navigation.
          <a
            href={href}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onSelect?.(project);
            }}
            aria-label={`Open project ${project.name}`}
            className="absolute inset-0 z-[var(--z-base)] cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
          />
        ) : (
          <button
            type="button"
            onClick={() => onSelect?.(project)}
            aria-label={`Open project ${project.name}`}
            className="absolute inset-0 z-[var(--z-base)] cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
          />
        )}
        <div className="pointer-events-none relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <ProjectCardIcon project={project} />
            <span className="truncate text-sm font-semibold text-[var(--chat-text-primary)]">
              {project.name}
            </span>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1 max-md:pointer-coarse:gap-4">
            {isOwner && (
              <button
                type="button"
                onClick={handleStarClick}
                aria-label={project.starred ? 'Unstar project' : 'Star project'}
                aria-pressed={project.starred ?? false}
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-md transition-colors relative min-h-0 max-md:pointer-coarse:after:absolute max-md:pointer-coarse:after:-inset-2 max-md:pointer-coarse:after:content-[""]',
                  'hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                  project.starred
                    ? 'text-[var(--chat-accent-primary-text)]'
                    : 'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-primary)]',
                )}
              >
                <Star
                  size={14}
                  strokeWidth={1.75}
                  fill={project.starred ? 'currentColor' : 'none'}
                />
              </button>
            )}

            {hasMenu && (
              <div ref={menuRef} className="relative">
                <button
                  ref={menuTriggerRef}
                  type="button"
                  aria-label="Project options"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((v) => !v);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-md relative min-h-0 max-md:pointer-coarse:after:absolute max-md:pointer-coarse:after:-inset-2 max-md:pointer-coarse:after:content-[''] text-[var(--chat-text-muted)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
                >
                  <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div
                    ref={menuPanelRef}
                    role="menu"
                    aria-label={`Options for ${project.name}`}
                    className="absolute end-0 top-full z-[var(--z-dropdown)] mt-1 min-w-[152px] rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] py-1 shadow-e3"
                  >
                    {/* Order matches the leaders' project row menu: share,
                        edit (rename + settings), archive, delete. Star lives
                        as its own always-visible toggle beside the menu
                        trigger, so it is not duplicated inside the menu. */}
                    {onShare && (
                      <button
                        type="button"
                        role="menuitem"
                        className={menuItemCls}
                        onClick={(e) => {
                          e.stopPropagation();
                          onShare(project);
                          setMenuOpen(false);
                        }}
                      >
                        <Share2 size={13} strokeWidth={1.75} aria-hidden="true" />
                        Share
                      </button>
                    )}

                    {editAction && (
                      <button
                        type="button"
                        role="menuitem"
                        className={menuItemCls}
                        onClick={(e) => {
                          e.stopPropagation();
                          editAction(project);
                          setMenuOpen(false);
                        }}
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        Edit details
                      </button>
                    )}

                    {archiveAction && (
                      <button
                        type="button"
                        role="menuitem"
                        className={menuItemCls}
                        onClick={(e) => {
                          e.stopPropagation();
                          archiveAction(project);
                          setMenuOpen(false);
                        }}
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="21 8 21 21 3 21 3 8" />
                          <rect x="1" y="3" width="22" height="5" />
                          <line x1="10" y1="12" x2="14" y2="12" />
                        </svg>
                        {project.isArchived ? 'Unarchive' : 'Archive'}
                      </button>
                    )}

                    {deleteAction && (
                      <button
                        type="button"
                        role="menuitem"
                        className={cn(menuItemCls, 'text-danger-text')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpen(false);
                          confirm({
                            title: `Delete "${project.name}"?`,
                            description:
                              project.space === 'health'
                                ? 'Its chats, files and memories are deleted with it. This cannot be undone.'
                                : t(
                                    'projects.deleteConsequence',
                                    'Its instructions and files are deleted, and anyone it is shared with loses access. Its chats move to “All Chats”. This cannot be undone.',
                                  ),
                            confirmLabel: 'Delete',
                            destructive: true,
                            onConfirm: () => deleteAction(project),
                          });
                        }}
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14H6L5 6" />
                          <path d="M10 11v6M14 11v6" />
                          <path d="M9 6V4h6v2" />
                        </svg>
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {project.description ? (
          <p className="pointer-events-none relative z-[var(--z-control)] line-clamp-2 text-xs text-[var(--chat-text-secondary)]">
            {project.description}
          </p>
        ) : null}

        <div className="pointer-events-none relative z-[var(--z-control)] flex items-center justify-between text-caption text-[var(--chat-text-muted)]">
          <span>
            {conversationCount === 0
              ? 'No conversations yet'
              : plural('counts.conversations', conversationCount, {
                  one: '{{count}} conversation',
                  other: '{{count}} conversations',
                })}
          </span>
          <span>Updated {formatRelativeDate(project.updatedAt)}</span>
        </div>
      </div>
    </>
  );
}
