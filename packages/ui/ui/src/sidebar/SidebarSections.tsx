'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Folder,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Pin,
  Settings,
  Share2,
  SquarePen,
  Trash2,
} from '@agiworkforce/icons';
import { cn } from '../cn';
import { useUiTranslation } from '../i18n';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';
import { Menu, MenuItem, MenuSeparator } from './Menu';
import { RunningState } from './SessionItem';
import { newestFirst, staysListed } from './order';
import { moveSection, type SidebarSectionId } from './section-order';
import type { SidebarProject, SidebarSession } from './types';

export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

/** One row of the list: 32 high, its icon 18 from the edge and its words 44. */
export const COLUMN_ROW = cn(
  'group/row flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-start text-sm leading-5 text-foreground transition-colors hover:bg-accent pointer-coarse:min-h-11',
  FOCUS_RING,
);
export const COLUMN_ICON = 'h-4 w-4 shrink-0 text-muted-foreground';

/** A grey line of the list that is no chat: Show more, View all. */
export const QUIET_ROW = cn(COLUMN_ROW, 'text-muted-foreground hover:text-foreground');

export const HEADING_ACTION = cn(
  'flex h-6 w-6 shrink-0 items-center justify-center rounded-compact text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
  FOCUS_RING,
);

/** Buttons that take no room until they are asked for, and stay in the tab order. */
const ACTIONS_AT_REST =
  'flex w-0 shrink-0 items-center gap-0.5 overflow-hidden opacity-0 [@media(hover:none)]:w-auto [@media(hover:none)]:overflow-visible [@media(hover:none)]:opacity-100';
const ACTIONS_SHOWN = 'w-auto overflow-visible opacity-100';

const PROJECT_CHATS_SHOW_LIMIT = 5;

export function chatsOfProject(
  sessions: readonly SidebarSession[],
  projectId: string,
): SidebarSession[] {
  return sessions.filter((s) => s.projectId === projectId && !s.archived).sort(newestFirst);
}

/** The chats a project lists before Show more. */
export function firstChatsOfProject(
  chats: readonly SidebarSession[],
  activeSessionId: string | null | undefined,
): SidebarSession[] {
  return chats.filter(
    (chat, index) => index < PROJECT_CHATS_SHOW_LIMIT || staysListed(chat, activeSessionId),
  );
}

interface SectionPlace {
  dragged: SidebarSectionId | null;
  target: { id: SidebarSectionId; side: 'before' | 'after' } | null;
}

const NOTHING_DRAGGED: SectionPlace = { dragged: null, target: null };

export interface SectionMoves {
  shown: readonly SidebarSectionId[];
  place: SectionPlace;
  setPlace: (place: SectionPlace) => void;
  move: (id: SidebarSectionId, beside: SidebarSectionId, side: 'before' | 'after') => void;
  /** Says where a section moved with the keyboard has gone. */
  announce: (words: string) => void;
  announcement: string;
}

/** The order of the sections, changed by dragging a heading or with Alt and an arrow key on it. */
export function useSectionMoves(
  order: readonly SidebarSectionId[],
  shown: readonly SidebarSectionId[],
  onChange: (order: SidebarSectionId[]) => void,
): SectionMoves {
  const [place, setPlace] = useState<SectionPlace>(NOTHING_DRAGGED);
  const [announcement, announce] = useState('');
  return {
    shown,
    place,
    setPlace,
    announce,
    announcement,
    move: (id, beside, side) => onChange(moveSection(order, id, beside, side)),
  };
}

export function ListSection({
  id,
  label,
  open,
  onToggle,
  moves,
  actions,
  children,
}: {
  id: SidebarSectionId;
  label: string;
  open: boolean;
  onToggle: () => void;
  moves: SectionMoves;
  actions?: (setMenuOpen: (open: boolean) => void) => React.ReactNode;
  children?: React.ReactNode;
}) {
  const { t } = useUiTranslation('chat');
  const [menuOpen, setMenuOpen] = useState(false);
  const { shown, place, setPlace, move, announce } = moves;
  const target = place.target?.id === id ? place.target.side : null;

  const over = (event: React.DragEvent<HTMLElement>) => {
    if (!place.dragged) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const side = event.clientY < box.top + box.height / 2 ? 'before' : 'after';
    if (place.target?.id === id && place.target.side === side) return;
    setPlace({ dragged: place.dragged, target: { id, side } });
  };
  const drop = (event: React.DragEvent) => {
    if (!place.dragged) return;
    event.preventDefault();
    if (place.target) move(place.dragged, place.target.id, place.target.side);
    setPlace(NOTHING_DRAGGED);
  };
  const byKey = (event: React.KeyboardEvent) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    event.stopPropagation();
    const up = event.key === 'ArrowUp';
    const place = shown.indexOf(id) + (up ? -1 : 1);
    const beside = shown[place];
    if (!beside) return;
    move(id, beside, up ? 'before' : 'after');
    announce(
      t('sidebar.sectionPlace', '{{name}}, section {{place}} of {{total}}', {
        name: label,
        place: place + 1,
        total: shown.length,
      }),
    );
  };

  return (
    <section
      data-sidebar-region={id}
      aria-label={label}
      onDragOver={over}
      onDrop={drop}
      className={cn(
        'relative mt-5',
        place.dragged === id && 'opacity-50',
        target &&
          'after:pointer-events-none after:absolute after:inset-x-2.5 after:h-0.5 after:rounded-full after:bg-foreground',
        target === 'before' && 'after:-top-2.5',
        target === 'after' && 'after:-bottom-2.5',
      )}
    >
      <div
        data-sidebar-region={`${id}-header`}
        draggable={shown.length > 1}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', label);
          setPlace({ dragged: id, target: null });
        }}
        onDragEnd={() => setPlace(NOTHING_DRAGGED)}
        className="group/heading flex h-6 items-center px-2.5 pointer-coarse:min-h-11"
      >
        <h2 className="flex min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggle}
            onKeyDown={byKey}
            aria-expanded={open}
            aria-keyshortcuts={shown.length > 1 ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            className={cn(
              'flex h-6 min-w-0 items-center gap-1 rounded-compact text-start text-xs font-normal leading-4 text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11',
              FOCUS_RING,
            )}
          >
            <span className="truncate">{label}</span>
            <ChevronDown
              className={cn(
                'h-3 w-3 shrink-0 transition-[opacity,transform]',
                open
                  ? 'opacity-0 group-focus-within/heading:opacity-100 group-hover/heading:opacity-100 [@media(hover:none)]:opacity-100'
                  : '-rotate-90 rtl:rotate-90',
              )}
              aria-hidden="true"
            />
          </button>
        </h2>
        {actions && (
          <div
            className={cn(
              ACTIONS_AT_REST,
              '-me-1 [@media(hover:none)]:-me-1.5 group-focus-within/heading:w-auto group-focus-within/heading:overflow-visible group-focus-within/heading:opacity-100 group-hover/heading:w-auto group-hover/heading:overflow-visible group-hover/heading:opacity-100',
              menuOpen && ACTIONS_SHOWN,
            )}
          >
            {actions(setMenuOpen)}
          </div>
        )}
      </div>
      {children && <div className="flex flex-col gap-0.5">{children}</div>}
    </section>
  );
}

function useTruncated<T extends HTMLElement>(dependency: unknown) {
  const ref = useRef<T>(null);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => setTruncated(node.scrollWidth > node.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [dependency]);
  return { ref, truncated };
}

export interface ProjectRowsProps {
  project: SidebarProject;
  sessions: SidebarSession[];
  activeSessionId?: string | null;
  open: boolean;
  onOpenChange: (projectId: string, open: boolean) => void;
  showsAllChats: boolean;
  onToggleAllChats: (projectId: string) => void;
  onOpen?: (id: string) => void;
  onNewChat?: (id: string) => void;
  onRename?: (id: string) => void;
  onShare?: (id: string) => void;
  onSettings?: (id: string) => void;
  onPin?: (id: string) => void;
  onDelete?: (id: string) => void;
  renderSession: (session: SidebarSession) => React.ReactNode;
}

/** A project is a row that opens: its folder and name, then its chats under the name. */
export function ProjectRows({
  project,
  sessions,
  activeSessionId,
  open,
  onOpenChange,
  showsAllChats,
  onToggleAllChats,
  onOpen,
  onNewChat,
  onRename: onRenameProject,
  onShare,
  onSettings: onProjectSettings,
  onPin: onPinProject,
  onDelete: onDeleteProject,
  renderSession,
}: ProjectRowsProps) {
  const { t } = useUiTranslation('chat');
  const [menuOpen, setMenuOpen] = useState(false);
  const name = useTruncated<HTMLSpanElement>(project.name);
  const isOwner = (project.access ?? 'owner') === 'owner';
  const canEdit = project.access !== 'viewer';
  const onRename = canEdit ? onRenameProject : undefined;
  const onSettings = canEdit ? onProjectSettings : undefined;
  const onPin = isOwner ? onPinProject : undefined;
  const onDelete = isOwner ? onDeleteProject : undefined;

  const projectSessions = useMemo(
    () => chatsOfProject(sessions, project.id),
    [sessions, project.id],
  );
  const firstSessions = useMemo(
    () => firstChatsOfProject(projectSessions, activeSessionId),
    [projectSessions, activeSessionId],
  );
  const shown = !open ? [] : showsAllChats ? projectSessions : firstSessions;
  const hidden = projectSessions.filter((session) => !shown.includes(session));
  const Icon = open ? FolderOpen : Folder;

  return (
    <div data-sidebar-project={project.id} className="flex flex-col gap-0.5">
      <div className="group/projrow flex items-center rounded-md transition-colors hover:bg-accent">
        <h3 className="flex min-w-0 flex-1">
          <TooltipProvider delayDuration={300}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onOpenChange(project.id, !open)}
                  aria-expanded={open}
                  className={cn(
                    'flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 text-start text-sm font-normal leading-5 text-foreground focus-visible:ring-inset pointer-coarse:h-11',
                    FOCUS_RING,
                  )}
                >
                  <Icon className={COLUMN_ICON} aria-hidden="true" />
                  <span ref={name.ref} dir="auto" className="fade-end min-w-0 flex-1">
                    {project.name}
                  </span>
                  <HiddenChatsState sessions={hidden} />
                </button>
              </TooltipTrigger>
              {name.truncated && (
                <TooltipContent side="right" sideOffset={68}>
                  {project.name}
                </TooltipContent>
              )}
            </Tooltip>
          </TooltipProvider>
        </h3>
        <div
          className={cn(
            ACTIONS_AT_REST,
            '[@media(hover:none)]:pe-1 group-focus-within/projrow:w-auto group-focus-within/projrow:overflow-visible group-focus-within/projrow:pe-1.5 group-focus-within/projrow:opacity-100 group-hover/projrow:w-auto group-hover/projrow:overflow-visible group-hover/projrow:pe-1.5 group-hover/projrow:opacity-100',
            menuOpen && cn(ACTIONS_SHOWN, 'pe-1.5'),
          )}
        >
          {onNewChat && (
            <button
              type="button"
              aria-label={t('sidebar.newChatInProjectNamed', 'New chat in {{name}}', {
                name: project.name,
              })}
              title={t('sidebar.newChatInProject', 'New chat in project')}
              onClick={() => onNewChat(project.id)}
              className={HEADING_ACTION}
            >
              <SquarePen className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <Menu
            align="end"
            onOpenChange={setMenuOpen}
            trigger={({ toggle }) => (
              <button
                type="button"
                aria-label={t('sidebar.moreOptionsFor', 'More options for {{name}}', {
                  name: project.name,
                })}
                title={t('sidebar.moreOptions', 'More options')}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle();
                }}
                className={HEADING_ACTION}
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            menuClassName="w-52"
            className="relative"
          >
            {({ close }) => (
              <>
                {onShare && (
                  <MenuItem
                    close={close}
                    onSelect={() => onShare(project.id)}
                    icon={<Share2 className="h-4 w-4" />}
                  >
                    {t('sidebar.shareProject', 'Share project')}
                  </MenuItem>
                )}
                {onRename && (
                  <MenuItem
                    close={close}
                    onSelect={() => onRename(project.id)}
                    icon={<Pencil className="h-4 w-4" />}
                  >
                    {t('sidebar.renameProject', 'Rename project')}
                  </MenuItem>
                )}
                {onSettings && (
                  <MenuItem
                    close={close}
                    onSelect={() => onSettings(project.id)}
                    icon={<Settings className="h-4 w-4" />}
                  >
                    {t('sidebar.projectSettings', 'Project settings')}
                  </MenuItem>
                )}
                {onOpen && (
                  <MenuItem
                    close={close}
                    onSelect={() => onOpen(project.id)}
                    icon={<Folder className="h-4 w-4" />}
                  >
                    {t('sidebar.projectHome', 'Project home')}
                  </MenuItem>
                )}
                {(onShare || onRename || onSettings || onOpen) && onPin && <MenuSeparator />}
                {onPin && (
                  <MenuItem
                    close={close}
                    onSelect={() => onPin(project.id)}
                    icon={<Pin className="h-4 w-4" />}
                  >
                    {project.pinned
                      ? t('sidebar.unpinProject', 'Unpin project')
                      : t('sidebar.pinProject', 'Pin project')}
                  </MenuItem>
                )}
                {onDelete && (onShare || onRename || onSettings || onOpen || onPin) && (
                  <MenuSeparator />
                )}
                {onDelete && (
                  <MenuItem
                    close={close}
                    onSelect={() => onDelete(project.id)}
                    icon={<Trash2 className="h-4 w-4" />}
                    destructive
                  >
                    {t('sidebar.deleteProject', 'Delete project')}
                  </MenuItem>
                )}
              </>
            )}
          </Menu>
        </div>
      </div>
      {open && projectSessions.length === 0 && (
        <p className="flex h-8 items-center ps-9 text-sm text-muted-foreground">
          {t('noChats', 'No chats yet')}
        </p>
      )}
      {shown.map(renderSession)}
      {open && projectSessions.length > firstSessions.length && (
        <button
          type="button"
          onClick={() => onToggleAllChats(project.id)}
          className={cn(QUIET_ROW, 'ps-9')}
        >
          {showsAllChats ? t('showLess', 'Show less') : t('showMore', 'Show more')}
        </button>
      )}
    </div>
  );
}

/** What a chat asks for stays in view on its project while the chat itself is folded away. */
function HiddenChatsState({ sessions }: { sessions: readonly SidebarSession[] }) {
  const { t } = useUiTranslation('chat');
  const className = 'ms-auto shrink-0 text-xs text-foreground group-hover/projrow:hidden';
  if (sessions.some((s) => s.needsYou)) {
    return <span className={className}>{t('sidebar.needsYou', 'Needs you')}</span>;
  }
  if (sessions.some((s) => s.runState === 'running')) return <RunningState className={className} />;
  if (sessions.some((s) => s.runState === 'failed')) {
    return <span className={className}>{t('sidebar.failed', 'Failed')}</span>;
  }
  if (sessions.some((s) => s.unread)) {
    return <span className={className}>{t('sidebar.unread', 'Unread')}</span>;
  }
  return null;
}
