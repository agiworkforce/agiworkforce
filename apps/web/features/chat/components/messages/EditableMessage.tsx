'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH } from '@agiworkforce/cloud-contracts';
import { Check, X } from '@agiworkforce/icons';
import { Button, useUiTranslation } from '@agiworkforce/ui';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { cn } from '@shared/lib/utils';

export interface EditableMessageProps {
  message: { id: string; content: string };
  /** Text an earlier mount of this editor left behind; it does not take the focus back. */
  draft?: string;
  onDraftChange?: (draft: string) => void;
  onSave: (newContent: string) => void;
  onCancel: () => void;
  className?: string;
}

export function EditableMessage({
  message,
  draft,
  onDraftChange,
  onSave,
  onCancel,
  className,
}: EditableMessageProps) {
  const [content, setContent] = useState(draft ?? message.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const tooLongId = useId();
  const { t } = useUiTranslation('chat');
  const overLimit = content.trim().length - MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH;
  const tooLong = overLimit > 0;

  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const newHeight = Math.min(Math.max(textarea.scrollHeight, 60), 400);
    textarea.style.height = `${newHeight}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [content, adjustHeight]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea && draft === undefined) {
      textarea.focus();
      textarea.setSelectionRange(content.length, content.length);
    }
    adjustHeight();
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = useCallback(() => {
    const trimmed = content.trim();
    if (trimmed.length > MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH) return;
    if (!trimmed || trimmed === message.content.trim()) {
      onCancel();
      return;
    }
    setIsSaving(true);
    onSave(trimmed);
  }, [content, message.content, onSave, onCancel]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (isImeComposingKey(e.nativeEvent)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    },
    [handleSave, onCancel],
  );

  const hasChanges = content.trim() !== message.content.trim();
  const isNearLimit = content.length > MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH * 0.9;

  return (
    <div className={cn('w-full space-y-2', className)}>
      <textarea
        ref={textareaRef}
        value={content}
        onChange={(event) => {
          setContent(event.target.value);
          onDraftChange?.(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        placeholder="Edit your message..."
        disabled={isSaving}
        aria-invalid={tooLong || undefined}
        aria-describedby={tooLong ? tooLongId : undefined}
        className={cn(
          'w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm',
          'placeholder:text-muted-foreground',
          'focus:outline-none focus:ring-2 focus:ring-focus-ring/50 focus:border-primary/50',
          'border-border transition-[border-color,box-shadow] duration-quick',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'min-h-[60px] max-h-[400px]',
        )}
      />

      {tooLong ? (
        <p id={tooLongId} role="alert" className="text-sm text-danger-text">
          {t(
            'editMessageTooLong',
            'Too long by {{over}}. A message can hold {{limit}} characters. Shorten it to save.',
            {
              over: overLimit.toLocaleString(),
              limit: MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH.toLocaleString(),
            },
          )}
        </p>
      ) : null}

      {/* Footer: hints and action buttons */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {isNearLimit && !tooLong && (
            <span className="tabular-nums text-warning-text">
              {content.length.toLocaleString()} /{' '}
              {MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH.toLocaleString()}
            </span>
          )}
          <span className="max-sm:hidden pointer-coarse:hidden">
            <kbd className="rounded-compact border border-border bg-muted px-1 py-0.5 font-mono text-caption">
              {typeof navigator !== 'undefined' && navigator.platform?.includes('Mac')
                ? '\u2318'
                : 'Ctrl'}
              +Enter
            </kbd>{' '}
            to save
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={isSaving}
            className="h-8 gap-1.5 text-xs"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || tooLong || !content.trim()}
            className={cn('h-8 gap-1.5 text-xs', hasChanges && 'ring-2 ring-primary/30')}
          >
            <Check className="h-3.5 w-3.5" />
            {isSaving ? 'Saving...' : 'Save & Retry'}
          </Button>
        </div>
      </div>
    </div>
  );
}
