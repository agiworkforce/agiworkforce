import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { resolveAutoRoute } from '@agiworkforce/routing';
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
import { managedCloudRoutingRequest } from '@/lib/server/managed-cloud-routing/admission';
import { conversationKeepsOutOfTraining } from '@/lib/services/health-space-service';
import { scopedRequestForOrganization } from '@/lib/services/managed-compute-access';
import { isProprietaryShareSpent } from '@/lib/services/managed-usage-request-service';
import { resolveEffectiveWorkspaceControls } from '@/lib/services/organization-policy-gate';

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
  /** Every model the person may use here, by name. */
  models: CouncilModel[];
  /** The ones the council chooses from by itself. */
  choices: CouncilModel[];
  refusal(modelId: string): RefusedCouncilModel;
}

/** The highest reasoning the workspace allows now. */
export async function readWorkspaceMaxEffort(
  db: DatabaseAdapter,
  key: { userId: string; organizationId: string | null },
): Promise<CouncilState['maxEffort']> {
  const workspace = await resolveEffectiveWorkspaceControls(
    db,
    key.userId,
    scopedRequestForOrganization(key.organizationId),
  );
  return workspace?.controls.maxReasoningEffort ?? null;
}

/**
 * The models this person may use right now, from the list the model picker shows
 * them. A chat that holds health or connected account data keeps to the ones that
 * do not train on it.
 */
export async function readCouncilModels(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  conversationId: string | null;
  planTier: string;
}): Promise<CouncilModels> {
  const { db, userId, organizationId, conversationId, planTier } = input;
  const account = { db, userId, organizationId, conversationId };
  const [routing, entries, shareSpent, keepsOutOfTraining] = await Promise.all([
    managedCloudRoutingRequest({
      kind: 'background',
      account,
      planTier,
      need: { taskType: 'reasoning', exactSelection: true },
    }),
    buildCatalogueEntries(planTier, undefined, account),
    isProprietaryShareSpent({ db, userId, planTier }),
    conversationId ? conversationKeepsOutOfTraining(db, userId, conversationId) : false,
  ]);
  // The picker lists a model that any provider serves. A call here takes the one route the rules
  // of this chat leave, and that one has to have a key.
  const isServed = (modelId: string): boolean => {
    if (routing.status !== 'ready') return false;
    const { availableProviderIds: configured } = routing.request;
    const route = resolveAutoRoute({ ...routing.request, selection: modelId });
    return (
      route.status === 'selected' &&
      route.modelKey === modelId &&
      (!configured || configured.has(route.provider))
    );
  };
  const usable = entries.filter(
    (entry) =>
      entry.admitted &&
      !entry.temporarilyUnavailable &&
      entry.availability === 'live' &&
      entry.requiresEnvironment === null &&
      !entry.isRouter &&
      isServed(entry.id),
  );
  const models = usable.flatMap((entry) => toCouncilModel(entry) ?? []);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const unavailable = (name: string) =>
    keepsOutOfTraining
      ? `${name} cannot be used in this chat, which keeps to models that do not train on it.`
      : `${name} is not available right now.`;
  // As Auto does: nobody named these, so none is from a provider a person has to turn on by name,
  // and none spends credits on a share that is used up.
  const choosable = models.filter((model) => {
    const provider = getModelMetadataById(model.id)?.provider;
    return provider !== undefined && !AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(provider);
  });
  const open = choosable.filter((model) => !model.proprietary);
  return {
    models,
    choices: shareSpent && open.length > 0 ? open : choosable,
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
          : { code: 'model_unavailable', message: unavailable(name) };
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
      return { code: 'model_unavailable', message: unavailable(name) };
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
