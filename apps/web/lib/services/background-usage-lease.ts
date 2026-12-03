import 'server-only';

import { isFlagshipModel } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { UsageAttribution } from '@/lib/billing/usage-attribution';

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
  failed(record: Record<string, unknown>): Promise<void>;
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
}): Promise<BackgroundUsageLease> {
  if (isFreePlanTier(input.planTier)) {
    const begun = await beginFreeTrialRequest({
      userId: input.userId,
      requestId: input.idempotencyKey,
      estimatedMicrousd: LLMCostCalculator.calculateCostMicrousd(
        input.provider,
        input.model,
        {
          promptTokens: input.estimatedPromptTokens,
          completionTokens: input.maxOutputTokens,
          totalTokens: input.estimatedPromptTokens + input.maxOutputTokens,
        },
        undefined,
        input.routeId,
      ),
      leaseSeconds: input.leaseSeconds,
      provider: input.provider,
      model: input.model,
      feature: 'background',
      // The Free reservation keeps a conversation as a uuid column.
      ...(input.attribution?.sessionId && UUID.test(input.attribution.sessionId)
        ? { conversationId: input.attribution.sessionId }
        : {}),
    });
    if (!begun.ok) {
      throw new ManagedUsageRequestError(
        'The Free usage windows cannot cover this call.',
        429,
        'free_trial_token_budget_reached',
      );
    }
    const reservation = begun.reservation;
    return {
      providerStarted: () => Promise.resolve(),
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
      failed: async () => {
        await settleFreeTrialRequest({ reservation, outcome: 'failed' });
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
    providerStarted: () => markManagedUsageProviderStarted(reservation),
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
    failed: async (record) => {
      await finalizeManagedUsageRequest({
        ...reservation,
        ...attribution,
        outcome: 'failed',
        actualCostCents: 0,
        usage: record,
      });
    },
  };
}
