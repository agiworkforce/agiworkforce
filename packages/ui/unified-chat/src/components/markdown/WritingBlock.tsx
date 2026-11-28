import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Maximize2, SquarePen, X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Textarea,
  useUiTranslation,
  useConfirmAction,
} from '@agiworkforce/ui';
import { cn } from '../../lib/utils';
import {
  RICH_BLOCK_ACTION_CLASS,
  RICH_BLOCK_ICON_ACTION_CLASS,
  RichBlockCard,
  useRichBlockCopy,
  type RichBlockCopyState,
} from './RichBlockCard';
import { useRichBlockEdit } from './RichBlockEdit';
import { useAutoHeight } from './useAutoHeight';
import { summarizeWritingChange, useWritingLineage } from './writingLineage';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';

interface WritingBlockProps {
  source: string;
  streaming: boolean;
  renderBody: (text: string) => React.ReactNode;
  kind?: string;
  label?: string;
  inline?: boolean;
}

function CopyButton({
  copyState,
  onCopy,
  labels,
}: {
  copyState: RichBlockCopyState;
  onCopy: () => void;
  labels: { idle: string; copied: string; failed: string; text: string; copiedText: string };
}) {
  const label =
    copyState === 'copied' ? labels.copied : copyState === 'failed' ? labels.failed : labels.idle;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onCopy}
      className={RICH_BLOCK_ACTION_CLASS}
      aria-label={label}
    >
      {copyState === 'copied' ? (
        <Check className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Copy className="h-4 w-4" aria-hidden="true" />
      )}
      {copyState === 'copied' ? labels.copiedText : labels.text}
    </Button>
  );
}

export function WritingBlock({
  source,
  streaming,
  renderBody,
  kind = 'writing',
  label: labelOverride,
  inline = false,
}: WritingBlockProps) {
  const { t } = useUiTranslation('chat');
  const editorId = useId();
  const inlineId = useId();
  const [edited, setEdited] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [viewedVersion, setViewedVersion] = useState<number | null>(null);
  const [earlierShown, setEarlierShown] = useState(false);
  const { confirm, dialog: discardDialog } = useConfirmAction();
  const { copyState, copy } = useRichBlockCopy();
  const { save, saving, error: saveError, canPersist } = useRichBlockEdit();
  const lineage = useWritingLineage(streaming ? '' : source);
  const latestVersion = lineage ? lineage.versions.length - 1 : 0;
  const isLatest = !lineage || lineage.index === latestVersion;
  const versionShown = lineage && isLatest ? (viewedVersion ?? latestVersion) : null;
  const viewingEarlierVersion =
    lineage !== null && versionShown !== null && versionShown < latestVersion;
  const baseText =
    lineage && versionShown !== null ? (lineage.versions[versionShown] ?? source) : source;
  const text = edited ?? baseText;
  const dirty = edited !== null && edited !== baseText;
  const inlineEditorRef = useAutoHeight(inline || editing ? text : '');
  const editTriggerRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (editing) inlineEditorRef.current?.focus();
  }, [editing, inlineEditorRef]);

  if (!streaming && source.trim() === '' && edited === null) return null;

  const label = labelOverride ?? t('richBlock.writing', 'Writing');
  const copyLabels = {
    idle:
      kind === 'prompt'
        ? t('answerSurface.copyPrompt', 'Copy full prompt')
        : t('richBlock.copyWriting', 'Copy this text'),
    copied: t('richBlock.writingCopied', 'Text copied'),
    failed: t('richBlock.copyFailed', 'Copy failed, clipboard unavailable'),
    text: t('richBlock.copy', 'Copy'),
    copiedText: t('richBlock.copied', 'Copied'),
  };
  const expandLabel = t('richBlock.expandWriting', 'Open larger to read and edit');
  const closeLabel = t('richBlock.closeWriting', 'Close expanded text');
  const copyButton = (
    <CopyButton copyState={copyState} onCopy={() => void copy(text)} labels={copyLabels} />
  );

  const failedStatus =
    copyState === 'failed' || saveError ? (
      <p role="status" className="px-5 py-3 text-sm leading-6 text-[var(--chat-destructive-text)]">
        {saveError
          ? t(
              'richBlock.saveFailed',
              'Changes could not be saved. Your draft is kept here; try again.',
            )
          : copyLabels.failed}
      </p>
    ) : null;

  const cancelEdit = () => {
    if (!dirty) {
      setEditing(false);
      requestAnimationFrame(() => editTriggerRef.current?.focus());
      return;
    }
    confirm({
      title: t('richBlock.discardTitle', 'Discard unsaved changes?'),
      description: t(
        'richBlock.discardDescription',
        'Your unsaved changes to this draft will be lost.',
      ),
      confirmLabel: t('richBlock.discardChanges', 'Discard changes'),
      cancelLabel: t('richBlock.keepEditing', 'Keep editing'),
      onConfirm: () => {
        setEdited(null);
        setEditing(false);
        requestAnimationFrame(() => editTriggerRef.current?.focus());
      },
    });
  };
  const cancelOnEscape = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || !editing || saving || isImeComposingKey(event)) return;
    event.preventDefault();
    event.stopPropagation();
    cancelEdit();
  };

  if (lineage && !isLatest && !earlierShown && !editing) {
    return (
      <RichBlockCard
        kind={kind}
        label={t('richBlock.earlierVersion', '{{label}}, earlier version', { label })}
        actions={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={RICH_BLOCK_ACTION_CLASS}
            onClick={() => setEarlierShown(true)}
          >
            {t('richBlock.showEarlier', 'Show')}
          </Button>
        }
      >
        {null}
      </RichBlockCard>
    );
  }

  const versionCount = lineage ? lineage.versions.length : 0;
  const previousVersionText =
    lineage && versionShown !== null && versionShown > 0
      ? lineage.versions[versionShown - 1]
      : undefined;
  const change =
    previousVersionText !== undefined
      ? summarizeWritingChange(previousVersionText, baseText)
      : null;
  const versionControls =
    lineage && versionShown !== null ? (
      <span className="flex items-center gap-0.5" data-writing-versions="">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={RICH_BLOCK_ICON_ACTION_CLASS}
          aria-label={t('richBlock.previousVersion', 'Previous version')}
          disabled={versionShown === 0 || editing || dirty}
          onClick={() => setViewedVersion(versionShown - 1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span className="text-xs tabular-nums text-[var(--chat-text-secondary)]">
          {t('richBlock.versionOf', 'Version {{current}} of {{total}}', {
            current: versionShown + 1,
            total: versionCount,
          })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={RICH_BLOCK_ICON_ACTION_CLASS}
          aria-label={t('richBlock.nextVersion', 'Next version')}
          disabled={versionShown === latestVersion || editing || dirty}
          onClick={() => setViewedVersion(versionShown + 1)}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </span>
    ) : null;
  const changeSummary = change ? (
    <p
      data-writing-change=""
      className="px-5 pb-1 text-xs leading-5 text-[var(--chat-text-secondary)]"
    >
      {t(
        'richBlock.changeSummary',
        'Updated: {{changed}} of {{total}} paragraphs changed, {{before}} to {{after}} words',
        {
          changed: change.changedParagraphs,
          total: change.totalParagraphs,
          before: change.wordsBefore,
          after: change.wordsAfter,
        },
      )}
    </p>
  ) : null;

  return (
    <RichBlockCard
      kind={kind}
      label={label}
      status={
        <>
          {failedStatus}
          {changeSummary}
        </>
      }
      actions={
        streaming ? null : (
          <>
            {versionControls}
            {copyButton}
            {viewingEarlierVersion ? null : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={RICH_BLOCK_ACTION_CLASS}
                aria-label={t('richBlock.editWriting', 'Edit text')}
                ref={editTriggerRef}
                onClick={() => setEditing(true)}
              >
                <SquarePen className="h-4 w-4" aria-hidden="true" />
                {t('richBlock.edit', 'Edit')}
              </Button>
            )}
            {lineage && !isLatest ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={RICH_BLOCK_ACTION_CLASS}
                onClick={() => setEarlierShown(false)}
              >
                {t('richBlock.hideEarlier', 'Hide')}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setExpanded(true)}
              className={RICH_BLOCK_ICON_ACTION_CLASS}
              aria-label={expandLabel}
              title={expandLabel}
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        )
      }
    >
      {inline || editing ? (
        <label className="block px-5 py-3" htmlFor={inlineId}>
          <span className="sr-only">{label}</span>
          <Textarea
            id={inlineId}
            ref={inlineEditorRef}
            value={text}
            readOnly={streaming || saving}
            onChange={(event) => setEdited(event.target.value)}
            onKeyDown={cancelOnEscape}
            className="min-h-24 w-full resize-none overflow-hidden border-[var(--chat-border)] bg-transparent text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] [font-weight:var(--chat-type-body-weight)] text-[var(--chat-text-primary)] focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-0"
          />
        </label>
      ) : (
        <div data-rich-block-body="" className="px-5 pb-4 pt-2 text-[var(--chat-text-primary)]">
          {renderBody(text)}
        </div>
      )}
      {(dirty || editing) && !streaming ? (
        <div
          className="flex flex-wrap items-center gap-2 border-t border-[var(--chat-border-subtle)] px-5 py-3"
          onKeyDown={cancelOnEscape}
        >
          {canPersist ? (
            <Button
              type="button"
              size="sm"
              disabled={!dirty || saving}
              onClick={() =>
                void save(text).then((saved) => {
                  if (saved) {
                    setEditing(false);
                  }
                })
              }
            >
              {saving
                ? t('richBlock.saving', 'Saving…')
                : t('richBlock.saveChanges', 'Save changes')}
            </Button>
          ) : dirty ? (
            <p className="text-xs text-[var(--chat-text-secondary)]">
              {t('richBlock.temporaryEdits', 'Edits are temporary in this view.')}
            </p>
          ) : null}
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancelEdit}>
            {t('richBlock.cancelEdit', 'Cancel')}
          </Button>
        </div>
      ) : null}
      {discardDialog}
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent
          hideCloseButton
          disableAnimation
          aria-describedby={undefined}
          className="inset-4 mx-auto flex w-auto max-w-4xl max-h-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border border-[var(--chat-border)] bg-[var(--chat-bg)] p-0 backdrop-blur-none"
        >
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--chat-border-subtle)] py-2 ps-5 pe-2">
            <DialogTitle className="min-w-0 text-sm font-medium text-[var(--chat-text-primary)]">
              {label}
            </DialogTitle>
            <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
              {copyButton}
              {dirty && canPersist ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void save(text).then((saved) => {
                      if (saved) setExpanded(false);
                    })
                  }
                >
                  {saving
                    ? t('richBlock.saving', 'Saving…')
                    : t('richBlock.saveChanges', 'Save changes')}
                </Button>
              ) : null}
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={RICH_BLOCK_ICON_ACTION_CLASS}
                  aria-label={closeLabel}
                  title={closeLabel}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DialogClose>
            </div>
          </div>
          {failedStatus}
          <label htmlFor={editorId} className="sr-only">
            {t('richBlock.editWriting', 'Edit text')}
          </label>
          <Textarea
            id={editorId}
            value={text}
            readOnly={streaming || saving}
            onChange={(event) => setEdited(event.target.value)}
            className={cn(
              'min-h-0 flex-1 resize-none overflow-auto overscroll-contain rounded-none border-0 bg-transparent',
              'mx-auto w-full max-w-3xl px-5 py-5 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] [font-weight:var(--chat-type-body-weight)] text-[var(--chat-text-primary)]',
              'shadow-none focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-0',
            )}
          />
        </DialogContent>
      </Dialog>
    </RichBlockCard>
  );
}
