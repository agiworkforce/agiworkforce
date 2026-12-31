import {
  modelRegistry,
  providerKeepsInputsOutOfTraining,
  type IntrinsicCapabilityName,
  type ModelCapabilityName as RegistryCapabilityName,
  type ModelCapabilityValue,
  type RouteDependentCapabilityName,
} from '@agiworkforce/model-registry';
import {
  canAccessModelForSubscriptionTier,
  evaluateCapabilityAdmission,
  requireBillingPlanTier,
  type BillingPlanTier,
  type CapabilityRequirement,
  type EffectiveCapabilityDocument,
} from '@agiworkforce/types';
import { effectiveModelPricing } from './pricing';
import { isPickOnlySlot } from './pick-only-slots';
import {
  evaluateRouteAccess,
  type ModelAccessDecision,
  type RouteAccessPolicy,
  type RouteDimensions,
} from './model-policy';
import {
  effectiveRouteHealth,
  type RouteHealthSnapshot,
  type RoutingRuntimeState,
} from './runtime-state';
import {
  NOT_RUN_IN_REGION_REASON,
  inferenceRegionRejection,
  legalExclusionRejection,
  unconstrainedGatewayRejection,
  residencyRejection,
  routeKeepsCache,
  strictResidencyRejection,
  type ResidencyAdmissionPolicyView,
  type RouteUpstreamPinView,
  type TransportInferenceLocation,
} from './route-ranking';
import { routingStageEnabled } from './routing-stages';
import type { TaskFamily } from './task-family';
import {
  expectedMicroUsdFromCents,
  recordTaskFamilySelection,
  resolveTaskFamilyOrdering,
  taskFamilyRoutingStageEnabled,
  type TaskFamilyPolicyEntry,
  type TaskFamilySlotCost,
  type TaskFamilyStageDecision,
} from './task-family-routing';
import { profileForTaskFamily, type RoutingProfileId } from './profiles';
import type { RoutingTaskType } from './types';

export type RoutingTrustMode = 'local' | 'on_device' | 'byok' | 'managed_cloud';
export type RoutingProfile = 'economy' | 'balanced' | 'premium';
export type IntrinsicCapability = IntrinsicCapabilityName;

export type RouteDependentCapability = RouteDependentCapabilityName;

export type ModelCapabilityName = RegistryCapabilityName;

interface RegistryModel {
  identity: {
    key: string;
    provider: string;
    providerModelId: string;
    developer?: string | null;
    openWeight?: boolean;
  };
  lifecycle: { availability: string; deprecated: boolean; deprecationDate?: string | null };
}

export type RouteQualificationStatus = 'qualified' | 'restricted' | 'unreviewed' | 'disabled';

/**
 * Whether managed traffic may use a route on privacy, legal, security and
 * operational grounds, compiled as the strictest of the route's own finding
 * and every operator it can reach. Separate from `commercialStatus`, which is
 * commercial terms only.
 */
export interface RouteQualification {
  status: RouteQualificationStatus;
  reasons: readonly string[];
  reviewedOn: string | null;
  source: string | null;
}

export type RouteCacheClass =
  | 'provider_implicit_prompt_cache'
  | 'provider_explicit_prompt_cache'
  | 'gateway_prompt_cache'
  | 'gateway_response_cache'
  | 'no_provider_cache';

export type RouteCommercialStatus =
  | 'agi_direct'
  | 'customer_byok'
  | 'authorized_marketplace'
  | 'free_commercial'
  | 'experimental_only'
  | 'blocked';

export type RouteDataRetention = 'zero_retention' | 'provider_default' | 'conditional' | 'unknown';

export interface RegistryRoutePricing {
  currency: string;
  unit: string;
  inputPerMillion?: number;
  outputPerMillion?: number;
  cacheReadPerMillion?: number;
  cacheWritePerMillion?: number;
  cacheWrite1hPerMillion?: number;
  promoExpiresAt?: string;
  postPromoPrices?: { input?: number; output?: number; cached_input?: number };
}

/**
 * Managed traffic never lands on a route that costs AGI more than the credits
 * the turn is charged, which are the model's canonical list price. Compared at
 * a configured reference turn with a realistic cached share, because a route
 * that bills cached input at the full rate looks harmless on list input alone.
 * A route may serve above the credit price only when named here on purpose.
 */
export interface ManagedRouteCostGuardPolicy {
  referenceInputTokens: number;
  referenceOutputTokens: number;
  cachedShareOfInput: number;
  allowAboveCreditPriceRoutes: readonly string[];
}

interface RegistryRoute {
  modelKey: string;
  provider: string;
  providerModelId: string;
  harnessId: string;
  trustModes: RoutingTrustMode[];
  availability: string;
  selectable: boolean;
  isDefault: boolean;
  cacheClass: RouteCacheClass;
  commercialStatus: RouteCommercialStatus;
  dataRetention: RouteDataRetention;
  pricing: RegistryRoutePricing;
  upstreamPin?: RouteUpstreamPinView;
  qualification?: RouteQualification;
  developer?: string | null;
  operator?: string | null;
  gateway?: string | null;
  downstream?: RouteDimensions['downstream'];
  processingLocations?: readonly string[] | null;
  storageLocations?: readonly string[] | null;
}

interface RegistryHarnessFeature {
  implementation: 'implemented' | 'partial' | 'unwired' | 'unavailable' | 'unknown';
}

interface RegistryHarness {
  features: Record<string, RegistryHarnessFeature>;
}

interface RegistryRuntimeProfile {
  trustMode: RoutingTrustMode;
  status: 'implemented' | 'partial' | 'unwired' | 'unavailable';
  features: Record<string, RegistryHarnessFeature>;
  allowedHarnessIds: string[];
}

type RegistryCapabilities = Record<ModelCapabilityName, ModelCapabilityValue>;

interface AutoTaskPolicy {
  requiredCapabilities: IntrinsicCapability[];
  requiredHarnessFeatures: string[];
  minimumContextTokens?: number;
  preferredSlots: Record<RoutingProfile, string[]>;
}

interface AutoPolicy {
  defaultAlias: string;
  fallbackSlot: string;
  profileOrder: RoutingProfile[];
  tierMaximumProfiles: Record<string, RoutingProfile>;
  tierAllowedSlots: Record<string, string[]>;
  providerPolicies: {
    usOnly: { allowedTiers: string[]; excludedProviders: string[] };
  };
  autoProfileByTask?: Partial<Record<RoutingTaskType, RoutingProfile>>;
  aliases: Record<string, { profile: RoutingProfile; computeProfile?: boolean }>;
  continuity: {
    preserveExplicitSelection: boolean;
    preferCurrentModelWhenEligible: boolean;
    preferCurrentRouteForCache: boolean;
    reevaluateOnTaskChange: boolean;
  };
  tasks: Record<RoutingTaskType, AutoTaskPolicy>;
  slots: Record<string, AutoSlotPolicy>;
  slotBackups?: Record<string, readonly string[]>;
  jurisdictionFallbackSlots?: Record<string, readonly string[]>;
  tierFallbackSlots?: Record<string, readonly string[]>;
  taskFamilies?: Record<string, TaskFamilyPolicyEntry>;
  managedRouteCostGuard: ManagedRouteCostGuardPolicy;
  residencyAdmission?: ResidencyAdmissionPolicyView;
}

interface AutoSlotPolicy {
  modelKey: string;
  shadow?: { modelKey: string; dailyRequestCap: number };
  canary?: { modelKey: string; trafficFraction: number };
}

export interface RoutingRegistryView {
  models: Record<string, RegistryModel>;
  routes: Record<string, RegistryRoute>;
  harnesses: Record<string, RegistryHarness>;
  runtimeProfiles: Record<string, RegistryRuntimeProfile>;
  capabilities: Record<string, RegistryCapabilities>;
  limits: Record<string, { contextTokens?: number }>;
  governance?: Record<
    string,
    {
      residencyRegions?: readonly string[] | null;
      inferenceLocation?: TransportInferenceLocation;
      operatorJurisdiction?: { country: string };
    }
  >;
  developers?: Record<string, { jurisdiction?: string | null }>;
  /** Each model's canonical list price, which is what managed credits charge. */
  pricing?: Record<string, RegistryRoutePricing>;
  policies: { auto: AutoPolicy };
}

const registry = modelRegistry as unknown as RoutingRegistryView;

export interface SwitchedOffSubjects {
  modelKeys: ReadonlySet<string>;
  providers: ReadonlySet<string>;
  routeIds: ReadonlySet<string>;
  /** Mandatory restrictions by route dimension: the route's developer, any operator it reaches, its gateway. */
  developers?: ReadonlySet<string>;
  operators?: ReadonlySet<string>;
  gateways?: ReadonlySet<string>;
}

export interface AutoRoutingRequest {
  selection?: string | null;
  taskType: RoutingTaskType;
  subscriptionTier?: string | null;
  trustMode: RoutingTrustMode;
  currentModelKey?: string | null;
  previousTaskType?: RoutingTaskType | null;
  requiredCapabilities?: readonly IntrinsicCapability[];
  /** Model admission from the caller's live catalog. An empty set admits no models. */
  admittedModelKeys?: ReadonlySet<string>;
  allowedHarnessIds?: readonly string[];
  runtimeProfileId?: string;
  usOnly?: boolean;
  zeroDataRetentionOnly?: boolean;
  zeroDataRetentionProviders?: ReadonlySet<string>;
  /**
   * Admission, not preference: the vendor that owns the model and the transport
   * that serves it must both keep inputs out of training, and a provider with
   * no recorded training policy is refused. `availableProviderIds` cannot stand
   * in for this, because it only ranks and a parked pick ignores it.
   *
   * Applies to a model the user named too. The explicit branch of
   * `resolveAutoRoute` strips `excludedProviders` from the request and must
   * leave this on it.
   */
  noTrainingOnly?: boolean;
  /**
   * Providers Auto may not choose on its own, whatever the ranking says.
   *
   * Distinct from `usOnly`, which is a user preference gated on tier. This is
   * an admission rule the caller applies to every request, and it exists
   * because a provider can carry an obligation the service cannot yet
   * discharge: the founder's 2026-09-08 decision was to keep Auto off the
   * Chinese-HQ providers entirely rather than build a consent record for them.
   * The record that exists since covers only the free models its notice names.
   *
   * Auto only. A model named explicitly is still served, because naming it is
   * the user's own decision and is the same act the mobile consent gate asks
   * for. `resolveAutoRoute` drops this before the explicit branch's
   * eligibility call for exactly that reason.
   *
   * Caller-supplied rather than compiled into the catalog, like
   * `zeroDataRetentionProviders` and `preferSlots` above, so the TS/Rust
   * conformance fixture is unaffected and the Rust resolver needs no
   * counterpart. That also bounds it: this governs the server routing path,
   * not a desktop or CLI runtime resolving against its own credentials.
   */
  excludedProviders?: ReadonlySet<string>;
  /**
   * Transports Auto may not dispatch through, whatever the ranking says.
   *
   * The second of the two identities `routeAdmissionRejections` already names:
   * `excludedProviders` above is the vendor that OWNS the model, this is the
   * transport that SERVES it. They are genuinely different facts and the
   * catalog proves it, because the same model reaches a US gateway on one tier
   * and the vendor's own endpoint on another.
   *
   * That difference is the whole reason both exist. "Our data must not leave
   * the United States" is a question about this field; "we do not use Chinese
   * vendors" is a question about the other one. A single field would answer one
   * of those two callers wrongly.
   *
   * Unlike `excludedProviders`, this DOES apply to a model the user named, and
   * the asymmetry is deliberate: the user chose a model, not a datacentre. The
   * model stays available through a permitted transport, which is what the
   * catalog already supports, since every one of these models is carried by
   * several hosts at the same price.
   */
  excludedRouteHosts?: ReadonlySet<string>;
  /**
   * Countries a model's developer may be headquartered in, when the request's
   * data region checks it. Absent means the region checks nothing. Applies to a
   * model the user names too, which is then refused as not available in the
   * region rather than served or silently swapped.
   */
  allowedDeveloperJurisdictions?: ReadonlySet<string>;
  retiredModelKeys?: ReadonlySet<string>;
  /**
   * What an operator has switched off for this request's subject, as the
   * caller's flag store answered. A model the user named is refused like any
   * other, and a provider here is the transport a route dispatches through.
   * Caller-supplied, like `excludedRouteHosts`, so the conformance fixture and
   * the Rust resolver are unaffected.
   */
  switchedOff?: SwitchedOffSubjects;
  /**
   * The residency region this request must be processed in, such as `us`.
   *
   * Admission against what each transport publishes in the catalog's provider
   * governance: a route whose transport documents a region list without this
   * one is refused. A transport that publishes nothing is not refused, because
   * an unpublished region is an evidence gap rather than a known violation, and
   * the caller that must be strict about that gap says so with
   * `excludedRouteHosts`.
   */
  region?: string | null;
  /**
   * The region the requesting WORKSPACE has pinned its data to, when it has
   * pinned one.
   *
   * Distinct from `region` above, which is where this deployment happens to
   * process, and it is the difference between a default and a promise. Every
   * route offered to a pinned workspace must publish that region, on both the
   * model and the transport, so an unpublished residency answer is a refusal
   * here and a pass there. Absent means the workspace has pinned nothing and
   * admission is unchanged.
   */
  residencyRegion?: string | null;
  capabilityDocument?: EffectiveCapabilityDocument | null;
  capabilityRequirements?: readonly CapabilityRequirement[];
  fallbackToAutoForCapabilityMismatch?: boolean;
  budgetRemainingCents?: number;
  estimatedInputTokens?: number;
  /**
   * The most estimated input each model may take for this caller, by model
   * key: a plan's per-chat budget for that model. A model the prompt has
   * outgrown is passed over the way an unaffordable one is, so Auto neither
   * moves a long chat to a model that would refuse it as full nor keeps it on
   * one. When no model that still fits can serve the request, the bounds are
   * dropped and the caller's own refusal answers. Absent, only the model's own
   * window bounds the prompt.
   */
  inputBudgetTokensByModel?: Readonly<Record<string, number>> | null;
  estimatedOutputTokens?: number;
  taskFamily?: TaskFamily | null;
  enableTaskFamilyStage?: boolean;
  /**
   * Slots to consider FIRST, supplied by the caller for this request only.
   *
   * Reordering, never admission: see `applySlotPreference`. Absent, the
   * default, leaves the ordering exactly as static policy computed it, which
   * is why the TS/Rust conformance fixture is unaffected and the Rust resolver
   * needs no counterpart.
   */
  preferSlots?: readonly string[];
  /**
   * The route that already holds a warm prompt cache for this conversation.
   *
   * Cache affinity is a live, caller-known fact, so it stays out of the
   * compiled catalog for the same reason `preferSlots` does: the TS/Rust
   * conformance fixture never sets it, and the Rust resolver needs no
   * counterpart. Absent, route ranking is pure cost over static policy.
   *
   * Preference, never admission: a warm route still has to clear commercial
   * status, trust mode, harness and health, and it loses to the cheapest route
   * once it costs more than `PREFERRED_ROUTE_COST_CEILING_MULTIPLE` times it.
   */
  preferredRouteId?: string | null;
  requiredRouteId?: string | null;
  /**
   * The route an operator has chosen to serve a model, by canonical model key,
   * set at runtime from the founder console (D-2026-12-08-09).
   *
   * Reordering, never admission or substitution: the named route must already
   * be an admitted route of that model, and it ranks after health and
   * credential availability, so an unhealthy or uncredentialed operator route
   * still sinks below a working one. It ranks before observed penalty and cost,
   * and it wins over cache affinity. Absent or empty, ranking is unchanged,
   * which keeps the TS/Rust conformance fixture byte-identical; it is live
   * configuration the Rust resolver has no store for, like `preferredRouteId`.
   */
  operatorRouteOrder?: Readonly<Record<string, string>> | null;
  /**
   * Live health for the candidate routes, when the caller has a snapshot.
   *
   * Same layering as Free Auto: routing stays pure, and the surface that owns
   * the I/O passes the snapshot in. Missing state means "no signal", which
   * ranks a route as healthy rather than parking it.
   */
  runtimeState?: RoutingRuntimeState | null;
  availableProviderIds?: ReadonlySet<string>;
  /**
   * What the route health store has actually observed, per route id.
   *
   * Read only when observed-health ranking is enabled, and only to REORDER
   * routes the static policy already admitted: a route that lost its required
   * capability is not a route health can promote, and a route health dislikes
   * is still a route this model can be served on.
   */
  observedRouteHealth?: Readonly<Record<string, ObservedRouteHealth>>;
  enableObservedHealthRanking?: boolean;
  /**
   * The capabilities THIS request actually carries, such as tools or a
   * structured-output schema.
   *
   * Deliberately not `requiredCapabilities`, which gates admission against the
   * compiled catalog. This one only tells the ranker which observed capability
   * losses are relevant to the request in hand, so a route that stopped
   * honouring tool calls sinks for a request carrying tools and is left exactly
   * where it was for one that carries none.
   */
  capabilitiesInUse?: readonly IntrinsicCapability[];
  /**
   * The workspace administrator's model policy, applied HERE rather than by the
   * caller afterwards.
   *
   * A candidate the workspace may not run never enters the plan, so no later
   * hop, a failover rotation, a cheaper-model downgrade, a route retry, can
   * land on one. `null` means ungoverned, which admits everything: a workspace
   * with no policy, personal scope, or a policy read that deliberately failed
   * open must not lose access to every model.
   */
  organizationPolicy?: RouteAccessPolicy | null;
  /**
   * The trust modes the governing workspace permits. A caller that passes a
   * mode outside this list is refused here rather than served, so the router
   * cannot become the way around an administrator's privacy-mode decision.
   */
  allowedTrustModes?: readonly RoutingTrustMode[];
  /**
   * The id this request is identified by, and the only input canary selection
   * hashes. A stable id means one conversation keeps landing on the same side
   * of the split instead of flipping between the canary and the promoted model
   * turn by turn, and it makes the decision reproducible from the record.
   */
  requestId?: string | null;
  enableCanary?: boolean;
  /**
   * Canary cohort membership decided outside the router, by slot id.
   *
   * A slot named here takes its answer from the caller, which is how a feature
   * flag's targeting and percentage ramp drive a rollout. A slot not named keeps
   * the request-id hash against the catalog's `trafficFraction`, so a flag that
   * does not exist changes nothing.
   */
  canaryCohorts?: Readonly<Record<string, boolean>>;
  /**
   * Shadow mirroring, independent of serving a canary. Absent, it follows
   * `enableCanary` when that is given and the stage default otherwise, so a
   * caller that turns the rollout stage off turns both halves off.
   */
  enableShadow?: boolean;
  /**
   * How many requests each slot has already mirrored today, by slot id.
   *
   * Routing stays pure, so the counter lives with the surface that owns the
   * mirroring. Absent means nothing has been mirrored yet, which is the correct
   * reading for a fresh process: the cap is a ceiling on spend, and a caller
   * that cannot count has not spent anything through this router.
   */
  shadowRequestsToday?: Readonly<Record<string, number>>;
}

export interface ObservedRouteHealth {
  /** Share of recent attempts that failed, in [0,1]. */
  failureRate?: number;
  /** Observed median time to first token, in ms. */
  latencyP50Ms?: number;
  /**
   * Capabilities this route DECLARES but the serving path has evidence it
   * stopped honouring, from `capability-health.ts`.
   *
   * Ranking only. The declared catalog flag remains the sole thing that admits
   * a route, so a suspect route is still selected when it is the only one; this
   * list only sinks it below a peer that can still do the job.
   */
  unhonouredCapabilities?: readonly IntrinsicCapability[];
  /**
   * The credential this route dispatches on has no money left, from the
   * credential scope of the route health store.
   *
   * Unlike everything else on this record it does not rank, it parks: a route
   * whose account is empty is treated exactly as an open breaker is, so the
   * resolver walks to a funded slot first and only serves from this one if
   * nothing else is dispatchable. The state is per credential, and the surface
   * that owns the store fans it out to that provider's routes.
   */
  credentialUnfunded?: boolean;
  /**
   * The provider reports no endpoint for this route that satisfies our own data
   * policy. A fact about the route rather than the credential, and permanent
   * until an account setting changes, so it is kept separate from
   * `credentialUnfunded` even though both make the route unselectable.
   */
  policyExcluded?: boolean;
}

export interface AutoFallbackRoute {
  modelKey: string;
  provider: string;
  providerModelId: string;
  routeId: string;
  harnessId: string;
}

export interface SelectedAutoRoute {
  status: 'selected';
  requestedSelection: string;
  requestedProfile: RoutingProfile | null;
  effectiveProfile: RoutingProfile | null;
  taskType: RoutingTaskType;
  modelKey: string;
  provider: string;
  providerModelId: string;
  routeId: string;
  harnessId: string;
  fallbacks: AutoFallbackRoute[];
  /**
   * The named profile this request was routed under (Instant, High, Code,
   * Research), from the classified task family. Null when the family stage did
   * not classify, which is the case where no profile's trade-off applies rather
   * than a reason to assume the cheapest one. Optional in the same sense as
   * `taskFamilyDecision` below: every decision this module returns sets it, and
   * a hand-built fixture need not.
   */
  routingProfileId?: RoutingProfileId | null;
  reason:
    | 'explicit'
    | 'continuity'
    | 'preferred_slot'
    | 'fallback_slot'
    | 'capability_fallback'
    | 'task_family_pareto'
    | 'health_fallback'
    | 'price_tier_backup'
    | 'jurisdiction_fallback'
    | 'canary';
  taskFamilyDecision?: TaskFamilyStageDecision;
  /**
   * A candidate to send a COPY of this request to. Never served: the caller
   * dispatches it, records the outcome under the shadow scope, and throws the
   * answer away. Present only when the selected slot declares a shadow, the
   * stage is enabled, and the slot has room under its daily cap.
   */
  shadow?: ShadowMirror;
}

export interface ShadowMirror {
  slotId: string;
  modelKey: string;
  provider: string;
  providerModelId: string;
  routeId: string;
  harnessId: string;
  dailyRequestCap: number;
}

export interface UnavailableAutoRoute {
  status: 'unavailable';
  code:
    | 'unknown_selection'
    | 'unknown_task'
    | 'unknown_runtime_profile'
    | 'runtime_profile_unavailable'
    | 'runtime_profile_mismatch'
    | 'explicit_model_ineligible'
    | 'explicit_route_ineligible'
    | 'mandatory_capability_unavailable'
    | 'trust_mode_not_permitted'
    | 'model_not_available_in_region'
    | 'no_eligible_route';
  requestedSelection: string;
  requestedProfile: RoutingProfile | null;
  effectiveProfile: RoutingProfile | null;
  taskType: RoutingTaskType;
  reasons: string[];
  /**
   * On `no_eligible_route`, one entry per model the walk refused, so a surface
   * can say what actually stopped the request instead of reading the reasons.
   */
  refusals?: AutoModelRefusal[];
}

/** Why Auto could not use one model, in terms a person can be told. */
export interface AutoModelRefusal {
  modelKey: string;
  /** Capabilities the request needs that the model lacks, intrinsically or on every route. */
  missingCapabilities: string[];
  /** Every route the model has in this trust mode was refused by the workspace's own policy. */
  refusedByWorkspacePolicy: boolean;
}

export type AutoRouteDecision = SelectedAutoRoute | UnavailableAutoRoute;

interface RankedRoute {
  routeId: string;
  route: RegistryRoute;
  expectedCents: number;
  healthy: boolean;
  hasCredential: boolean;
  observedPenalty: number;
}

interface EligibilityResult {
  routeId?: string;
  route?: RegistryRoute;
  /** Every admissible route of the chosen model, best first. */
  rankedRoutes: readonly RankedRoute[];
  reasons: string[];
  /** Set exactly when no route was chosen. */
  refusal?: AutoModelRefusal;
}

function applyRuntimeProfile(
  request: AutoRoutingRequest,
  requestedSelection: string,
): { request: AutoRoutingRequest } | { unavailable: UnavailableAutoRoute } {
  if (!request.runtimeProfileId) return { request };

  const profile = registry.runtimeProfiles[request.runtimeProfileId];
  if (!profile) {
    return {
      unavailable: {
        status: 'unavailable',
        code: 'unknown_runtime_profile',
        requestedSelection,
        requestedProfile: null,
        effectiveProfile: null,
        taskType: request.taskType,
        reasons: [`unknown runtime profile: ${request.runtimeProfileId}`],
      },
    };
  }
  if (profile.status !== 'implemented') {
    return {
      unavailable: {
        status: 'unavailable',
        code: 'runtime_profile_unavailable',
        requestedSelection,
        requestedProfile: null,
        effectiveProfile: null,
        taskType: request.taskType,
        reasons: [`runtime profile ${request.runtimeProfileId} is ${profile.status}`],
      },
    };
  }
  if (profile.trustMode !== request.trustMode) {
    return {
      unavailable: {
        status: 'unavailable',
        code: 'runtime_profile_mismatch',
        requestedSelection,
        requestedProfile: null,
        effectiveProfile: null,
        taskType: request.taskType,
        reasons: [
          `runtime profile ${request.runtimeProfileId} requires ${profile.trustMode}, not ${request.trustMode}`,
        ],
      },
    };
  }

  const allowedHarnessIds = request.allowedHarnessIds
    ? profile.allowedHarnessIds.filter((harnessId) =>
        request.allowedHarnessIds?.includes(harnessId),
      )
    : profile.allowedHarnessIds;
  return { request: { ...request, allowedHarnessIds } };
}

function evaluateSessionCapabilityAdmission(
  request: AutoRoutingRequest,
  requestedSelection: string,
): UnavailableAutoRoute | null {
  const requirements = request.capabilityRequirements ?? [];
  if (requirements.length === 0) return null;

  const mandatory = requirements.filter((requirement) => requirement.strength === 'mandatory');
  const document = request.capabilityDocument;
  if (!document) {
    if (mandatory.length === 0) return null;
    return {
      status: 'unavailable',
      code: 'mandatory_capability_unavailable',
      requestedSelection,
      requestedProfile: null,
      effectiveProfile: null,
      taskType: request.taskType,
      reasons: mandatory.map(
        (requirement) =>
          `mandatory capability ${requirement.capabilityId} cannot be verified: no session capability document was provided`,
      ),
    };
  }

  const admission = evaluateCapabilityAdmission(document, requirements);
  if (admission.admitted) return null;

  return {
    status: 'unavailable',
    code: 'mandatory_capability_unavailable',
    requestedSelection,
    requestedProfile: null,
    effectiveProfile: null,
    taskType: request.taskType,
    reasons: admission.rejected.map(
      (rejection) =>
        `mandatory capability ${rejection.capabilityId} is unavailable (denied by ${rejection.deniedByLayers.join(
          ', ',
        )})${rejection.reason ? `: ${rejection.reason}` : ''}`,
    ),
  };
}

/**
 * Move caller-preferred slots to the front of the ordering.
 *
 * REORDERING ONLY, and structurally so: a preferred slot survives just when
 * `allowedSlots`: the tier's own admission set, straight from
 * `tierAllowedSlots`: already contains it. Nothing is added that the tier could
 * not already reach, and every downstream gate (capability, lifecycle, harness,
 * trust mode, context, affordability) still runs unchanged on the result. This
 * decides what is CONSIDERED FIRST, never what is eligible.
 *
 * WHY A CALLER SUPPLIES THIS AT ALL
 * ---------------------------------
 * Tier-keyed static policy cannot express a preference that applies to some
 * holders of a tier and not others, and the free lane needs exactly that:
 * `normalizeTier` reads an absent plan and Local Mode as `free`, so an ordering
 * written into `preferredSlots` for the free tier also changes the default route
 * for requests that are not a Free account's. The caller knows which holder of the tier it is looking at; the registry cannot.
 *
 * This is the same architectural move `free-auto.ts` documents one layer up:
 * live, caller-known facts stay out of the compiled catalog so the TS/Rust
 * conformance fixture stays reproducible. Absent, this is a no-op.
 */
function applySlotPreference(
  orderedSlots: readonly string[],
  preferSlots: readonly string[] | undefined,
  allowedSlots: ReadonlySet<string>,
): readonly string[] {
  if (!preferSlots || preferSlots.length === 0) return orderedSlots;
  const promoted = preferSlots.filter((slotId) => allowedSlots.has(slotId));
  if (promoted.length === 0) return orderedSlots;
  const promotedSet = new Set(promoted);
  return [...promoted, ...orderedSlots.filter((slotId) => !promotedSet.has(slotId))];
}

type RoutingTier = 'free' | 'premium' | 'max' | 'enterprise' | 'byok';

// Every plan is listed, so a new plan is a compile error rather than a fall to Free.
const ROUTING_TIER_BY_PLAN: Readonly<Record<BillingPlanTier, RoutingTier>> = Object.freeze({
  'local-only': 'free',
  byok: 'byok',
  free: 'free',
  premium: 'premium',
  team: 'premium',
  max: 'max',
  ultra: 'max',
  team_premium: 'max',
  enterprise: 'enterprise',
});

/** The routing tier of a plan key, read through the one plan parser; an unknown key throws. */
function normalizeTier(tier: string | null | undefined): RoutingTier {
  return ROUTING_TIER_BY_PLAN[requireBillingPlanTier(tier)];
}

/** Whether Auto routes this plan as Free, which a missing plan and Local Mode are too. */
export function routesAsFreePlan(tier: string | null | undefined): boolean {
  return normalizeTier(tier) === 'free';
}

const tierGatedSlotsByModelKey = ((): Map<string, string[]> => {
  const policy = registry.policies.auto;
  const tierGatedSlots = new Set(Object.values(policy.tierAllowedSlots).flat());
  const slotsByModelKey = new Map<string, string[]>();
  for (const [slotId, slot] of Object.entries(policy.slots)) {
    if (!tierGatedSlots.has(slotId)) continue;
    slotsByModelKey.set(slot.modelKey, [...(slotsByModelKey.get(slot.modelKey) ?? []), slotId]);
  }
  return slotsByModelKey;
})();

/**
 * A model no tier's slot list carries gets no grant from the slot table. On
 * managed cloud the catalog's plan tables decide it instead, so a model kept
 * out of every slot (a Max-only pick, say) is not open to every plan. Other
 * trust modes spend the caller's own key or hardware and keep no plan gate.
 */
function tierAdmissionRejection(
  modelKey: string,
  tier: RoutingTier,
  trustMode: RoutingTrustMode,
): string | null {
  const gatedSlots = tierGatedSlotsByModelKey.get(modelKey);
  if (!gatedSlots) {
    if (trustMode !== MANAGED_TRUST_MODE) return null;
    if (canAccessModelForSubscriptionTier(modelKey, tier)) return null;
    return `model ${modelKey} is not included in plan ${tier} on managed cloud`;
  }
  const policy = registry.policies.auto;
  const allowedSlots = policy.tierAllowedSlots[tier] ?? [policy.fallbackSlot];
  if (gatedSlots.some((slotId) => allowedSlots.includes(slotId))) return null;
  return `routing slot ${gatedSlots.join(', ')} for model ${modelKey} is not allowed for tier ${tier}`;
}

/**
 * True when every slot this tier allows for the model is pick-only: the tier
 * reaches it only because someone picked it, so Auto must not keep a
 * conversation on it. A model no allowed slot carries is not judged here.
 */
function admittedOnlyByPickOnlySlots(modelKey: string, allowedSlots: ReadonlySet<string>): boolean {
  let pickOnly = false;
  for (const slotId of allowedSlots) {
    if (registry.policies.auto.slots[slotId]?.modelKey !== modelKey) continue;
    if (!isPickOnlySlot(slotId)) return false;
    pickOnly = true;
  }
  return pickOnly;
}

function clampProfile(
  requested: RoutingProfile,
  maximum: RoutingProfile,
  order: readonly RoutingProfile[],
): RoutingProfile {
  const requestedIndex = order.indexOf(requested);
  const maximumIndex = order.indexOf(maximum);
  return order[Math.min(requestedIndex, maximumIndex)] ?? maximum;
}

const DEFAULT_AFFORDABILITY_OUTPUT_TOKENS = 1000;
const MANAGED_TRUST_MODE: RoutingTrustMode = 'managed_cloud';
const BLOCKED_COMMERCIAL_STATUS: RouteCommercialStatus = 'blocked';
const EXPERIMENTAL_COMMERCIAL_STATUS: RouteCommercialStatus = 'experimental_only';
const ZERO_RETENTION_DATA_RETENTION: RouteDataRetention = 'zero_retention';
const CONDITIONAL_DATA_RETENTION: RouteDataRetention = 'conditional';
const ZERO_DATA_RETENTION_ON_REQUEST_FEATURE = 'zeroDataRetentionOnRequest';
const IMPLEMENTED_FEATURE = 'implemented';
const TOKENS_PER_PRICED_MILLION = 1_000_000;
/** Float slack only: a route priced exactly at list must never be refused by rounding. */
const ROUTE_COST_COMPARISON_EPSILON = 1e-9;
const CENTS_PER_USD = 100;

/**
 * Share of the input a warm route is assumed to serve from cache.
 *
 * A single number rather than an observed hit rate: the caller knows only that
 * a route served the previous turn, not how much of the prefix survived. Below
 * 1 so a warm route never looks free, above nothing so cache-aware ranking can
 * actually change the answer.
 */
const WARM_ROUTE_CACHE_HIT_FRACTION = 0.9;

/**
 * How much more a warm route may cost before the cheapest route wins anyway.
 *
 * Stickiness is worth paying for only up to a point. Past this multiple the
 * cache saving cannot recover the per-token premium, so affinity yields.
 */
const PREFERRED_ROUTE_COST_CEILING_MULTIPLE = 1.25;

/**
 * How much the cost of a slot is inflated when the route it would dispatch on
 * carries an observed failure, latency or capability penalty.
 *
 * Ranking only, and deliberately small: the health gate still decides what may
 * serve, and this only stops a degraded route's price winning a comparison it
 * would lose once the retries are counted.
 */
const DEGRADED_ROUTE_COST_PENALTY_FRACTION = 0.1;

/**
 * How much dearer the conversation's current model may be than the cheapest
 * floor-meeting candidate before Auto stops preserving it.
 *
 * Continuity buys a warm cache and a stable voice, which is worth a premium
 * but not an unbounded one. At this multiple the saving from switching pays
 * for the lost cache, so the cost-ordered leader takes the turn.
 */
const CONTINUITY_COST_RATIO_LIMIT = 2;

const MAX_FALLBACK_ROUTES = 4;
/**
 * How many other hosts of the SAME model the substitution plan keeps ahead of a
 * different model. A model served by many hosts would otherwise fill the whole
 * plan with itself, and a failure that is about the model, not the host, would
 * find no substitute to rotate onto.
 */
const MAX_SAME_MODEL_FALLBACKS_BEFORE_SUBSTITUTION = 2;

export const OBSERVED_HEALTH_ENV = 'AGI_ROUTING_OBSERVED_HEALTH';

export function observedHealthRankingEnabled(): boolean {
  return routingStageEnabled(OBSERVED_HEALTH_ENV);
}

export const CANARY_ENV = 'AGI_ROUTING_CANARY';

export function canaryRoutingEnabled(): boolean {
  return routingStageEnabled(CANARY_ENV);
}

export const SHADOW_ENV = 'AGI_ROUTING_SHADOW';

export function shadowMirroringEnabled(): boolean {
  return routingStageEnabled(SHADOW_ENV);
}

const FNV_OFFSET_BASIS = 2_166_136_261;
const FNV_PRIME = 16_777_619;
const FNV_BUCKETS = 4_294_967_296;
const NO_SHADOW_REQUESTS = 0;

/**
 * FNV-1a over the request id, folded into [0,1).
 *
 * Deterministic and self-contained on purpose: the same request id must reach
 * the same side of a canary split on every surface, in every process, and in a
 * recorded fixture, without any of them sharing state. Cheap arithmetic rather
 * than a cryptographic digest, because this decides which of two models
 * answers, not anything an attacker gains from predicting.
 */
export function canaryBucket(requestId: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < requestId.length; index += 1) {
    hash ^= requestId.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash / FNV_BUCKETS;
}

/**
 * A request with no id never reaches a canary. Falling back to randomness
 * would make the decision unreproducible, and falling back to "always canary"
 * would hand a candidate the traffic of every caller that forgot to pass one.
 */
function canarySelectsRequest(
  slot: AutoSlotPolicy,
  request: AutoRoutingRequest,
  enabled: boolean,
  slotId?: string,
): boolean {
  if (!enabled || slot.canary === undefined) return false;
  const cohort = slotId === undefined ? undefined : request.canaryCohorts?.[slotId];
  if (cohort !== undefined) return cohort;
  const requestId = request.requestId;
  if (typeof requestId !== 'string' || requestId.length === 0) return false;
  return canaryBucket(requestId) < slot.canary.trafficFraction;
}

function shadowMirror(
  slotId: string,
  slot: AutoSlotPolicy,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
  enabled: boolean,
): ShadowMirror | undefined {
  const shadow = slot.shadow;
  if (!enabled || shadow === undefined) return undefined;
  const mirrored = request.shadowRequestsToday?.[slotId] ?? NO_SHADOW_REQUESTS;
  if (mirrored >= shadow.dailyRequestCap) return undefined;
  const eligibility = evaluateEligibility(shadow.modelKey, task, request);
  const route = eligibility.route;
  if (!route || !eligibility.routeId) return undefined;
  return {
    slotId,
    modelKey: shadow.modelKey,
    provider: route.provider,
    providerModelId: route.providerModelId,
    routeId: eligibility.routeId,
    harnessId: route.harnessId,
    dailyRequestCap: shadow.dailyRequestCap,
  };
}

/**
 * Banded rather than continuous, deliberately.
 *
 * Ranking on raw rates makes the order flap on sampling noise: two routes at
 * 0.02 and 0.03 failure are the same route as far as a routing decision goes,
 * and reordering between them churns prompt caches for nothing. Bands are wide
 * enough that only a real difference moves a route.
 */
const OBSERVED_FAILURE_RATE_BAND = 0.25;
const OBSERVED_LATENCY_BAND_MS = 500;
const OBSERVED_LATENCY_BAND_COUNT = 8;
const NO_OBSERVED_PENALTY = 0;
const NO_CAPABILITIES_IN_USE: readonly IntrinsicCapability[] = Object.freeze([]);
/**
 * One band above every failure and latency band combined, so a route that
 * stopped honouring the capability this request needs sorts below every route
 * that still honours it, however slow or flaky that peer looks.
 */
const UNHONOURED_CAPABILITY_PENALTY =
  (Math.ceil(1 / OBSERVED_FAILURE_RATE_BAND) + 1) * OBSERVED_LATENCY_BAND_COUNT;

function observedBand(value: number | undefined, width: number, maximum: number): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(maximum, Math.floor(value / width));
}

/**
 * The store's snapshots as ranking inputs.
 *
 * `successRate` already excludes capability refusals, so its complement is the
 * share of attempts that actually failed. A snapshot with no samples yields no
 * entry rather than a zero, so "never tried" stays distinct from "never failed".
 */
export function observedRouteHealthFromSnapshots(
  snapshots: Readonly<Record<string, RouteHealthSnapshot>> | undefined,
  unfundedRouteIds?: ReadonlySet<string>,
  policyExcludedRouteIds?: ReadonlySet<string>,
): Readonly<Record<string, ObservedRouteHealth>> {
  const observed: Record<string, ObservedRouteHealth> = {};
  for (const [routeId, snapshot] of Object.entries(snapshots ?? {})) {
    if (snapshot.sampleCount <= 0) continue;
    observed[routeId] = {
      ...(snapshot.successRate !== undefined ? { failureRate: 1 - snapshot.successRate } : {}),
      ...(snapshot.ttftP50Ms !== undefined ? { latencyP50Ms: snapshot.ttftP50Ms } : {}),
    };
  }
  // Added after the sample-count filter above, and to routes that filter
  // dropped: an unfunded account is a fact about the credential, not a
  // measurement of the route, so a route that has never been tried on that
  // credential is exactly as unable to serve as one with a long history.
  for (const routeId of unfundedRouteIds ?? []) {
    observed[routeId] = { ...observed[routeId], credentialUnfunded: true };
  }
  // Same treatment and the same reason: the provider has already told us this
  // route cannot serve on terms we accept, so a route with no samples is as
  // unselectable as one with a history of refusals.
  for (const routeId of policyExcludedRouteIds ?? []) {
    observed[routeId] = { ...observed[routeId], policyExcluded: true };
  }
  return observed;
}

/**
 * Independent of the observed-health flag on purpose. The failure and latency
 * bands reorder healthy routes on measurement noise, which is why they are
 * gated; this one names a route that demonstrably stopped doing the thing the
 * request needs. It still costs nothing by default, because a caller that
 * passes no `capabilitiesInUse` gets zero.
 */
export function unhonouredCapabilityPenalty(
  observed: ObservedRouteHealth | undefined,
  capabilitiesInUse: readonly IntrinsicCapability[],
): number {
  const unhonoured = observed?.unhonouredCapabilities;
  if (!unhonoured || unhonoured.length === 0 || capabilitiesInUse.length === 0) {
    return NO_OBSERVED_PENALTY;
  }
  return capabilitiesInUse.some((capability) => unhonoured.includes(capability))
    ? UNHONOURED_CAPABILITY_PENALTY
    : NO_OBSERVED_PENALTY;
}

/**
 * The latency band of a route whose first-token latency has been measured, and
 * `undefined` for one that has not, which is not the same as a fast one.
 */
function measuredLatencyBand(observed: ObservedRouteHealth | undefined): number | undefined {
  const latency = observed?.latencyP50Ms;
  if (latency === undefined || !Number.isFinite(latency)) return undefined;
  return observedBand(latency, OBSERVED_LATENCY_BAND_MS, OBSERVED_LATENCY_BAND_COUNT - 1);
}

/**
 * The band a route with no latency measurement is ranked at among its peers:
 * the best measured band, so latency is compared only between routes that
 * have both been measured.
 *
 * Every real route's first token takes longer than one band, so scoring an
 * unmeasured route at zero ranked a route nobody had tried ahead of a measured
 * healthy one. A model's direct route lost to its untried marketplace failover
 * that way, and each turn after the failover's exclusion lapsed paid a failed
 * round trip on it (CHAT-WORKFLOW-RAW-FAILURE-REASON-01). A measured failure
 * still counts outright, so an untried route does outrank a failing one.
 */
function peerLatencyBand(observations: readonly (ObservedRouteHealth | undefined)[]): number {
  let best: number | undefined;
  for (const observed of observations) {
    const band = measuredLatencyBand(observed);
    if (band !== undefined && (best === undefined || band < best)) best = band;
  }
  return best ?? NO_OBSERVED_PENALTY;
}

export function observedRoutePenalty(
  observed: ObservedRouteHealth | undefined,
  enabled: boolean,
  capabilitiesInUse: readonly IntrinsicCapability[] = NO_CAPABILITIES_IN_USE,
  unmeasuredLatencyBand: number = NO_OBSERVED_PENALTY,
): number {
  const capabilityPenalty = unhonouredCapabilityPenalty(observed, capabilitiesInUse);
  if (!enabled) return capabilityPenalty;
  const failureBand = observedBand(
    observed?.failureRate,
    OBSERVED_FAILURE_RATE_BAND,
    Math.ceil(1 / OBSERVED_FAILURE_RATE_BAND),
  );
  const latencyBand = measuredLatencyBand(observed) ?? unmeasuredLatencyBand;
  return capabilityPenalty + failureBand * OBSERVED_LATENCY_BAND_COUNT + latencyBand;
}

const policyReachableSlots = ((): ReadonlySet<string> => {
  const slots = new Set<string>();
  for (const task of Object.values(registry.policies.auto.tasks)) {
    for (const ordered of Object.values(task.preferredSlots)) {
      for (const slotId of ordered) slots.add(slotId);
    }
  }
  return slots;
})();

const routesByModelKey = ((): Map<string, readonly (readonly [string, RegistryRoute])[]> => {
  const grouped = new Map<string, (readonly [string, RegistryRoute])[]>();
  for (const [routeId, route] of Object.entries(registry.routes)) {
    grouped.set(route.modelKey, [...(grouped.get(route.modelKey) ?? []), [routeId, route]]);
  }
  for (const entries of grouped.values()) {
    entries.sort(([leftId, left], [rightId, right]) => {
      if (left.isDefault !== right.isDefault) return left.isDefault ? -1 : 1;
      return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
    });
  }
  return grouped;
})();

function routeExpectedCents(
  routeId: string,
  route: RegistryRoute,
  request: AutoRoutingRequest,
): number {
  const inputTokens = request.estimatedInputTokens ?? 0;
  const outputTokens = request.estimatedOutputTokens ?? DEFAULT_AFFORDABILITY_OUTPUT_TOKENS;
  const inputPerMillion = route.pricing.inputPerMillion ?? 0;
  const outputPerMillion = route.pricing.outputPerMillion ?? 0;
  const cacheReadPerMillion = route.pricing.cacheReadPerMillion;
  const warm = request.preferredRouteId === routeId && cacheReadPerMillion !== undefined;
  const effectiveInputPerMillion = warm
    ? (1 - WARM_ROUTE_CACHE_HIT_FRACTION) * inputPerMillion +
      WARM_ROUTE_CACHE_HIT_FRACTION * cacheReadPerMillion
    : inputPerMillion;
  const usd =
    (inputTokens * effectiveInputPerMillion + outputTokens * outputPerMillion) /
    TOKENS_PER_PRICED_MILLION;
  return usd * CENTS_PER_USD;
}

function routeIsHealthy(
  routeId: string,
  route: RegistryRoute,
  request: AutoRoutingRequest,
): boolean {
  const state = request.runtimeState;
  if (!state) return true;
  return effectiveRouteHealth(state, routeId, route.provider).available;
}

/**
 * Deliberately NOT part of `routeHasCredential`, which answers whether the
 * surface holds a key for this provider at all. The key here is present and
 * valid, the account behind it is empty, and the two want different repairs.
 *
 * Independent of `enableObservedHealthRanking` for the same reason
 * `unhonouredCapabilityPenalty` is: the flag guards bands that reorder healthy
 * routes on measurement noise, while this is a recorded fact about whether the
 * route can serve at all.
 */
function routeCredentialIsUnfunded(routeId: string, request: AutoRoutingRequest): boolean {
  return request.observedRouteHealth?.[routeId]?.credentialUnfunded === true;
}

/**
 * The provider answered that no endpoint on this route matches our account's
 * data policy. Deterministic: it will answer the same way next turn, so the
 * route is withdrawn rather than retried, and every turn that would otherwise
 * have picked it stops paying a round trip to learn the same thing.
 */
function routeIsPolicyExcluded(routeId: string, request: AutoRoutingRequest): boolean {
  return request.observedRouteHealth?.[routeId]?.policyExcluded === true;
}

function routeHasCredential(route: RegistryRoute, request: AutoRoutingRequest): boolean {
  const availableProviderIds = request.availableProviderIds;
  if (!availableProviderIds) return true;
  return availableProviderIds.has(route.provider);
}

function routePricesAt(pricing: RegistryRoutePricing, nowMs: number) {
  const promoEnded =
    pricing.promoExpiresAt !== undefined &&
    pricing.postPromoPrices !== undefined &&
    Date.parse(pricing.promoExpiresAt) <= nowMs;
  const post = promoEnded ? pricing.postPromoPrices : undefined;
  return {
    input: post?.input ?? pricing.inputPerMillion ?? 0,
    output: post?.output ?? pricing.outputPerMillion ?? 0,
    cacheRead: post?.cached_input ?? pricing.cacheReadPerMillion,
  };
}

function referenceTurnUsd(
  prices: { input: number; output: number; cacheRead: number | undefined },
  guard: ManagedRouteCostGuardPolicy,
): number {
  const cached = guard.referenceInputTokens * guard.cachedShareOfInput;
  const uncached = guard.referenceInputTokens - cached;
  // A price sheet with no cache-read rate bills cached input at the full rate.
  const cacheRead = prices.cacheRead ?? prices.input;
  return (
    (uncached * prices.input + cached * cacheRead + guard.referenceOutputTokens * prices.output) /
    TOKENS_PER_PRICED_MILLION
  );
}

/**
 * The comparison itself, over price sheets only, so it can be checked against
 * prices nobody is editing. `canonical` null means the model has no list price,
 * so a route cannot be shown to be covered and is refused.
 */
export function routePriceExceedsCreditPrice(input: {
  routePricing: RegistryRoutePricing;
  canonicalPricing: RegistryRoutePricing | null;
  guard: ManagedRouteCostGuardPolicy;
  nowMs: number;
}): boolean {
  if (!input.canonicalPricing) return true;
  const creditUsd = referenceTurnUsd(
    routePricesAt(input.canonicalPricing, input.nowMs),
    input.guard,
  );
  const routeUsd = referenceTurnUsd(routePricesAt(input.routePricing, input.nowMs), input.guard);
  return routeUsd > creditUsd * (1 + ROUTE_COST_COMPARISON_EPSILON);
}

/**
 * True when serving `routeId` costs more than the credits a managed turn on its
 * model is charged, unless the policy names the route as allowed to.
 */
export function routeCostsAboveCreditPrice(routeId: string, now: Date = new Date()): boolean {
  const route = registry.routes[routeId];
  if (!route) return false;
  const guard = registry.policies.auto.managedRouteCostGuard;
  if (guard.allowAboveCreditPriceRoutes.includes(routeId)) return false;
  return routePriceExceedsCreditPrice({
    routePricing: route.pricing,
    canonicalPricing: registry.pricing?.[route.modelKey] ?? null,
    guard,
    nowMs: now.getTime(),
  });
}

const EXCLUDED_TRANSPORT_REASON = 'dispatches through an excluded transport';
const QUALIFIED_ROUTE_STATUS: RouteQualificationStatus = 'qualified';

function isRegionRefusal(reason: string): boolean {
  return reason.endsWith(EXCLUDED_TRANSPORT_REASON) || reason.includes(NOT_RUN_IN_REGION_REASON);
}

function refusedOnlyForRegion(reasons: readonly string[]): boolean {
  return reasons.length > 0 && reasons.every(isRegionRefusal);
}

function dimensionsOf(route: RegistryRoute): RouteDimensions {
  return {
    developer: route.developer ?? null,
    operator: route.operator ?? null,
    gateway: route.gateway ?? null,
    downstream: route.downstream ?? null,
    processingLocations: route.processingLocations ?? null,
    storageLocations: route.storageLocations ?? null,
  };
}

/** A route's compiled developer, operator, gateway, downstream and locations; null for an unknown id. */
export function routeDimensionsOf(routeId: string): RouteDimensions | null {
  const route = registry.routes[routeId];
  return route ? dimensionsOf(route) : null;
}

export interface RouteRestrictionVocabulary {
  developers: ReadonlySet<string>;
  operators: ReadonlySet<string>;
  gateways: ReadonlySet<string>;
  locations: ReadonlySet<string>;
}

let vocabulary: RouteRestrictionVocabulary | null = null;

/**
 * Every id an inference restriction may name, read from the registry, so a
 * saved restriction can only name a developer, operator, gateway or location
 * the routes actually carry. An unknown id in a block list would silently
 * block nothing.
 */
export function routeRestrictionVocabulary(): RouteRestrictionVocabulary {
  if (vocabulary) return vocabulary;
  const developers = new Set(Object.keys(registry.developers ?? {}));
  const operators = new Set<string>();
  const gateways = new Set<string>();
  const locations = new Set<string>();
  for (const [id, entry] of Object.entries(registry.governance ?? {})) {
    if ((entry as { kind?: string }).kind === 'gateway') gateways.add(id);
    else operators.add(id);
    for (const place of entry.residencyRegions ?? []) locations.add(place);
    for (const place of entry.inferenceLocation?.regions ?? []) locations.add(place);
  }
  for (const route of Object.values(registry.routes)) {
    if (route.developer) developers.add(route.developer);
    if (route.operator) operators.add(route.operator);
    if (route.gateway) gateways.add(route.gateway);
    for (const operator of route.downstream?.operators ?? []) operators.add(operator);
    for (const place of route.processingLocations ?? []) locations.add(place);
    for (const place of route.storageLocations ?? []) locations.add(place);
  }
  vocabulary = { developers, operators, gateways, locations };
  return vocabulary;
}

/**
 * Why the workspace's route policy, and nothing else, refuses this request:
 * the decision for the route the request would take with the policy lifted,
 * or null when the policy is not what stands in the way.
 *
 * This is how an explicit pick a restriction forbids is refused with the
 * blocking dimension rather than as a generic missing route, and never
 * substituted. Pure, like the resolver.
 */
export function routeAccessRefusalFor(request: AutoRoutingRequest): ModelAccessDecision | null {
  const policy = request.organizationPolicy;
  if (!policy) return null;
  const ungoverned = resolveAutoRoute({ ...request, organizationPolicy: null });
  if (ungoverned.status !== 'selected') return null;
  const vendor = registry.models[ungoverned.modelKey]?.identity.provider ?? null;
  const decision = evaluateRouteAccess(policy, {
    provider: vendor,
    transportProvider: ungoverned.provider,
    modelId: ungoverned.modelKey,
    route: routeDimensionsOf(ungoverned.routeId),
  });
  return decision.allowed ? null : decision;
}

/**
 * The developer, operator (the route's own and every pinned downstream one)
 * or gateway an operator has switched off, if this route reaches one. A route
 * whose downstream is unconstrained may reach any operator, so an operator
 * switch refuses it.
 */
function switchedOffRouteDimension(
  route: RegistryRoute,
  switchedOff: SwitchedOffSubjects | undefined,
): string | null {
  if (!switchedOff) return null;
  if (route.developer && switchedOff.developers?.has(route.developer)) return route.developer;
  if (route.gateway && switchedOff.gateways?.has(route.gateway)) return route.gateway;
  const operators = switchedOff.operators;
  if (!operators || operators.size === 0) return null;
  const reached = route.gateway
    ? route.downstream?.mode === 'pinned'
      ? route.downstream.operators
      : null
    : route.operator
      ? [route.operator]
      : null;
  if (!reached) return 'an unknown operator';
  return reached.find((operator) => operators.has(operator)) ?? null;
}

interface RouteAdmission {
  reasons: string[];
  refusedByWorkspacePolicy: boolean;
  missingFeatures: string[];
}

function routeAdmissionRejections(
  routeId: string,
  route: RegistryRoute,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
  vendor: string,
): string[] {
  return routeAdmission(routeId, route, task, request, vendor).reasons;
}

function routeAdmission(
  routeId: string,
  route: RegistryRoute,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
  vendor: string,
): RouteAdmission {
  const reasons: string[] = [];
  let refusedByWorkspacePolicy = false;
  const missingFeatures: string[] = [];
  if (request.switchedOff?.routeIds.has(routeId)) {
    reasons.push(`route ${routeId} is switched off`);
  }
  if (request.switchedOff?.providers.has(route.provider)) {
    reasons.push(`route ${routeId} dispatches through ${route.provider}, which is switched off`);
  }
  const switchedOffDimension = switchedOffRouteDimension(route, request.switchedOff);
  if (switchedOffDimension) {
    reasons.push(`route ${routeId} reaches ${switchedOffDimension}, which is switched off`);
  }
  if (request.excludedRouteHosts?.has(route.provider)) {
    reasons.push(`route ${routeId} ${EXCLUDED_TRANSPORT_REASON}`);
  }
  // A route is judged by where its own transport runs. A model has no location
  // of its own: an independently hosted model never inherits the developer's
  // direct-API residency.
  const transportRegions = registry.governance?.[route.provider]?.residencyRegions;
  const homeRejection = residencyRejection({
    routeId,
    subject: 'route',
    region: request.region,
    published: transportRegions,
  });
  if (homeRejection) reasons.push(homeRejection);
  const pinnedRejection = strictResidencyRejection({
    routeId,
    subject: 'route',
    region: request.residencyRegion,
    published: transportRegions,
  });
  if (pinnedRejection) reasons.push(pinnedRejection);
  if (request.trustMode === MANAGED_TRUST_MODE) {
    const qualification = route.qualification;
    if (qualification && qualification.status !== QUALIFIED_ROUTE_STATUS) {
      reasons.push(
        `route ${routeId} is ${qualification.status} for managed traffic (${qualification.reasons.join(', ')})`,
      );
    }
    const policy = registry.policies.auto.residencyAdmission;
    const governance = registry.governance?.[route.provider];
    const harnessSendsPin = (feature: string) =>
      registry.harnesses[route.harnessId]?.features[feature]?.implementation ===
      IMPLEMENTED_FEATURE;
    const legalRejection = legalExclusionRejection({
      routeId,
      policy,
      location: governance?.inferenceLocation,
      operatorCountry: governance?.operatorJurisdiction?.country,
      pin: route.upstreamPin,
      harnessSendsPin,
    });
    if (legalRejection) reasons.push(legalRejection);
    const gatewayRejection = unconstrainedGatewayRejection({
      routeId,
      transport: route.provider,
      policy,
      location: governance?.inferenceLocation,
      pin: route.upstreamPin,
      harnessSendsPin,
    });
    if (gatewayRejection) reasons.push(gatewayRejection);
    // An account's policy names a region through residencyRegion; the home
    // region is governed only when the registry lists it, which it does not.
    const namedRegion = request.residencyRegion;
    const governed = namedRegion
      ? policy && { ...policy, enforcedRegions: [...policy.enforcedRegions, namedRegion] }
      : policy;
    for (const region of new Set([request.region, namedRegion].filter(Boolean))) {
      const regionRejection = inferenceRegionRejection({
        routeId,
        transport: route.provider,
        region,
        policy: region === namedRegion ? governed : policy,
        location: governance?.inferenceLocation,
        pin: route.upstreamPin,
        harnessSendsPin,
      });
      if (regionRejection) reasons.push(regionRejection);
    }
  }
  if (request.organizationPolicy) {
    // Both provider identities, the VENDOR that owns the model and the
    // TRANSPORT this route dispatches through, plus the route's own developer,
    // operator, gateway, downstream and locations. One evaluator decides.
    const decision = evaluateRouteAccess(request.organizationPolicy, {
      provider: vendor,
      transportProvider: route.provider,
      modelId: route.modelKey,
      route: dimensionsOf(route),
    });
    if (!decision.allowed) {
      refusedByWorkspacePolicy = true;
      reasons.push(`route ${routeId} is refused by workspace model policy: ${decision.code}`);
    }
  }
  if (route.commercialStatus === BLOCKED_COMMERCIAL_STATUS) {
    reasons.push(`route ${routeId} commercial status is ${route.commercialStatus}`);
  }
  if (
    route.commercialStatus === EXPERIMENTAL_COMMERCIAL_STATUS &&
    request.trustMode === MANAGED_TRUST_MODE
  ) {
    reasons.push(`route ${routeId} is ${route.commercialStatus} and cannot serve managed traffic`);
  }
  if (!route.selectable || route.availability !== 'live') {
    reasons.push(`route ${routeId} is not selectable`);
  }
  if (request.trustMode === MANAGED_TRUST_MODE && routeCostsAboveCreditPrice(routeId)) {
    reasons.push(`route ${routeId} costs more than the credits a managed turn is charged`);
  }
  if (request.allowedHarnessIds && !request.allowedHarnessIds.includes(route.harnessId)) {
    reasons.push(`harness ${route.harnessId} is not executable on the calling runtime`);
  }
  if (request.zeroDataRetentionOnly) {
    const honoursPerRequest =
      route.dataRetention === CONDITIONAL_DATA_RETENTION &&
      registry.harnesses[route.harnessId]?.features[ZERO_DATA_RETENTION_ON_REQUEST_FEATURE]
        ?.implementation === IMPLEMENTED_FEATURE;
    const isZeroRetention =
      route.dataRetention === ZERO_RETENTION_DATA_RETENTION ||
      honoursPerRequest ||
      (request.zeroDataRetentionProviders?.has(route.provider) ?? false);
    if (!isZeroRetention) {
      reasons.push(`route ${routeId} does not guarantee zero data retention`);
    }
  }
  if (request.noTrainingOnly && !providerKeepsInputsOutOfTraining(route.provider)) {
    reasons.push(`route ${routeId} may train on inputs through ${route.provider}`);
  }

  const harness = registry.harnesses[route.harnessId];
  for (const feature of task.requiredHarnessFeatures) {
    const runtimeProfile = request.runtimeProfileId
      ? registry.runtimeProfiles[request.runtimeProfileId]
      : undefined;
    const implementation = runtimeProfile
      ? runtimeProfile.features[feature]?.implementation
      : harness?.features[feature]?.implementation;
    if (implementation !== 'implemented') {
      missingFeatures.push(feature);
      reasons.push(
        `${runtimeProfile ? `runtime ${request.runtimeProfileId}` : `harness ${route.harnessId}`} feature ${feature} is ${implementation ?? 'undeclared'}`,
      );
    }
  }

  return { reasons, refusedByWorkspacePolicy, missingFeatures };
}

/**
 * Order every admissible route of one canonical model, best first.
 *
 * Never a model substitution: each candidate serves the same canonical model
 * through a different provider, harness and price sheet. Ranking is
 * health, then credential availability, then the operator's chosen route,
 * then observed penalty, then, for a closed-weight model, its creator's own
 * route (a gateway hosts it at the same price plus a fee, so it is a backup),
 * then the route's own expected cost,
 * then the model's default route, then route id, the last two so two
 * equally priced routes cannot reorder between runs or between the
 * TypeScript and Rust resolvers.
 */
function rankRoutes(
  candidates: readonly RankedRoute[],
  request: AutoRoutingRequest,
): readonly RankedRoute[] {
  const modelKey = candidates[0]?.route.modelKey;
  const operatorRouteId =
    modelKey !== undefined ? (request.operatorRouteOrder?.[modelKey] ?? null) : null;
  const creatorFirst =
    modelKey !== undefined && registry.models[modelKey]?.identity.openWeight === false;
  const ordered = [...candidates].sort((left, right) => {
    if (left.healthy !== right.healthy) return left.healthy ? -1 : 1;
    if (left.hasCredential !== right.hasCredential) return left.hasCredential ? -1 : 1;
    if (operatorRouteId !== null) {
      const leftChosen = left.routeId === operatorRouteId;
      if (leftChosen !== (right.routeId === operatorRouteId)) return leftChosen ? -1 : 1;
    }
    if (left.observedPenalty !== right.observedPenalty) {
      return left.observedPenalty - right.observedPenalty;
    }
    if (creatorFirst && left.route.isDefault !== right.route.isDefault) {
      return left.route.isDefault ? -1 : 1;
    }
    if (left.expectedCents !== right.expectedCents) return left.expectedCents - right.expectedCents;
    if (left.route.isDefault !== right.route.isDefault) return left.route.isDefault ? -1 : 1;
    return left.routeId < right.routeId ? -1 : left.routeId > right.routeId ? 1 : 0;
  });

  const preferredRouteId = request.preferredRouteId;
  if (!preferredRouteId) return ordered;
  // An operator's route outranks a warm cache: the change costs one cold
  // cache per conversation, and that is the price of the change taking hold.
  if (operatorRouteId !== null && ordered[0]?.routeId === operatorRouteId) return ordered;
  const preferredIndex = ordered.findIndex((entry) => entry.routeId === preferredRouteId);
  if (preferredIndex <= 0) return ordered;
  const preferred = ordered[preferredIndex];
  const cheapest = ordered[0];
  if (!preferred || !cheapest || !preferred.healthy) return ordered;
  // The premium buys a warm cache, so a route whose `cacheClass` says it keeps
  // none has nothing to sell: affinity to it is worth staying on at the same
  // price and never worth paying more for.
  const affinityCeiling = routeKeepsCache(preferred.route.cacheClass)
    ? PREFERRED_ROUTE_COST_CEILING_MULTIPLE
    : 1;
  if (preferred.expectedCents > cheapest.expectedCents * affinityCeiling) {
    return ordered;
  }
  return [preferred, ...ordered.filter((entry) => entry !== preferred)];
}

// A tier that is not granted the policy fallback slot falls back to its own
// first slot instead of ending every unmatched request in no_eligible_route.
function resolveFallbackSlot(policy: AutoPolicy, tierSlotOrder: readonly string[]): string {
  if (tierSlotOrder.includes(policy.fallbackSlot)) return policy.fallbackSlot;
  return tierSlotOrder.find((slotId) => policy.slots[slotId]?.modelKey) ?? policy.fallbackSlot;
}

interface RoutingLane {
  tier: ReturnType<typeof normalizeTier>;
  requestedProfile: RoutingProfile;
  effectiveProfile: RoutingProfile;
  tierSlotOrder: readonly string[];
  fallbackSlot: string;
  tierFallbackSlots: readonly string[];
  allowedSlots: ReadonlySet<string>;
  preferredSlots: readonly string[];
  taskFamilyDecision: TaskFamilyStageDecision;
  orderedSlots: readonly string[];
  paretoHead: ReadonlySet<string>;
}

function resolveRoutingLane(
  request: AutoRoutingRequest,
  task: AutoTaskPolicy,
  alias: AutoPolicy['aliases'][string],
): RoutingLane {
  const policy = registry.policies.auto;
  const tier = normalizeTier(request.subscriptionTier);
  const maximumProfile = policy.tierMaximumProfiles[tier] ?? 'economy';
  const requestedProfile: RoutingProfile = alias.computeProfile
    ? (policy.autoProfileByTask?.[request.taskType] ?? alias.profile)
    : alias.profile;
  const effectiveProfile = clampProfile(requestedProfile, maximumProfile, policy.profileOrder);
  const tierSlotOrder = policy.tierAllowedSlots[tier] ?? [policy.fallbackSlot];
  const allowedSlots = new Set(tierSlotOrder);
  const fallbackSlot = resolveFallbackSlot(policy, tierSlotOrder);
  const tierFallbackSlots = policy.tierFallbackSlots?.[tier] ?? [];
  const preferredSlots = task.preferredSlots[effectiveProfile] ?? [];

  const taskFamilyDecision = resolveTaskFamilyOrdering({
    enabled: request.enableTaskFamilyStage ?? taskFamilyRoutingStageEnabled(),
    family: request.taskFamily ?? null,
    taskType: request.taskType,
    preferredSlots,
    preferredSlotsByProfile: task.preferredSlots,
    profileOrder: policy.profileOrder,
    slots: policy.slots,
    estimateCents: (modelKey) => estimatedRequestCents(modelKey, request),
    estimateRoute: (modelKey) => slotRouteCost(modelKey, task, request),
  });
  const orderedSlots = applySlotPreference(
    taskFamilyDecision.ordering?.slots ?? preferredSlots,
    request.preferSlots,
    allowedSlots,
  );
  const paretoHead = new Set(taskFamilyDecision.ordering?.aboveFloor ?? []);

  return {
    tier,
    requestedProfile,
    effectiveProfile,
    tierSlotOrder,
    fallbackSlot,
    tierFallbackSlots,
    allowedSlots,
    preferredSlots,
    taskFamilyDecision,
    orderedSlots,
    paretoHead,
  };
}

interface AdmissibleModelRoutes {
  admissible: RankedRoute[];
  routeReasons: string[];
  hasTrustModeRoute: boolean;
  /** Every trust-mode route was refused, each by the workspace's policy among other things. */
  everyRouteRefusedByWorkspacePolicy: boolean;
  /** Harness features the task needs that no trust-mode route implements. */
  featuresMissingOnEveryRoute: string[];
}

/**
 * Every route of one model this request may dispatch on, before ranking.
 *
 * Shared by eligibility and by the task-family cost stage so a slot is never
 * priced on a route the request could not have used.
 */
function admissibleModelRoutes(
  modelKey: string,
  vendor: string,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
): AdmissibleModelRoutes {
  const trustModeRoutes = (routesByModelKey.get(modelKey) ?? []).filter(([, route]) =>
    route.trustModes.includes(request.trustMode),
  );
  const routeReasons: string[] = [];
  const admitted: (readonly [string, RegistryRoute])[] = [];
  let policyRefusedRoutes = 0;
  let featuresMissingOnEveryRoute: string[] | null = null;
  for (const [routeId, route] of trustModeRoutes) {
    const admission = routeAdmission(routeId, route, task, request, vendor);
    featuresMissingOnEveryRoute = (featuresMissingOnEveryRoute ?? admission.missingFeatures).filter(
      (feature) => admission.missingFeatures.includes(feature),
    );
    if (admission.reasons.length > 0) {
      if (admission.refusedByWorkspacePolicy) policyRefusedRoutes += 1;
      routeReasons.push(...admission.reasons);
      continue;
    }
    admitted.push([routeId, route]);
  }
  const unmeasuredLatencyBand = peerLatencyBand(
    admitted.map(([routeId]) => request.observedRouteHealth?.[routeId]),
  );
  const admissible: RankedRoute[] = admitted.map(([routeId, route]) => ({
    routeId,
    route,
    expectedCents: routeExpectedCents(routeId, route, request),
    healthy:
      routeIsHealthy(routeId, route, request) &&
      !routeCredentialIsUnfunded(routeId, request) &&
      !routeIsPolicyExcluded(routeId, request),
    hasCredential: routeHasCredential(route, request),
    observedPenalty: observedRoutePenalty(
      request.observedRouteHealth?.[routeId],
      request.enableObservedHealthRanking ?? observedHealthRankingEnabled(),
      request.capabilitiesInUse ?? NO_CAPABILITIES_IN_USE,
      unmeasuredLatencyBand,
    ),
  }));
  return {
    admissible,
    routeReasons,
    hasTrustModeRoute: trustModeRoutes.length > 0,
    everyRouteRefusedByWorkspacePolicy:
      trustModeRoutes.length > 0 && policyRefusedRoutes === trustModeRoutes.length,
    featuresMissingOnEveryRoute: featuresMissingOnEveryRoute ?? [],
  };
}

/**
 * What this request would actually pay to run one model, and on which route.
 *
 * The price comes from the route the ranker would choose, so cache affinity,
 * observed health and the provider's own sheet are all already in it. `null`
 * means nothing can serve the model here, a model whose only routes lack a
 * production credential above all, and the caller sinks the slot rather than
 * leading with a price nothing can charge.
 */
function slotRouteCost(
  modelKey: string,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
): TaskFamilySlotCost | null {
  const model = registry.models[modelKey];
  if (!model) return null;
  const { admissible } = admissibleModelRoutes(modelKey, model.identity.provider, task, request);
  const credentialed = admissible.filter((entry) => entry.hasCredential);
  if (request.availableProviderIds && credentialed.length === 0) return null;
  const routable = credentialed.length > 0 ? credentialed : admissible;
  const healthy = routable.filter((entry) => entry.healthy);
  const chosen = rankRoutes(healthy.length > 0 ? healthy : routable, request)[0];
  if (!chosen) return null;
  const cents =
    chosen.observedPenalty > NO_OBSERVED_PENALTY
      ? chosen.expectedCents * (1 + DEGRADED_ROUTE_COST_PENALTY_FRACTION)
      : chosen.expectedCents;
  return { routeId: chosen.routeId, cents };
}

/**
 * Why one route may not serve this request, judged by the same admission rules
 * the resolver applies, without ranking or choosing. Empty means admitted.
 *
 * For a hop that is already chosen, such as a failover attempt, which must be
 * re-admitted against the turn's own request rather than trusted because an
 * earlier plan held it. It judges the route and its model's identity, not the
 * plan tier, which the caller checks for the account, nor the user's own
 * US-only preference, which applies when the turn is routed.
 */
export function explainRouteAdmission(
  routeId: string,
  request: AutoRoutingRequest,
): readonly string[] {
  const route = registry.routes[routeId];
  if (!route) return [`unknown route ${routeId}`];
  const model = registry.models[route.modelKey];
  if (!model) return [`unknown model: ${route.modelKey}`];
  const trustModeAdmission = trustModeRejection(request, route.modelKey);
  if (trustModeAdmission) return trustModeAdmission.reasons;
  const runtimeAdmission = applyRuntimeProfile(request, route.modelKey);
  if ('unavailable' in runtimeAdmission) return runtimeAdmission.unavailable.reasons;
  request = runtimeAdmission.request;
  const task = registry.policies.auto.tasks[request.taskType];
  if (!task) return [`unknown routing task: ${request.taskType}`];
  const reasons: string[] = [];
  if (!route.trustModes.includes(request.trustMode)) {
    reasons.push(`route ${routeId} has no ${request.trustMode} trust mode`);
  }
  if (request.switchedOff?.modelKeys.has(route.modelKey)) {
    reasons.push(`model ${route.modelKey} is switched off`);
  }
  if (
    request.retiredModelKeys?.has(route.modelKey) ||
    deprecationDatePassed(model.lifecycle.deprecationDate, Date.now())
  ) {
    reasons.push(`model ${route.modelKey} passed its deprecation date`);
  }
  if (request.noTrainingOnly && !providerKeepsInputsOutOfTraining(model.identity.provider)) {
    reasons.push(`provider ${model.identity.provider} may train on inputs`);
  }
  if (!developerJurisdictionAllowed(route.modelKey, request.allowedDeveloperJurisdictions)) {
    reasons.push(`model ${route.modelKey} was developed outside this region's allowed countries`);
  }
  reasons.push(...routeAdmissionRejections(routeId, route, task, request, model.identity.provider));
  return reasons;
}

/** The country the company that built `modelKey` is headquartered in, from the catalog. */
export function modelDeveloperJurisdiction(modelKey: string): string | null {
  const developer = registry.models[modelKey]?.identity.developer;
  return developer ? (registry.developers?.[developer]?.jurisdiction ?? null) : null;
}

export function developerJurisdictionAllowed(
  modelKey: string,
  allowed: ReadonlySet<string> | null | undefined,
): boolean {
  if (!allowed) return true;
  const jurisdiction = modelDeveloperJurisdiction(modelKey);
  return jurisdiction !== null && allowed.has(jurisdiction);
}

/** The intrinsic capabilities the task and request need that the model does not have. */
function lackedIntrinsicCapabilities(
  modelKey: string,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
): string[] {
  const required = new Set([...task.requiredCapabilities, ...(request.requiredCapabilities ?? [])]);
  return [...required].filter(
    (capability) => registry.capabilities[modelKey]?.[capability] !== true,
  );
}

function evaluateEligibility(
  modelKey: string,
  task: AutoTaskPolicy,
  request: AutoRoutingRequest,
  tierGranted = false,
): EligibilityResult {
  const reasons: string[] = [];
  const model = registry.models[modelKey];
  const lackedCapabilities = lackedIntrinsicCapabilities(modelKey, task, request);
  const refusal = (
    routeFacts: Pick<
      AdmissibleModelRoutes,
      'everyRouteRefusedByWorkspacePolicy' | 'featuresMissingOnEveryRoute'
    > | null,
  ): AutoModelRefusal => ({
    modelKey,
    missingCapabilities: [
      ...new Set([...lackedCapabilities, ...(routeFacts?.featuresMissingOnEveryRoute ?? [])]),
    ],
    refusedByWorkspacePolicy: routeFacts?.everyRouteRefusedByWorkspacePolicy ?? false,
  });
  if (!model) {
    return { rankedRoutes: [], reasons: [`unknown model: ${modelKey}`], refusal: refusal(null) };
  }
  if (request.admittedModelKeys && !request.admittedModelKeys.has(modelKey)) {
    return {
      rankedRoutes: [],
      reasons: [`model ${modelKey} is not available for this account`],
      refusal: refusal(null),
    };
  }

  if (model.lifecycle.availability !== 'live') {
    reasons.push(`model ${modelKey} availability is ${model.lifecycle.availability}`);
  }
  if (model.lifecycle.deprecated) reasons.push(`model ${modelKey} is deprecated`);
  if (request.switchedOff?.modelKeys.has(modelKey)) {
    reasons.push(`model ${modelKey} is switched off`);
  }
  // The date itself retires the model, whether or not the catalog has flagged
  // the row yet and whether or not the caller passed a list: a surface that
  // forgot the list must not be able to route a model past its date.
  if (
    request.retiredModelKeys?.has(modelKey) ||
    deprecationDatePassed(model.lifecycle.deprecationDate, Date.now())
  ) {
    reasons.push(`model ${modelKey} passed its deprecation date`);
  }
  const tier = normalizeTier(request.subscriptionTier);
  const tierRejection = tierGranted
    ? null
    : tierAdmissionRejection(modelKey, tier, request.trustMode);
  if (tierRejection) reasons.push(tierRejection);
  const usOnlyPolicy = registry.policies.auto.providerPolicies.usOnly;
  if (
    request.usOnly &&
    usOnlyPolicy.allowedTiers.includes(tier) &&
    usOnlyPolicy.excludedProviders.includes(model.identity.provider)
  ) {
    reasons.push(`provider ${model.identity.provider} is excluded by the US-only policy`);
  }
  if (request.excludedProviders?.has(model.identity.provider)) {
    reasons.push(`provider ${model.identity.provider} is not available to automatic routing`);
  }
  if (request.noTrainingOnly && !providerKeepsInputsOutOfTraining(model.identity.provider)) {
    reasons.push(`provider ${model.identity.provider} may train on inputs`);
  }
  if (!developerJurisdictionAllowed(modelKey, request.allowedDeveloperJurisdictions)) {
    reasons.push(
      `model ${modelKey} was developed in ${modelDeveloperJurisdiction(modelKey) ?? 'no recorded country'}, which this region does not allow`,
    );
  }

  const routeFacts = admissibleModelRoutes(modelKey, model.identity.provider, task, request);
  const { admissible, routeReasons, hasTrustModeRoute } = routeFacts;
  if (!hasTrustModeRoute) {
    reasons.push(`model ${modelKey} has no ${request.trustMode} route`);
    return { rankedRoutes: [], reasons, refusal: refusal(routeFacts) };
  }

  const credentialedRoutes = admissible.filter((entry) => entry.hasCredential);
  const routable =
    request.availableProviderIds && credentialedRoutes.length > 0 ? credentialedRoutes : admissible;
  for (const entry of admissible) {
    if (!routable.includes(entry)) {
      routeReasons.push(
        `provider ${entry.route.provider} has no available credential for this request`,
      );
    }
  }

  for (const capability of lackedCapabilities) {
    reasons.push(`model ${modelKey} lacks intrinsic capability ${capability}`);
  }

  if (
    task.minimumContextTokens !== undefined &&
    (registry.limits[modelKey]?.contextTokens ?? 0) < task.minimumContextTokens
  ) {
    reasons.push(`model ${modelKey} does not meet ${task.minimumContextTokens} context tokens`);
  }

  if (reasons.length > 0) {
    return {
      rankedRoutes: [],
      reasons: [...reasons, ...routeReasons],
      refusal: refusal(routeFacts),
    };
  }

  const rankedRoutes = rankRoutes(routable, request);
  const selected = rankedRoutes[0];
  if (!selected) return { rankedRoutes: [], reasons: routeReasons, refusal: refusal(routeFacts) };
  return { routeId: selected.routeId, route: selected.route, rankedRoutes, reasons };
}

function selectedDecision(
  request: AutoRoutingRequest,
  requestedSelection: string,
  requestedProfile: RoutingProfile | null,
  effectiveProfile: RoutingProfile | null,
  modelKey: string,
  eligibility: EligibilityResult,
  reason: SelectedAutoRoute['reason'],
  fallbacks: AutoFallbackRoute[] = [],
  taskFamilyDecision?: TaskFamilyStageDecision,
  shadow?: ShadowMirror,
  slotId?: string,
): SelectedAutoRoute {
  const route = eligibility.route;
  if (!route || !eligibility.routeId) {
    throw new Error('selectedDecision requires an eligible route');
  }
  const selectedRouteId = eligibility.routeId;
  const selectedCents = eligibility.rankedRoutes.find(
    (candidate) => candidate.routeId === selectedRouteId,
  )?.expectedCents;
  const recorded = taskFamilyDecision
    ? recordTaskFamilySelection(taskFamilyDecision, {
        slotId: slotId ?? null,
        modelKey,
        routeId: selectedRouteId,
        expectedMicroUsd:
          selectedCents === undefined ? null : expectedMicroUsdFromCents(selectedCents),
      })
    : undefined;
  return {
    status: 'selected',
    requestedSelection,
    requestedProfile,
    effectiveProfile,
    routingProfileId: profileForTaskFamily(request.taskFamily ?? null)?.id ?? null,
    taskType: request.taskType,
    modelKey,
    provider: route.provider,
    providerModelId: route.providerModelId,
    routeId: selectedRouteId,
    harnessId: route.harnessId,
    fallbacks,
    reason,
    ...(recorded ? { taskFamilyDecision: recorded } : {}),
    ...(shadow ? { shadow } : {}),
  };
}

/**
 * The remaining admissible routes of ONE canonical model, one per provider.
 *
 * Not a substitution: every entry serves the model the caller asked for, so an
 * exact-model selection may fail over across these without ever answering with
 * a different model.
 */
function isDispatchableNow(candidate: RankedRoute | undefined): boolean {
  return !candidate || (candidate.healthy && candidate.hasCredential);
}

function toFallbackRoute(modelKey: string, candidate: RankedRoute): AutoFallbackRoute {
  return {
    modelKey,
    provider: candidate.route.provider,
    providerModelId: candidate.route.providerModelId,
    routeId: candidate.routeId,
    harnessId: candidate.route.harnessId,
  };
}

interface FallbackPlan {
  dispatchable: AutoFallbackRoute[];
  parked: AutoFallbackRoute[];
}

function sameModelFallbacks(
  selectedModelKey: string,
  selectedModelRoutes: readonly RankedRoute[],
  seenProviders: Set<string>,
): AutoFallbackRoute[] {
  const plan = sameModelFallbackPlan(selectedModelKey, selectedModelRoutes, seenProviders);
  return [...plan.dispatchable, ...plan.parked];
}

function sameModelFallbackPlan(
  selectedModelKey: string,
  selectedModelRoutes: readonly RankedRoute[],
  seenProviders: Set<string>,
  limit = Number.POSITIVE_INFINITY,
): FallbackPlan {
  const plan: FallbackPlan = { dispatchable: [], parked: [] };
  for (const candidate of selectedModelRoutes) {
    if (plan.dispatchable.length + plan.parked.length >= limit) break;
    if (seenProviders.has(candidate.route.provider)) continue;
    seenProviders.add(candidate.route.provider);
    const bucket = isDispatchableNow(candidate) ? plan.dispatchable : plan.parked;
    bucket.push(toFallbackRoute(selectedModelKey, candidate));
  }
  return plan;
}

/**
 * Every slot a fallback may draw on, best first, one entry per slot.
 *
 * The request's own ordering leads, each slot followed by the backups the
 * policy declares for it, then the task's slots at every other
 * profile in the policy's profile order, then the tier's fallback slot, then
 * the tier's allowed slots in their authored order, restricted to slots some
 * task policy already names, then the slots the policy keeps as that tier's own
 * last resort (`tierFallbackSlots`). Any other slot no task lists is reachable
 * only through a caller preference (the free lane), and a failover must not open
 * that door.
 * Admission is unchanged: each slot still has to be allowed for the tier and
 * its model still has to pass eligibility, so this only decides how far a
 * failover may walk before the request gives up, not what it may reach.
 */
function backupSlotsOf(policy: AutoPolicy, slotIds: readonly string[]): readonly string[] {
  return slotIds.flatMap((slotId) => policy.slotBackups?.[slotId] ?? []);
}

function fallbackCandidateSlots(
  policy: AutoPolicy,
  task: AutoTaskPolicy,
  orderedSlots: readonly string[],
  tierSlotOrder: readonly string[],
  fallbackSlot: string,
  tierFallbackSlots: readonly string[],
): readonly string[] {
  return [
    ...new Set([
      ...orderedSlots.flatMap((slotId) => [slotId, ...backupSlotsOf(policy, [slotId])]),
      ...policy.profileOrder.flatMap((profile) => task.preferredSlots[profile] ?? []),
      fallbackSlot,
      ...tierSlotOrder.filter((slotId) => policyReachableSlots.has(slotId)),
      ...tierFallbackSlots,
    ]),
  ];
}

/**
 * Ordered failover after the selected route, still one provider per entry.
 *
 * The selected model's OWN other routes come first: reaching the same
 * canonical model through a second provider is not a model substitution, and
 * substituting the model is the more expensive change for the caller. Only
 * once those are exhausted does the slot loop offer a different model.
 */
function buildProviderFallbacks(
  request: AutoRoutingRequest,
  task: AutoTaskPolicy,
  policy: AutoPolicy,
  allowedSlots: ReadonlySet<string>,
  orderedSlots: readonly string[],
  tierSlotOrder: readonly string[],
  fallbackSlot: string,
  tierFallbackSlots: readonly string[],
  selectedModelKey: string,
  selectedProvider: string,
  selectedModelRoutes: readonly RankedRoute[] = [],
): AutoFallbackRoute[] {
  const seenModels = new Set([selectedModelKey]);
  const seenProviders = new Set([selectedProvider]);
  const backupSlots = new Set([...backupSlotsOf(policy, orderedSlots), ...tierFallbackSlots]);
  const plan = sameModelFallbackPlan(
    selectedModelKey,
    selectedModelRoutes,
    seenProviders,
    MAX_SAME_MODEL_FALLBACKS_BEFORE_SUBSTITUTION,
  );

  for (const slotId of fallbackCandidateSlots(
    policy,
    task,
    orderedSlots,
    tierSlotOrder,
    fallbackSlot,
    tierFallbackSlots,
  )) {
    if (!allowedSlots.has(slotId)) continue;
    const modelKey = policy.slots[slotId]?.modelKey;
    if (!modelKey || seenModels.has(modelKey)) continue;
    if (backupSlots.has(slotId) && pricingStepsUpForPrompt(modelKey, request)) continue;
    seenModels.add(modelKey);

    const eligibility = evaluateEligibility(modelKey, task, request);
    const best = eligibility.rankedRoutes.find(
      (candidate) => !seenProviders.has(candidate.route.provider),
    );
    if (!best) continue;

    seenProviders.add(best.route.provider);
    const bucket = isDispatchableNow(best) ? plan.dispatchable : plan.parked;
    bucket.push(toFallbackRoute(modelKey, best));
  }

  return [...plan.dispatchable, ...plan.parked].slice(0, MAX_FALLBACK_ROUTES);
}

function estimatedRequestCents(modelKey: string, request: AutoRoutingRequest): number {
  const inputTokens = request.estimatedInputTokens ?? 0;
  const outputTokens = request.estimatedOutputTokens ?? DEFAULT_AFFORDABILITY_OUTPUT_TOKENS;
  const pricing = effectiveModelPricing(modelKey, inputTokens);
  if (!pricing) return Number.POSITIVE_INFINITY;
  return (
    ((inputTokens * pricing.inputCost + outputTokens * pricing.outputCost) /
      TOKENS_PER_PRICED_MILLION) *
    CENTS_PER_USD
  );
}

/**
 * Whether this request's prompt is long enough to move the model onto a dearer
 * input-length pricing tier than its base rate. Read from the catalog's tiers,
 * so a threshold or a multiplier the provider changes is picked up there.
 */
function pricingStepsUpForPrompt(modelKey: string, request: AutoRoutingRequest): boolean {
  const promptTokens = request.estimatedInputTokens;
  if (promptTokens === undefined || promptTokens <= 0) return false;
  const base = effectiveModelPricing(modelKey, 0);
  const atPrompt = effectiveModelPricing(modelKey, promptTokens);
  if (!base || !atPrompt) return false;
  return atPrompt.inputCost > base.inputCost || atPrompt.outputCost > base.outputCost;
}

/**
 * What one request costs on a model at the price tier its prompt length selects,
 * counting the conversation's warm route as mostly served from cache the same
 * way route ranking does.
 */
function tieredRequestCents(
  modelKey: string,
  routeId: string | undefined,
  request: AutoRoutingRequest,
): number {
  const inputTokens = request.estimatedInputTokens ?? 0;
  const outputTokens = request.estimatedOutputTokens ?? DEFAULT_AFFORDABILITY_OUTPUT_TOKENS;
  const pricing = effectiveModelPricing(modelKey, inputTokens);
  if (!pricing) return Number.POSITIVE_INFINITY;
  const warm =
    routeId !== undefined &&
    request.preferredRouteId === routeId &&
    typeof pricing.cached_input === 'number';
  const inputRate = warm
    ? (1 - WARM_ROUTE_CACHE_HIT_FRACTION) * pricing.inputCost +
      WARM_ROUTE_CACHE_HIT_FRACTION * (pricing.cached_input as number)
    : pricing.inputCost;
  return (
    ((inputTokens * inputRate + outputTokens * pricing.outputCost) / TOKENS_PER_PRICED_MILLION) *
    CENTS_PER_USD
  );
}

function fitsPrompt(modelKey: string, request: AutoRoutingRequest): boolean {
  const promptTokens = request.estimatedInputTokens ?? 0;
  return (registry.limits[modelKey]?.contextTokens ?? 0) >= promptTokens;
}

/** The prompt is longer than the caller lets this model take (`inputBudgetTokensByModel`). */
function outgrowsInputBudget(modelKey: string, request: AutoRoutingRequest): boolean {
  const budget = request.inputBudgetTokensByModel?.[modelKey];
  if (budget === undefined) return false;
  return (request.estimatedInputTokens ?? 0) > budget;
}

const INPUT_BUDGET_REASON = 'cannot take a prompt this long for this caller';

function isAffordable(modelKey: string, request: AutoRoutingRequest): boolean {
  if (request.budgetRemainingCents === undefined) return true;
  return estimatedRequestCents(modelKey, request) <= request.budgetRemainingCents;
}

/**
 * Refuses before anything is ranked. An explicitly named model is refused too:
 * naming a model is a choice of model, never a choice of trust mode.
 */
function trustModeRejection(
  request: AutoRoutingRequest,
  requestedSelection: string,
): UnavailableAutoRoute | null {
  const permitted = request.allowedTrustModes;
  if (!permitted || permitted.includes(request.trustMode)) return null;
  return {
    status: 'unavailable',
    code: 'trust_mode_not_permitted',
    requestedSelection,
    requestedProfile: null,
    effectiveProfile: null,
    taskType: request.taskType,
    reasons: [
      `trust mode ${request.trustMode} is not permitted by workspace policy (permitted: ${permitted.join(', ') || 'none'})`,
    ],
  };
}

function deprecationDatePassed(deprecationDate: string | null | undefined, nowMs: number): boolean {
  if (!deprecationDate) return false;
  const cutoffMs = Date.parse(deprecationDate);
  return Number.isFinite(cutoffMs) && cutoffMs <= nowMs;
}

export function modelsPastDeprecationDate(now: Date = new Date()): ReadonlySet<string> {
  const nowMs = now.getTime();
  return new Set(
    Object.entries(registry.models).flatMap(([modelKey, model]) =>
      deprecationDatePassed(model.lifecycle.deprecationDate, nowMs) ? [modelKey] : [],
    ),
  );
}

export function resolveAutoRoute(request: AutoRoutingRequest): AutoRouteDecision {
  if (!request.inputBudgetTokensByModel) return resolveAutoRouteWithin(request);
  const bounded = resolveAutoRouteWithin(request);
  if (bounded.status === 'selected') return bounded;
  return resolveAutoRouteWithin({ ...request, inputBudgetTokensByModel: null });
}

function resolveAutoRouteWithin(request: AutoRoutingRequest): AutoRouteDecision {
  const policy = registry.policies.auto;
  const requestedSelection = (request.selection ?? policy.defaultAlias).toLowerCase();
  const trustModeAdmission = trustModeRejection(request, requestedSelection);
  if (trustModeAdmission) return trustModeAdmission;
  const capabilityAdmission = evaluateSessionCapabilityAdmission(request, requestedSelection);
  if (capabilityAdmission) return capabilityAdmission;
  const runtimeAdmission = applyRuntimeProfile(request, requestedSelection);
  if ('unavailable' in runtimeAdmission) return runtimeAdmission.unavailable;
  request = runtimeAdmission.request;
  const task = policy.tasks[request.taskType];
  if (!task) {
    return {
      status: 'unavailable',
      code: 'unknown_task',
      requestedSelection,
      requestedProfile: null,
      effectiveProfile: null,
      taskType: request.taskType,
      reasons: [`unknown routing task: ${request.taskType}`],
    };
  }

  const alias = policy.aliases[requestedSelection];
  if (alias && request.requiredRouteId) {
    return {
      status: 'unavailable',
      code: 'explicit_route_ineligible',
      requestedSelection,
      requestedProfile: null,
      effectiveProfile: null,
      taskType: request.taskType,
      reasons: ['A provider route can only be pinned with an explicit model selection'],
    };
  }
  if (!alias) {
    if (!registry.models[requestedSelection]) {
      return {
        status: 'unavailable',
        code: 'unknown_selection',
        requestedSelection,
        requestedProfile: null,
        effectiveProfile: null,
        taskType: request.taskType,
        reasons: [`unknown model selection: ${requestedSelection}`],
      };
    }
    // A model the user named is not Auto choosing it, so the automatic-routing
    // exclusion does not apply. The capability fallback below re-enters through
    // the alias, carrying the unmodified request, where it does.
    const { excludedProviders: _autoRoutingExclusion, ...namedSelectionRequest } = request;
    const eligibility = evaluateEligibility(requestedSelection, task, namedSelectionRequest);
    if (request.requiredRouteId) {
      const pinned = eligibility.rankedRoutes.find(
        (candidate) => candidate.routeId === request.requiredRouteId,
      );
      if (!pinned || !pinned.healthy || !pinned.hasCredential) {
        return {
          status: 'unavailable',
          code: 'explicit_route_ineligible',
          requestedSelection,
          requestedProfile: null,
          effectiveProfile: null,
          taskType: request.taskType,
          reasons: [
            ...eligibility.reasons,
            `The selected provider route is not available for ${requestedSelection}`,
          ],
        };
      }
      return selectedDecision(
        request,
        requestedSelection,
        null,
        null,
        requestedSelection,
        { ...eligibility, routeId: pinned.routeId, route: pinned.route, rankedRoutes: [pinned] },
        'explicit',
      );
    }
    if (eligibility.route) {
      return selectedDecision(
        request,
        requestedSelection,
        null,
        null,
        requestedSelection,
        eligibility,
        'explicit',
        sameModelFallbacks(
          requestedSelection,
          eligibility.rankedRoutes,
          new Set([eligibility.route.provider]),
        ),
      );
    }

    const capabilityMismatch = eligibility.reasons.some((reason) =>
      reason.includes('lacks intrinsic capability'),
    );
    if (request.fallbackToAutoForCapabilityMismatch && capabilityMismatch) {
      const fallback = resolveAutoRoute({
        ...request,
        selection: policy.defaultAlias,
        currentModelKey: null,
        fallbackToAutoForCapabilityMismatch: false,
      });
      if (fallback.status === 'selected') {
        return {
          ...fallback,
          requestedSelection,
          requestedProfile: null,
          reason: 'capability_fallback',
        };
      }
    }

    return {
      status: 'unavailable',
      // A model whose every route is refused only because its transport sits
      // outside the request's data region is a region answer, not a model the
      // plan lacks: saying the latter sent people to change plan or model.
      code:
        developerJurisdictionAllowed(requestedSelection, request.allowedDeveloperJurisdictions) &&
        !refusedOnlyForRegion(eligibility.reasons)
          ? 'explicit_model_ineligible'
          : 'model_not_available_in_region',
      requestedSelection,
      requestedProfile: null,
      effectiveProfile: null,
      taskType: request.taskType,
      reasons: eligibility.reasons,
    };
  }

  const {
    tier,
    requestedProfile,
    effectiveProfile,
    tierSlotOrder,
    fallbackSlot,
    tierFallbackSlots,
    allowedSlots,
    preferredSlots,
    taskFamilyDecision,
    orderedSlots,
    paretoHead,
  } = resolveRoutingLane(request, task, alias);

  const familyCandidates = taskFamilyDecision.ordering?.candidates ?? [];
  const familyLeaderMicroUsd = familyCandidates.find(
    (candidate) => candidate.aboveFloor && candidate.expectedMicroUsd !== null,
  )?.expectedMicroUsd;
  /**
   * Continuity survives the cost stage only while the current model still
   * meets the family's floor and is not more than
   * `CONTINUITY_COST_RATIO_LIMIT` times the cheapest floor-meeting candidate.
   * A model the stage never classified is left exactly as it was.
   */
  const familyKeepsCurrentModel = (modelKey: string): boolean => {
    const current = familyCandidates.find((candidate) => candidate.modelKey === modelKey);
    if (!current) return true;
    if (!current.aboveFloor) return false;
    if (familyLeaderMicroUsd == null || current.expectedMicroUsd === null) return true;
    return current.expectedMicroUsd <= familyLeaderMicroUsd * CONTINUITY_COST_RATIO_LIMIT;
  };

  if (
    request.currentModelKey &&
    policy.continuity.preferCurrentModelWhenEligible &&
    !outgrowsInputBudget(request.currentModelKey, request) &&
    !admittedOnlyByPickOnlySlots(request.currentModelKey, allowedSlots) &&
    familyKeepsCurrentModel(request.currentModelKey) &&
    (!policy.continuity.reevaluateOnTaskChange ||
      request.previousTaskType === request.taskType ||
      (policy.continuity.preferCurrentRouteForCache &&
        preferredSlots.some(
          (slotId) =>
            allowedSlots.has(slotId) && policy.slots[slotId]?.modelKey === request.currentModelKey,
        )))
  ) {
    const eligibility = evaluateEligibility(request.currentModelKey, task, request);
    if (
      eligibility.route &&
      isDispatchableNow(eligibility.rankedRoutes[0]) &&
      isAffordable(request.currentModelKey, request)
    ) {
      const fallbacks = buildProviderFallbacks(
        request,
        task,
        policy,
        allowedSlots,
        orderedSlots,
        tierSlotOrder,
        fallbackSlot,
        tierFallbackSlots,
        request.currentModelKey,
        eligibility.route.provider,
        eligibility.rankedRoutes,
      );
      return selectedDecision(
        request,
        requestedSelection,
        requestedProfile,
        effectiveProfile,
        request.currentModelKey,
        eligibility,
        'continuity',
        fallbacks,
        taskFamilyDecision,
      );
    }
  }

  const reasons: string[] = [];
  const refusals = new Map<string, AutoModelRefusal>();
  const refuse = (eligibility: EligibilityResult): void => {
    reasons.push(...eligibility.reasons);
    if (eligibility.refusal && !refusals.has(eligibility.refusal.modelKey)) {
      refusals.set(eligibility.refusal.modelKey, eligibility.refusal);
    }
  };
  // A model refused for budget or prompt size names only what it lacks; when it
  // lacks nothing, it counts against blaming a capability or a policy.
  const refuseForSize = (modelKey: string, reason: string): void => {
    reasons.push(reason);
    if (!refusals.has(modelKey)) {
      refusals.set(modelKey, {
        modelKey,
        missingCapabilities: lackedIntrinsicCapabilities(modelKey, task, request),
        refusedByWorkspacePolicy: false,
      });
    }
  };
  const parked: {
    modelKey: string;
    eligibility: EligibilityResult;
    reason: SelectedAutoRoute['reason'];
  }[] = [];
  const canaryEnabled = request.enableCanary ?? canaryRoutingEnabled();
  const shadowEnabled = request.enableShadow ?? request.enableCanary ?? shadowMirroringEnabled();
  const selectSlot = (
    modelKey: string,
    eligibility: EligibilityResult,
    reason: SelectedAutoRoute['reason'],
    slotId?: string,
  ): SelectedAutoRoute => {
    const route = eligibility.route;
    if (!route) throw new Error('selectSlot requires an eligible route');
    const fallbacks = buildProviderFallbacks(
      request,
      task,
      policy,
      allowedSlots,
      orderedSlots,
      tierSlotOrder,
      fallbackSlot,
      tierFallbackSlots,
      modelKey,
      route.provider,
      eligibility.rankedRoutes,
    );
    const slot = slotId === undefined ? undefined : policy.slots[slotId];
    return selectedDecision(
      request,
      requestedSelection,
      requestedProfile,
      effectiveProfile,
      modelKey,
      eligibility,
      reason,
      fallbacks,
      taskFamilyDecision,
      slotId !== undefined && slot !== undefined
        ? shadowMirror(slotId, slot, task, request, shadowEnabled)
        : undefined,
      slotId,
    );
  };

  /**
   * A canary answers only when it is genuinely dispatchable. Anything else,
   * an ineligible candidate, an open breaker, a missing credential, falls
   * straight through to the slot's promoted model rather than parking the
   * request: the point of keeping a promoted sibling is that pulling the canary
   * costs the caller nothing.
   */
  const canarySelection = (slotId: string): SelectedAutoRoute | undefined => {
    const slot = policy.slots[slotId];
    if (!slot?.canary) return undefined;
    if (!canarySelectsRequest(slot, request, canaryEnabled, slotId)) return undefined;
    const eligibility = evaluateEligibility(slot.canary.modelKey, task, request);
    if (!eligibility.route || !isDispatchableNow(eligibility.rankedRoutes[0])) return undefined;
    if (!isAffordable(slot.canary.modelKey, request)) return undefined;
    if (outgrowsInputBudget(slot.canary.modelKey, request)) return undefined;
    return selectSlot(slot.canary.modelKey, eligibility, 'canary', slotId);
  };

  /**
   * A slot whose model would bill this prompt at a dearer input-length tier
   * hands the request to its first declared backup that stays at its base rate
   * for a prompt this long and costs less for it, warm cache included. The
   * slot's own model stays at the head of the fallbacks, so an outage on the
   * backup still lands on it.
   */
  const priceTierBackup = (
    slotId: string,
    modelKey: string,
    primary: EligibilityResult,
  ): SelectedAutoRoute | undefined => {
    if (!pricingStepsUpForPrompt(modelKey, request)) return undefined;
    const primaryCents = tieredRequestCents(modelKey, primary.routeId, request);
    for (const backupId of policy.slotBackups?.[slotId] ?? []) {
      if (!allowedSlots.has(backupId)) continue;
      const backupModelKey = policy.slots[backupId]?.modelKey;
      if (!backupModelKey || backupModelKey === modelKey) continue;
      if (pricingStepsUpForPrompt(backupModelKey, request)) continue;
      if (!fitsPrompt(backupModelKey, request)) continue;
      if (outgrowsInputBudget(backupModelKey, request)) continue;
      const eligibility = evaluateEligibility(backupModelKey, task, request);
      if (!eligibility.route || !isDispatchableNow(eligibility.rankedRoutes[0])) continue;
      if (!isAffordable(backupModelKey, request)) continue;
      if (tieredRequestCents(backupModelKey, eligibility.routeId, request) >= primaryCents)
        continue;
      return selectSlot(backupModelKey, eligibility, 'price_tier_backup', backupId);
    }
    return undefined;
  };

  for (const slotId of orderedSlots) {
    if (!allowedSlots.has(slotId)) {
      reasons.push(`routing slot ${slotId} is not allowed for tier ${tier}`);
      continue;
    }
    const modelKey = policy.slots[slotId]?.modelKey;
    if (!modelKey) {
      reasons.push(`routing slot ${slotId} is missing`);
      continue;
    }
    const canary = canarySelection(slotId);
    if (canary) return canary;
    const eligibility = evaluateEligibility(modelKey, task, request);
    if (eligibility.route) {
      if (outgrowsInputBudget(modelKey, request)) {
        refuseForSize(modelKey, `model ${modelKey} ${INPUT_BUDGET_REASON}`);
        continue;
      }
      if (slotId !== fallbackSlot && !isAffordable(modelKey, request)) {
        refuseForSize(modelKey, `model ${modelKey} exceeds the remaining usage budget`);
        continue;
      }
      const reason = paretoHead.has(slotId) ? 'task_family_pareto' : 'preferred_slot';
      if (!isDispatchableNow(eligibility.rankedRoutes[0])) {
        parked.push({ modelKey, eligibility, reason });
        continue;
      }
      return (
        priceTierBackup(slotId, modelKey, eligibility) ??
        selectSlot(modelKey, eligibility, reason, slotId)
      );
    }
    refuse(eligibility);
  }

  if (!preferredSlots.includes(fallbackSlot) && allowedSlots.has(fallbackSlot)) {
    const fallbackModelKey = policy.slots[fallbackSlot]?.modelKey;
    if (fallbackModelKey) {
      const canary = canarySelection(fallbackSlot);
      if (canary) return canary;
      const eligibility = evaluateEligibility(fallbackModelKey, task, request);
      if (outgrowsInputBudget(fallbackModelKey, request)) {
        refuseForSize(fallbackModelKey, `model ${fallbackModelKey} ${INPUT_BUDGET_REASON}`);
      } else if (eligibility.route) {
        if (!isDispatchableNow(eligibility.rankedRoutes[0])) {
          parked.push({ modelKey: fallbackModelKey, eligibility, reason: 'fallback_slot' });
        } else {
          return (
            priceTierBackup(fallbackSlot, fallbackModelKey, eligibility) ??
            selectSlot(fallbackModelKey, eligibility, 'fallback_slot', fallbackSlot)
          );
        }
      } else {
        refuse(eligibility);
      }
    }
  }

  /**
   * A task's preferred slots and the tier's fallback slot are preferences, not
   * requirements. When none of them can serve this request (the account does not
   * list the model, its provider is held, it is switched off or retired), Auto
   * walks the rest of the tier's ladder before it gives up, under the same
   * admission every earlier step applied. Pick-only slots stay out: a model a
   * tier admits only for an explicit pick is never Auto's choice.
   */
  if (parked.length === 0) {
    const evaluated = new Set(
      [...orderedSlots, fallbackSlot]
        .filter((slotId) => allowedSlots.has(slotId))
        .map((slotId) => policy.slots[slotId]?.modelKey)
        .filter((modelKey): modelKey is string => Boolean(modelKey)),
    );
    const backupSlots = new Set([...backupSlotsOf(policy, orderedSlots), ...tierFallbackSlots]);
    for (const slotId of fallbackCandidateSlots(
      policy,
      task,
      orderedSlots,
      tierSlotOrder,
      fallbackSlot,
      tierFallbackSlots,
    )) {
      if (!allowedSlots.has(slotId) || isPickOnlySlot(slotId)) continue;
      const modelKey = policy.slots[slotId]?.modelKey;
      if (!modelKey || evaluated.has(modelKey)) continue;
      evaluated.add(modelKey);
      if (backupSlots.has(slotId) && pricingStepsUpForPrompt(modelKey, request)) continue;
      if (outgrowsInputBudget(modelKey, request)) {
        refuseForSize(modelKey, `model ${modelKey} ${INPUT_BUDGET_REASON}`);
        continue;
      }
      const eligibility = evaluateEligibility(modelKey, task, request);
      if (!eligibility.route) {
        refuse(eligibility);
        continue;
      }
      if (!isAffordable(modelKey, request)) {
        refuseForSize(modelKey, `model ${modelKey} exceeds the remaining usage budget`);
        continue;
      }
      if (!isDispatchableNow(eligibility.rankedRoutes[0])) {
        parked.push({ modelKey, eligibility, reason: 'fallback_slot' });
        continue;
      }
      return selectSlot(modelKey, eligibility, 'fallback_slot', slotId);
    }
  }

  const parkedPick = parked[0];
  if (parkedPick) {
    const considered = new Set(parked.map((entry) => entry.modelKey));
    const backupSlots = new Set([...backupSlotsOf(policy, orderedSlots), ...tierFallbackSlots]);
    for (const slotId of fallbackCandidateSlots(
      policy,
      task,
      orderedSlots,
      tierSlotOrder,
      fallbackSlot,
      tierFallbackSlots,
    )) {
      if (!allowedSlots.has(slotId)) continue;
      const modelKey = policy.slots[slotId]?.modelKey;
      if (!modelKey || considered.has(modelKey)) continue;
      if (backupSlots.has(slotId) && pricingStepsUpForPrompt(modelKey, request)) continue;
      if (outgrowsInputBudget(modelKey, request)) continue;
      considered.add(modelKey);
      const eligibility = evaluateEligibility(modelKey, task, request);
      if (!eligibility.route || !isDispatchableNow(eligibility.rankedRoutes[0])) continue;
      if (slotId !== fallbackSlot && !isAffordable(modelKey, request)) continue;
      return selectSlot(modelKey, eligibility, 'health_fallback', slotId);
    }
    return selectSlot(parkedPick.modelKey, parkedPick.eligibility, parkedPick.reason);
  }

  /**
   * A tier whose every slot carries a model the region's developer rule refuses
   * is not stranded: the policy names, per tier, a slot it may use only then.
   * The grant is that narrow on purpose. It never applies while the region
   * checks nothing, and it never widens what the tier may name explicitly.
   */
  if (request.allowedDeveloperJurisdictions) {
    for (const slotId of policy.jurisdictionFallbackSlots?.[tier] ?? []) {
      const modelKey = policy.slots[slotId]?.modelKey;
      if (!modelKey) continue;
      const eligibility = evaluateEligibility(modelKey, task, request, true);
      if (!eligibility.route) {
        refuse(eligibility);
        continue;
      }
      return selectSlot(modelKey, eligibility, 'jurisdiction_fallback', slotId);
    }
  }

  return {
    status: 'unavailable',
    code: 'no_eligible_route',
    requestedSelection,
    requestedProfile,
    effectiveProfile,
    taskType: request.taskType,
    reasons: [...new Set(reasons)],
    refusals: [...refusals.values()],
  };
}

export interface RoutePreviewScoreFactors {
  taskFit: number;
  policyAllowed: boolean;
  budget: 'affordable' | 'unaffordable' | 'unconstrained';
  observedHealthPenalty: number;
  /**
   * The part of `observedHealthPenalty` that came from a capability this route
   * declares and has stopped honouring. Reported separately because it answers
   * a different question from "is this route slow or flaky".
   */
  capabilityPenalty: number;
  continuity: boolean;
  lane: RoutingProfile | null;
}

export interface RoutePreviewCandidate {
  routeId: string;
  modelKey: string;
  providerId: string;
  admitted: boolean;
  score: RoutePreviewScoreFactors;
  reasons: string[];
}

export interface RoutePreviewExcluded {
  slotId?: string;
  modelKey?: string;
  reason: string;
}

export interface AutoRoutePreview {
  selected: AutoRouteDecision;
  candidates: readonly RoutePreviewCandidate[];
  excluded: readonly RoutePreviewExcluded[];
}

export function runtimeProfileImplementsTask(
  runtimeProfileId: string,
  taskType: RoutingTaskType,
): boolean {
  const task = registry.policies.auto.tasks[taskType];
  const runtimeProfile = registry.runtimeProfiles[runtimeProfileId];
  if (!task || !runtimeProfile) return false;
  return task.requiredHarnessFeatures.every(
    (feature) => runtimeProfile.features[feature]?.implementation === IMPLEMENTED_FEATURE,
  );
}

/**
 * The Managed Cloud runtime profile a surface declares for a task, read from the harness registry:
 * the implemented profile of that surface whose features carry everything the task requires. A
 * Chrome side-panel turn that acts in the page is routed on the browser-task profile, which
 * implements computer use, rather than on the web chat profile, which does not.
 */
export function managedRuntimeProfileForSurfaceTask(
  surface: string,
  taskType: RoutingTaskType,
): string | null {
  for (const [id, profile] of Object.entries(registry.runtimeProfiles)) {
    const declared = profile as RegistryRuntimeProfile & { surface?: unknown };
    if (
      declared.surface === surface &&
      declared.trustMode === 'managed_cloud' &&
      declared.status === 'implemented' &&
      runtimeProfileImplementsTask(id, taskType)
    )
      return id;
  }
  return null;
}

export function resolveTierMaximumProfile(tier: string | null | undefined): RoutingProfile {
  const policy = registry.policies.auto;
  const normalized = normalizeTier(tier);
  return policy.tierMaximumProfiles[normalized] ?? policy.profileOrder[0]!;
}

export function listProfileModelOrder(profile: RoutingProfile): readonly string[] {
  const policy = registry.policies.auto;
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const task of Object.values(policy.tasks)) {
    for (const slot of task.preferredSlots[profile] ?? []) {
      const modelKey = policy.slots[slot]?.modelKey;
      if (!modelKey || seen.has(modelKey)) continue;
      seen.add(modelKey);
      ordered.push(modelKey);
    }
  }
  return Object.freeze(ordered);
}

const PREVIEW_PRIMARY_TASK_FIT = 1;
const PREVIEW_NEUTRAL_TASK_FIT = 0;

const POLICY_DENIAL_MARKERS = [
  'is not allowed for tier',
  'refused by workspace model policy',
  'excluded by the US-only policy',
] as const;

export function previewAutoRoute(request: AutoRoutingRequest): AutoRoutePreview {
  const selected = resolveAutoRoute(request);
  const policy = registry.policies.auto;
  const requestedSelection = (request.selection ?? policy.defaultAlias).toLowerCase();

  const capabilityAdmission = evaluateSessionCapabilityAdmission(request, requestedSelection);
  if (capabilityAdmission) {
    return {
      selected,
      candidates: [],
      excluded: [{ reason: capabilityAdmission.reasons.join('; ') }],
    };
  }
  const runtimeAdmission = applyRuntimeProfile(request, requestedSelection);
  if ('unavailable' in runtimeAdmission) {
    return {
      selected,
      candidates: [],
      excluded: [{ reason: runtimeAdmission.unavailable.reasons.join('; ') }],
    };
  }
  const effectiveRequest = runtimeAdmission.request;

  const task = policy.tasks[effectiveRequest.taskType];
  if (!task) {
    return {
      selected,
      candidates: [],
      excluded: [{ reason: `unknown routing task: ${effectiveRequest.taskType}` }],
    };
  }

  const candidates: RoutePreviewCandidate[] = [];
  const excluded: RoutePreviewExcluded[] = [];
  const seen = new Set<string>();

  const record = (
    modelKey: string,
    lane: RoutingProfile | null,
    taskFit: number,
    slotId?: string,
    judgedBy: AutoRoutingRequest = effectiveRequest,
  ): void => {
    if (seen.has(modelKey)) return;
    seen.add(modelKey);
    const model = registry.models[modelKey];
    if (!model) {
      excluded.push({
        ...(slotId !== undefined ? { slotId } : {}),
        modelKey,
        reason: `unknown model: ${modelKey}`,
      });
      return;
    }
    const eligibility = evaluateEligibility(modelKey, task, judgedBy);
    const admitted = eligibility.route !== undefined;
    const providerId = eligibility.route?.provider ?? model.identity.provider;
    const routeId = eligibility.routeId ?? '';
    const affordable = isAffordable(modelKey, effectiveRequest);
    const budget: RoutePreviewScoreFactors['budget'] =
      effectiveRequest.budgetRemainingCents === undefined
        ? 'unconstrained'
        : affordable
          ? 'affordable'
          : 'unaffordable';
    const observedHealthPenalty =
      eligibility.rankedRoutes[0]?.observedPenalty ?? NO_OBSERVED_PENALTY;
    const capabilitiesInUse = effectiveRequest.capabilitiesInUse ?? NO_CAPABILITIES_IN_USE;
    const capabilityPenalty = unhonouredCapabilityPenalty(
      effectiveRequest.observedRouteHealth?.[routeId],
      capabilitiesInUse,
    );
    const reasons = [...eligibility.reasons];
    if (capabilityPenalty > NO_OBSERVED_PENALTY) {
      const lost = (effectiveRequest.observedRouteHealth?.[routeId]?.unhonouredCapabilities ?? [])
        .filter((capability) => capabilitiesInUse.includes(capability))
        .join(', ');
      reasons.push(
        `route ${routeId} declares ${lost} but recently stopped honouring it; ranked below routes that still do`,
      );
    }
    if (admitted && budget === 'unaffordable') {
      reasons.push(`model ${modelKey} exceeds the remaining usage budget`);
    }
    if (
      selected.status === 'selected' &&
      selected.modelKey === modelKey &&
      selected.routeId === routeId
    ) {
      reasons.push(`selected via ${selected.reason}`);
    } else if (admitted) {
      reasons.push('admitted but not selected: a higher-ranked candidate was dispatched');
    }
    candidates.push({
      routeId,
      modelKey,
      providerId,
      admitted,
      score: {
        taskFit,
        policyAllowed: !eligibility.reasons.some((entry) =>
          POLICY_DENIAL_MARKERS.some((marker) => entry.includes(marker)),
        ),
        budget,
        observedHealthPenalty,
        capabilityPenalty,
        continuity: modelKey === effectiveRequest.currentModelKey,
        lane,
      },
      reasons,
    });
  };

  const alias = policy.aliases[requestedSelection];
  if (!alias) {
    const { excludedProviders: _autoRoutingExclusion, ...namedRequest } = effectiveRequest;
    record(requestedSelection, null, PREVIEW_PRIMARY_TASK_FIT, undefined, namedRequest);
    if (effectiveRequest.fallbackToAutoForCapabilityMismatch) {
      const nested = previewAutoRoute({
        ...effectiveRequest,
        selection: policy.defaultAlias,
        currentModelKey: null,
        fallbackToAutoForCapabilityMismatch: false,
      });
      for (const candidate of nested.candidates) {
        if (!seen.has(candidate.modelKey)) {
          seen.add(candidate.modelKey);
          candidates.push(candidate);
        }
      }
      excluded.push(...nested.excluded);
    }
    return { selected, candidates, excluded };
  }

  const lane = resolveRoutingLane(effectiveRequest, task, alias);
  const {
    effectiveProfile,
    allowedSlots,
    tierSlotOrder,
    fallbackSlot,
    tierFallbackSlots,
    orderedSlots,
    tier,
  } = lane;

  if (effectiveRequest.currentModelKey) {
    record(effectiveRequest.currentModelKey, effectiveProfile, PREVIEW_PRIMARY_TASK_FIT);
  }

  orderedSlots.forEach((slotId, index) => {
    if (!allowedSlots.has(slotId)) {
      excluded.push({ slotId, reason: `routing slot ${slotId} is not allowed for tier ${tier}` });
      return;
    }
    const slot = policy.slots[slotId];
    const modelKey = slot?.modelKey;
    if (!modelKey) {
      excluded.push({ slotId, reason: `routing slot ${slotId} is missing` });
      return;
    }
    const taskFit = (orderedSlots.length - index) / orderedSlots.length;
    if (slot.canary) record(slot.canary.modelKey, effectiveProfile, taskFit, slotId);
    record(modelKey, effectiveProfile, taskFit, slotId);
  });

  if (allowedSlots.has(fallbackSlot)) {
    const slot = policy.slots[fallbackSlot];
    if (slot?.modelKey) {
      if (slot.canary) {
        record(slot.canary.modelKey, effectiveProfile, PREVIEW_NEUTRAL_TASK_FIT, fallbackSlot);
      }
      record(slot.modelKey, effectiveProfile, PREVIEW_NEUTRAL_TASK_FIT, fallbackSlot);
    }
  }

  for (const slotId of fallbackCandidateSlots(
    policy,
    task,
    orderedSlots,
    tierSlotOrder,
    fallbackSlot,
    tierFallbackSlots,
  )) {
    if (!allowedSlots.has(slotId)) continue;
    const modelKey = policy.slots[slotId]?.modelKey;
    if (modelKey) record(modelKey, effectiveProfile, PREVIEW_NEUTRAL_TASK_FIT, slotId);
  }

  return { selected, candidates, excluded };
}
