'use client';

import { Download, FileText } from 'lucide-react';
import { formatDeliverableTypeLine, formatGeneratedFileByteCount } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { safeOpenTarget } from '@shared/lib/safe-open-target';

export const DELIVERABLE_DOWNLOAD_ACTION = 'Download';

const DETAIL_SEPARATOR = ', ';
const CARD_CLASS =
  'flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg border border-border bg-card px-3 py-2';

export interface DeliverableCardProps {
  name: string;
  uri: string;
  kind?: string | null;
  mimeType?: string | null;
  byteCount?: number | null;
  className?: string;
}

export function DeliverableCard({
  name,
  uri,
  kind,
  mimeType,
  byteCount,
  className,
}: DeliverableCardProps) {
  const typeLine = [
    formatDeliverableTypeLine({ kind, fileName: name, mimeType }),
    formatGeneratedFileByteCount(byteCount),
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);
  const href = safeOpenTarget(uri);
  const details = (
    <>
      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-foreground">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{typeLine}</span>
      </span>
    </>
  );

  if (!href) {
    return (
      <div data-testid="deliverable-card" className={cn(CARD_CLASS, className)}>
        {details}
      </div>
    );
  }

  return (
    <a
      data-testid="deliverable-card"
      href={href}
      download={name}
      title={`${DELIVERABLE_DOWNLOAD_ACTION} ${name}`}
      className={cn(
        CARD_CLASS,
        'no-underline transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
        className,
      )}
    >
      {details}
      <span className="flex shrink-0 items-center text-muted-foreground">
        <Download className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{DELIVERABLE_DOWNLOAD_ACTION}</span>
      </span>
    </a>
  );
}
