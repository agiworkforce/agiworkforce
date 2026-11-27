import {
  AGI_WORK_MODE,
  CLOUD_WORK_MODE_AUTO,
  canUseBillingPlanCapability,
  normalizeBillingPlanTier,
  type CloudWorkMode,
  type CloudWorkModeRequest,
} from '@agiworkforce/types';
import {
  classifyResponseOutputIntent,
  detectWorkTask,
  requestsSeparateImageResources,
} from '@agiworkforce/routing';
import {
  MAX_AGIWORK_GOAL_CHARS,
  WORK_MODE_HEADER,
  WORK_WITHHELD_HEADER,
  WORK_WITHHELD_REASONS,
  type WorkWithheldReason,
} from '@agiworkforce/cloud-contracts';

export interface TurnWorkModeResolution {
  requested: CloudWorkModeRequest | undefined;
  resolved: CloudWorkMode | undefined;
  autoPromoted: boolean;
  withheld: WorkWithheldReason | null;
}

export interface TurnWorkModeInput {
  requested: CloudWorkModeRequest | undefined;
  lastUserText: string;
  planTier: string | null | undefined;
  workspaceAllowsWork: boolean;
  research: boolean;
}

function asksForMedia(text: string): boolean {
  return classifyResponseOutputIntent(text) === 'image' || requestsSeparateImageResources(text);
}

export function resolveTurnWorkMode(input: TurnWorkModeInput): TurnWorkModeResolution {
  const explicit = {
    requested: input.requested,
    autoPromoted: false,
    withheld: null,
  };
  if (input.requested !== CLOUD_WORK_MODE_AUTO) {
    return { ...explicit, resolved: input.requested };
  }
  const chat: TurnWorkModeResolution = { ...explicit, resolved: 'chat' };
  if (input.research || !input.workspaceAllowsWork || asksForMedia(input.lastUserText)) return chat;
  if (detectWorkTask(input.lastUserText) === null) return chat;
  if (!canUseBillingPlanCapability(normalizeBillingPlanTier(input.planTier), 'agi_work')) {
    return { ...chat, withheld: WORK_WITHHELD_REASONS.planRequired };
  }
  return { ...explicit, resolved: AGI_WORK_MODE, autoPromoted: true };
}

export function autoWorkGoal(text: string): { goal: string } | undefined {
  const goal = text.trim().slice(0, MAX_AGIWORK_GOAL_CHARS).trim();
  return goal ? { goal } : undefined;
}

/**
 * The person asked the server to decide, not for a task, so a gate that would
 * refuse Work (a closed switch, a free-trial turn) answers in chat instead.
 */
export function demoteAutoPromotedWork(resolution: TurnWorkModeResolution): TurnWorkModeResolution {
  if (!resolution.autoPromoted) return resolution;
  return { ...resolution, resolved: 'chat', autoPromoted: false };
}

export function addWorkModeHeaders(
  headers: Record<string, string>,
  processed: { workModeResolution?: TurnWorkModeResolution },
): void {
  const resolution = processed.workModeResolution;
  if (!resolution || resolution.requested !== CLOUD_WORK_MODE_AUTO || !resolution.resolved) return;
  headers[WORK_MODE_HEADER] = resolution.resolved;
  if (resolution.withheld) headers[WORK_WITHHELD_HEADER] = resolution.withheld;
}
