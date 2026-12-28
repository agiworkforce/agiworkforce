'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { CONVERSATION_TITLE_MAX_LENGTH } from '@agiworkforce/cloud-contracts';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  FileText,
  Folder,
  Link2,
  Mail,
  Minus,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Share2,
  Trash2,
  type Icon,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Skeleton,
  useUiTranslation,
} from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { AGI_WORK_TITLE_SUFFIX } from '../lib/agi-work';
import type { ExportFormat } from './dialogs/EnhancedExportDialog';

/**
 * The header keeps the title slot while a conversation loads, so the row does
 * not collapse and then push the trailing controls when the name arrives.
 */
export function ConversationTitlePlaceholder() {
  const { t } = useUiTranslation('chat');
  return (
    <div
      className="flex min-w-0 flex-1 items-center justify-start px-2 py-0.5"
      role="status"
      aria-label={t('titleMenu.loading', 'Loading the chat name')}
      aria-busy="true"
    >
      <Skeleton className="h-4 w-40 max-w-full rounded-md" />
    </div>
  );
}

export interface ConversationTitleMenuProps {
  title: string;
  agiWork?: boolean;
  archived?: boolean;
  projects: ReadonlyArray<{ id: string; name: string }>;
  projectId?: string | null;
  onRename: (title: string) => void | Promise<boolean>;
  onMoveToProject?: (projectId: string | null) => void;
  onArchiveToggle?: () => void;
  onDelete: () => void;
  pinned?: boolean;
  onPinToggle?: () => void;
  unread?: boolean;
  onUnreadToggle?: () => void;
  onCopyLink?: () => void;
  onPrint?: () => void;
  onExport?: (format: ExportFormat) => void;
  onShare?: () => void;
  onFork?: () => void;
  onCopyMarkdown?: () => void;
  onEditInstructions?: () => void;
  hasInstructions?: boolean;
}

const ROW_CLASS =
  'h-[30px] gap-2.5 rounded-md px-2 py-0 text-[14px] leading-5 pointer-coarse:min-h-11 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0';

interface MenuAction {
  icon: Icon;
  label: string;
  /** The key that runs the row while the menu is open. */
  letter?: string;
  danger?: boolean;
  run: () => void;
}

function MenuRow({
  action,
  onChoose,
}: {
  action: MenuAction;
  onChoose: (run: () => void) => (event: Event) => void;
}) {
  const { icon: Glyph, label, letter, danger, run } = action;
  return (
    <DropdownMenuItem
      onSelect={onChoose(run)}
      aria-keyshortcuts={letter}
      className={cn(ROW_CLASS, danger && 'text-danger-text focus:text-danger-text')}
    >
      <Glyph className={danger ? undefined : 'text-[var(--chat-text-muted)]'} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {letter ? (
        <kbd
          aria-hidden="true"
          className="shrink-0 font-sans text-[13px] text-[var(--chat-text-muted)]"
        >
          {letter}
        </kbd>
      ) : null}
    </DropdownMenuItem>
  );
}

function pressedAction(event: KeyboardEvent, actions: readonly MenuAction[]): MenuAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return null;
  return (
    actions.find(
      ({ letter }) =>
        letter !== undefined &&
        (event.key.toUpperCase() === letter ||
          (!/^[a-z]$/i.test(event.key) && event.code === `Key${letter}`)),
    ) ?? null
  );
}

/** The name fades out only where it is cut. */
function TitleText({ title }: { title: string }) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text) return undefined;
    const measure = () => setCut(text.scrollWidth > text.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [title]);

  return (
    <span
      ref={textRef}
      dir="auto"
      className={cn('min-w-0 overflow-hidden whitespace-nowrap', cut && 'fade-end')}
    >
      {title}
    </span>
  );
}

export function ConversationTitleMenu({
  title,
  agiWork = false,
  archived = false,
  projects,
  projectId = null,
  onRename,
  onMoveToProject,
  onArchiveToggle,
  onDelete,
  pinned = false,
  onPinToggle,
  unread = false,
  onUnreadToggle,
  onCopyLink,
  onFork,
  onCopyMarkdown,
  onPrint,
  onExport,
  onShare,
  onEditInstructions,
  hasInstructions = false,
}: ConversationTitleMenuProps) {
  const [open, setOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingTitle, setPendingTitle] = useState<string | null>(null);
  const titleRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useLayoutEffect(() => {
    if (isRenaming || !returnFocus.current) return;
    returnFocus.current = false;
    titleRef.current?.focus();
  }, [isRenaming]);

  // The title has the focus again before the row runs, so whatever the row
  // opens hands the focus back to it.
  const choose = useCallback((run: () => void) => {
    flushSync(() => setOpen(false));
    titleRef.current?.focus();
    run();
  }, []);
  const onChoose = (run: () => void) => (event: Event) => {
    event.preventDefault();
    choose(run);
  };

  // Whatever the store settles on wins: a rename the server accepted, and an
  // auto-title that landed while one was in flight, both arrive as this prop.
  useEffect(() => {
    setPendingTitle(null);
  }, [title]);

  const startRename = useCallback(() => {
    setDraft(pendingTitle ?? title);
    setIsRenaming(true);
  }, [pendingTitle, title]);

  const saveOnLeaving = useRef<(() => void) | null>(null);
  const commitRename = useCallback(() => {
    saveOnLeaving.current = null;
    const next = draft.trim();
    const current = pendingTitle ?? title;
    setIsRenaming(false);
    if (!next || next === current) return;
    setPendingTitle(next);
    const rollBack = () => setPendingTitle((shown) => (shown === next ? null : shown));
    void Promise.resolve(onRename(next)).then((accepted) => {
      if (accepted === false) rollBack();
    }, rollBack);
  }, [draft, pendingTitle, title, onRename]);

  // A shortcut that opens another chat takes the field away, and no blur comes from it then.
  useLayoutEffect(() => {
    saveOnLeaving.current = isRenaming ? commitRename : null;
  }, [commitRename, isRenaming]);
  useEffect(() => () => saveOnLeaving.current?.(), []);

  const displayedTitle = pendingTitle ?? title;
  const { t } = useUiTranslation('chat');
  const titleLimitId = useId();
  const atTitleLimit = isRenaming && draft.length >= CONVERSATION_TITLE_MAX_LENGTH;

  const mark: MenuAction[] = [
    ...(onPinToggle
      ? [
          {
            icon: pinned ? PinOff : Pin,
            label: pinned ? t('sidebar.unpin', 'Unpin') : t('sidebar.pin', 'Pin'),
            letter: 'P',
            run: onPinToggle,
          },
        ]
      : []),
    ...(onUnreadToggle
      ? [
          {
            icon: Mail,
            label: unread
              ? t('sidebar.markRead', 'Mark as read')
              : t('sidebar.markUnread', 'Mark as unread'),
            letter: 'U',
            run: onUnreadToggle,
          },
        ]
      : []),
    { icon: Pencil, label: t('sidebar.rename', 'Rename'), letter: 'R', run: startRename },
    ...(onCopyLink
      ? [{ icon: Link2, label: t('titleMenu.copyLink', 'Copy link'), letter: 'C', run: onCopyLink }]
      : []),
  ];
  const instructions: MenuAction[] = onEditInstructions
    ? [
        {
          icon: FileText,
          label: hasInstructions
            ? t('titleMenu.editInstructions', 'Edit chat instructions')
            : t('titleMenu.addInstructions', 'Add chat instructions'),
          run: onEditInstructions,
        },
      ]
    : [];
  const duplicate: MenuAction[] = onFork
    ? [{ icon: Copy, label: t('titleMenu.duplicate', 'Duplicate'), letter: 'D', run: onFork }]
    : [];
  const share: MenuAction[] = onShare
    ? [{ icon: Share2, label: t('sidebar.share', 'Share'), letter: 'S', run: onShare }]
    : [];
  const end: MenuAction[] = [
    ...(onArchiveToggle
      ? [
          {
            icon: archived ? ArchiveRestore : Archive,
            label: archived
              ? t('titleMenu.unarchive', 'Unarchive')
              : t('sidebar.archive', 'Archive'),
            letter: 'A',
            run: onArchiveToggle,
          },
        ]
      : []),
    { icon: Trash2, label: t('sidebar.delete', 'Delete'), danger: true, run: onDelete },
  ];
  const lettered = [...mark, ...duplicate, ...share, ...end];
  const rows = (actions: readonly MenuAction[]) =>
    actions.map((action) => <MenuRow key={action.label} action={action} onChoose={onChoose} />);
  const canMove = onMoveToProject && (projects.length > 0 || projectId);
  const subTrigger = (icon: ReactNode, label: string) => (
    <DropdownMenuSubTrigger className={ROW_CLASS}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </DropdownMenuSubTrigger>
  );
  const second = Boolean(canMove) || instructions.length > 0 || duplicate.length > 0;
  const third = share.length > 0 || Boolean(onExport || onPrint || onCopyMarkdown);

  return (
    <div className="flex min-w-0 items-center">
      {atTitleLimit ? (
        <span
          id={titleLimitId}
          role="status"
          className="order-last ms-2 text-xs text-muted-foreground"
        >
          {t('sidebar.nameLimit', 'A name can hold {{limit}} characters.', {
            limit: CONVERSATION_TITLE_MAX_LENGTH,
          })}
        </span>
      ) : null}
      {isRenaming ? (
        <input
          autoFocus
          aria-label={t('header.renameConversation', 'Rename conversation')}
          value={draft}
          maxLength={CONVERSATION_TITLE_MAX_LENGTH}
          aria-describedby={atTitleLimit ? titleLimitId : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (isImeComposingKey(e.nativeEvent)) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              returnFocus.current = true;
              commitRename();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              returnFocus.current = true;
              setIsRenaming(false);
            }
          }}
          className="w-[240px] max-w-full rounded-md border border-[var(--chat-border-strong)] bg-[var(--chat-surface-base)] px-2 py-0.5 text-start text-sm font-medium text-[var(--chat-text-primary)] outline-none focus:ring-2 focus:ring-focus-ring"
        />
      ) : (
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <button
              ref={titleRef}
              type="button"
              aria-label={t('titleMenu.options', '{{title}}. Conversation options', {
                title: displayedTitle,
              })}
              title={displayedTitle}
              className="flex h-8 min-w-0 max-w-[60cqw] items-center gap-2 rounded-md px-2 text-[14px] font-[550] leading-5 text-[var(--chat-text-primary)] outline-none transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] data-[state=open]:bg-[var(--chat-surface-hover)] motion-reduce:transition-none max-sm:max-w-full"
            >
              <TitleText title={displayedTitle} />
              {agiWork && (
                <span className="-ms-2 shrink-0 whitespace-pre text-[var(--chat-text-muted)]">
                  {AGI_WORK_TITLE_SUFFIX}
                </span>
              )}
              <MoreHorizontal
                className="h-4 w-4 shrink-0 text-[var(--chat-text-muted)]"
                aria-hidden="true"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            sideOffset={4}
            className="w-60 rounded-lg"
            onKeyDown={(event) => {
              const inSubmenu =
                (event.target as HTMLElement).closest('[role="menu"]') !== event.currentTarget;
              const action = inSubmenu ? null : pressedAction(event, lettered);
              if (!action) return;
              event.preventDefault();
              choose(action.run);
            }}
          >
            {rows(mark)}
            {second ? <DropdownMenuSeparator /> : null}
            {canMove ? (
              <DropdownMenuSub>
                {subTrigger(
                  <Folder className="text-[var(--chat-text-muted)]" aria-hidden="true" />,
                  projectId
                    ? t('titleMenu.changeProject', 'Change project')
                    : t('sidebar.moveToProject', 'Move to project'),
                )}
                <DropdownMenuSubContent className="max-h-64 max-w-60 overflow-y-auto rounded-lg">
                  {projects.map((project) => (
                    <DropdownMenuItem
                      key={project.id}
                      disabled={project.id === projectId}
                      onSelect={onChoose(() => onMoveToProject(project.id))}
                      className={ROW_CLASS}
                    >
                      <span className="truncate">{project.name}</span>
                    </DropdownMenuItem>
                  ))}
                  {projectId ? (
                    <>
                      {projects.length > 0 ? <DropdownMenuSeparator /> : null}
                      <DropdownMenuItem
                        onSelect={onChoose(() => onMoveToProject(null))}
                        className={ROW_CLASS}
                      >
                        <Minus aria-hidden="true" />
                        {t('sidebar.removeFromProject', 'Remove from project')}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
            {rows(instructions)}
            {rows(duplicate)}
            {third ? <DropdownMenuSeparator /> : null}
            {rows(share)}
            {onExport || onPrint || onCopyMarkdown ? (
              <DropdownMenuSub>
                {subTrigger(
                  <Download className="text-[var(--chat-text-muted)]" aria-hidden="true" />,
                  t('titleMenu.export', 'Export'),
                )}
                <DropdownMenuSubContent className="w-56 rounded-lg">
                  {onExport ? (
                    <>
                      <DropdownMenuItem
                        className={ROW_CLASS}
                        onSelect={onChoose(() => onExport('pdf'))}
                      >
                        {t('titleMenu.exportPdf', 'PDF')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className={ROW_CLASS}
                        onSelect={onChoose(() => onExport('markdown'))}
                      >
                        {t('titleMenu.exportMarkdown', 'Markdown')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className={ROW_CLASS}
                        onSelect={onChoose(() => onExport('docx'))}
                      >
                        {t('titleMenu.exportOther', 'Word and other formats')}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  {onCopyMarkdown ? (
                    <DropdownMenuItem
                      className={ROW_CLASS}
                      onSelect={onChoose(() => onCopyMarkdown())}
                    >
                      {t('titleMenu.copyMarkdown', 'Copy as Markdown')}
                    </DropdownMenuItem>
                  ) : null}
                  {onPrint ? (
                    <DropdownMenuItem className={ROW_CLASS} onSelect={onChoose(() => onPrint())}>
                      {t('titleMenu.print', 'Print')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
            <DropdownMenuSeparator />
            {rows(end)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
