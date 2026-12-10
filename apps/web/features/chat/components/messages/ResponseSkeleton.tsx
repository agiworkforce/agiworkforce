import { Skeleton } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';

const LINE_WIDTHS = ['w-full', 'w-4/5', 'w-3/5'] as const;

export function ResponseSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" data-testid="response-skeleton" className={cn(className)}>
      {LINE_WIDTHS.map((width) => (
        <div
          key={width}
          className="flex h-[calc(var(--chat-type-body-size)*var(--chat-type-body-height))] items-center"
        >
          <Skeleton className={cn('h-3.5 rounded-compact', width)} />
        </div>
      ))}
    </div>
  );
}
