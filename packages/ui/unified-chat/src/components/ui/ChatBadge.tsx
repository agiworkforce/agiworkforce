import type { HTMLAttributes } from 'react';
import { Badge } from '@agiworkforce/ui';
import { cn } from '../../lib/utils';

interface ChatBadgeProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'result' | 'script' | 'file' | 'byok' | 'local';
}

export function ChatBadge({ className, variant = 'default', ...props }: ChatBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'border-transparent px-2 py-0.5 text-caption font-medium',
        {
          'bg-[var(--chat-surface-hover)] text-[var(--chat-text-secondary)]': variant === 'default',
          'bg-[var(--chat-surface-hover)] text-[var(--chat-success-text)]': variant === 'result',
          'bg-[var(--chat-surface-hover)] text-[var(--chat-badge-neutral)]':
            variant === 'script' || variant === 'file',
          'bg-[var(--chat-surface-hover)] text-[var(--chat-accent-primary-text)]':
            variant === 'byok',
          'bg-[var(--chat-surface-hover)] text-[var(--chat-info-text)]': variant === 'local',
        },
        className,
      )}
      {...props}
    />
  );
}
