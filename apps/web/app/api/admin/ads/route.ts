import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { ADS_CANDIDATE_PLAN_TIERS, ADS_SURFACES } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';

import { killSwitchConfirmation } from '@/features/admin/lib/operator-actions';
import { describeAdsConfig } from '@/lib/ads/config';
import { ADS_FLAG_KEYS } from '@/lib/ads/flags';
import {
  readAdMetricsDaily,
  readAdsSwitchState,
  prepareAdsKillSwitch,
  readAdsKillSwitch,
  summariseAdMetrics,
  type AdMetricsReport,
} from '@/lib/ads/operator';
import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { toggleFlagKillSwitch } from '@/lib/feature-flags/flag-admin-service';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { readRecentAuditedChanges } from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const FLAG_CHANGED_EVENT = 'feature_flag_changed';
// Only an engage or a release counts: a rule edit writes the same event for the same flag.
const KILL_SWITCH_STATUSES = ['killed', 'restored'] as const;
const KILL_SWITCH_HISTORY_LIMIT = 200;
const MS_PER_DAY = 86_400_000;
const DEFAULT_RANGE_DAYS = 14;
const MAX_RANGE_DAYS = 92;
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The console names the phrase an operator types to engage; the server checks the same one. */
const ADS_KILL_SWITCH_SUBJECT = 'ads';

const RangeSchema = z
  .object({
    from: z.string().regex(CALENDAR_DAY).optional(),
    to: z.string().regex(CALENDAR_DAY).optional(),
  })
  .strict();

const KillSwitchSchema = z
  .object({
    killSwitch: z.enum(['engage', 'release']),
    confirm: z.string().max(300).optional(),
  })
  .strict();

const dayMs = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const validDay = (day: string): boolean => {
  const ms = dayMs(day);
  return Number.isFinite(ms) && isoDay(ms) === day;
};

function readRange(url: URL, nowMs: number): { from: string; to: string } {
  const parsed = RangeSchema.safeParse({
    ...(url.searchParams.get('from') ? { from: url.searchParams.get('from') } : {}),
    ...(url.searchParams.get('to') ? { to: url.searchParams.get('to') } : {}),
  });
  if (!parsed.success) throw createError.badRequest('Dates must be written as YYYY-MM-DD');
  const to = parsed.data.to ?? isoDay(nowMs);
  const from = parsed.data.from ?? isoDay(dayMs(to) - (DEFAULT_RANGE_DAYS - 1) * MS_PER_DAY);
  if (!validDay(from) || !validDay(to)) throw createError.badRequest('That date does not exist');
  if (dayMs(from) > dayMs(to)) throw createError.badRequest('The range ends before it starts');
  if ((dayMs(to) - dayMs(from)) / MS_PER_DAY >= MAX_RANGE_DAYS) {
    throw createError.badRequest(`Ask for at most ${MAX_RANGE_DAYS} days at a time`);
  }
  return { from, to };
}

async function readTotals(range: { from: string; to: string }): Promise<AdMetricsReport | null> {
  try {
    return summariseAdMetrics(await readAdMetricsDaily(getNeonDb(), range), range);
  } catch (error) {
    logger.error({ error }, 'The ads daily totals could not be read');
    return null;
  }
}

/**
 * Everything the console's ads panel reads in one answer: each switch with its
 * targeting, the holdout, the caps with their source, and the daily totals for
 * the range. A failed totals read leaves `totals` null so the switches stay
 * readable. Nothing here names a user.
 */
async function handleRead(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requirePlatformAdmin(request);

  const nowMs = Date.now();
  const range = readRange(new URL(request.url), nowMs);
  const [state, recentChanges, totals] = await Promise.all([
    readAdsSwitchState(getNeonDb(), nowMs),
    readRecentAuditedChanges(FLAG_CHANGED_EVENT, KILL_SWITCH_STATUSES, KILL_SWITCH_HISTORY_LIMIT),
    readTotals(range),
  ]);
  return NextResponse.json(
    {
      ...state,
      masterKey: ADS_FLAG_KEYS.serving,
      killSwitchLastChange:
        recentChanges.find((entry) => entry.resourceId === ADS_FLAG_KEYS.serving)?.change ?? null,
      killSwitchPhrase: killSwitchConfirmation(ADS_KILL_SWITCH_SUBJECT),
      allowlist: { surfaces: ADS_SURFACES, plans: ADS_CANDIDATE_PLAN_TIERS },
      caps: describeAdsConfig(),
      range,
      totals,
    },
    { headers: NO_STORE },
  );
}

const KILL_SWITCH_ENDPOINT = '/api/admin/ads';
const KILL_SWITCH_RESOURCE_TYPE = 'feature_flag';
const KILL_SWITCH_ACTION = 'ads_kill_switch';
const NOT_APPLIED = 'not_applied';

function killSwitchAudit(
  request: NextRequest,
  userId: string,
  status: string,
  engagedBefore: boolean,
  engagedAfter: boolean,
) {
  return {
    userId,
    eventType: 'admin_action' as const,
    severity: 'high' as const,
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') ?? undefined,
    endpoint: KILL_SWITCH_ENDPOINT,
    details: {
      action: KILL_SWITCH_ACTION,
      resource_type: KILL_SWITCH_RESOURCE_TYPE,
      resource_id: ADS_FLAG_KEYS.serving,
      status,
      changedKeys: ['killSwitch'],
      changesBefore: [`killSwitch: ${engagedBefore ? 'engaged' : 'released'}`],
      changesAfter: [`killSwitch: ${engagedAfter ? 'engaged' : 'released'}`],
    },
  };
}

/**
 * Engages or releases the kill switch on the master switch. The audit record is
 * written first and must succeed: if it cannot be written the switch is not
 * touched, so the switch never moves without a record. A flip that then fails
 * leaves a second record saying it was not applied.
 */
async function handleKillSwitch(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const parsed = KillSwitchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid ads kill switch request', parsed.error.flatten());
  }
  const engaged = parsed.data.killSwitch === 'engage';
  // Engaging stops ads for everyone, so the operator types a phrase and the server checks it.
  // Releasing restores what was running and needs none.
  if (engaged) {
    const phrase = killSwitchConfirmation(ADS_KILL_SWITCH_SUBJECT);
    if (parsed.data.confirm?.trim() !== phrase) {
      throw createError.validation(`Type "${phrase}" to confirm.`);
    }
  }
  const current = await readAdsKillSwitch();
  if (current === engaged) {
    return NextResponse.json({ killSwitch: current, changed: false }, { headers: NO_STORE });
  }

  await logSecurityEvent(
    killSwitchAudit(request, userId, engaged ? 'killed' : 'restored', current, engaged),
    { required: true },
  );
  try {
    const plan = await prepareAdsKillSwitch(engaged);
    if (!plan.apply) {
      await recordKillSwitchNotApplied(request, userId, current);
      return NextResponse.json(
        { killSwitch: plan.killSwitch, changed: false },
        { headers: NO_STORE },
      );
    }
    const flag = await toggleFlagKillSwitch({ userId, request }, ADS_FLAG_KEYS.serving, engaged);
    return NextResponse.json({ killSwitch: flag.killSwitch, changed: true }, { headers: NO_STORE });
  } catch (error) {
    await recordKillSwitchNotApplied(request, userId, current);
    throw error;
  }
}

async function recordKillSwitchNotApplied(
  request: NextRequest,
  userId: string,
  engagedNow: boolean,
): Promise<void> {
  try {
    await logSecurityEvent(killSwitchAudit(request, userId, NOT_APPLIED, engagedNow, engagedNow));
  } catch (error) {
    logger.error({ error }, 'The ads kill switch could not record that a flip was not applied');
  }
}

export const GET = withErrorHandler(handleRead);
export const POST = withErrorHandler(handleKillSwitch);
