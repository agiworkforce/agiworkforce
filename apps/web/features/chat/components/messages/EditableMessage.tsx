'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, X } from '@agiworkforce/icons';
import { Button } from '@agiworkforce/ui';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { cn } from '@shared/lib/utils';

export interface EditableMessageProps {
  message: { id: string; content: string };
  onSave: (newContent: string) => void;
  onCancel: () => void;
  maxLength?: number;
  className?: string;
}

export function EditableMessage({
  message,
  onSave,
  onCancel,
  maxLength = 20000,
  className,
}: EditableMessageProps) {
  const [content, setContent] = useState(message.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isSaving, setIsSaving] = useState(false);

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
    if (textarea) {
      textarea.focus();
      textarea.setSelectionRange(content.length, content.length);
    }
    adjustHeight();
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = useCallback(() => {
    const trimmed = content.trim();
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

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (e.target.value.length <= maxLength) {
        setContent(e.target.value);
      }
    },
    [maxLength],
  );

  const hasChanges = content.trim() !== message.content.trim();
  const isNearLimit = content.length > maxLength * 0.9;

  return (
    <div className={cn('w-full space-y-2', className)}>
      <textarea
        ref={textareaRef}
        value={content}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder="Edit your message..."
        disabled={isSaving}
        className={cn(
          'w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm',
          'placeholder:text-muted-foreground',
          'focus:outline-none focus:ring-2 focus:ring-focus-ring/50 focus:border-primary/50',
          'border-border transition-[border-color,box-shadow] duration-quick',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'min-h-[60px] max-h-[400px]',
        )}
      />

      {/* Footer: hints and action buttons */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {isNearLimit && (
            <span className="tabular-nums text-warning-text">
              {content.length.toLocaleString()} / {maxLength.toLocaleString()}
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
            disabled={isSaving || !content.trim()}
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
