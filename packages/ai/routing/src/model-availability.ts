/**
 * Whether a model can be served, per trust mode, and the one reason it cannot.
 *
 * Built on `resolveAutoRoute`'s own admission, so a surface that lists models
 * from this answer can never offer one the server then refuses: both ask the
 * same resolver the same question. The plan reason is decided by asking again
 * at the model's plan floor, so an upgrade is offered only when upgrading would
 * actually make the model servable. A model no plan can serve (no route, region,
 * past its date) reports that instead of an upgrade.
 *
 * @module model-availability
 */

import {
  canAccessModelForSubscriptionTier,
  getMinimumRequiredTier,
  isFreeBillingPlanTier,
} from '@agiworkforce/types';

import {
  modelsPastDeprecationDate,
  resolveAutoRoute,
  type AutoRouteDecision,
  type AutoRoutingRequest,
} from './auto';

export type ModelAvailabilityReason =
  | 'available'
  /** A higher plan serves it; `minimumPlan` names the plan. */
  | 'plan'
  /** Every route it has runs outside the request's data region. */
  | 'region'
  /** Past its deprecation date, or retired by the caller. */
  | 'retired'
  /** The workspace's model policy refuses it. */
  | 'workspace_policy'
  /** BYOK only: a route exists, but the user holds no key for its provider. */
  | 'needs_key'
  /** No route this mode can execute, on any plan. */
  | 'no_route'
  | 'unknown_model';

export interface ModeAvailability {
  available: boolean;
  reason: ModelAvailabilityReason;
  /** Set only for `plan`: the lowest plan that serves the model. */
  minimumPlan: Exclude<NonNullable<ReturnType<typeof getMinimumRequiredTier>>, 'free'> | null;
  /** Set only for `needs_key`: providers whose key would serve the model. */
  keyProviders: readonly string[];
}

export interface ModelAvailabilityAnswer {
  modelKey: string;
  managed: ModeAvailability;
  byok: ModeAvailability;
  local: ModeAvailability;
}

/**
 * The request a surface would send for this model, minus the selection: the
 * managed half is the exact request the request processor builds, so the
 * answer here is the answer there.
 */
export interface ModelAvailabilityInput {
  modelKey: string;
  managedRequest: Omit<AutoRoutingRequest, 'selection'>;
  /**
   * Providers the user holds a BYOK key for. `null` means the caller cannot
   * say, and BYOK is then answered as `needs_key` whenever a route exists.
   */
  byokProviderIds: ReadonlySet<string> | null;
}

const BYOK_TRUST_MODE = 'byok';
const LOCAL_TRUST_MODE = 'local';
const AVAILABILITY_TASK = 'general';

function answer(
  reason: ModelAvailabilityReason,
  extra: Partial<Pick<ModeAvailability, 'minimumPlan' | 'keyProviders'>> = {},
): ModeAvailability {
  return {
    available: reason === 'available',
    reason,
    minimumPlan: extra.minimumPlan ?? null,
    keyProviders: extra.keyProviders ?? [],
  };
}

function servesModel(decision: AutoRouteDecision, modelKey: string): boolean {
  return decision.status === 'selected' && decision.modelKey === modelKey;
}

function ask(request: AutoRoutingRequest): AutoRouteDecision {
  return resolveAutoRoute({ ...request, fallbackToAutoForCapabilityMismatch: false });
}

type PlanFloor = NonNullable<ReturnType<typeof getMinimumRequiredTier>>;

function upgradeablePlan(floor: PlanFloor): ModeAvailability['minimumPlan'] {
  return isFreeBillingPlanTier(floor) ? null : floor;
}

export function resolveManagedAvailability(
  input: Pick<ModelAvailabilityInput, 'modelKey' | 'managedRequest'>,
): ModeAvailability {
  const { modelKey, managedRequest } = input;
  const request = { ...managedRequest, selection: modelKey } as AutoRoutingRequest;
  const tier = request.subscriptionTier ?? null;
  const decision = ask(request);
  const entitled = tier !== null && canAccessModelForSubscriptionTier(modelKey, tier);
  if (entitled && servesModel(decision, modelKey)) return answer('available');
  if (decision.status === 'unavailable') {
    if (decision.code === 'unknown_selection') return answer('unknown_model');
    if (decision.code === 'model_not_available_in_region') return answer('region');
  }
  if (
    request.retiredModelKeys?.has(modelKey) === true ||
    modelsPastDeprecationDate().has(modelKey)
  ) {
    return answer('retired');
  }
  if (request.organizationPolicy && !servesModel(decision, modelKey)) {
    const withoutPolicy = ask({ ...request, organizationPolicy: null });
    if (servesModel(withoutPolicy, modelKey)) return answer('workspace_policy');
  }
  const floor = getMinimumRequiredTier(modelKey);
  // Only a plan the viewer lacks is an upgrade; a viewer already entitled whose
  // pick is refused is refused for a reason no plan changes.
  if (!entitled && floor && canAccessModelForSubscriptionTier(modelKey, floor)) {
    const atFloor = ask({ ...request, subscriptionTier: floor });
    if (servesModel(atFloor, modelKey)) {
      const minimumPlan = upgradeablePlan(floor);
      if (minimumPlan) return answer('plan', { minimumPlan });
    }
    if (atFloor.status === 'unavailable' && atFloor.code === 'model_not_available_in_region') {
      return answer('region');
    }
  }
  return answer('no_route');
}

export function resolveByokAvailability(
  input: Pick<ModelAvailabilityInput, 'modelKey' | 'byokProviderIds'>,
): ModeAvailability {
  const { modelKey, byokProviderIds } = input;
  const base = {
    selection: modelKey,
    taskType: AVAILABILITY_TASK,
    trustMode: BYOK_TRUST_MODE,
  } as AutoRoutingRequest;
  const any = ask(base);
  if (any.status === 'unavailable') {
    return answer(any.code === 'unknown_selection' ? 'unknown_model' : 'no_route');
  }
  if (!servesModel(any, modelKey)) return answer('no_route');
  const keyProviders = [
    any.provider,
    ...any.fallbacks
      .filter((fallback) => fallback.modelKey === modelKey)
      .map((fallback) => fallback.provider),
  ]
    .filter((provider, index, all) => all.indexOf(provider) === index)
    .sort();
  if (!byokProviderIds || byokProviderIds.size === 0) {
    return answer('needs_key', { keyProviders });
  }
  const keyed = ask({ ...base, availableProviderIds: byokProviderIds });
  if (servesModel(keyed, modelKey) && keyed.status === 'selected') {
    if (byokProviderIds.has(keyed.provider)) return answer('available');
  }
  return answer('needs_key', { keyProviders });
}

export function resolveLocalAvailability(modelKey: string): ModeAvailability {
  const decision = ask({
    selection: modelKey,
    taskType: AVAILABILITY_TASK,
    trustMode: LOCAL_TRUST_MODE,
  } as AutoRoutingRequest);
  if (servesModel(decision, modelKey)) return answer('available');
  if (decision.status === 'unavailable' && decision.code === 'unknown_selection') {
    return answer('unknown_model');
  }
  return answer('no_route');
}

export function resolveModelAvailability(input: ModelAvailabilityInput): ModelAvailabilityAnswer {
  return {
    modelKey: input.modelKey,
    managed: resolveManagedAvailability(input),
    byok: resolveByokAvailability(input),
    local: resolveLocalAvailability(input.modelKey),
  };
}
