import 'server-only';

import {
  canUseBillingPlanCapability,
  normalizeBillingPlanTier,
  type PlatformCapability,
} from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { readSetting } from '@/lib/server/settings-registry';

import { COUNCIL_RELEASE_FLAG_KEY, councilReleased } from './council';
import type { FlagSubject } from './evaluate-flags';
import { evaluateFlagsForSubject } from './flag-evaluation-service';

const TABLES_ABSENT_TTL_MS = 60_000;

let tablesReady = false;
let tablesAbsentUntilMs = 0;
let tablesInflight: Promise<boolean> | null = null;

/** Drops what is remembered about the tables, so test cases do not share it. */
export function clearCouncilTablesCache(): void {
  tablesReady = false;
  tablesAbsentUntilMs = 0;
  tablesInflight = null;
}

async function askForTables(nowMs: number): Promise<boolean> {
  const [row] = await getNeonDb().query<{ ready: boolean }>(
    `select to_regclass('public.councils') is not null as ready`,
  );
  tablesReady = row?.ready === true;
  if (!tablesReady) tablesAbsentUntilMs = nowMs + TABLES_ABSENT_TTL_MS;
  return tablesReady;
}

// A deploy can reach production before migration 0489 does. Tables that exist
// stay, so a yes is kept for the life of the process and only a no is asked again.
export async function councilTablesReady(nowMs: number = Date.now()): Promise<boolean> {
  if (tablesReady) return true;
  if (nowMs < tablesAbsentUntilMs) return false;
  tablesInflight ??= askForTables(nowMs).finally(() => {
    tablesInflight = null;
  });
  return tablesInflight;
}

/**
 * Whether Council is released to this subject. No flag means released; a flag
 * decides for the subject. It is refused while its tables do not exist, and when
 * the flag store or the database cannot be read, because the store may hold the
 * flag that closed it.
 */
export async function readCouncilReleased(
  subject: FlagSubject,
  nowMs: number = Date.now(),
): Promise<boolean> {
  try {
    const evaluations = await evaluateFlagsForSubject(
      subject,
      { keyPrefix: COUNCIL_RELEASE_FLAG_KEY, failClosed: true },
      nowMs,
    );
    return councilReleased(evaluations) && (await councilTablesReady(nowMs));
  } catch (error) {
    logger.error({ error }, '[council] release state unreadable; Council is refused');
    return false;
  }
}

/** Whether the plan includes Council and staff left it on for that plan. */
export async function readCouncilPlanOpen(plan: string | null | undefined): Promise<boolean> {
  if (!canUseBillingPlanCapability(plan, 'council')) return false;
  return (await readSetting('council_plans')).includes(normalizeBillingPlanTier(plan));
}

/**
 * What the capability handshake closes for Council, in the shape its
 * `closedCapabilities` takes. A plan that never includes Council is left to the
 * handshake's plan layer, so the account is told about the plan and not that
 * Council is switched off, unless no plan is open at all.
 */
export async function closedCouncilCapabilities(
  subject: FlagSubject,
  nowMs: number = Date.now(),
): Promise<PlatformCapability[]> {
  const [released, open] = await Promise.all([
    readCouncilReleased(subject, nowMs),
    canUseBillingPlanCapability(subject.plan, 'council')
      ? readCouncilPlanOpen(subject.plan)
      : readSetting('council_plans').then((plans) => plans.length > 0),
  ]);
  return released && open ? [] : ['canUseCouncil'];
}
