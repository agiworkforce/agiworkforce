'use client';

import { Gauge, X } from 'lucide-react';
import { Button, NoticeCard } from '@agiworkforce/ui';
import type { ManagedUsageWarning } from '@agiworkforce/types';
import { cn } from '../lib/utils';
import { useBrowserActivity } from '../hooks/useBrowserActivity';
import { ComposerNoticeBar } from './ComposerNoticeBar';

export interface UsageWarningBannerProps {
  warning: ManagedUsageWarning | null;
  onUpgrade?: () => void;
  upgradeLabel?: string;
  onDismiss?: () => void;
  attached?: boolean;
  className?: string;
}

export function UsageWarningBanner({
  warning,
  onUpgrade,
  upgradeLabel = 'Get more usage',
  onDismiss,
  attached = false,
  className,
}: UsageWarningBannerProps) {
  const active = useBrowserActivity();
  if (!warning || !active) return null;

  const critical = warning.severity === 'critical';

  if (!attached) {
    const details = [warning.note, warning.resetLabel].filter((line): line is string =>
      Boolean(line),
    );
    return (
      <NoticeCard
        role="status"
        data-testid="usage-warning-banner"
        data-severity={warning.severity}
        data-bucket={warning.bucket}
        icon={Gauge}
        title={warning.headline}
        {...(details.length > 0 ? { detail: details.map((line) => <p key={line}>{line}</p>) } : {})}
        actions={onUpgrade ? [{ label: upgradeLabel, onChoose: onUpgrade }] : []}
        {...(onDismiss ? { onDismiss, dismissLabel: 'Dismiss usage warning' } : {})}
        {...(className ? { className } : {})}
      />
    );
  }

  return (
    <ComposerNoticeBar
      role="status"
      data-testid="usage-warning-banner"
      data-severity={warning.severity}
      data-bucket={warning.bucket}
      tone={critical ? 'warning' : 'neutral'}
      attached
      className={className}
    >
      <div className="min-w-0 flex-1">
        <p
          title={warning.headline}
          className={cn(
            'truncate text-[length:var(--type-body-small-size)] font-medium leading-5',
            critical ? 'text-warning-text' : 'text-[var(--chat-text-secondary)]',
          )}
        >
          {warning.headline}
        </p>
        {warning.note ? (
          <p className="line-clamp-2 text-caption text-[var(--chat-text-secondary)]">
            {warning.note}
          </p>
        ) : null}
        {warning.resetLabel ? (
          <p className="truncate text-caption text-[var(--chat-text-muted)]">
            {warning.resetLabel}
          </p>
        ) : null}
      </div>

      {onUpgrade ? (
        <button
          type="button"
          onClick={onUpgrade}
          className="shrink-0 text-xs font-semibold text-[var(--chat-text-primary)] underline underline-offset-2 hover:opacity-80 pointer-coarse:min-h-11"
        >
          {upgradeLabel}
        </button>
      ) : null}

      {onDismiss ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onDismiss}
          aria-label="Dismiss usage warning"
          className="relative h-6 w-6 shrink-0 pointer-coarse:h-11 text-[var(--chat-text-muted)] hover:bg-[var(--chat-surface-overlay)] hover:text-[var(--chat-text-primary)] pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']"
        >
          <X size={14} aria-hidden="true" />
        </Button>
      ) : null}
    </ComposerNoticeBar>
  );
}
