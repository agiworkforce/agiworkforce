'use client';

import { useCallback, useEffect, useState } from 'react';
import { isBrowserUserActive, subscribeBrowserActivity } from '@agiworkforce/client-runtime';
import { toUserMessage } from '@/lib/user-error-message';
import type {
  ManagedUsageBucketReading,
  ManagedUsageSummaryResponse,
  UsageResetIn,
} from '@agiworkforce/types';
import {
  describeUsageResetIn,
  managedUsageBucketLabel,
  normalizeUsagePercentage,
  parseManagedUsageSummaryResponse,
  usageWindowsOfSummary,
} from '@agiworkforce/types';

export interface ManagedUsageSummaryState {
  usage: ManagedUsageSummaryResponse | null;
  loading: boolean;
  error: string | null;
  lastUpdatedAt: Date | null;
  stale: boolean;
  refresh: () => Promise<void>;
}

const REVALIDATE_INTERVAL_MS = 300_000;

/**
 * One reading of the usage summary, shared by every copy of the hook.
 *
 * Four components mount this at once on a chat route: the page, the shell, the
 * composer and the settings section. Each copy previously held its own state,
 * ran its own mount fetch, its own five minute timer and its own visibility
 * listener, so a single turn asked `/api/usage` four times and the four answers
 * could disagree with each other while they landed.
 *
 * The state lives at module scope because that is the level the data actually
 * lives at: it is one account's usage, not one component's.
 */
interface SharedUsageState {
  usage: ManagedUsageSummaryResponse | null;
  loading: boolean;
  error: string | null;
  lastUpdatedAt: Date | null;
  stale: boolean;
}

const NO_USAGE: SharedUsageState = {
  usage: null,
  loading: false,
  error: null,
  lastUpdatedAt: null,
  stale: false,
};

let shared: SharedUsageState = NO_USAGE;
/** Moves on when the account is forgotten: a read publishes only under the one it started in. */
let accountEpoch = 0;

const subscribers = new Set<() => void>();
let inFlight: Promise<void> | null = null;
let revalidateTimer: ReturnType<typeof setInterval> | null = null;
let stopActivity: (() => void) | null = null;

function publish(next: Partial<SharedUsageState>): void {
  shared = { ...shared, ...next };
  for (const notify of subscribers) notify();
}

/**
 * Concurrent callers join the request already in flight rather than starting
 * another, unless the caller asked because something just changed: that caller
 * waits for the read in flight, which may predate the change, and reads again.
 * A background revalidation never clears a reading the user can see:
 * it marks the data stale instead, so a flaky poll cannot blank the meter.
 */
function loadUsage(background: boolean): Promise<void> {
  if (inFlight) return background ? inFlight : inFlight.then(() => loadUsage(false));
  if (!background) publish({ loading: true, error: null });

  const epoch = accountEpoch;
  const publishForAccount = (next: Partial<SharedUsageState>) => {
    if (epoch === accountEpoch) publish(next);
  };
  inFlight = (async () => {
    try {
      const response = await fetch('/api/usage', { credentials: 'include' });
      if (!response.ok) throw new Error('Could not load usage');
      const usage = parseManagedUsageSummaryResponse(await response.json());
      publishForAccount({ usage, lastUpdatedAt: new Date(), stale: false, error: null });
    } catch (err) {
      publishForAccount({
        stale: true,
        ...(background ? {} : { error: toUserMessage(err, 'Could not load usage') }),
      });
    } finally {
      if (!background) publishForAccount({ loading: false });
      if (epoch === accountEpoch) inFlight = null;
    }
  })();

  return inFlight;
}

function revalidateWhenVisible(): void {
  if (!isBrowserUserActive()) return;
  if (
    shared.lastUpdatedAt &&
    Date.now() - shared.lastUpdatedAt.getTime() < REVALIDATE_INTERVAL_MS
  ) {
    return;
  }
  void loadUsage(shared.usage !== null);
}

function startRevalidating(): void {
  if (revalidateTimer !== null || typeof document === 'undefined') return;
  revalidateTimer = setInterval(() => {
    if (isBrowserUserActive()) void loadUsage(shared.usage !== null);
  }, REVALIDATE_INTERVAL_MS);
  stopActivity = subscribeBrowserActivity(revalidateWhenVisible);
}

function stopRevalidating(): void {
  if (revalidateTimer === null) return;
  clearInterval(revalidateTimer);
  revalidateTimer = null;
  stopActivity?.();
  stopActivity = null;
}

/**
 * Forgets the reading of the account that left, for every mounted copy at
 * once. A read still in flight for it publishes nothing; the next one starts
 * fresh for whoever is signed in.
 */
export function forgetManagedUsageAccount(): void {
  accountEpoch += 1;
  inFlight = null;
  publish(NO_USAGE);
}

/**
 * The next account has resolved: a mounted copy reads its usage, since
 * forgetting the previous account started no read.
 */
export function readManagedUsageForAccount(): void {
  if (subscribers.size === 0 || shared.usage !== null) return;
  void loadUsage(false);
}

/** Test seam: module state outlives a test file without it. */
export function __resetManagedUsageSummaryForTest(): void {
  stopRevalidating();
  subscribers.clear();
  inFlight = null;
  shared = NO_USAGE;
}

export function useManagedUsageSummary(enabled = true): ManagedUsageSummaryState {
  const [snapshot, setSnapshot] = useState<SharedUsageState>(shared);

  useEffect(() => {
    if (!enabled) return;
    const notify = () => setSnapshot(shared);
    subscribers.add(notify);
    startRevalidating();
    if (shared.usage === null && inFlight === null) void loadUsage(false);
    else notify();
    return () => {
      subscribers.delete(notify);
      if (subscribers.size === 0) stopRevalidating();
    };
  }, [enabled]);

  const refresh = useCallback(() => loadUsage(false), []);

  return {
    usage: snapshot.usage,
    loading: snapshot.loading,
    error: snapshot.error,
    lastUpdatedAt: snapshot.lastUpdatedAt,
    stale: snapshot.stale,
    refresh,
  };
}

export function getWorstUsagePercent(usage: ManagedUsageSummaryResponse | null): number {
  if (!usage) return 0;
  return Math.max(
    normalizeUsagePercentage(usage.usage_percentage),
    normalizeUsagePercentage(usage.session_usage_percentage),
    normalizeUsagePercentage(usage.weekly_usage_percentage),
    normalizeUsagePercentage(usage.flagship_weekly_usage_percentage),
  );
}

/**
 * Each plan window as a share left and its reset, for the windows the plan
 * has. A plan's allowance is never read in credits (owner decision 2026-12-02).
 */
export function readManagedUsageBuckets(
  usage: ManagedUsageSummaryResponse | null,
): ManagedUsageBucketReading[] {
  if (!usage) return [];
  const windows = usageWindowsOfSummary(usage);
  const has = (bucket: ManagedUsageBucketReading['bucket']) => !windows || windows.includes(bucket);
  return [
    ...(has('session')
      ? [
          {
            bucket: 'session' as const,
            percentRemaining: 100 - normalizeUsagePercentage(usage.session_usage_percentage),
            resetAt: usage.session_reset_at ?? null,
          },
        ]
      : []),
    {
      bucket: 'weekly',
      percentRemaining: 100 - normalizeUsagePercentage(usage.weekly_usage_percentage),
      resetAt: usage.weekly_reset_at ?? null,
    },
    ...(has('weeklyFlagship')
      ? [
          {
            bucket: 'weeklyFlagship' as const,
            percentRemaining:
              100 - normalizeUsagePercentage(usage.flagship_weekly_usage_percentage),
            resetAt: usage.flagship_weekly_reset_at ?? null,
          },
        ]
      : []),
    {
      bucket: 'period',
      percentRemaining: 100 - normalizeUsagePercentage(usage.usage_percentage),
      resetAt: usage.usage_reset_at ?? null,
    },
  ];
}

export interface WorstUsageWindow {
  bucket: ManagedUsageBucketReading['bucket'];
  percentUsed: number;
  resetAt: ManagedUsageBucketReading['resetAt'];
}

/** The plan window closest to its limit, so a single figure can say which window it is. */
export function getWorstUsageWindow(
  usage: ManagedUsageSummaryResponse | null,
): WorstUsageWindow | null {
  let worst: WorstUsageWindow | null = null;
  for (const reading of readManagedUsageBuckets(usage)) {
    const percentUsed = 100 - reading.percentRemaining;
    if (worst === null || percentUsed > worst.percentUsed) {
      worst = { bucket: reading.bucket, percentUsed, resetAt: reading.resetAt };
    }
  }
  return worst;
}

/**
 * The window, its English name and, when the API gives one, how long until it
 * resets, as parts. The bucket and the reset travel as data so the sidebar
 * words both in the reader's language; the English name is the fallback.
 */
export function describeUsageWindow(
  window: WorstUsageWindow,
  now: number = Date.now(),
): {
  bucket: WorstUsageWindow['bucket'];
  windowLabel: string;
  resetLabel: UsageResetIn | null;
} {
  return {
    bucket: window.bucket,
    windowLabel: managedUsageBucketLabel(window.bucket),
    resetLabel: describeUsageResetIn(window.resetAt, now),
  };
}
