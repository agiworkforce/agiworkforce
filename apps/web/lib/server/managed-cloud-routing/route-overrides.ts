import 'server-only';

import { modelRegistry } from '@agiworkforce/model-registry';
import { listManagedRoutesForModel, type ManagedModelRoute } from '@agiworkforce/types';

import {
  FLAG_OFF_VARIANT,
  FlagDefinitionInputSchema,
  type FlagDefinition,
  type FlagDefinitionInput,
  type FlagRule,
} from '@/lib/feature-flags/flag-definition';
import {
  ROUTE_OVERRIDE_STAGE_ALL,
  ROUTE_OVERRIDE_STAGE_COHORT,
  ROUTE_OVERRIDE_STAGE_OFF,
  percentStage,
  routeOverrideFlagKey,
  stagePercentage,
  type RouteOverrideStage,
} from '@/lib/feature-flags/route-override-key';

const COHORT_STAFF_RULE = 'cohort-staff';
const COHORT_ACCOUNTS_RULE = 'cohort-accounts';
const PERCENT_RULE = 'percent';
const OVERRIDE_OWNER = 'Model catalog and routing';

/**
 * Flag key to model key, by enumerating the compiled catalogue rather than parsing
 * the slug: a key that names no compiled model decodes to nothing.
 */
const MODEL_BY_FLAG_KEY: ReadonlyMap<string, string> = new Map(
  Object.keys(modelRegistry.models)
    .sort()
    .map((modelKey) => [routeOverrideFlagKey(modelKey), modelKey] as const),
);

export function modelKeyForRouteOverrideFlag(flagKey: string): string | null {
  return MODEL_BY_FLAG_KEY.get(flagKey) ?? null;
}

/** The managed routes of a model, when it has more than one to choose between. */
export function switchableRoutes(modelKey: string): readonly ManagedModelRoute[] {
  const routes = listManagedRoutesForModel(modelKey);
  return routes.length >= 2 ? routes : [];
}

export function switchableModelKeys(): readonly string[] {
  return [...MODEL_BY_FLAG_KEY.values()].filter(
    (modelKey) => switchableRoutes(modelKey).length > 0,
  );
}

/**
 * The resolver's `operatorRouteOrder` from one subject's evaluated routing flags. A
 * variant naming no compiled managed route of that model, `off` included, decodes to
 * nothing, so the compiled ranking stands: the catalogue is the ceiling.
 */
export function decodeOperatorRouteOrder(
  flagVariants: Readonly<Record<string, string>>,
): Record<string, string> {
  const order: Record<string, string> = {};
  for (const [flagKey, variant] of Object.entries(flagVariants)) {
    if (variant === FLAG_OFF_VARIANT) continue;
    const modelKey = MODEL_BY_FLAG_KEY.get(flagKey);
    if (!modelKey) continue;
    const route = switchableRoutes(modelKey).find((candidate) => candidate.provider === variant);
    if (route) order[modelKey] = route.routeId;
  }
  return order;
}

export interface RouteOverrideState {
  provider: string | null;
  stage: RouteOverrideStage;
  /** Accounts named in the cohort beside internal staff. */
  cohortAccountIds: readonly string[];
}

const NO_OVERRIDE: RouteOverrideState = {
  provider: null,
  stage: ROUTE_OVERRIDE_STAGE_OFF,
  cohortAccountIds: [],
};

/** The stage a stored definition serves. A killed definition serves `off`. */
export function readRouteOverrideState(definition: FlagDefinition | null): RouteOverrideState {
  if (!definition || definition.archivedAt !== null) return NO_OVERRIDE;
  const provider = definition.variants.find((variant) => variant !== FLAG_OFF_VARIANT) ?? null;
  const rule = (id: string) => definition.rules.find((candidate) => candidate.id === id);
  const cohortAccountIds = rule(COHORT_ACCOUNTS_RULE)?.conditions.userIds ?? [];
  if (!provider || definition.killSwitch) {
    return { provider, stage: ROUTE_OVERRIDE_STAGE_OFF, cohortAccountIds };
  }
  if (definition.defaultVariant === provider) {
    return { provider, stage: ROUTE_OVERRIDE_STAGE_ALL, cohortAccountIds };
  }
  const percent = rule(PERCENT_RULE);
  if (percent?.variant === provider && percent.rollout && 'percentage' in percent.rollout) {
    return { provider, stage: percentStage(percent.rollout.percentage), cohortAccountIds };
  }
  if (rule(COHORT_STAFF_RULE)?.variant === provider) {
    return { provider, stage: ROUTE_OVERRIDE_STAGE_COHORT, cohortAccountIds };
  }
  return { provider, stage: ROUTE_OVERRIDE_STAGE_OFF, cohortAccountIds };
}

/**
 * The one shape the routing control writes. The cohort (internal staff, plus any
 * named accounts) stays in the definition at every stage, serving `off` when the
 * stage is off, so a rollback to `cohort` finds the same people it left.
 */
export function routeOverrideDefinition(
  modelKey: string,
  provider: string,
  stage: RouteOverrideStage,
  cohortAccountIds: readonly string[],
): FlagDefinitionInput {
  const served = stage === ROUTE_OVERRIDE_STAGE_OFF ? FLAG_OFF_VARIANT : provider;
  const rules: Array<Record<string, unknown>> = [
    { id: COHORT_STAFF_RULE, conditions: { internalStaffOnly: true }, variant: served },
  ];
  if (cohortAccountIds.length > 0) {
    rules.push({
      id: COHORT_ACCOUNTS_RULE,
      conditions: { userIds: [...cohortAccountIds] },
      variant: served,
    });
  }
  const percentage = stagePercentage(stage);
  if (percentage !== null) {
    rules.push({
      id: PERCENT_RULE,
      conditions: {},
      rollout: { percentage },
      bucketBy: 'user',
      variant: provider,
    });
  }
  return FlagDefinitionInputSchema.parse({
    key: routeOverrideFlagKey(modelKey),
    description: `Which managed route serves ${modelKey}. Changed only from the routing control.`,
    killSwitch: false,
    variants: [FLAG_OFF_VARIANT, provider],
    defaultVariant: stage === ROUTE_OVERRIDE_STAGE_ALL ? provider : FLAG_OFF_VARIANT,
    rules: rules as FlagRule[],
    expiresAt: null,
    owner: OVERRIDE_OWNER,
  });
}
