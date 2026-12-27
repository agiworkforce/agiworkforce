import type { LucideIcon } from 'lucide-react';
import { cn } from '@shared/lib/utils';

const COUNT_LIMIT = 99;

interface HeaderCountButtonProps {
  icon: LucideIcon;
  label: string;
  title: string;
  open: boolean;
  count?: number;
  onToggle: () => void;
}

export function HeaderCountButton({
  icon: Icon,
  label,
  title,
  open,
  count = 0,
  onToggle,
}: HeaderCountButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        'inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-md px-2 text-sm transition-colors motion-reduce:transition-none',
        open
          ? 'bg-[var(--chat-surface-selected)] text-foreground'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
      aria-label={label}
      title={title}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {count > 0 && !open && (
        <span className="tabular-nums">{count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : count}</span>
      )}
    </button>
  );
}
