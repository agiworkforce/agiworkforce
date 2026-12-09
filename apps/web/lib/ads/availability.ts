import 'server-only';

import { ADS_SURFACES } from '@agiworkforce/cloud-contracts';
import type { NextRequest } from 'next/server';

import type { FlagEvaluation, FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import {
  buildFlagSubject,
  evaluateFlagsForSubject,
} from '@/lib/feature-flags/flag-evaluation-service';
import { getActiveFlagDefinitions } from '@/lib/feature-flags/flag-store';
import { logger } from '@/lib/logger';
import type { UserScopedDb } from '@/lib/server/rls-db';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';

import { ADS_FLAG_KEYS, ADS_FLAG_PREFIX, adsFlagOn } from './flags';

/**
 * The only two reads of the switches. Both fail closed: an absent definition,
 * a killed one and a store that cannot be read all leave ads off.
 */
export interface AdsAvailabilityDeps {
  /** The active flag definitions, read fail closed. */
  activeDefinitions: (nowMs: number) => Promise<readonly { key: string; killSwitch: boolean }[]>;
  evaluate: (subject: FlagSubject, nowMs: number) => Promise<Record<string, FlagEvaluation>>;
}

const defaultDeps: AdsAvailabilityDeps = {
  activeDefinitions: (nowMs) => getActiveFlagDefinitions(nowMs, { failClosed: true }),
  evaluate: (subject, nowMs) =>
    evaluateFlagsForSubject(subject, { keyPrefix: ADS_FLAG_PREFIX, failClosed: true }, nowMs),
};

/**
 * Stage one: is there an ads master switch that nobody has killed. It needs no
 * identity, so every caller, signed in or not, is answered the same way before
 * anything about the request is read.
 */
export async function adsSwitchesPresent(
  nowMs: number = Date.now(),
  deps: AdsAvailabilityDeps = defaultDeps,
): Promise<boolean> {
  try {
    const master = (await deps.activeDefinitions(nowMs)).find(
      (definition) => definition.key === ADS_FLAG_KEYS.serving,
    );
    return master !== undefined && !master.killSwitch;
  } catch (error) {
    logger.error({ error }, '[ads] switches unreadable; ads stay off');
    return false;
  }
}

export interface AdsAvailability {
  /** The master, surface and region switches are on for this subject on a surface the code allows. */
  on: boolean;
  /** The house provider's own switch. */
  providerHouseOn: boolean;
}

const OFF: AdsAvailability = { on: false, providerHouseOn: false };

/** Stage two: the switches as they read for one subject. */
export async function adsAvailabilityForSubject(
  subject: FlagSubject,
  nowMs: number = Date.now(),
  deps: AdsAvailabilityDeps = defaultDeps,
): Promise<AdsAvailability> {
  if (!(ADS_SURFACES as readonly string[]).includes(subject.surface ?? '')) return OFF;
  try {
    const evaluations = await deps.evaluate(subject, nowMs);
    return {
      on:
        adsFlagOn(evaluations, ADS_FLAG_KEYS.serving) &&
        adsFlagOn(evaluations, ADS_FLAG_KEYS.surface) &&
        adsFlagOn(evaluations, ADS_FLAG_KEYS.region),
      providerHouseOn: adsFlagOn(evaluations, ADS_FLAG_KEYS.providerHouse),
    };
  } catch (error) {
    logger.error({ error }, '[ads] switches unreadable for a subject; ads stay off');
    return OFF;
  }
}

export interface AdsRequestContext {
  subject: FlagSubject;
  /** The plan the entitlement holds now, or null when it could not be read. */
  planTier: string | null;
}

/**
 * The subject the switches are evaluated for. The surface is what the verified
 * credential proved, never a header or a query parameter, and the plan is read
 * from the entitlement rather than anything the client said.
 */
export async function resolveAdsContext(
  request: NextRequest,
  scoped: UserScopedDb,
): Promise<AdsRequestContext> {
  let planTier: string | null = null;
  try {
    planTier = (
      await resolveEntitlementBundle(scoped.db, scoped.userId, {
        throwOnSeatLookupError: true,
      })
    ).plan;
  } catch (error) {
    logger.error({ error }, '[ads] entitlement unreadable; the plan is unknown');
  }
  return {
    subject: buildFlagSubject(request, {
      userId: scoped.userId,
      workspaceId: scoped.organizationId,
      role: null,
      plan: planTier,
      surface: scoped.surface ?? null,
    }),
    planTier,
  };
}
