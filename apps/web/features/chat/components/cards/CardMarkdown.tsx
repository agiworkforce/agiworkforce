'use client';

import { MarkdownContent } from '@agiworkforce/unified-chat';
import { cn } from '@shared/lib/utils';

export function CardMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div
      data-testid="card-markdown"
      className={cn(
        'min-w-0 [&_p]:my-0 [&_p+p]:mt-2 [&_ul]:my-1 [&_ol]:my-1 [&>div]:my-0',
        className,
      )}
    >
      <MarkdownContent content={text} />
    </div>
  );
}
