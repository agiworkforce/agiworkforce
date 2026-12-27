'use client';

import { memo, useCallback, useRef, useState, type MouseEvent } from 'react';
import {
  X,
  ChevronDown,
  ChevronUp,
  FileText,
  FileSpreadsheet,
  FileCode,
  File as FileIcon,
} from '@agiworkforce/icons';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@shared/lib/utils';
import type { AttachmentPreview as AttachmentPreviewData } from '@features/chat/hooks/use-attachments';
import type { ManagedCloudChatAttachmentUploadPhase } from '@agiworkforce/cloud-contracts';

export interface AttachmentUploadVisualStatus {
  phase: ManagedCloudChatAttachmentUploadPhase | 'ready';
  error?: string;
  retryable?: boolean;
}

interface AttachmentPreviewProps {
  previews: AttachmentPreviewData[];
  onRemove: (index: number) => void;
  /** Takes the focus when the card a key removed was the last one. */
  onLastRemovedByKey?: () => void;
  statuses?: ReadonlyArray<AttachmentUploadVisualStatus | undefined>;
  onRetry?: (index: number) => void;
  disableRemove?: boolean;
  numberImages?: boolean;
  className?: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface DocumentKind {
  Icon: typeof FileIcon;
  label: string;
}

const PDF_KIND: DocumentKind = { Icon: FileText, label: 'PDF' };
const SPREADSHEET_KIND: DocumentKind = { Icon: FileSpreadsheet, label: 'Spreadsheet' };
const CODE_KIND: DocumentKind = { Icon: FileCode, label: 'Code' };
const DOCUMENT_KIND: DocumentKind = { Icon: FileText, label: 'Document' };
const TEXT_KIND: DocumentKind = { Icon: FileText, label: 'Text' };
const PRESENTATION_KIND: DocumentKind = { Icon: FileIcon, label: 'Presentation' };
const FILE_KIND: DocumentKind = { Icon: FileIcon, label: 'File' };

function documentKind(mimeType: string): DocumentKind {
  if (mimeType === 'application/pdf') return PDF_KIND;
  if (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    mimeType === 'text/csv' ||
    mimeType === 'text/tab-separated-values'
  ) {
    return SPREADSHEET_KIND;
  }
  if (
    mimeType.includes('javascript') ||
    mimeType.includes('typescript') ||
    mimeType.includes('json') ||
    mimeType.includes('html') ||
    mimeType.includes('css') ||
    mimeType.includes('/xml') ||
    mimeType.includes('+xml')
  ) {
    return CODE_KIND;
  }
  if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) {
    return PRESENTATION_KIND;
  }
  if (mimeType.includes('wordprocessing') || mimeType === 'application/msword') {
    return DOCUMENT_KIND;
  }
  if (mimeType.startsWith('text/')) return TEXT_KIND;
  return FILE_KIND;
}

const IMAGE_ORDER_PREFIX = 'Image ';
const IMAGE_LABEL = 'Image';
const ATTACHMENT_CLASS =
  'relative flex min-h-12 max-w-60 shrink-0 items-center gap-2 rounded-lg border border-border bg-card py-1 pe-2 ps-1.5';
const DOCUMENT_CHIP_LIMIT = 4;
const SHOW_ALL_LABEL = 'Show all attachments';
const SHOW_FEWER_LABEL = 'Show fewer attachments';

const itemVariants = {
  initial: { opacity: 0, scale: 0.8, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.8, y: 8 },
};

/** A click a key made; the button it was made on had the focus. */
export function clickedByKey(event: MouseEvent<HTMLElement>): boolean {
  return event.detail === 0;
}

type ButtonRef = (url: string, button: HTMLButtonElement | null) => void;

function RemoveButton({
  url,
  buttonRef,
  onClick,
  label,
  disabled = false,
}: {
  url: string;
  buttonRef: ButtonRef;
  onClick: (byKey: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const ref = useCallback(
    (button: HTMLButtonElement | null) => buttonRef(url, button),
    [buttonRef, url],
  );
  return (
    <button
      ref={ref}
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick(clickedByKey(e));
      }}
      className={cn(
        // The pseudo-element gives a finger a 40px target around the 24px button.
        'relative flex h-6 min-h-6 w-6 shrink-0 items-center justify-center rounded-md',
        "before:absolute before:-inset-2 before:content-['']",
        'text-muted-foreground transition-colors duration-instant hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        disabled && 'cursor-not-allowed opacity-50',
      )}
      aria-label={label}
      disabled={disabled}
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function removeLabel(fileName: string, status?: AttachmentUploadVisualStatus): string {
  const inFlight =
    status?.phase === 'preparing' || status?.phase === 'uploading' || status?.phase === 'verifying';
  return inFlight ? `Cancel upload of ${fileName}` : `Remove ${fileName}`;
}

function uploadPending(
  status: AttachmentUploadVisualStatus | undefined,
): status is AttachmentUploadVisualStatus {
  return status !== undefined && status.phase !== 'ready' && status.phase !== 'complete';
}

function UploadStatus({
  fileName,
  status,
  onRetry,
}: {
  fileName: string;
  status?: AttachmentUploadVisualStatus;
  onRetry?: (byKey: boolean) => void;
}) {
  if (!uploadPending(status)) return null;
  if (status.phase === 'failed') {
    return (
      <div className="flex min-w-0 items-center gap-1.5" role="alert">
        <span className="truncate text-caption text-destructive-text" title={status.error}>
          {status.retryable === false && status.error ? status.error : 'Upload failed'}
        </span>
        {onRetry && status.retryable !== false ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRetry(clickedByKey(event));
            }}
            className="relative min-h-0 shrink-0 rounded-sm text-caption font-semibold text-[var(--chat-accent-primary-text)] underline underline-offset-2 before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']"
            aria-label={`Retry upload for ${fileName}`}
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  }
  const label =
    status.phase === 'verifying'
      ? 'Verifying…'
      : status.phase === 'uploading'
        ? 'Uploading…'
        : 'Preparing…';
  return (
    <div
      className="truncate text-caption text-muted-foreground"
      role="progressbar"
      aria-label={`${label.replace('…', '')} ${fileName}`}
      aria-valuetext={label}
    >
      {label}
    </div>
  );
}

function ImageThumbnail({
  preview,
  index,
  order,
  buttonRef,
  onRemove,
  status,
  onRetry,
  disableRemove,
}: {
  preview: AttachmentPreviewData;
  index: number;
  order?: number;
  buttonRef: ButtonRef;
  onRemove: (index: number, byKey: boolean) => void;
  status?: AttachmentUploadVisualStatus;
  onRetry?: (index: number, byKey: boolean) => void;
  disableRemove?: boolean;
}) {
  return (
    <motion.div
      layout
      variants={itemVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={{ duration: 0.15, ease: 'easeOut' }}
      className={ATTACHMENT_CLASS}
    >
      <div
        className="relative h-9 w-9 shrink-0 overflow-hidden rounded-md bg-background"
        title={`${preview.file.name}, ${formatSize(preview.file.size)}`}
      >
        <img
          src={preview.url}
          alt={preview.file.name}
          className="h-full w-full object-contain"
          draggable={false}
        />
        {order !== undefined && (
          <span
            data-testid="attachment-order"
            className="absolute bottom-0 start-0 flex h-4 min-w-4 items-center justify-center rounded-compact bg-background px-1 text-caption font-semibold tabular-nums text-foreground"
          >
            <span className="sr-only">{IMAGE_ORDER_PREFIX}</span>
            {order}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div
          className="truncate text-xs font-medium text-foreground"
          data-testid="attachment-image-name"
          title={preview.file.name}
        >
          <span aria-hidden="true">{middleTruncateFileName(preview.file.name, 16)}</span>
          <span className="sr-only">{preview.file.name}</span>
        </div>
        {uploadPending(status) ? (
          <UploadStatus
            fileName={preview.file.name}
            status={status}
            onRetry={onRetry ? (byKey) => onRetry(index, byKey) : undefined}
          />
        ) : (
          <div className="truncate text-caption text-muted-foreground">
            {`${IMAGE_LABEL}, ${formatSize(preview.file.size)}`}
          </div>
        )}
      </div>
      <RemoveButton
        url={preview.url}
        buttonRef={buttonRef}
        onClick={(byKey) => onRemove(index, byKey)}
        label={removeLabel(preview.file.name, status)}
        disabled={disableRemove}
      />
    </motion.div>
  );
}

function DocumentChip({
  preview,
  index,
  buttonRef,
  onRemove,
  status,
  onRetry,
  disableRemove,
}: {
  preview: AttachmentPreviewData;
  index: number;
  buttonRef: ButtonRef;
  onRemove: (index: number, byKey: boolean) => void;
  status?: AttachmentUploadVisualStatus;
  onRetry?: (index: number, byKey: boolean) => void;
  disableRemove?: boolean;
}) {
  const { Icon, label: kindLabel } = documentKind(preview.file.type);
  const name = preview.file.name;
  const displayName = middleTruncateFileName(name, 20);

  return (
    <motion.div
      layout
      variants={itemVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={{ duration: 0.15, ease: 'easeOut' }}
      className={ATTACHMENT_CLASS}
    >
      <Icon className="ms-1.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium text-foreground" title={name}>
          {displayName}
        </div>
        {uploadPending(status) ? (
          <UploadStatus
            fileName={name}
            status={status}
            onRetry={onRetry ? (byKey) => onRetry(index, byKey) : undefined}
          />
        ) : (
          <div className="truncate text-caption text-muted-foreground">
            {`${kindLabel}, ${formatSize(preview.file.size)}`}
          </div>
        )}
      </div>
      <RemoveButton
        url={preview.url}
        buttonRef={buttonRef}
        onClick={(byKey) => onRemove(index, byKey)}
        label={removeLabel(name, status)}
        disabled={disableRemove}
      />
    </motion.div>
  );
}

function AttachmentPreviewComponent({
  previews,
  onRemove,
  onLastRemovedByKey,
  statuses,
  onRetry,
  disableRemove,
  numberImages = false,
  className,
}: AttachmentPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const removeButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const buttonRef = useCallback<ButtonRef>((url, button) => {
    if (button) removeButtonsRef.current.set(url, button);
    else removeButtonsRef.current.delete(url);
  }, []);
  if (previews.length === 0) return null;

  // The pressed button goes with its card, so the focus moves on before it does.
  const removeCard = (index: number, byKey: boolean) => {
    if (byKey) {
      const next = [...previews.slice(index + 1), ...previews.slice(0, index).reverse()]
        .map((preview) => removeButtonsRef.current.get(preview.url))
        .find((button) => button !== undefined);
      if (next) next.focus();
      else onLastRemovedByKey?.();
    }
    onRemove(index);
  };
  const retryCard = onRetry
    ? (index: number, byKey: boolean) => {
        if (byKey) removeButtonsRef.current.get(previews[index]?.url ?? '')?.focus();
        onRetry(index);
      }
    : undefined;
  const imageOrder = new Map<number, number>();
  if (numberImages) {
    previews.forEach((preview, index) => {
      if (preview.type === 'image') imageOrder.set(index, imageOrder.size + 1);
    });
  }

  const documentIndexes = previews.flatMap((preview, index) =>
    preview.type === 'image' ? [] : [index],
  );
  const collapsible = documentIndexes.length > DOCUMENT_CHIP_LIMIT;
  const overflowIndexes = new Set(documentIndexes.slice(DOCUMENT_CHIP_LIMIT));
  const overflowFailed = [...overflowIndexes].some(
    (index) => statuses?.[index]?.phase === 'failed',
  );
  const showingAll = !collapsible || expanded || overflowFailed;

  return (
    <div className={cn('flex flex-wrap items-center gap-2 pb-2', className)}>
      <AnimatePresence mode="popLayout">
        {previews.map((preview, index) =>
          !showingAll && overflowIndexes.has(index) ? null : preview.type === 'image' ? (
            <ImageThumbnail
              key={preview.url}
              preview={preview}
              index={index}
              order={imageOrder.get(index)}
              buttonRef={buttonRef}
              onRemove={removeCard}
              status={statuses?.[index]}
              onRetry={retryCard}
              disableRemove={disableRemove}
            />
          ) : (
            <DocumentChip
              key={preview.url}
              preview={preview}
              index={index}
              buttonRef={buttonRef}
              onRemove={removeCard}
              status={statuses?.[index]}
              onRetry={retryCard}
              disableRemove={disableRemove}
            />
          ),
        )}
      </AnimatePresence>
      {collapsible && !overflowFailed && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          {expanded ? SHOW_FEWER_LABEL : SHOW_ALL_LABEL}
          {expanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      )}
    </div>
  );
}

export const AttachmentPreview = memo(AttachmentPreviewComponent);
AttachmentPreview.displayName = 'AttachmentPreview';

/**
 * D-6: shorten a file name in the middle so its extension stays readable
 * ("quarterly-…-final.pdf"); the full name is in the chip's tooltip.
 */
export function middleTruncateFileName(name: string, max: number): string {
  const chars = Array.from(name);
  if (chars.length <= max) return name;
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && name.length - dot <= 8 ? name.slice(dot) : '';
  const tail = Math.max(Array.from(extension).length + 4, Math.floor((max - 1) / 3));
  const head = Math.max(1, max - 1 - tail);
  return `${chars.slice(0, head).join('')}…${chars.slice(chars.length - tail).join('')}`;
}
