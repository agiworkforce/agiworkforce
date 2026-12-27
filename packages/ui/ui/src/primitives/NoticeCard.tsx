'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '../cn';
import { useUiTranslation } from '../i18n';

export interface NoticeCardAction {
  label: string;
  onChoose: (event: React.MouseEvent<HTMLButtonElement>) => void;
  ariaLabel?: string | undefined;
  disabled?: boolean | undefined;
  busy?: boolean | undefined;
  testId?: string | undefined;
}

export interface NoticeCardProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'title' | 'role'
> {
  role?: 'status' | 'alert' | undefined;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  title: React.ReactNode;
  detail?: React.ReactNode;
  failed?: boolean;
  actions?: readonly NoticeCardAction[];
  actionSlot?: React.ReactNode;
  onDismiss?: (() => void) | undefined;
  dismissLabel?: string | undefined;
}

export const NOTICE_BUTTON_CLASS =
  'inline-flex h-7 min-h-0 shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60 pointer-coarse:min-h-11';
export const NOTICE_QUIET_CLASS = 'bg-muted text-foreground hover:bg-surface-active';
export const NOTICE_MAIN_CLASS = 'bg-foreground text-background hover:bg-foreground/90';

function NoticeCard({
  icon: Icon,
  title,
  detail,
  failed = false,
  actions = [],
  actionSlot,
  onDismiss,
  dismissLabel,
  role,
  className,
  children,
  ...props
}: NoticeCardProps) {
  const { t } = useUiTranslation('chat');
  const decides = actions.length > 0 || Boolean(actionSlot);

  return (
    <div
      data-notice-card={role ?? ''}
      className={cn(
        'pointer-events-auto w-full rounded-[var(--corner-bubble)] border border-border bg-card px-3 text-sm text-foreground',
        decides || detail || children ? 'py-3' : 'min-h-11 py-3',
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-2">
        <Icon
          className={cn(
            'mt-0.5 h-4 w-4 shrink-0',
            failed ? 'text-danger-text' : 'text-muted-foreground',
          )}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1" role={role}>
          <div className="font-[550] leading-5 wrap-anywhere">{title}</div>
          {detail ? (
            <div className="mt-0.5 text-[13px] leading-5 text-muted-foreground wrap-anywhere">
              {detail}
            </div>
          ) : null}
          {children}
        </div>
        {!decides && onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={dismissLabel ?? t('notice.close', 'Close this notice')}
            className="-my-1 -me-1 flex h-7 min-h-0 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:-my-3 pointer-coarse:min-h-11 pointer-coarse:w-11"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {decides ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              className={cn(NOTICE_BUTTON_CLASS, NOTICE_QUIET_CLASS)}
            >
              {t('notice.notNow', 'Not now')}
            </button>
          ) : null}
          <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
            {actionSlot}
            {actions.map((action, index) => (
              <button
                key={index}
                type="button"
                onClick={action.onChoose}
                disabled={action.disabled}
                aria-busy={action.busy || undefined}
                aria-label={action.ariaLabel}
                data-testid={action.testId}
                className={cn(
                  NOTICE_BUTTON_CLASS,
                  index === actions.length - 1 ? NOTICE_MAIN_CLASS : NOTICE_QUIET_CLASS,
                )}
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
NoticeCard.displayName = 'NoticeCard';

export { NoticeCard };
