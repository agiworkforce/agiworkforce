import 'server-only';

import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { modelRegistry, providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import { getModelMetadataById } from '@agiworkforce/types';
import {
  evaluateRouteAccess,
  explainRouteAdmission,
  isPickOnlySlot,
  resolveAutoRoute,
  routeAccessRefusalFor,
  routeDimensionsOf,
  type AutoRoutingRequest,
  type ModelAccessDecision,
  type RouteAccessPolicy,
  type IntrinsicCapability,
  type RoutingTaskType,
  type SelectedAutoRoute,
  type UnavailableAutoRoute,
} from '@agiworkforce/routing';
import { logger } from '@/lib/logger';
import { modelKeepsInputsOutOfTraining } from '@/lib/server/provider-training-opt-out';
import {
  dispatchProviderForRoute,
  dispatchProviderForSelectedRoute,
} from '@/lib/services/aggregator-routing';
import {
  productionPolicySource,
  type ManagedCloudAccount,
  type ManagedCloudPolicySource,
} from './policy-source';
import {
  buildManagedCloudRoutingRequest,
  managedRouteIdForHop,
  resolveResidencyRegion,
} from './routing-request';

export type { ManagedCloudAccount, ManagedCloudPolicySource } from './policy-source';

const UTILITY_SELECTION = 'auto';
const UTILITY_TIER = 'free';
const UTILITY_TASK_TYPE: RoutingTaskType = 'simple_chat';
/**
 * Every slot the economy tier may use, in the registry's order, except the
 * pick-only ones. Offered to a utility call as its slot preference so the slot
 * walk reaches the tier's other providers when the first slot's provider has
 * no funded key; the task policy alone names only the first. A pick-only slot
 * admits an explicit pick only, so a utility call never lands on it.
 */
const UTILITY_SLOTS: readonly string[] = (
  modelRegistry.policies.auto.tierAllowedSlots[UTILITY_TIER] ?? []
).filter((slotId) => !isPickOnlySlot(slotId));

const SLOT_MODELS: Readonly<Record<string, { readonly modelKey: string }>> =
  modelRegistry.policies.auto.slots;

/**
 * The person chose who reads the chat when they chose its model, so a helper
 * call on its text tries that provider's own economy slot first. A provider
 * without one, and Auto, leave the usual order.
 */
function utilitySlotsBeside(modelId: string | null | undefined): readonly string[] {
  const provider = modelId ? getModelMetadataById(modelId)?.provider : undefined;
  if (!provider) return UTILITY_SLOTS;
  const own = UTILITY_SLOTS.filter(
    (slotId) => getModelMetadataById(SLOT_MODELS[slotId]?.modelKey ?? '')?.provider === provider,
  );
  return [...own, ...UTILITY_SLOTS.filter((slotId) => !own.includes(slotId))];
}

/**
 * The resolver honours `usOnly` only on the plans that offer it, judged by the
 * request's tier. A utility call routes on the economy tier rather than the
 * user's plan, so a saved US-only preference is applied to it directly.
 */
const US_ONLY_EXCLUDED_PROVIDERS: ReadonlySet<string> = new Set([
  ...AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
  ...modelRegistry.policies.auto.providerPolicies.usOnly.excludedProviders,
]);

/**
 * Every per-account rule a call is admitted under, as read once for it. A turn
 * that has already read these hands them in rather than reading them twice.
 */
export interface ManagedCloudPolicySnapshot {
  noTrainingOnly: boolean;
  zeroDataRetentionOnly: boolean;
  /** The workspace model policy and its inference block, as one evaluator input. */
  organizationPolicy: RouteAccessPolicy | null;
  residencyRegion: string | null;
  usOnly: boolean;
}

export interface ManagedCloudNeed {
  selection?: string;
  taskType: RoutingTaskType;
  requiredCapabilities?: readonly IntrinsicCapability[];
  /** The selection is a pinned model: refuse rather than fall back to Auto. */
  exactSelection?: boolean;
  /**
   * The provider the call must dispatch through, for a caller whose transport
   * is already fixed (the Code session provider proxy, the Code agent loop that
   * speaks the model's own API). Admission then judges exactly the selection's
   * managed route on that provider, and refuses, never swaps, when there is
   * none or it is not admitted.
   */
  provider?: string;
  /** The content itself must stay off providers that may train (Google user data, health). */
  keepOutOfTraining?: boolean;
  requestId?: string;
  /** Routing slots to prefer among the admitted routes; a preference, never a gate. */
  preferSlots?: readonly string[];
  /** The model and task the conversation last served, for Auto's continuity. */
  continuity?: { currentModelKey?: string | null; previousTaskType?: RoutingTaskType | null };
  /** The rules the enclosing turn already read, so this call reads none of its own. */
  turnPolicy?: ManagedCloudPolicySnapshot;
}

/**
 * - `utility`: a short helper call on the user's content (title, follow-ups,
 *   memory). Always the economy slot, never the user's paid model access; it
 *   may still require a capability such as tool calling.
 * - `background`: work on the user's content on their own plan.
 * - `unattended`: an agent run nobody is watching (scheduled, Slack, mobile).
 * - `preview`: what a chat turn on this account would route to, without a call.
 * - `platform`: an answer the platform pays for, possibly to a visitor with
 *   no account; the per-account rules apply only when one is signed in.
 */
export type ManagedCloudCall =
  | {
      kind: 'utility';
      account: ManagedCloudAccount;
      need?: Pick<
        ManagedCloudNeed,
        'keepOutOfTraining' | 'turnPolicy' | 'requiredCapabilities' | 'preferSlots'
      > & {
        /** The model whose turn this helps, from a caller that names no conversation. */
        besideModel?: string | null;
      };
    }
  | {
      kind: 'background' | 'unattended' | 'preview';
      account: ManagedCloudAccount;
      planTier: string;
      need: ManagedCloudNeed;
    }
  | {
      kind: 'platform';
      account: ManagedCloudAccount | null;
      planTier: string;
      need: ManagedCloudNeed;
    };

export type ManagedCloudCallKind = ManagedCloudCall['kind'] | ManagedFixedModelCall['kind'];

/**
 * A call that is not a chat completion and has one model on one provider:
 * image and video generation, speech, transcription, live voice, embeddings,
 * the output classifier. Its model and transport are already chosen, so there
 * is nothing to rank; admission judges exactly that registry route under the
 * account's rules and the operator switches, and refuses, never swaps, when
 * the route is missing or not admitted. The chat runtime profile does not
 * apply, since these calls do not run on the chat runtime.
 */
export interface ManagedFixedModelCall {
  kind: 'fixed_model';
  account: ManagedCloudAccount;
  need: {
    modelKey: string;
    provider: string;
    keepOutOfTraining?: boolean;
    turnPolicy?: ManagedCloudPolicySnapshot;
  };
}

export interface ManagedFixedModelAdmitted {
  status: 'admitted';
  routeId: string;
  dispatchProvider: string;
  policy: ManagedCloudPolicySnapshot;
}

export type ManagedFixedModelAdmission = ManagedFixedModelAdmitted | ManagedCloudRefused;

export type ManagedCloudRefusalReason =
  /**
   * A workspace policy, retention requirement or region could not be read, or
   * the operator switches could not be, so nothing can be shown to be open.
   */
  | 'policy_unreadable'
  /** The content must stay out of training and no route that keeps it there can serve. */
  | 'no_training_route'
  /** No route the account's rules admit can serve this call. */
  | 'no_route';

export interface ManagedCloudAdmitted {
  status: 'admitted';
  route: SelectedAutoRoute;
  dispatchProvider: string;
  policy: ManagedCloudPolicySnapshot;
  request: AutoRoutingRequest;
}

export interface ManagedCloudRefused {
  status: 'refused';
  reason: ManagedCloudRefusalReason;
  code: UnavailableAutoRoute['code'] | null;
  /**
   * The workspace restriction that left no route, with its dimension
   * (developer, operator, gateway, processing or storage location, model), when
   * the workspace's route policy and nothing else is what refused. A caller
   * shows its reason rather than a generic "not available".
   */
  policy?: ModelAccessDecision;
}

export type ManagedCloudAdmission = ManagedCloudAdmitted | ManagedCloudRefused;

const OPEN_POLICY: ManagedCloudPolicySnapshot = {
  noTrainingOnly: false,
  zeroDataRetentionOnly: false,
  organizationPolicy: null,
  residencyRegion: null,
  usOnly: false,
};

async function readPolicy(
  account: ManagedCloudAccount,
  source: ManagedCloudPolicySource,
): Promise<ManagedCloudPolicySnapshot | null> {
  try {
    const [
      trainingOptOut,
      conversationKeepsOutOfTraining,
      zeroDataRetentionOnly,
      organizationPolicy,
      workspaceRegion,
      usOnly,
    ] = await Promise.all([
      source.trainingOptOut(account),
      source.conversationKeepsOutOfTraining(account),
      source.zeroDataRetentionRequired(account),
      source.workspaceModelPolicy(account),
      source.workspaceRegion(account),
      source.usOnly(account),
    ]);
    return {
      noTrainingOnly: trainingOptOut || conversationKeepsOutOfTraining,
      zeroDataRetentionOnly,
      organizationPolicy,
      residencyRegion: resolveResidencyRegion(workspaceRegion, source.deploymentRegion()),
      usOnly,
    };
  } catch (error) {
    logger.error(
      { error, userId: account.userId, organizationId: account.organizationId },
      '[managed-cloud-routing] an account rule could not be read; the call is refused',
    );
    return null;
  }
}

function callShape(call: ManagedCloudCall | ManagedFixedModelCall): {
  account: ManagedCloudAccount | null;
  selection: string;
  tier: string;
  need: Partial<ManagedCloudNeed> & { taskType: RoutingTaskType };
} {
  if (call.kind === 'fixed_model') {
    return {
      account: call.account,
      selection: call.need.modelKey,
      tier: UTILITY_TIER,
      need: { ...call.need, taskType: UTILITY_TASK_TYPE },
    };
  }
  if (call.kind === 'utility') {
    return {
      account: call.account,
      selection: UTILITY_SELECTION,
      tier: UTILITY_TIER,
      need: { ...call.need, taskType: UTILITY_TASK_TYPE },
    };
  }
  return {
    account: call.account,
    selection: call.need.selection ?? UTILITY_SELECTION,
    tier: call.planTier,
    need: call.need,
  };
}

function keepsOutOfTraining(
  route: Pick<SelectedAutoRoute, 'provider' | 'modelKey'>,
  dispatchProvider: string,
): boolean {
  return (
    providerKeepsInputsOutOfTraining(route.provider) &&
    providerKeepsInputsOutOfTraining(dispatchProvider) &&
    modelKeepsInputsOutOfTraining(route.modelKey)
  );
}

function refused(
  call: ManagedCloudCall | ManagedFixedModelCall,
  reason: ManagedCloudRefusalReason,
  code: UnavailableAutoRoute['code'] | null = null,
  policy?: ModelAccessDecision | null,
): ManagedCloudRefused {
  logger.warn(
    {
      kind: call.kind,
      reason,
      code,
      policyCode: policy?.code ?? null,
      dimension: policy?.dimension ?? null,
      userId: call.account?.userId ?? null,
    },
    '[managed-cloud-routing] call refused',
  );
  return { status: 'refused', reason, code, ...(policy ? { policy } : {}) };
}

export interface ManagedCloudRoutingRequest {
  status: 'ready';
  request: AutoRoutingRequest;
  policy: ManagedCloudPolicySnapshot;
  /** The same request with the training rule lifted, to tell that rule apart in a refusal. */
  withoutTrainingRule: () => AutoRoutingRequest;
}

/**
 * The providers a call may be dispatched to. A utility call also leaves out a
 * provider whose key the chat route found out of funds: it is a background
 * nicety with no one to retry it, so it goes to a funded provider instead.
 */
async function providersThatCanServe(
  call: ManagedCloudCall | ManagedFixedModelCall,
  source: ManagedCloudPolicySource,
): Promise<ReadonlySet<string>> {
  const available = source.availableProviderIds();
  if (call.kind !== 'utility' || available.size === 0) return available;
  const unfunded = await source.unfundedProviderIds([...available]);
  return unfunded.size === 0
    ? available
    : new Set([...available].filter((id) => !unfunded.has(id)));
}

export async function managedCloudRoutingRequest(
  call: ManagedCloudCall | ManagedFixedModelCall,
  source: ManagedCloudPolicySource = productionPolicySource,
): Promise<ManagedCloudRoutingRequest | ManagedCloudRefused> {
  const { account, selection, tier, need } = callShape(call);
  const requiredRouteId = need.provider
    ? managedRouteIdForHop({ modelKey: selection, provider: need.provider })
    : undefined;
  if (requiredRouteId === null) return refused(call, 'no_route', 'explicit_route_ineligible');
  const [read, killSwitches, besideModel, chosenSlots] = await Promise.all([
    need.turnPolicy ?? (account ? readPolicy(account, source) : OPEN_POLICY),
    source.killSwitches(account),
    call.kind === 'utility'
      ? (call.need?.besideModel ?? source.conversationModel(call.account))
      : null,
    call.kind === 'utility' ? undefined : source.chosenSlotsForAuto(selection, need.taskType, tier),
  ]);
  if (!read || killSwitches.status === 'unverifiable') return refused(call, 'policy_unreadable');
  const policy: ManagedCloudPolicySnapshot = {
    ...read,
    noTrainingOnly: read.noTrainingOnly || need.keepOutOfTraining === true,
  };

  const managedProviders = await providersThatCanServe(call, source);
  // An empty list reads as "not known" further on; for a utility call it means
  // no managed provider can serve it at all.
  if (call.kind === 'utility' && managedProviders.size === 0) {
    return refused(call, 'no_route', 'no_eligible_route');
  }
  const noTrainingProviders = new Set(
    [...managedProviders].filter(providerKeepsInputsOutOfTraining),
  );
  if (policy.noTrainingOnly && noTrainingProviders.size === 0) {
    return refused(call, 'no_training_route');
  }

  const requestFor = (noTrainingOnly: boolean): AutoRoutingRequest => ({
    ...buildManagedCloudRoutingRequest({
      selection,
      subscriptionTier: tier,
      taskType: need.taskType,
      routeHealth: need.continuity,
      availableProviderIds: noTrainingOnly ? noTrainingProviders : managedProviders,
      zeroDataRetentionOnly: policy.zeroDataRetentionOnly,
      zeroDataRetentionProviders: source.zeroDataRetentionProviders(),
      organizationPolicy: policy.organizationPolicy,
      usOnly: policy.usOnly,
      homeRegion: source.deploymentRegion(),
      residencyRegion: policy.residencyRegion,
      noTrainingOnly,
      switchedOff: killSwitches.switchedOff,
      ...(requiredRouteId ? { requiredRouteId } : {}),
      ...(need.preferSlots
        ? { preferSlots: need.preferSlots }
        : call.kind === 'utility'
          ? { preferSlots: utilitySlotsBeside(besideModel) }
          : chosenSlots
            ? { preferSlots: chosenSlots }
            : {}),
    }),
    ...(call.kind === 'utility' && policy.usOnly
      ? { excludedProviders: US_ONLY_EXCLUDED_PROVIDERS }
      : {}),
    ...(need.requiredCapabilities ? { requiredCapabilities: need.requiredCapabilities } : {}),
    ...(need.exactSelection ? { fallbackToAutoForCapabilityMismatch: false } : {}),
    ...(need.requestId ? { requestId: need.requestId } : {}),
  });

  return {
    status: 'ready',
    request: requestFor(policy.noTrainingOnly),
    policy,
    withoutTrainingRule: () => requestFor(false),
  };
}

export const FIXED_MODEL_POLICY_UNREADABLE_MESSAGE =
  'Model availability could not be confirmed. Try again in a moment.';

/** What a refused fixed-model admission tells the person, in one line. */
export function fixedModelRefusalMessage(
  admission: Pick<ManagedCloudRefused, 'reason' | 'policy'>,
  modelId: string,
): string {
  const name = getModelMetadataById(modelId)?.name ?? modelId;
  switch (admission.reason) {
    case 'policy_unreadable':
      return FIXED_MODEL_POLICY_UNREADABLE_MESSAGE;
    case 'no_training_route':
      return `${name} uses a provider that may train on what you send, and your privacy setting keeps your content away from those.`;
    case 'no_route':
      return (
        admission.policy?.reason ??
        `${name} is not available for your workspace right now. Choose another model.`
      );
  }
}

async function admitFixedModel(
  call: ManagedFixedModelCall,
  source: ManagedCloudPolicySource,
): Promise<ManagedFixedModelAdmission> {
  const built = await managedCloudRoutingRequest(call, source);
  if (built.status === 'refused') return built;
  const routeId = built.request.requiredRouteId;
  if (!routeId) return refused(call, 'no_route', 'explicit_route_ineligible');
  const offRuntime = ({ runtimeProfileId: _chatRuntime, ...request }: AutoRoutingRequest) =>
    request;
  const reasons = explainRouteAdmission(routeId, offRuntime(built.request));
  if (reasons.length > 0) {
    const trainingIsTheBlocker =
      built.policy.noTrainingOnly &&
      explainRouteAdmission(routeId, offRuntime(built.withoutTrainingRule())).length === 0;
    logger.info(
      { kind: call.kind, routeId, reasons },
      '[managed-cloud-routing] fixed-model route not admitted',
    );
    const policyRefusal = built.policy.organizationPolicy
      ? evaluateRouteAccess(built.policy.organizationPolicy, {
          provider: getModelMetadataById(call.need.modelKey)?.provider ?? null,
          transportProvider: call.need.provider,
          modelId: call.need.modelKey,
          route: routeDimensionsOf(routeId),
        })
      : null;
    return refused(
      call,
      trainingIsTheBlocker ? 'no_training_route' : 'no_route',
      'explicit_route_ineligible',
      policyRefusal?.allowed === false ? policyRefusal : null,
    );
  }
  const dispatchProvider = dispatchProviderForRoute(routeId) ?? call.need.provider;
  if (built.policy.noTrainingOnly && !keepsOutOfTraining(call.need, dispatchProvider)) {
    return refused(call, 'no_training_route', 'explicit_route_ineligible');
  }
  return { status: 'admitted', routeId, dispatchProvider, policy: built.policy };
}

export async function admitManagedCloudRoute(
  call: ManagedFixedModelCall,
  source?: ManagedCloudPolicySource,
): Promise<ManagedFixedModelAdmission>;
export async function admitManagedCloudRoute(
  call: ManagedCloudCall,
  source?: ManagedCloudPolicySource,
): Promise<ManagedCloudAdmission>;
export async function admitManagedCloudRoute(
  call: ManagedCloudCall | ManagedFixedModelCall,
  source: ManagedCloudPolicySource = productionPolicySource,
): Promise<ManagedCloudAdmission | ManagedFixedModelAdmission> {
  if (call.kind === 'fixed_model') return admitFixedModel(call, source);
  const built = await managedCloudRoutingRequest(call, source);
  if (built.status === 'refused') return built;
  const { request, policy } = built;

  const decision = resolveAutoRoute(request);
  if (decision.status === 'unavailable') {
    const trainingIsTheBlocker =
      policy.noTrainingOnly && resolveAutoRoute(built.withoutTrainingRule()).status === 'selected';
    return refused(
      call,
      trainingIsTheBlocker ? 'no_training_route' : 'no_route',
      decision.code,
      trainingIsTheBlocker ? null : routeAccessRefusalFor(request),
    );
  }

  // Auto still returns a parked route when nothing it may use has a funded key;
  // a utility call would only fail on it, so it is refused here instead.
  if (
    call.kind === 'utility' &&
    request.availableProviderIds &&
    !request.availableProviderIds.has(decision.provider)
  ) {
    return refused(call, 'no_route', 'no_eligible_route');
  }
  const dispatchProvider = dispatchProviderForSelectedRoute(decision);
  if (policy.noTrainingOnly && !keepsOutOfTraining(decision, dispatchProvider)) {
    return refused(call, 'no_training_route');
  }
  if (policy.organizationPolicy) {
    // The resolver already refused every governed route; this is the belt to
    // that braces, judged on the selected route's own dimensions.
    const access = evaluateRouteAccess(policy.organizationPolicy, {
      provider: getModelMetadataById(decision.modelKey)?.provider ?? null,
      transportProvider: decision.provider,
      modelId: decision.modelKey,
      route: routeDimensionsOf(decision.routeId),
    });
    if (!access.allowed) return refused(call, 'no_route', null, access);
  }
  return { status: 'admitted', route: decision, dispatchProvider, policy, request };
}
