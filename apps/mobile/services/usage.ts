import * as Crypto from 'expo-crypto';
import { IDEMPOTENCY_KEY_HEADER } from '@agiworkforce/cloud-contracts';
import { api } from './api';
import { usagePercentRemaining } from './usagePercent';
import type { CloudAccountEpoch } from '@/src/features/auth/services/cloudAccountSession';
import { fetchLibraryPage } from '@/src/features/library/libraryClient';
import {
  creditsFromMicrousd,
  managedUsageBucketLabel,
  nextRequestPaidInCredits,
  parseAccountUsageHistoryResponse,
  parseAccountUsageLimitsResponse,
  parseManagedUsageSummaryResponse,
  prepaidCreditsOfUsageSummary,
  usageWindowsOfSummary,
  type AccountUsageLimitsResponse,
  type AccountUsageHistoryGranularity,
  type AccountUsageHistoryResponse,
  type ManagedUsageBucket,
  type ManagedUsagePrepaidCredits,
  type ManagedUsageProgramStop,
  type ManagedUsageSummaryResponse,
  type UsageLimitPromotionState,
} from '@agiworkforce/types';

export interface UsageSnapshot {
  planTier: string;
  usagePercentage: number;
  usageResetAt: string | null;
  hasUsageRemaining: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  subscriptionStatus: string;
  sessionUsagePercentage: number;
  sessionResetAt: string | null;
  weeklyUsagePercentage: number;
  weeklyResetAt: string | null;
  flagshipWeeklyUsagePercentage: number;
  flagshipWeeklyResetAt: string | null;
  /** Bought and given credits only; a plan's allowance is shown as a percentage, never in credits. */
  prepaidCredits: ManagedUsagePrepaidCredits | null;
  usageAllocation?: 'provisioned' | 'pending';
  limitPromotions: UsageLimitPromotionState | null;
  /** The next request is paid in credits (Free, or a reached limit with extra usage on); only then is an estimate stated in credits. */
  nextRequestInCredits: boolean;
  /** The windows this plan enforces, as the server lists them; null from a server too old to say. */
  usageWindows: readonly ManagedUsageBucket[] | null;
  /** Free is paused for everyone, not spent by this account; present only while that holds. */
  programStop?: ManagedUsageProgramStop;
}

function project(summary: ManagedUsageSummaryResponse): UsageSnapshot {
  return {
    planTier: summary.plan_tier,
    usagePercentage: summary.usage_percentage,
    usageResetAt: summary.usage_reset_at,
    hasUsageRemaining: summary.has_usage_remaining,
    periodStart: summary.period_start,
    periodEnd: summary.period_end,
    subscriptionStatus: summary.subscription_status,
    sessionUsagePercentage: summary.session_usage_percentage,
    sessionResetAt: summary.session_reset_at,
    weeklyUsagePercentage: summary.weekly_usage_percentage,
    weeklyResetAt: summary.weekly_reset_at,
    flagshipWeeklyUsagePercentage: summary.flagship_weekly_usage_percentage,
    flagshipWeeklyResetAt: summary.flagship_weekly_reset_at,
    prepaidCredits: prepaidCreditsOfUsageSummary(summary),
    limitPromotions: summary.limit_promotions ?? null,
    nextRequestInCredits: nextRequestPaidInCredits(summary),
    usageWindows: usageWindowsOfSummary(summary),
    ...(summary.usage_allocation ? { usageAllocation: summary.usage_allocation } : {}),
    ...(summary.program_stop ? { programStop: summary.program_stop } : {}),
  };
}

function percentLeft(used: number): number {
  const remaining = usagePercentRemaining(used);
  return remaining <= 0 ? 0 : Math.max(1, Math.floor(remaining));
}

interface UsageWindowLeft {
  bucket: ManagedUsageBucket;
  left: number;
}

type RollingUsageWindow = 'session' | 'weekly' | 'weeklyFlagship';

const WINDOW_RESET_AT: Record<RollingUsageWindow, (snapshot: UsageSnapshot) => string | null> = {
  session: (snapshot) => snapshot.sessionResetAt,
  weekly: (snapshot) => snapshot.weeklyResetAt,
  weeklyFlagship: (snapshot) => snapshot.flagshipWeeklyResetAt,
};

/**
 * Whether the plan enforces this window. The server's list decides: a week
 * with no use has no reset time yet, and is an untouched limit, not an absent
 * one. Only a server too old to list its windows falls back to the reset time.
 */
export function enforcesUsageWindow(snapshot: UsageSnapshot, bucket: RollingUsageWindow): boolean {
  if (snapshot.usageWindows) return snapshot.usageWindows.includes(bucket);
  return WINDOW_RESET_AT[bucket](snapshot) !== null;
}

export function tightestUsageWindow(snapshot: UsageSnapshot): string | null {
  const windows: UsageWindowLeft[] = [];
  if (enforcesUsageWindow(snapshot, 'session')) {
    windows.push({ bucket: 'session', left: percentLeft(snapshot.sessionUsagePercentage) });
  }
  if (enforcesUsageWindow(snapshot, 'weekly')) {
    windows.push({ bucket: 'weekly', left: percentLeft(snapshot.weeklyUsagePercentage) });
  }
  if (windows.length === 0 && snapshot.usageResetAt !== null) {
    windows.push({ bucket: 'period', left: percentLeft(snapshot.usagePercentage) });
  }
  const tightest = windows.reduce<UsageWindowLeft | null>(
    (lowest, window) => (lowest === null || window.left < lowest.left ? window : lowest),
    null,
  );
  return tightest ? `${managedUsageBucketLabel(tightest.bucket)} ${tightest.left}%` : null;
}

export async function fetchUsageSnapshot(): Promise<UsageSnapshot> {
  const data = await api.get<unknown>('/api/usage');
  return project(parseManagedUsageSummaryResponse(data));
}

export async function fetchUsageHistory(
  granularity: AccountUsageHistoryGranularity,
): Promise<AccountUsageHistoryResponse> {
  const history = parseAccountUsageHistoryResponse(
    await api.get<unknown>(`/api/usage/history?granularity=${granularity}`),
  );
  if (!history) throw new Error('The usage history could not be read.');
  return history;
}

export async function fetchUsageAllowances(): Promise<AccountUsageLimitsResponse> {
  const allowances = parseAccountUsageLimitsResponse(await api.get<unknown>('/api/usage/limits'));
  if (!allowances) throw new Error('The monthly allowances could not be read.');
  return allowances;
}

export async function applyLimitReset(grantId: string): Promise<void> {
  await api.post<unknown>(
    '/api/usage/limit-resets',
    { grantId },
    { headers: { [IDEMPOTENCY_KEY_HEADER]: `agi.usage.reset.${Crypto.randomUUID()}` } },
  );
}

const BILLING_OVERAGE_PATH = '/api/billing/overage';

export interface UsageOverage {
  enabled: boolean;
  availableCredits: number;
}

function parseUsageOverage(body: unknown): UsageOverage {
  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const { enabled, available_microusd: availableMicrousd } = record;
  if (
    typeof enabled !== 'boolean' ||
    typeof availableMicrousd !== 'number' ||
    !Number.isFinite(availableMicrousd) ||
    availableMicrousd < 0
  ) {
    throw new Error('The usage credits setting could not be read.');
  }
  return { enabled, availableCredits: creditsFromMicrousd(availableMicrousd) };
}

export async function fetchUsageOverage(): Promise<UsageOverage> {
  return parseUsageOverage(await api.get<unknown>(BILLING_OVERAGE_PATH));
}

export async function saveUsageOverage(
  enabled: boolean,
  account: CloudAccountEpoch | null,
): Promise<UsageOverage> {
  return parseUsageOverage(
    await api.put<unknown>(BILLING_OVERAGE_PATH, { enabled }, { accountEpoch: account }),
  );
}

export interface CloudFileBreakdown {
  documentsBytes: number;
  imagesBytes: number;
}

function byteCountOf(value: number | undefined): number | null {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : null;
}

export async function fetchCloudFileBreakdown(): Promise<CloudFileBreakdown | null> {
  const page = await fetchLibraryPage({ limit: 1 });
  const documentsBytes = byteCountOf(page.storageDocumentsBytes);
  const imagesBytes = byteCountOf(page.storageImagesBytes);
  return documentsBytes === null || imagesBytes === null ? null : { documentsBytes, imagesBytes };
}
