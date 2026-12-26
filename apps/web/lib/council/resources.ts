import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  describeRetiredModel,
  getModelFamilySlot,
  getModelFamilySlotForModel,
  getModelMetadataById,
  isFlagshipModel,
  modelDisplayNameById,
  resolveRetiredModelSuccessor,
} from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { buildCatalogueEntries, type CatalogueEntry } from '@/lib/server/model-catalogue';

import type { CouncilTier } from './roles';
import {
  modelForAddedAgent,
  replacementAdjudicator,
  type CouncilModel,
  type RefusedCouncilModel,
} from './lineup';
import type { CouncilPlannerEnv } from './planner';
import { councilPricing, listCostMicrousd, promptTokens } from './pricing';
import type { CouncilSettings } from './settings';
import type { CouncilState } from './state';

/** What an ordinary council call reads and writes, to compare what models cost. */
const TYPICAL_CALL = { input: 6_000, output: 3_000 };
const TIER_OF_QUALITY: Readonly<Record<string, CouncilTier>> = {
  fast: 'fast',
  balanced: 'balanced',
  best: 'frontier',
};

function tierOf(modelId: string): CouncilTier {
  const slot = getModelFamilySlotForModel(modelId);
  const tier = slot ? getModelFamilySlot(slot).tier : null;
  if (tier === 'fast' || tier === 'balanced' || tier === 'frontier') return tier;
  return TIER_OF_QUALITY[getModelMetadataById(modelId)?.qualityTier ?? 'balanced'] ?? 'balanced';
}

function priceOf(modelId: string): number | null {
  try {
    const cost = listCostMicrousd(modelId, TYPICAL_CALL.input, TYPICAL_CALL.output);
    return Number.isFinite(cost) && cost > 0 ? cost : null;
  } catch {
    // A model with no published price cannot be held to a limit, so no council uses it.
    return null;
  }
}

function toCouncilModel(entry: CatalogueEntry): CouncilModel | null {
  const typicalMicrousd = priceOf(entry.id);
  if (typicalMicrousd === null) return null;
  return {
    id: entry.id,
    name: entry.displayName,
    maker: entry.developer,
    makerName: entry.developerLabel,
    tier: tierOf(entry.id),
    contextTokens: entry.contextTokens,
    tools: getModelMetadataById(entry.id)?.capabilities.tools === true,
    proprietary: isFlagshipModel(entry.id),
    typicalMicrousd,
  };
}

export interface CouncilModels {
  models: CouncilModel[];
  refusal(modelId: string): RefusedCouncilModel;
}

/** The models this person may use right now, from the list the model picker shows them. */
export async function readCouncilModels(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
}): Promise<CouncilModels> {
  const entries = await buildCatalogueEntries(input.planTier, undefined, {
    db: input.db,
    userId: input.userId,
    organizationId: input.organizationId,
  });
  const usable = entries.filter(
    (entry) =>
      entry.admitted &&
      !entry.temporarilyUnavailable &&
      entry.availability === 'live' &&
      entry.requiresEnvironment === null &&
      !entry.isRouter,
  );
  const models = usable.flatMap((entry) => toCouncilModel(entry) ?? []);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return {
    models,
    refusal(modelId) {
      const name = modelDisplayNameById(modelId) ?? 'This model';
      const entry = byId.get(modelId);
      if (!entry) {
        const retired = describeRetiredModel(modelId) !== null || !getModelMetadataById(modelId);
        return retired
          ? {
              code: 'model_retired',
              message: `${name} is no longer offered.`,
              successor: resolveRetiredModelSuccessor(modelId),
            }
          : { code: 'model_unavailable', message: `${name} is not available right now.` };
      }
      if (entry.unavailableReason === 'workspace_policy') {
        return { code: 'workspace_blocked', message: `Your workspace does not allow ${name}.` };
      }
      if (entry.minimumPlanLabel) {
        return {
          code: 'plan_required',
          message: `${name} is included from ${entry.minimumPlanLabel}.`,
        };
      }
      return { code: 'model_unavailable', message: `${name} is not available right now.` };
    },
  };
}

/** The least every agent is sent: the request and the chat so far, in the widest tokenizer. */
export function sharedPromptTokens(
  input: Pick<CouncilState, 'objective' | 'instructionsText' | 'contextText'>,
): number {
  const { objective, instructionsText, contextText } = input;
  return promptTokens([objective, instructionsText, contextText].join('\n')) + 2_000;
}

export function plannerEnv(input: {
  models: readonly CouncilModel[];
  settings: CouncilSettings;
  planTier: string;
  now?: number;
}): CouncilPlannerEnv {
  const contextTokens = (state: CouncilState) => sharedPromptTokens(state);
  return {
    now: input.now ?? Date.now(),
    newId: randomUUID,
    pricing: councilPricing(input.planTier),
    modelFor: (state, role) =>
      modelForAddedAgent({
        config: state.config,
        role,
        models: input.models,
        inUse: state.agents.map((agent) => agent.model),
        contextTokens: contextTokens(state),
      }),
    replacementFor: (state, agent) => {
      if (!input.settings.replaceAdjudicator) return null;
      const replacement = replacementAdjudicator({
        config: state.config,
        failed: agent.model,
        models: input.models,
        contextTokens: contextTokens(state),
      });
      if (replacement) {
        logger.warn(
          { runId: state.runId },
          '[council] the adjudicator is replaced for this council',
        );
      }
      return replacement;
    },
    shuffle: (runId, items) =>
      [...items].sort((left, right) =>
        orderKey(runId, left.id).localeCompare(orderKey(runId, right.id)),
      ),
  };
}

function orderKey(runId: string, id: string): string {
  return createHash('sha256').update(`${runId}:${id}`).digest('hex');
}
