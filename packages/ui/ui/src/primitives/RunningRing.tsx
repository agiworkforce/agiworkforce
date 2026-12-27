import { cn } from '../cn';

/** The one mark for work in progress, drawn beside the words that name it. */
export function RunningRing({ className }: { className?: string }) {
  return (
    <span
      data-running-ring=""
      aria-hidden="true"
      className={cn(
        'block h-3 w-3 shrink-0 animate-spin rounded-full border-[1.5px] border-[var(--chat-border-strong)] border-t-foreground',
        className,
      )}
    />
  );
}
