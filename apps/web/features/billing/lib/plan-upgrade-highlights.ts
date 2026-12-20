import {
  billingPlanCapabilitiesAddedOver,
  getBillingPlanProductLimits,
  getPlanMaxScheduledTasks,
  planIncludesAgiCode,
  PRODUCT_NAMES,
  toEnforceableBillingPlanLimit,
  type BillingPlanCapability,
  type BillingPlanLimit,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { formatBytes } from '@shared/utils/format';
import {
  CURRENT_RELEASE_STATE,
  planCapabilityLabel,
  planCapabilityReleased,
  type ProductReleaseState,
} from './plan-capability-release';
import { COMPARED_LIMIT_LABELS, formatCount } from './plan-display';

/** The plan a welcome compares against, the same baseline the upgrade prompts use. */
export const PLAN_HIGHLIGHT_BASELINE: BillingPlanTier = 'free';

export type PlanHighlightId =
  | BillingPlanCapability
  | 'agi_code'
  | 'scheduled_tasks'
  | 'unlimited_projects'
  | 'file_storage'
  | 'concurrent_chats'
  | 'web_searches'
  | 'file_uploads';

export interface PlanHighlight {
  id: PlanHighlightId;
  title: string;
  /** One line formatted from the plan's catalog limits; null when the catalog has no number for it. */
  description: string | null;
  /** The same fact in words that fit inside a sentence listing several. */
  summary: string;
}

export interface PlanHighlights {
  /** Highlights that carry a description, in full rows of two or three. */
  tiles: PlanHighlight[];
  /** Everything else the plan adds, in the order it should be read. */
  alsoIncluded: PlanHighlight[];
}

const TILE_ORDER: readonly PlanHighlightId[] = [
  'deep_research',
  'image_generation',
  'agi_code',
  'scheduled_tasks',
  'unlimited_projects',
  'file_storage',
  'concurrent_chats',
  'web_searches',
  'file_uploads',
];

const MAX_TILES = 6;

/** A highlight names a number only when the plan sets a positive one: unlimited, custom and zero say nothing. */
function positive(enforceable: number | null): number | null {
  return enforceable !== null && enforceable > 0 ? enforceable : null;
}

function grew(plan: BillingPlanLimit | undefined, baseline: BillingPlanLimit | undefined): boolean {
  if (plan === undefined) return false;
  if (plan === 'unlimited') return baseline !== 'unlimited';
  if (baseline === undefined) return false;
  const planCount = toEnforceableBillingPlanLimit(plan);
  const baselineCount = toEnforceableBillingPlanLimit(baseline);
  return planCount !== null && baselineCount !== null && planCount > baselineCount;
}

function capabilityHighlight(
  capability: BillingPlanCapability,
  plan: BillingPlanTier,
  release: ProductReleaseState,
): PlanHighlight {
  const title = planCapabilityLabel(capability, release);
  const limits = getBillingPlanProductLimits(plan);
  if (capability === 'deep_research') {
    const reports = positive(toEnforceableBillingPlanLimit(limits?.monthlyDeepResearch));
    return {
      id: capability,
      title,
      description: reports === null ? null : `Up to ${formatCount(reports)} reports a month.`,
      summary: title,
    };
  }
  if (capability === 'image_generation') {
    const images = positive(toEnforceableBillingPlanLimit(limits?.dailyImages));
    return {
      id: capability,
      title,
      description: images === null ? null : `Up to ${formatCount(images)} images a day.`,
      summary: title,
    };
  }
  return { id: capability, title, description: null, summary: title };
}

/**
 * What a plan adds over the baseline: the same set `billingPlanUpgradeHighlights`
 * names, less what has not shipped, plus the product limits that grew. Each
 * description is formatted from BILLING_PLAN_PRODUCT_LIMITS when it is read, so
 * the welcome can never drift from the pricing catalog.
 */
export function planUpgradeHighlights(
  plan: BillingPlanTier,
  release: ProductReleaseState = CURRENT_RELEASE_STATE,
): PlanHighlights {
  const baseline = PLAN_HIGHLIGHT_BASELINE;
  const limits = getBillingPlanProductLimits(plan);
  const baseLimits = getBillingPlanProductLimits(baseline);
  const items: PlanHighlight[] = billingPlanCapabilitiesAddedOver(plan, baseline)
    .filter((capability) => planCapabilityReleased(capability, release))
    .map((capability) => capabilityHighlight(capability, plan, release));

  if (planIncludesAgiCode(plan) && !planIncludesAgiCode(baseline)) {
    const sandboxes = positive(toEnforceableBillingPlanLimit(limits?.maxSandboxes));
    items.push({
      id: 'agi_code',
      title: PRODUCT_NAMES.code,
      description: sandboxes === null ? null : `Up to ${formatCount(sandboxes)} cloud sandboxes.`,
      summary: PRODUCT_NAMES.code,
    });
  }
  const scheduledTasks = getPlanMaxScheduledTasks(plan);
  if (getPlanMaxScheduledTasks(baseline) === 0 && scheduledTasks !== 0) {
    items.push({
      id: 'scheduled_tasks',
      title: COMPARED_LIMIT_LABELS.maxScheduledTasks,
      description:
        scheduledTasks === null
          ? 'No set limit.'
          : `Up to ${formatCount(scheduledTasks)} scheduled tasks.`,
      summary:
        scheduledTasks === null
          ? 'scheduled tasks with no set limit'
          : `${formatCount(scheduledTasks)} scheduled tasks`,
    });
  }
  if (
    toEnforceableBillingPlanLimit(baseLimits?.projects) !== null &&
    limits?.projects === 'unlimited'
  ) {
    items.push({
      id: 'unlimited_projects',
      title: COMPARED_LIMIT_LABELS.projects,
      description: 'No set limit.',
      summary: 'projects with no set limit',
    });
  }

  if (limits && baseLimits) {
    const storage = positive(toEnforceableBillingPlanLimit(limits.knowledgeStorageBytes));
    if (storage !== null && grew(limits.knowledgeStorageBytes, baseLimits.knowledgeStorageBytes)) {
      const size = formatBytes(storage, 0);
      items.push({
        id: 'file_storage',
        title: COMPARED_LIMIT_LABELS.knowledgeStorageBytes,
        description: `${size} for your files.`,
        summary: `${size} of file storage`,
      });
    }
    const chats = positive(toEnforceableBillingPlanLimit(limits.maxConcurrentTurns));
    if (chats !== null && grew(limits.maxConcurrentTurns, baseLimits.maxConcurrentTurns)) {
      items.push({
        id: 'concurrent_chats',
        title: COMPARED_LIMIT_LABELS.maxConcurrentTurns,
        description: `Run up to ${formatCount(chats)} chats at the same time.`,
        summary: `${formatCount(chats)} chats at once`,
      });
    }
    const searches = positive(toEnforceableBillingPlanLimit(limits.dailyWebSearches));
    if (searches !== null && grew(limits.dailyWebSearches, baseLimits.dailyWebSearches)) {
      items.push({
        id: 'web_searches',
        title: 'Web searches',
        description: `Up to ${formatCount(searches)} a day.`,
        summary: `${formatCount(searches)} web searches a day`,
      });
    }
    const uploads = positive(toEnforceableBillingPlanLimit(limits.dailyAttachmentUploads));
    if (
      uploads !== null &&
      grew(limits.dailyAttachmentUploads, baseLimits.dailyAttachmentUploads)
    ) {
      items.push({
        id: 'file_uploads',
        title: 'File uploads',
        description: `Up to ${formatCount(uploads)} a day, ${formatBytes(limits.maxAttachmentBytes, 0)} each.`,
        summary: `${formatCount(uploads)} file uploads a day`,
      });
    }
  }

  const described = TILE_ORDER.flatMap((id) => {
    const item = items.find((candidate) => candidate.id === id);
    return item?.description ? [item] : [];
  });
  const tileCount =
    described.length >= MAX_TILES ? MAX_TILES : described.length >= 4 ? 4 : described.length;
  const tiles = described.slice(0, tileCount);
  const shown = new Set(tiles.map((tile) => tile.id));
  const remaining = items.filter((item) => !shown.has(item.id));
  const unquantified = remaining.filter((item) => !item.description);
  const overflow = TILE_ORDER.flatMap((id) => {
    const item = remaining.find((candidate) => candidate.id === id && candidate.description);
    return item ? [item] : [];
  });
  return { tiles, alsoIncluded: [...unquantified, ...overflow] };
}
