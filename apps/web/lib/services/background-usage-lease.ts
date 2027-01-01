import 'server-only';

import { isFlagshipModel } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { UsageAttribution } from '@/lib/billing/usage-attribution';
import { freeUsageRefusalError } from '@/lib/early-access/free-usage-program';

import {
  beginFreeTrialRequest,
  isFreePlanTier,
  settleFreeTrialRequest,
} from '@/lib/services/free-trial-service';
import { LLMCostCalculator, type TokenUsage } from '@/lib/services/llm-cost-calculator';
import {
  finalizeManagedUsageRequest,
  ManagedUsageRequestError,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export interface BackgroundUsageLease {
  providerStarted(): Promise<void>;
  completed(input: {
    provider: string;
    model: string;
    routeId?: string | null;
    usage: TokenUsage;
    record: Record<string, unknown>;
  }): Promise<void>;
  /**
   * Settles at zero for the account. `absorbed` is passed when the provider
   * already returned and billed the call but its answer cannot be used: the
   * account still pays nothing, and the provider spend is recorded as absorbed
   * cost rather than lost. A call that fails after `providerStarted()`, or whose
   * absorbed answer reports no usage, is still recorded, estimated at the call's
   * admission figure, the estimate lease recovery books for a call in flight (0449).
   */
  failed(record: Record<string, unknown>, absorbed?: BackgroundUsageAbsorbed): Promise<void>;
}

export interface BackgroundUsageAbsorbed {
  provider: string;
  model: string;
  routeId?: string | null;
  usage: TokenUsage;
  reason: string;
  /** The provider failed by itself and nobody stopped the call, so it is never charged. */
  neverCharged?: boolean;
}

/** The reason a failed call's cost row carries when no usage came back to price it. */
export const BACKGROUND_FAILURE_USAGE_UNKNOWN = 'provider_failed_usage_unknown';

interface FailureCost {
  provider: string;
  model: string;
  usage: TokenUsage;
  microusd: number;
  reason: string;
  neverCharged?: boolean;
}

function absorbedMicrousd(absorbed: BackgroundUsageAbsorbed): number {
  return LLMCostCalculator.calculateCostMicrousd(
    absorbed.provider,
    absorbed.model,
    absorbed.usage,
    undefined,
    absorbed.routeId,
  );
}

export async function reserveBackgroundUsage(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  idempotencyKey: string;
  requestHash: string;
  provider: string;
  model: string;
  routeId?: string | null;
  estimatedPromptTokens: number;
  maxOutputTokens: number;
  leaseSeconds: number;
  quotaFeature?: string;
  /** The chat or session the call served, carried onto its cost row. */
  attribution?: UsageAttribution;
  /** The request's network (`clientNetworkIdentifier`), for the Free per-network cap. */
  networkId?: string | null;
  /**
   * The person asked for this call themselves. One that gave them nothing and whose use was counted
   * or estimated then falls under the account's day for uncharged turns, as a chat turn does.
   */
  askedFor?: boolean;
}): Promise<BackgroundUsageLease> {
  // The owner's rule (BILLING-BACKGROUND-FAILURE-COST-ROW-01): a call that
  // fails after the provider started is never charged, and its provider cost is
  // always recorded. With no usage back, that cost is the call's admission
  // estimate, the same figure lease recovery books for a call in flight.
  const admissionMicrousd = LLMCostCalculator.calculateCostMicrousd(
    input.provider,
    input.model,
    {
      promptTokens: input.estimatedPromptTokens,
      completionTokens: input.maxOutputTokens,
      totalTokens: input.estimatedPromptTokens + input.maxOutputTokens,
    },
    undefined,
    input.routeId,
  );
  let providerStarted = false;
  const isNeverCharged = (cost: FailureCost): boolean =>
    input.askedFor !== true ||
    cost.neverCharged === true ||
    cost.reason === BACKGROUND_FAILURE_USAGE_UNKNOWN;
  // What a failed call books as absorbed cost: the measured spend when usage
  // came back, else the admission estimate once the provider was reached. An
  // absorbed answer means the provider returned, so it counts as started even
  // when it reported no usage.
  const failureCost = (absorbed: BackgroundUsageAbsorbed | undefined): FailureCost | null => {
    if (absorbed && absorbed.usage.totalTokens > 0) {
      return {
        provider: absorbed.provider,
        model: absorbed.model,
        usage: absorbed.usage,
        microusd: absorbedMicrousd(absorbed),
        reason: absorbed.reason,
        ...(absorbed.neverCharged ? { neverCharged: true } : {}),
      };
    }
    if (!providerStarted && !absorbed) return null;
    return {
      provider: input.provider,
      model: input.model,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      microusd: admissionMicrousd,
      reason: BACKGROUND_FAILURE_USAGE_UNKNOWN,
    };
  };

  if (isFreePlanTier(input.planTier)) {
    const begun = await beginFreeTrialRequest({
      userId: input.userId,
      requestId: input.idempotencyKey,
      estimatedMicrousd: admissionMicrousd,
      leaseSeconds: input.leaseSeconds,
      provider: input.provider,
      model: input.model,
      feature: 'background',
      ...(input.networkId ? { networkId: input.networkId } : {}),
      // The Free reservation keeps a conversation as a uuid column.
      ...(input.attribution?.sessionId && UUID.test(input.attribution.sessionId)
        ? { conversationId: input.attribution.sessionId }
        : {}),
    });
    if (!begun.ok) {
      // A repeated id is answered as the paid ledger answers it, so a resend
      // is never mistaken for the account running out of Free usage.
      const repeated = begun.code === 'budget_reached' ? begun.repeated : undefined;
      if (repeated === 'in_progress') {
        throw new ManagedUsageRequestError(
          'An identical request is already in progress.',
          409,
          'idempotency_in_progress',
        );
      }
      if (repeated === 'settled') {
        throw new ManagedUsageRequestError(
          'This idempotency key has already reached a terminal state. Start a deliberate new request with a new key.',
          409,
          'idempotency_replay',
        );
      }
      // A Free program refusal is not the account's own limit, and says which it is.
      if (begun.code === 'program_refused') {
        throw freeUsageRefusalError(begun.reason, begun.resetAt, begun.feature);
      }
      throw new ManagedUsageRequestError(
        'The Free usage windows cannot cover this call.',
        429,
        'free_trial_token_budget_reached',
      );
    }
    const reservation = begun.reservation;
    return {
      providerStarted: () => {
        providerStarted = true;
        return Promise.resolve();
      },
      completed: async ({ provider, model, routeId, usage }) => {
        await settleFreeTrialRequest({
          reservation,
          outcome: 'completed',
          provider,
          model,
          usage,
          cost: {
            tokenMicrousd: LLMCostCalculator.calculateCostMicrousd(
              provider,
              model,
              usage,
              undefined,
              routeId,
            ),
            toolMicrousd: 0,
          },
        });
      },
      failed: async (_record, absorbed) => {
        const cost = failureCost(absorbed);
        if (!cost) {
          await settleFreeTrialRequest({ reservation, outcome: 'failed' });
          return;
        }
        await settleFreeTrialRequest({
          reservation,
          outcome: 'failed',
          neverCharged: isNeverCharged(cost),
          provider: cost.provider,
          model: cost.model,
          usage: cost.usage,
          cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: cost.microusd },
        });
      },
    };
  }

  const reservation = await reserveManagedUsageRequest({
    db: input.db,
    userId: input.userId,
    organizationId: input.organizationId,
    idempotencyKey: input.idempotencyKey,
    requestHash: input.requestHash,
    provider: input.provider,
    model: input.model,
    estimatedCostCents: LLMCostCalculator.estimateCost(
      input.provider,
      input.model,
      input.estimatedPromptTokens,
      input.maxOutputTokens,
    ),
    leaseSeconds: input.leaseSeconds,
    planTier: input.planTier,
    isFlagship: isFlagshipModel(input.model),
    ...(input.quotaFeature ? { quotaFeature: input.quotaFeature } : {}),
  });
  const attribution = input.attribution ? { attribution: input.attribution } : {};
  return {
    providerStarted: async () => {
      await markManagedUsageProviderStarted(reservation);
      providerStarted = true;
    },
    completed: async ({ provider, model, routeId, usage, record }) => {
      await finalizeManagedUsageRequest({
        ...reservation,
        ...attribution,
        outcome: 'completed',
        actualCostMicrousd: LLMCostCalculator.calculateCostMicrousd(
          provider,
          model,
          usage,
          undefined,
          routeId,
        ),
        usage: record,
      });
    },
    failed: async (record, absorbed) => {
      const cost = failureCost(absorbed);
      await finalizeManagedUsageRequest({
        ...reservation,
        ...attribution,
        outcome: 'failed',
        actualCostCents: 0,
        usage: record,
        ...(cost
          ? {
              absorbedProviderCostMicrousd: cost.microusd,
              absorbedReason: cost.reason,
              neverCharged: isNeverCharged(cost),
            }
          : {}),
      });
    },
  };
}
