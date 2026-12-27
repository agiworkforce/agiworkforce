'use client';

import Link from 'next/link';
import {
  isBillingPlanTier,
  isFreeBillingPlanTier,
  usageWindowsOfSummary,
} from '@agiworkforce/types';
import { ChevronRight } from '@agiworkforce/icons';
import { Popover, PopoverContent, PopoverTrigger, Spinner } from '@agiworkforce/ui';
import { useManagedUsageSummary } from '@/lib/hooks/useManagedUsageSummary';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import { openUpgrade } from '@shared/lib/app-commands';
import { CODE_COPY, CODE_ROUTES, contextWindowLabel, formatResetIn } from '../code-surface';
import styles from '../CloudCodePage.module.css';

const LINK_GLYPH_SIZE = 14;
const POPOVER_OFFSET = 8;
const USAGE_RING_SIZE = 16;
const USAGE_RING_STROKE = 3;
const RING_RADIUS = 6;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const PERCENT_MAX = 100;

export function UsageRing({
  contextTokens,
  contextWindow,
  showManagedUsage,
}: {
  contextTokens: number | null;
  contextWindow: number | null;
  showManagedUsage: boolean;
}) {
  const router = useGuardedRouter();
  const { usage, loading } = useManagedUsageSummary(showManagedUsage);
  const contextPercent =
    contextTokens !== null && contextWindow !== null && contextWindow > 0
      ? Math.min(PERCENT_MAX, Math.max(0, (contextTokens / contextWindow) * PERCENT_MAX))
      : null;
  if (!showManagedUsage && contextPercent === null) return null;

  const planTier = usage?.plan_tier ?? null;
  const freePlan = isFreeBillingPlanTier(planTier);
  const metered = showManagedUsage && usage !== null && isBillingPlanTier(planTier) && !freePlan;
  const percent = showManagedUsage
    ? metered
      ? Math.min(PERCENT_MAX, Math.max(0, usage.usage_percentage ?? 0))
      : 0
    : (contextPercent ?? 0);
  const now = Date.now();

  const bars = metered
    ? [
        ...(usageWindowsOfSummary(usage)?.includes('session') === false
          ? []
          : [
              {
                id: 'session',
                label: CODE_COPY.usageSession,
                percent: usage.session_usage_percentage,
                resetAt: usage.session_reset_at,
              },
            ]),
        {
          id: 'weekly',
          label: CODE_COPY.usageWeekly,
          percent: usage.weekly_usage_percentage,
          resetAt: usage.weekly_reset_at,
        },
        {
          id: 'flagship',
          label: CODE_COPY.usageFlagship,
          percent: usage.flagship_weekly_usage_percentage,
          resetAt: usage.flagship_weekly_reset_at,
        },
      ].filter((bar) => typeof bar.percent === 'number')
    : [];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={styles['usageTrigger']}
          aria-label={showManagedUsage ? CODE_COPY.usageMenu : CODE_COPY.contextWindow}
        >
          <svg
            width={USAGE_RING_SIZE}
            height={USAGE_RING_SIZE}
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth={USAGE_RING_STROKE}
              opacity="0.25"
            />
            <circle
              cx="8"
              cy="8"
              r={RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth={USAGE_RING_STROKE}
              strokeDasharray={`${(percent / PERCENT_MAX) * RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
              strokeLinecap="round"
              transform="rotate(-90 8 8)"
            />
          </svg>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" sideOffset={POPOVER_OFFSET} className="w-72 p-0">
        <div className={styles['popover']}>
          {contextTokens !== null && contextWindow !== null && contextPercent !== null && (
            <div className={styles['usageBarBlock']}>
              <div className={styles['usageBarLabel']}>
                <span>{CODE_COPY.contextWindow}</span>
                <span>{contextWindowLabel(contextTokens, contextWindow)}</span>
              </div>
              <div className={styles['usageBarTrack']}>
                <div className={styles['usageBarFill']} style={{ width: `${contextPercent}%` }} />
              </div>
            </div>
          )}
          {showManagedUsage && loading && <Spinner size="sm" aria-label={CODE_COPY.usageMenu} />}
          {showManagedUsage && !loading && freePlan && (
            <button
              type="button"
              className={styles['primaryButton']}
              onClick={() => openUpgrade((href) => router.push(href))}
            >
              {CODE_COPY.upgradeAction}
            </button>
          )}
          {showManagedUsage && !freePlan && (
            <span className={styles['popoverHeading']}>{CODE_COPY.planUsage}</span>
          )}
          {showManagedUsage && !loading && !freePlan && bars.length === 0 && (
            <span className={styles['formHelp']}>{CODE_COPY.usageUnavailable}</span>
          )}
          {bars.map((bar) => {
            const resetIn = formatResetIn(bar.resetAt, now);
            return (
              <div key={bar.id} className={styles['usageBarBlock']}>
                <div className={styles['usageBarLabel']}>
                  <span>{bar.label}</span>
                  <span>{`${Math.round(bar.percent ?? 0)}%`}</span>
                </div>
                <div className={styles['usageBarTrack']}>
                  <div
                    className={styles['usageBarFill']}
                    style={{ width: `${Math.min(PERCENT_MAX, bar.percent ?? 0)}%` }}
                  />
                </div>
                {resetIn && <span className={styles['formHelp']}>{resetIn}</span>}
              </div>
            );
          })}
          {metered && (
            <Link className={styles['usageLink']} href={CODE_ROUTES.usage}>
              <span>{CODE_COPY.usageDetail}</span>
              <ChevronRight size={LINK_GLYPH_SIZE} aria-hidden="true" />
            </Link>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
