import 'server-only';

import { randomUUID } from 'node:crypto';

import {
  SANDBOX_MINIMUM_FUNDED_RUN_MS,
  MICROUSD_PER_CENT,
  SANDBOX_COMPUTE_RATE_ENV,
  chargeMicrousdForProviderCost,
  isFreeBillingPlanTier,
  normalizeBillingPlanTier,
  sandboxComputeRate,
  type SandboxComputeShape,
} from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { normalizeUsageAttribution } from '@/lib/billing/usage-attribution';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { SANDBOX_COMPUTE_QUOTA_FEATURE } from '@/lib/services/usage-aggregation';
import { freeUsageRefusalError } from '@/lib/early-access/free-usage-program';
import {
  FREE_BUDGET_REACHED_ERROR_CLASS,
  beginFreeTrialRequest,
  settleFreeTrialRequest,
  transferFreeTrialHold,
  type FreeTrialReservation,
  type FreeTrialToolSpend,
} from '@/lib/services/free-trial-service';
import {
  recordSettledProviderCost,
  SANDBOX_COMPUTE_OPERATION,
} from '@/lib/services/cogs-ledger-service';
import {
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  ManagedUsageRequestError,
  estimateMicrousdOf,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';
import { isManagedUsageIdempotencyKey } from '@/lib/services/managed-usage-key-format';
import { PAUSED_SANDBOX_MAX_AGE_MS, RECLAIM_SWEEP_INTERVAL_MS } from './reclaim-schedule';

const E2B_COMPUTE_PROVIDER_ID = 'e2b';

export { SANDBOX_COMPUTE_QUOTA_FEATURE };

const RESERVATION_LEASE_SLACK_SECONDS = 900;

const MILLISECONDS_PER_SECOND = 1000;
const MILLISECONDS_PER_MINUTE = 60 * MILLISECONDS_PER_SECOND;

/**
 * An interval its caller leaves open, as a code rerun does, closes only when
 * the reclaim sweep finds its sandbox old enough to reclaim: the plan TTL if it
 * still runs, the paused age cap once E2B pauses it at its shorter timeout. The
 * lease outlives that sweep, so recovery never refunds a reservation whose
 * compute the sweep is still to bill.
 */
function reservationLeaseSeconds(ttlSeconds: number): number {
  const reclaimedWithinMs =
    Math.max(ttlSeconds * MILLISECONDS_PER_SECOND, PAUSED_SANDBOX_MAX_AGE_MS) +
    RECLAIM_SWEEP_INTERVAL_MS;
  return Math.ceil(reclaimedWithinMs / MILLISECONDS_PER_SECOND) + RESERVATION_LEASE_SLACK_SECONDS;
}

const MAX_BILLABLE_INTERVAL_MS = 24 * 60 * 60 * 1000;

let unbilledMs = 0;

type ConfiguredRate = { ok: true; microusdPerSecond: number } | { ok: false };

function resolveRate(shape?: SandboxComputeShape): ConfiguredRate {
  const rate = sandboxComputeRate(shape);
  if (rate.overrideInvalid) {
    logger.error(
      { env: SANDBOX_COMPUTE_RATE_ENV, value: process.env[SANDBOX_COMPUTE_RATE_ENV] },
      '[e2b] invalid sandbox compute rate override; falling back to the rate card',
    );
  }
  if (!rate.ok) {
    logger.error(
      { provider: E2B_COMPUTE_PROVIDER_ID },
      '[e2b] the rate card declares no vCPU and memory rate pair; refusing to price sandbox compute',
    );
    return { ok: false };
  }
  return { ok: true, microusdPerSecond: rate.microusdPerSecond };
}

export function sandboxComputeIsPriceable(): boolean {
  return resolveRate().ok;
}

/**
 * The lifetime one sandbox interval is admitted for. Every second of it is
 * held against the plan windows until the interval settles, so an interval
 * whose caller releases it sooner is held only until then, never under the
 * minimum funded run and never past the plan's own lifetime.
 */
export function admittedSandboxLifetimeMs(
  planLifetimeMs: number,
  releaseByMs: number | undefined,
  nowMs: number = Date.now(),
): number {
  if (releaseByMs === undefined || !Number.isFinite(releaseByMs)) return planLifetimeMs;
  return Math.min(planLifetimeMs, Math.max(SANDBOX_MINIMUM_FUNDED_RUN_MS, releaseByMs - nowMs));
}

/**
 * The rate a sandbox of this shape is billed at, in microUSD per second of
 * sandbox life: vCPU seconds and memory seconds are separate published rates
 * and a sandbox pays both for as long as it exists.
 */
export function getSandboxComputeMicrousdPerSecond(shape?: SandboxComputeShape): number {
  const resolved = resolveRate(shape);
  return resolved.ok ? resolved.microusdPerSecond : 0;
}

function isBillableInterval(elapsedMs: number): boolean {
  return Number.isFinite(elapsedMs) && elapsedMs > 0 && elapsedMs <= MAX_BILLABLE_INTERVAL_MS;
}

/**
 * Sandbox seconds are priced in microUSD per second, so this is the exact
 * charge. Rounding it to cents before 0182 discarded every interval under
 * half a cent: those seconds billed nothing and moved no usage cap.
 */
export function sandboxComputeCostMicrousd(elapsedMs: number, microusdPerSecond: number): number {
  if (!isBillableInterval(elapsedMs)) return 0;
  if (microusdPerSecond <= 0) return 0;
  return Math.ceil((elapsedMs / MILLISECONDS_PER_SECOND) * microusdPerSecond);
}

export function sandboxComputeCostCents(elapsedMs: number, microusdPerSecond: number): number {
  return Math.round(sandboxComputeCostMicrousd(elapsedMs, microusdPerSecond) / MICROUSD_PER_CENT);
}

/**
 * What a reserved sandbox interval carries between provisioning and teardown.
 * It survives in the session record, so it holds only serialisable fields and
 * the scoped connection is rebuilt at settlement.
 */
interface SandboxComputeReservationBase {
  idempotencyKey: string;
  requestHash: string;
  leaseToken: string;
  estimatedCostMicrousd: number;
  provider: string;
  model: string;
}

export type SandboxComputeReservationRecord = SandboxComputeReservationBase & {
  fundingSource?: 'managed' | 'free-windows';
};

/**
 * A Free chat turn holds its account's whole remaining Free window, so a
 * sandbox it starts takes its lifetime out of that hold.
 */
export interface FreeTurnSandboxHold {
  reservation: FreeTrialReservation;
  spend: FreeTrialToolSpend;
}

const FREE_WINDOWS_REFUSAL_MESSAGE =
  'Your Free usage cannot cover sandbox time right now. It refills as earlier usage leaves the window, or upgrade for more models and features.';

export type SandboxComputeReservationOutcome =
  | { outcome: 'reserved'; reservation: SandboxComputeReservationRecord; ttlMs: number }
  | { outcome: 'refused'; error: ManagedUsageRequestError };

export interface SandboxComputeReservationInput {
  userId: string;
  planTier: string | null | undefined;
  templateId?: string | null;
  conversationId?: string | undefined;
  codeSessionId?: string | undefined;
  microusdPerSecond: number;
  ttlMs: number;
  freeTurnHold?: FreeTurnSandboxHold | undefined;
  parentIdempotencyKey?: string | undefined;
  /**
   * The request's network (`clientNetworkIdentifier`), for the Free per-network
   * cap. A sandbox inside a chat turn is already counted by the turn's hold.
   */
  networkId?: string | undefined;
}

function freeWindowsReservation(
  userId: string,
  record: SandboxComputeReservationRecord,
): FreeTrialReservation {
  return {
    kind: 'free_trial',
    userId,
    requestId: record.idempotencyKey,
    reservedMicrousd: record.estimatedCostMicrousd,
  };
}

async function holdFreeWindows(input: {
  userId: string;
  requestId: string;
  providerEstimateMicrousd: number;
  minimumMicrousd: number;
  leaseSeconds: number;
  model: string;
  conversationId?: string | undefined;
  freeTurnHold?: FreeTurnSandboxHold | undefined;
  networkId?: string | undefined;
}): Promise<FreeTrialReservation | null> {
  const turn = input.freeTurnHold;
  if (!turn) {
    const begun = await beginFreeTrialRequest({
      userId: input.userId,
      requestId: input.requestId,
      estimatedMicrousd: input.providerEstimateMicrousd,
      minimumMicrousd: input.minimumMicrousd,
      leaseSeconds: input.leaseSeconds,
      provider: E2B_COMPUTE_PROVIDER_ID,
      model: input.model,
      ...(input.conversationId ? { conversationId: input.conversationId } : {}),
      ...(input.networkId ? { networkId: input.networkId } : {}),
      feature: 'sandbox',
    });
    // A Free program refusal is not the account's own limit, and says which it is.
    if (!begun.ok && begun.code === 'program_refused') {
      throw freeUsageRefusalError(begun.reason, begun.resetAt, begun.feature);
    }
    return begun.ok ? begun.reservation : null;
  }
  const funded = Math.min(
    chargeMicrousdForProviderCost(input.providerEstimateMicrousd),
    turn.spend.headroomMicrousd(),
  );
  if (funded < input.minimumMicrousd || !turn.spend.hold(funded, 'sandbox')) return null;
  const moved = await transferFreeTrialHold({
    parent: turn.reservation,
    requestId: input.requestId,
    reservedMicrousd: funded,
    leaseSeconds: input.leaseSeconds,
    provider: E2B_COMPUTE_PROVIDER_ID,
    model: input.model,
    ...(input.conversationId ? { conversationId: input.conversationId } : {}),
  }).catch((error: unknown) => {
    logger.error(
      { error, userId: input.userId },
      '[e2b] the Free turn hold could not be moved onto the sandbox',
    );
    return null;
  });
  if (!moved) turn.spend.settle(funded, 0);
  return moved;
}

const COMPUTE_KEY = 'agi.e2b.compute.';

/** How the keys of all sandbox time held for one request begin. */
export function sandboxComputeKeyPrefix(parentKey: string): string {
  return `${COMPUTE_KEY}${parentKey}.`;
}

/** Names the request the sandbox works for where the key has room, so its cost can be found with it. */
function sandboxComputeKey(parentKey: string | undefined, own: string): string {
  const named = parentKey ? `${sandboxComputeKeyPrefix(parentKey)}${own}` : null;
  return named && isManagedUsageIdempotencyKey(named) ? named : `${COMPUTE_KEY}${own}`;
}

function sandboxScopedDb(userId: string): DatabaseAdapter {
  return createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
}

function reservationFailure(error: unknown): ManagedUsageRequestError {
  return error instanceof ManagedUsageRequestError
    ? error
    : new ManagedUsageRequestError(
        'Managed usage billing is temporarily unavailable.',
        503,
        'billing_unavailable',
      );
}

/**
 * Holds the admitted lifetime before provisioning, against the plan's one
 * usage budget at the rate-card price: managed credits on paid tiers, the Free
 * usage windows on Free. A Free sandbox lives only as long as its window can
 * fund, never under the minimum run; the returned ttlMs is that lifetime.
 * Unreserved compute is always refused.
 */
export async function reserveSandboxComputeInterval(
  input: SandboxComputeReservationInput,
): Promise<SandboxComputeReservationOutcome> {
  const ttlSeconds = Math.max(1, Math.ceil(input.ttlMs / MILLISECONDS_PER_SECOND));
  const providerEstimateMicrousd = Math.ceil(ttlSeconds * Math.max(0, input.microusdPerSecond));
  const estimatedCostMicrousd = chargeMicrousdForProviderCost(providerEstimateMicrousd);
  const model = input.templateId?.trim() || E2B_COMPUTE_PROVIDER_ID;
  const requestHash = fingerprintManagedUsageRequest({
    operation: SANDBOX_COMPUTE_OPERATION,
    template: model,
    conversationId: input.conversationId ?? null,
    codeSessionId: input.codeSessionId ?? null,
    ttlSeconds,
  });
  try {
    if (isFreeBillingPlanTier(input.planTier)) {
      const requestId = `agi.e2b.free.${randomUUID()}`;
      const microusdPerSecond = Math.max(0, input.microusdPerSecond);
      const minimumSeconds = Math.min(
        ttlSeconds,
        Math.ceil(SANDBOX_MINIMUM_FUNDED_RUN_MS / MILLISECONDS_PER_SECOND),
      );
      const held = await holdFreeWindows({
        userId: input.userId,
        requestId,
        providerEstimateMicrousd,
        minimumMicrousd: chargeMicrousdForProviderCost(
          Math.ceil(minimumSeconds * microusdPerSecond),
        ),
        leaseSeconds: reservationLeaseSeconds(ttlSeconds),
        model,
        conversationId: input.conversationId,
        freeTurnHold: input.freeTurnHold,
        networkId: input.networkId,
      });
      const fundedSeconds = held
        ? Math.min(
            ttlSeconds,
            microusdPerSecond > 0
              ? Math.floor(held.reservedMicrousd / microusdPerSecond)
              : ttlSeconds,
          )
        : 0;
      if (!held || fundedSeconds < minimumSeconds) {
        if (held) {
          await settleFreeTrialRequest({
            reservation: held,
            outcome: 'failed',
            provider: E2B_COMPUTE_PROVIDER_ID,
            model,
            cost: { tokenMicrousd: 0, toolMicrousd: 0 },
          });
        }
        throw new ManagedUsageRequestError(
          FREE_WINDOWS_REFUSAL_MESSAGE,
          429,
          FREE_BUDGET_REACHED_ERROR_CLASS,
        );
      }
      return {
        outcome: 'reserved',
        ttlMs: fundedSeconds * MILLISECONDS_PER_SECOND,
        reservation: {
          fundingSource: 'free-windows',
          idempotencyKey: held.requestId,
          requestHash,
          leaseToken: '',
          estimatedCostMicrousd: held.reservedMicrousd,
          provider: E2B_COMPUTE_PROVIDER_ID,
          model,
        },
      };
    }
    const reservation = await reserveManagedUsageRequest({
      db: sandboxScopedDb(input.userId),
      userId: input.userId,
      idempotencyKey: sandboxComputeKey(input.parentIdempotencyKey, randomUUID()),
      requestHash,
      provider: E2B_COMPUTE_PROVIDER_ID,
      model,
      estimatedCostMicrousd,
      leaseSeconds: reservationLeaseSeconds(ttlSeconds),
      planTier: normalizeBillingPlanTier(input.planTier),
      isFlagship: false,
      quotaFeature: SANDBOX_COMPUTE_QUOTA_FEATURE,
      ...(input.parentIdempotencyKey ? { parentIdempotencyKey: input.parentIdempotencyKey } : {}),
    });
    return {
      outcome: 'reserved',
      ttlMs: input.ttlMs,
      reservation: {
        idempotencyKey: reservation.idempotencyKey,
        requestHash: reservation.requestHash,
        leaseToken: reservation.leaseToken,
        estimatedCostMicrousd: estimateMicrousdOf(reservation),
        provider: E2B_COMPUTE_PROVIDER_ID,
        model,
      },
    };
  } catch (error) {
    const refusal = reservationFailure(error);
    logger.warn(
      {
        event: 'sandbox_compute_reservation_refused',
        userId: input.userId,
        code: refusal.code,
        status: refusal.status,
        estimatedCostMicrousd,
      },
      '[e2b] sandbox compute reservation refused; no sandbox is provisioned',
    );
    return { outcome: 'refused', error: refusal };
  }
}

export async function markSandboxComputeStarted(input: {
  userId: string;
  reservation: SandboxComputeReservationRecord;
}): Promise<void> {
  if (input.reservation.fundingSource === 'free-windows') return;
  await markManagedUsageProviderStarted({
    db: sandboxScopedDb(input.userId),
    userId: input.userId,
    idempotencyKey: input.reservation.idempotencyKey,
    requestHash: input.reservation.requestHash,
    leaseToken: input.reservation.leaseToken,
    estimatedCostMicrousd: input.reservation.estimatedCostMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(input.reservation.estimatedCostMicrousd),
    quotaFeature: SANDBOX_COMPUTE_QUOTA_FEATURE,
    provider: input.reservation.provider,
    model: input.reservation.model,
  });
}

/**
 * Gives back a reservation whose sandbox never ran.
 */
export async function releaseSandboxComputeReservation(input: {
  userId: string;
  reservation: SandboxComputeReservationRecord;
  reason: string;
}): Promise<void> {
  try {
    if (input.reservation.fundingSource === 'free-windows') {
      await settleFreeTrialRequest({
        reservation: freeWindowsReservation(input.userId, input.reservation),
        outcome: 'failed',
        provider: input.reservation.provider,
        model: input.reservation.model,
        cost: { tokenMicrousd: 0, toolMicrousd: 0 },
      });
      return;
    }
    await finalizeManagedUsageRequest({
      db: sandboxScopedDb(input.userId),
      userId: input.userId,
      idempotencyKey: input.reservation.idempotencyKey,
      requestHash: input.reservation.requestHash,
      leaseToken: input.reservation.leaseToken,
      estimatedCostMicrousd: input.reservation.estimatedCostMicrousd,
      estimatedCostCents: ledgerCentsFromMicrousd(input.reservation.estimatedCostMicrousd),
      quotaFeature: SANDBOX_COMPUTE_QUOTA_FEATURE,
      provider: input.reservation.provider,
      model: input.reservation.model,
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: { operation: SANDBOX_COMPUTE_OPERATION, reason: input.reason },
    });
  } catch (err) {
    logger.error(
      {
        err,
        userId: input.userId,
        idempotencyKey: input.reservation.idempotencyKey,
        reason: input.reason,
      },
      '[e2b] sandbox compute reservation could not be released; the lease recovery sweep will reclaim it',
    );
  }
}

export interface SandboxComputeInterval {
  userId: string;
  sandboxId: string;
  conversationId?: string | undefined;
  codeSessionId?: string | undefined;
  vcpuCount?: number | undefined;
  memoryGib?: number | undefined;
  /**
   * The rate snapshotted onto the sandbox when it was provisioned. Settling
   * from it keeps a sandbox on the terms it was admitted under, and keeps a
   * later catalog or override change from repricing seconds already run.
   */
  snapshotMicrousdPerSecond?: number | undefined;
  /**
   * The reservation this interval was admitted under. Without it the seconds
   * ran outside the reserve-then-settle contract and there is nothing to settle
   * against, which is a defect rather than a licence to bill unreserved.
   */
  reservation?: SandboxComputeReservationRecord | undefined;
  startedAtMs: number;
  endedAtMs: number;
  reason: 'pause' | 'kill' | 'reclaim';
}

/**
 * The identity every other cost row carries, so a sandbox's cost is
 * attributable per conversation or per code session. A run with neither (a
 * one-off chat run) has nothing to attribute and keeps the columns null.
 */
function intervalAttribution(
  interval: Pick<SandboxComputeInterval, 'conversationId' | 'codeSessionId'>,
) {
  return normalizeUsageAttribution({
    sessionId: interval.codeSessionId ?? interval.conversationId,
    workload: interval.codeSessionId ? 'code' : null,
  });
}

export async function meterSandboxComputeInterval(
  interval: SandboxComputeInterval,
): Promise<number> {
  const elapsedMs = interval.endedAtMs - interval.startedAtMs;
  if (!isBillableInterval(elapsedMs)) return 0;

  const snapshot = interval.snapshotMicrousdPerSecond;
  const resolved: ConfiguredRate =
    typeof snapshot === 'number' && snapshot > 0
      ? { ok: true, microusdPerSecond: snapshot }
      : resolveRate({ vcpuCount: interval.vcpuCount, memoryGib: interval.memoryGib });
  const rate = resolved.ok ? resolved.microusdPerSecond : 0;
  const metered = sandboxComputeCostMicrousd(elapsedMs, rate);
  if (metered <= 0) {
    unbilledMs += elapsedMs;
    const base = {
      env: SANDBOX_COMPUTE_RATE_ENV,
      userId: interval.userId,
      sandboxId: interval.sandboxId,
      elapsedMs,
      unbilledMs,
    };
    if (!resolved.ok) {
      logger.error(
        base,
        '[e2b] sandbox compute is UNPRICED: neither a provisioning snapshot nor the declared compute pricing resolved a rate, these seconds bill nothing and move no usage cap',
      );
    } else {
      logger.warn(
        { ...base, microusdPerSecond: rate },
        '[e2b] sandbox interval priced at 0: these seconds bill nothing and move no usage cap',
      );
    }
    return 0;
  }

  const reservation = interval.reservation;
  const attribution = intervalAttribution(interval);
  if (!reservation) {
    unbilledMs += elapsedMs;
    logger.error(
      {
        userId: interval.userId,
        sandboxId: interval.sandboxId,
        elapsedMs,
        meteredMicrousd: metered,
        unbilledMs,
      },
      '[e2b] sandbox interval carries no credit reservation; its seconds are unbilled',
    );
    return 0;
  }

  // Settlement never exceeds what the account agreed to hold: the ledger
  // released nothing beyond the reservation, so charging past it would bill
  // credit that was never reserved.
  const costMicrousd = Math.min(
    chargeMicrousdForProviderCost(metered),
    reservation.estimatedCostMicrousd,
  );
  try {
    if (reservation.fundingSource === 'free-windows') {
      const settled = await settleFreeTrialRequest({
        reservation: freeWindowsReservation(interval.userId, reservation),
        outcome: 'completed',
        provider: reservation.provider,
        model: reservation.model,
        cost: { tokenMicrousd: 0, toolMicrousd: metered },
      });
      if (settled === null) return costMicrousd;
      await recordSettledProviderCost({
        userId: interval.userId,
        provider: E2B_COMPUTE_PROVIDER_ID,
        model: reservation.model,
        actualCostCents: ledgerCentsFromMicrousd(metered),
        providerEstimatedCostMicrousd: metered,
        customerCanonicalMicrousd: settled,
        sourceRef: reservation.idempotencyKey,
        ...attribution,
        usage: {
          operation: SANDBOX_COMPUTE_OPERATION,
          sandboxMinutes: elapsedMs / MILLISECONDS_PER_MINUTE,
          sandbox_id: interval.sandboxId,
          close_reason: interval.reason,
          funding_source: 'free-windows',
        },
      });
      return settled;
    }
    // Metering runs from sandbox teardown and from the reclaim sweep, neither of
    // which carries a request connection, so the scope comes from the interval's
    // own owner.
    await markSandboxComputeStarted({ userId: interval.userId, reservation });
    await finalizeManagedUsageRequest({
      db: sandboxScopedDb(interval.userId),
      userId: interval.userId,
      idempotencyKey: reservation.idempotencyKey,
      requestHash: reservation.requestHash,
      leaseToken: reservation.leaseToken,
      estimatedCostMicrousd: reservation.estimatedCostMicrousd,
      estimatedCostCents: ledgerCentsFromMicrousd(reservation.estimatedCostMicrousd),
      quotaFeature: SANDBOX_COMPUTE_QUOTA_FEATURE,
      provider: reservation.provider,
      model: reservation.model,
      outcome: 'completed',
      actualCostMicrousd: costMicrousd,
      providerCostMicrousd: metered,
      attribution,
      usage: {
        operation: SANDBOX_COMPUTE_OPERATION,
        sandboxMinutes: elapsedMs / MILLISECONDS_PER_MINUTE,
        sandbox_id: interval.sandboxId,
        ...(interval.conversationId ? { conversation_id: interval.conversationId } : {}),
        ...(interval.codeSessionId ? { code_session_id: interval.codeSessionId } : {}),
        elapsed_ms: elapsedMs,
        microusd_per_second: rate,
        close_reason: interval.reason,
        ...(metered > costMicrousd ? { metered_microusd: metered } : {}),
      },
    });
    logger.info(
      {
        userId: interval.userId,
        sandboxId: interval.sandboxId,
        elapsedMs,
        costMicrousd,
        reason: interval.reason,
      },
      '[e2b] sandbox compute settled against its reservation',
    );
    return costMicrousd;
  } catch (err) {
    logger.error(
      { err, userId: interval.userId, sandboxId: interval.sandboxId, elapsedMs, costMicrousd },
      '[e2b] sandbox compute could not be metered; seconds are unattributed',
    );
    return 0;
  }
}
