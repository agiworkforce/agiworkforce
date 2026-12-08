import type { RouteOverrideStage } from '@agiworkforce/cloud-contracts/staff-console';

import { slugify } from './kill-switches';
import { ROUTING_FLAG_PREFIX } from './routing-flags';

/**
 * `routing.route.<model slug>`: which managed route serves one model, set from the
 * routing control (docs/specs/ceo-dashboard/runtime-routing.md). The variant names
 * the provider of the chosen route, and `off` serves the compiled ranking.
 */
export const ROUTE_OVERRIDE_FLAG_PREFIX = `${ROUTING_FLAG_PREFIX}route.`;

export function routeOverrideFlagKey(modelKey: string): string {
  return `${ROUTE_OVERRIDE_FLAG_PREFIX}${slugify(modelKey)}`;
}

export function isRouteOverrideFlagKey(key: string): boolean {
  return key.startsWith(ROUTE_OVERRIDE_FLAG_PREFIX);
}

/** What the person types to confirm a route change: it names the model and the provider. */
export function routeChangePhrase(modelKey: string, provider: string): string {
  return `${modelKey} via ${provider}`;
}

export const ROUTE_OVERRIDE_STAGE_OFF = 'off';
export const ROUTE_OVERRIDE_STAGE_COHORT = 'cohort';
export const ROUTE_OVERRIDE_STAGE_ALL = 'all';
const PERCENT_STAGE_PREFIX = 'percent:';
const PERCENT_STAGE = /^percent:([1-9][0-9]?)$/;

export type { RouteOverrideStage };

export function percentStage(percentage: number): RouteOverrideStage {
  return `${PERCENT_STAGE_PREFIX}${percentage}`;
}

/** `off`, `cohort`, `percent:1` to `percent:99`, or `all`; anything else is not a stage. */
export function parseRouteOverrideStage(value: string): RouteOverrideStage | null {
  if (
    value === ROUTE_OVERRIDE_STAGE_OFF ||
    value === ROUTE_OVERRIDE_STAGE_COHORT ||
    value === ROUTE_OVERRIDE_STAGE_ALL
  ) {
    return value;
  }
  return PERCENT_STAGE.test(value) ? (value as RouteOverrideStage) : null;
}

export function stagePercentage(stage: RouteOverrideStage): number | null {
  const match = PERCENT_STAGE.exec(stage);
  return match ? Number(match[1]) : null;
}

const COHORT_WIDTH = 1;
const ALL_WIDTH = 102;

/** How many people a stage reaches, as an order: off, the cohort, a percentage, everyone. */
export function stageWidth(stage: RouteOverrideStage): number {
  if (stage === ROUTE_OVERRIDE_STAGE_OFF) return 0;
  if (stage === ROUTE_OVERRIDE_STAGE_COHORT) return COHORT_WIDTH;
  if (stage === ROUTE_OVERRIDE_STAGE_ALL) return ALL_WIDTH;
  return COHORT_WIDTH + (stagePercentage(stage) ?? 0);
}

/** The cohort is where a route gathers its first samples, so only a stage past it is health-gated. */
export function stageNeedsHealthGate(stage: RouteOverrideStage): boolean {
  return stageWidth(stage) > COHORT_WIDTH;
}

/**
 * One route override as an audit string: `off`, or `<provider>:<stage>`. Audit detail
 * strings are cut at 256 characters, so this, not the rules array, is what a rollback
 * restores.
 */
export function routeOverrideLabel(provider: string | null, stage: RouteOverrideStage): string {
  return provider === null || stage === ROUTE_OVERRIDE_STAGE_OFF
    ? ROUTE_OVERRIDE_STAGE_OFF
    : `${provider}:${stage}`;
}

export function parseRouteOverrideLabel(
  label: string,
): { provider: string | null; stage: RouteOverrideStage } | null {
  if (label === ROUTE_OVERRIDE_STAGE_OFF)
    return { provider: null, stage: ROUTE_OVERRIDE_STAGE_OFF };
  const separator = label.indexOf(':');
  if (separator <= 0) return null;
  const stage = parseRouteOverrideStage(label.slice(separator + 1));
  if (!stage || stage === ROUTE_OVERRIDE_STAGE_OFF) return null;
  return { provider: label.slice(0, separator), stage };
}
