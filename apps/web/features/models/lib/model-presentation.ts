import { evaluateModelEnvironment } from '@agiworkforce/types';
import { getModelMetadata } from '@shared/config/llm';
import { formatTokenCount } from '@features/code/code-surface';
import type { ModelCatalogueEntry } from '@/app/api/models/catalogue/route';
import { FREE_MODEL_PROMOTION_PICKER_LABEL } from '@features/chat/lib/free-model-promotion-copy';

export const UNPUBLISHED_VALUE = 'Not published';

export function modelSummary(entry: ModelCatalogueEntry): string {
  const bestFor = getModelMetadata(entry.id)?.bestFor ?? [];
  return bestFor.slice(0, 3).join(' · ');
}

export function tokenCeilingLabel(tokens: number | null): string {
  if (tokens === null || tokens <= 0) return UNPUBLISHED_VALUE;
  return `${formatTokenCount(tokens)} tokens`;
}

const UNAVAILABLE_REASON_LABEL: Readonly<
  Record<NonNullable<ModelCatalogueEntry['unavailableReason']>, string>
> = {
  region: 'Not available in your region',
  workspace_policy: 'Turned off by your workspace',
};

/** Why a model no plan would unlock cannot be used, or null when a plan would. */
export function unavailableReasonLabel(entry: ModelCatalogueEntry): string | null {
  return entry.unavailableReason ? UNAVAILABLE_REASON_LABEL[entry.unavailableReason] : null;
}

export function accessLabel(entry: ModelCatalogueEntry, planLabel: string): string {
  if (entry.eventAccess) return 'Free during event';
  if (entry.promotionEndsAt) return FREE_MODEL_PROMOTION_PICKER_LABEL;
  if (entry.admitted) return planLabel ? `Included in ${planLabel}` : 'Included in your plan';
  const unavailable = unavailableReasonLabel(entry);
  if (unavailable) return unavailable;
  return entry.minimumPlanLabel ? `Upgrade to use · ${entry.minimumPlanLabel}` : 'Not available';
}

function environmentLock(entry: ModelCatalogueEntry): { selectable: boolean; reason?: string } {
  return evaluateModelEnvironment(entry.requiresEnvironment ?? undefined, undefined);
}

export function statusLabel(entry: ModelCatalogueEntry): string | null {
  if (entry.temporarilyUnavailable) return 'Temporarily unavailable';
  if (entry.availability !== 'live') return 'Coming soon';
  const environment = environmentLock(entry);
  if (!environment.selectable) return environment.reason ?? null;
  return null;
}

/**
 * Says when a still-selectable model stops being offered. A model that has
 * already passed its date keeps the notice in the past tense rather than
 * dropping it, because it is still in the catalogue and still selectable.
 */
export function retirementLabel(entry: ModelCatalogueEntry, now: Date = new Date()): string | null {
  const deprecatedOn = entry.deprecatedOn;
  if (!deprecatedOn) return null;
  const date = new Date(`${deprecatedOn}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const formatted = date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return date.getTime() <= now.getTime() ? `Retired ${formatted}` : `Retiring ${formatted}`;
}

export function upgradePlanFor(entry: ModelCatalogueEntry): string | null {
  if (entry.admitted || !entry.minimumPlan) return null;
  if (entry.temporarilyUnavailable || entry.availability !== 'live') return null;
  return environmentLock(entry).selectable ? entry.minimumPlan : null;
}

export function isSelectable(entry: ModelCatalogueEntry): boolean {
  return (
    entry.admitted &&
    !entry.temporarilyUnavailable &&
    entry.availability === 'live' &&
    environmentLock(entry).selectable
  );
}
