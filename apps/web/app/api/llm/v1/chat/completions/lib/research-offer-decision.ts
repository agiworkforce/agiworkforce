import 'server-only';

import {
  canUseBillingPlanCapability,
  requireBillingPlanTier,
  type ModelCapabilities,
  type RoutingTaskType,
} from '@agiworkforce/types';
import { modelSupportsResearch } from '@/features/chat/lib/research-capability-gate';
import { readKillSwitchGate } from '@/lib/feature-flags/capability-gate';
import { logger } from '@/lib/logger';
import { researchOfferEnabled } from '@/lib/research-offer';

export interface ResearchOfferTurn {
  taskType: RoutingTaskType;
  researchAsked: boolean;
  /** Continue on an answer that already made its offer. */
  continuesAnswer: boolean;
  plan: string | null | undefined;
  /** The picked model; null for Auto, which finds one that can do the research. */
  pickedModel: {
    capabilities: Partial<ModelCapabilities> | undefined;
    contextWindow: number | undefined;
  } | null;
  /** Null when the setting could not be read. */
  readLockdown: () => Promise<boolean | null>;
  killSwitchSubject: Parameters<typeof readKillSwitchGate>[0];
}

/**
 * Whether the answer offers to run Deep Research on its question. The offer asks the question
 * again as research, so it is made only where that request would not be refused.
 */
export async function offersDeepResearch(turn: ResearchOfferTurn): Promise<boolean> {
  if (!researchOfferEnabled() || turn.taskType !== 'research') return false;
  if (turn.researchAsked || turn.continuesAnswer) return false;
  if (!canUseBillingPlanCapability(requireBillingPlanTier(turn.plan), 'deep_research'))
    return false;
  const model = turn.pickedModel;
  if (model && !modelSupportsResearch(model.capabilities, model.contextWindow)) return false;
  const [lockdown, gate] = await Promise.all([
    turn.readLockdown(),
    readKillSwitchGate(turn.killSwitchSubject).catch((error: unknown) => {
      logger.warn({ error }, 'Kill-switch gate unreadable; Deep Research is not offered');
      return null;
    }),
  ]);
  return (
    lockdown === false &&
    gate?.capabilityAllowed('canUseDeepResearch') === true &&
    gate.capabilityAllowed('canUseWebSearch')
  );
}
