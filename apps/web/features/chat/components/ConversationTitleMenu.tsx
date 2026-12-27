'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { CONVERSATION_TITLE_MAX_LENGTH } from '@agiworkforce/cloud-contracts';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  FileText,
  Folder,
  GitFork,
  Minus,
  MoreHorizontal,
  Pencil,
  Printer,
  Share2,
  Trash2,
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
import { AGI_WORK_TITLE_SUFFIX } from '../lib/agi-work';

/**
 * The header keeps the title slot while a conversation loads, so the row does
 * not collapse and then push the trailing controls when the name arrives.
 */
export function ConversationTitlePlaceholder() {
  return (
    <div
      className="flex min-w-0 flex-1 items-center justify-start px-2 py-0.5"
      role="status"
      aria-label="Loading conversation title"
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
  onPrint?: () => void;
  onExport?: () => void;
  onShare?: () => void;
  onFork?: () => void;
  onCopyMarkdown?: () => void;
  onEditInstructions?: () => void;
  hasInstructions?: boolean;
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
  onFork,
  onCopyMarkdown,
  onPrint,
  onExport,
  onShare,
  onEditInstructions,
  hasInstructions = false,
}: ConversationTitleMenuProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingTitle, setPendingTitle] = useState<string | null>(null);

  // Whatever the store settles on wins: a rename the server accepted, and an
  // auto-title that landed while one was in flight, both arrive as this prop.
  useEffect(() => {
    setPendingTitle(null);
  }, [title]);

  const startRename = useCallback(() => {
    setDraft(pendingTitle ?? title);
    setIsRenaming(true);
  }, [pendingTitle, title]);

  const commitRename = useCallback(() => {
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

  const displayedTitle = pendingTitle ?? title;
  const { t } = useUiTranslation('chat');
  const titleLimitId = useId();
  const atTitleLimit = isRenaming && draft.length >= CONVERSATION_TITLE_MAX_LENGTH;

  return (
    <div className="flex min-w-0 flex-1 items-center justify-start">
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
          aria-label="Rename conversation"
          value={draft}
          maxLength={CONVERSATION_TITLE_MAX_LENGTH}
          aria-describedby={atTitleLimit ? titleLimitId : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (isImeComposingKey(e.nativeEvent)) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              commitRename();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setIsRenaming(false);
            }
          }}
          className="w-[240px] max-w-full rounded-md border border-[var(--chat-border-strong)] bg-[var(--chat-surface-base)] px-2 py-0.5 text-start text-sm font-medium text-[var(--chat-text-primary)] outline-none focus:ring-2 focus:ring-focus-ring"
        />
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Conversation options"
              className="flex min-w-0 items-center gap-2.5 h-8 rounded-md px-2 text-sm font-medium text-foreground transition-colors hover:bg-accent data-[state=open]:bg-accent outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <span className="truncate">{displayedTitle}</span>
              {agiWork && (
                <span className="shrink-0 whitespace-pre text-[var(--chat-text-muted)]">
                  {AGI_WORK_TITLE_SUFFIX}
                </span>
              )}
              <MoreHorizontal
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuItem onSelect={() => startRename()}>
              <Pencil className="me-2 h-4 w-4" />
              Rename
            </DropdownMenuItem>
            {onEditInstructions && (
              <DropdownMenuItem onSelect={() => onEditInstructions()}>
                <FileText className="me-2 h-4 w-4" />
                {hasInstructions ? 'Edit chat instructions' : 'Add chat instructions'}
              </DropdownMenuItem>
            )}
            {onMoveToProject && (projects.length > 0 || projectId) && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Folder className="me-2 h-4 w-4" />
                  {projectId ? 'Change project' : 'Move to project'}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-64 overflow-y-auto">
                  {projects.map((p) => (
                    <DropdownMenuItem
                      key={p.id}
                      disabled={p.id === projectId}
                      onSelect={() => onMoveToProject(p.id)}
                    >
                      <span className="truncate">{p.name}</span>
                    </DropdownMenuItem>
                  ))}
                  {projectId && (
                    <>
                      {projects.length > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuItem onSelect={() => onMoveToProject(null)}>
                        <Minus className="me-2 h-4 w-4" />
                        Remove from project
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {/*
              Share also has a header button, which a phone hides: at 320px the
              header's two fixed groups left the title 24px of a 255px name.
              The action has to keep a home before the button can go.
            */}
            {onShare && (
              <DropdownMenuItem onSelect={() => onShare()}>
                <Share2 className="me-2 h-4 w-4" />
                Share…
              </DropdownMenuItem>
            )}
            {onPrint && (
              <DropdownMenuItem onSelect={() => onPrint()}>
                <Printer className="me-2 h-4 w-4" />
                Print
              </DropdownMenuItem>
            )}
            {onExport && (
              <DropdownMenuItem onSelect={() => onExport()}>
                <Download className="me-2 h-4 w-4" />
                Export…
              </DropdownMenuItem>
            )}
            {onCopyMarkdown && (
              <DropdownMenuItem onSelect={() => onCopyMarkdown()}>
                <Copy className="me-2 h-4 w-4" />
                Copy as Markdown
              </DropdownMenuItem>
            )}
            {onFork && (
              <DropdownMenuItem onSelect={() => onFork()}>
                <GitFork className="me-2 h-4 w-4" />
                Duplicate as branch
              </DropdownMenuItem>
            )}
            {/* Without these the archive is one-way from the conversation
                itself: the sidebar hides an archived row behind its archive
                filter, so the only surface still showing the conversation had
                no way to bring it back. */}
            {onArchiveToggle && (
              <DropdownMenuItem onSelect={() => onArchiveToggle()}>
                {archived ? (
                  <ArchiveRestore className="me-2 h-4 w-4" />
                ) : (
                  <Archive className="me-2 h-4 w-4" />
                )}
                {archived ? 'Unarchive' : 'Archive'}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-danger-text focus:text-danger-text"
              onSelect={() => onDelete()}
            >
              <Trash2 className="me-2 h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
