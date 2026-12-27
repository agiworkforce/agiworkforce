import 'server-only';

/**
 * Managed provider failover for the Web twin.
 *
 * Mirrors the gateway's landed semantics (services/api-gateway/src/routes/
 * llm.ts failover section): rotate to the resolver's next candidate ONLY
 *   - on availability-class failures (connection / server_error /
 *     server_overload / capacity_off_switch / api_timeout, plus
 *     direct-provider rate limits), or on a credential rejection, which
 *     condemns the ONE provider account whose managed key was refused and
 *     therefore skips that provider's remaining routes instead of replaying
 *     the same rejected key, never on aborts, safety stops, context or
 *     invalid-model errors for named selections, or billing errors, or, under the narrow
 *     conditions `isRotatableRequestRejection` states, on a request the
 *     provider itself refused;
 *   - before the first byte reaches the client, route.ts's rotation point
 *     is `startProviderStream`'s first-chunk peek, so a rotated attempt has
 *     by construction produced NO content (failed-attempt text cannot leak);
 *   - across MODELS only for Auto: the resolver's plan for an explicit
 *     selection holds that model's other admissible routes and nothing else,
 *     so a pinned model may cross providers but is never answered by a
 *     different model;
 *   - after re-checking candidate admission at attempt time (tier ladder,
 *     provider resolution, adapter availability), a stale plan entry is
 *     skipped, never served.
 *
 * Every hop, planned, free-lane, same-route or promotion, is admitted again at
 * the moment it is chosen: against the turn's policy snapshot
 * (`processed.routingPolicy`) by the routing owner's own route rules
 * (`explainManagedHopAdmission`), and against the operator switches the
 * instance holds then. A plan entry is never trusted because the plan held
 * it, and a turn with no snapshot does not rotate. A route the person pinned
 * (`processed.pinnedRouteId`) is never left: its failure is the answer.
 *
 * Deliberately NARROWER than the gateway in one dimension: once a provider has
 * minted tool-call ids for this turn, the turn stays on that provider. See
 * `toolStateBindsProvider` for what that does and does not cover. Tool
 * definitions do not bind: `llmRequest` is the product's canonical
 * Chat-Completions shape and every adapter translates its tools (`translateTool`
 * in each provider's `translate.ts`); `rawVendorTools` is the separate escape
 * hatch for genuinely provider-native definitions. The bound state is the
 * transcript, not the schema, which is why the pin starts at the second
 * provider step rather than at the request.
 *
 * A request carrying any provider-native search tool, exempt or not, still
 * gets at most `MAX_SAME_PROVIDER_RETRIES_FOR_GROUNDED_REQUEST` candidates on
 * the provider it started with before a same-provider candidate is skipped in
 * favour of a different one: a rate-limited grounding project would otherwise
 * serve the whole candidate ladder on the same key, turning one 429 into a
 * run of them.
 *
 * Billing: rotation happens INSIDE one managed-usage lifecycle, the single
 * reservation taken by the request processor spans all attempts, and
 * settlement happens once, priced by the model that actually served (the
 * attempt view below swaps `chatRequest.model`/`llmRequest.model`, which is
 * what `settleStreamBilling`/`finalizeBilling` price from, while carrying
 * `managedUsage` through unchanged).
 */

import { CREDIT_MODEL_TIER } from './credit-turn';
import {
  classifyError,
  CredentialFailoverState,
  MAX_SAME_PROVIDER_RETRIES_FOR_GROUNDED_REQUEST,
} from '@agiworkforce/provider-runtime';
import {
  resilienceScopeForCategory,
  routeOutcomeClassForCategory,
  type ResilienceScope,
} from '@agiworkforce/routing';
import { getModelMetadataById, getRegistryRoute, isAutoModeModelId } from '@agiworkforce/types';
import { canAccessModel } from '@/lib/model-tiers';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import { resolveProviderFromModel } from '@/lib/services/provider-adapter-service';
import { logger } from '@/lib/logger';
import { nextFreeLaneRoute } from '@/lib/services/free-lane/plan';
import { fitFreeTrialFallback } from '@/lib/services/free-trial-service';
import type { RouteAccessPolicy } from '@/lib/services/model-policy-evaluator';
import {
  explainManagedHopAdmission,
  managedRouteIdForHop,
  type ManagedHop,
} from '@/lib/server/managed-cloud-routing/routing-request';
import { rereadInferenceKillSwitches } from '@/lib/feature-flags/inference-kill-switches';
import { modelKeepsInputsOutOfTraining } from '@/lib/server/provider-training-opt-out';
import {
  getProviderInferenceLocation,
  providerKeepsInputsOutOfTraining,
} from '@agiworkforce/model-registry';
import {
  dispatchProviderForSelectedRoute,
  registryTransportForDispatchProvider,
} from '@/lib/services/aggregator-routing';
import { nativeSearchToolName } from '@/lib/web-search/required-search';
import { isGatewayBackedHarness, type FailoverRoute } from './failover-plan';
import { retargetServingModel, servingModelFor, type ModelSelection } from './capability-preamble';
import { fitsModelContextWindow } from './context-window';
import type { ProcessedRequest } from './request-processor';
import {
  appendWebSearchTool,
  buildThinkingConfig,
  fastTierFor,
  resolveRequestEffort,
} from './request-processor';
import { urlFetchToolDef } from '@/lib/url-fetch/url-fetch-tool';
import { ProviderFirstTokenDeadlineError } from './provider-deadlines';

/**
 * A fallback must fit its own plan budget, not only its window: on a plan that
 * stays below long-context pricing, a fallback with a lower price threshold
 * would otherwise be sent the history fitted for the primary. A request built
 * without a plan keeps the window-only check.
 */
function failoverPlanBound(
  processed: Pick<ProcessedRequest, 'subscriptionTier' | 'contextPlanTier'>,
  view: Pick<ProcessedRequest, 'llmRequest'>,
): { planTier: string; tools: unknown } | undefined {
  const planTier = processed.contextPlanTier ?? processed.subscriptionTier;
  return planTier ? { planTier, tools: view.llmRequest.tools } : undefined;
}

/**
 * Our own first-token deadline expiring is not a provider failure: the route
 * was still working on the request. Re-running the same request elsewhere
 * doubles the spend of the longest, most expensive turns (a maximum-effort
 * reasoning run) and meets the same deadline again, so the turn ends with the
 * timeout instead (E2E-55).
 */

export function isOwnDeadlineExpiry(error: unknown): boolean {
  return (
    error instanceof ProviderFirstTokenDeadlineError ||
    (error instanceof Error && error.name === 'ProviderFirstTokenDeadlineError')
  );
}

/** Availability classes only, plus direct-provider rate limits. A managed Auto
 *  request should not fail because one upstream project exhausted quota;
 *  explicit selections remain rotation-free by construction.
 *
 *  Credential rejections are deliberately excluded here, they rotate under the
 *  separate provider-scoped rule below (`CredentialFailoverState`).
 *
 *  `quota_exhausted` IS eligible: that route's window is spent, but a different
 *  route with its own quota is a legitimate answer. What must never appear here
 *  is `billing_exhausted`, see `NEVER_ROTATE_CATEGORIES`.
 *
 *  `empty_response` is eligible for a different reason than the rest: the
 *  route did not fail, it answered with nothing. A different route may
 *  simply produce content where this one did not. The tool loop is the only
 *  caller that ever raises it (via `EmptyProviderResponseError`), and it
 *  does so at most once per turn, see `tool-loop.ts`'s
 *  `emptyResponseRotationUsed`. */
const FAILOVER_ELIGIBLE_CATEGORIES: ReadonlySet<string> = new Set([
  'connection',
  'server_error',
  'server_overload',
  'capacity_off_switch',
  'api_timeout',
  'rate_limit',
  'quota_exhausted',
  'empty_response',
  // The request is right and the route is the wrong one: an attached PDF
  // reaching a vendor whose wire format has no file part. Rotating is the
  // whole answer, and it is the mechanism that makes "check capability before
  // dispatch" unnecessary, because a route that cannot read the attachment
  // says so and Auto moves on to one that can.
  'unsupported_input',
]);

/**
 * Classes that must NEVER produce a rotation, whatever else says otherwise.
 *
 * `billing_exhausted` is the load-bearing member. `CredentialFailoverState`
 * treats any `auth` as a bad credential worth rotating away from, so an account
 * that has run out of money, classified as `auth`, would silently push the
 * request onto a DIFFERENT PAID provider and spend more there. An unfunded credential is a
 * valid credential; running out of money is an operator problem, not a routing
 * problem, and hiding it by spending elsewhere is the worst possible response.
 *
 * `billingRotationScope` below is the ONE exception, and it is narrow. An
 * unfunded provider account says nothing about another account serving the
 * SAME model, so any request whose provider the person did not pin may move to
 * another route of the model it is on: the answer and its price are the
 * model's, and only the account behind it changes. Auto, which never asked for
 * a model by name, may additionally cross to a different model exactly once.
 * The turn's spend is bounded by the reservation the request processor took
 * before the first attempt either way. What the original rule forbids,
 * unbounded shopping of an unfunded account across every paid model in the
 * plan, is still forbidden, and a pinned route never leaves.
 *
 * `safety` is here for a different reason: a policy refusal must never be
 * shopped around providers until one accepts the content. `content_blocked`
 * is the same refusal observed through a clean stream instead of a thrown
 * error, and must never rotate for the same reason. Neither has an exception.
 */
const NEVER_ROTATE_CATEGORIES: ReadonlySet<string> = new Set([
  'billing_exhausted',
  'safety',
  'content_blocked',
]);

const BILLING_EXHAUSTED_CATEGORY = 'billing_exhausted';
/** The operations alert a managed account that cannot fund a turn raises. */
export const MANAGED_ACCOUNT_UNFUNDED_ALERT = 'managed_account_unfunded';

/**
 * Two spellings of one transport meet in this loop. A plan entry names the
 * registry transport the resolver admitted (`open_router`); the adapter table,
 * `processed.provider` and every attempt name the dispatch provider
 * (`openrouter`). A hop is therefore converted once, on the way in, so the
 * dispatchable, same-provider and identity checks compare like with like.
 */
function hopDispatchProvider(hop: { provider: string; routeId?: string }): string {
  return hop.routeId
    ? dispatchProviderForSelectedRoute({ routeId: hop.routeId, provider: hop.provider })
    : hop.provider;
}

/**
 * The shared credential breaker names a credential by registry transport
 * (route-breaker.ts derives it from route ids), so every credential check and
 * every rejection this loop records uses that spelling, never the dispatch one.
 */
const credentialIdOf = registryTransportForDispatchProvider;

/** A gateway is a transport whose inference location depends on the upstream it picks. */
function isGatewayTransport(provider: string): boolean {
  const transport = registryTransportForDispatchProvider(provider);
  return getProviderInferenceLocation(transport)?.scope === 'route_pin';
}

const REQUEST_REJECTION_CATEGORY = 'client_error';
const REQUEST_REJECTION_STATUS = 400;
/**
 * Provider steps are 1-based, so this is the attempt that has produced nothing
 * yet. Exported because the single-shot completion paths in `route.ts` make one
 * provider call per attempt and never advance a step, so they must say so
 * rather than inherit the conservative default for a caller with no step.
 */
export const FIRST_PROVIDER_STEP = 1;

export function isNeverRotateCategory(category: string): boolean {
  return NEVER_ROTATE_CATEGORIES.has(category);
}

/**
 * Where an exhausted provider account may send the turn next: `same_model` for
 * any request whose provider was not pinned, `any_model` for the one cross-model
 * move Auto keeps, `none` otherwise.
 */
type BillingRotationScope = 'none' | 'same_model' | 'any_model';

/**
 * Whether the turn was left to Auto. A Free Auto turn names the plan's own model
 * from admission on, so its record says so instead of its requested model.
 */
export function turnIsAuto(
  processed: Pick<ProcessedRequest, 'requestedModel' | 'freeAuto'>,
): boolean {
  return processed.freeAuto === true || isAutoModeModelId(processed.requestedModel);
}

function billingRotationScope(
  processed: ProcessedRequest,
  category: string,
  crossModelUsed: boolean,
): BillingRotationScope {
  if (category !== BILLING_EXHAUSTED_CATEGORY) return 'none';
  if (processed.pinnedRouteId) return 'none';
  return turnIsAuto(processed) && !crossModelUsed ? 'any_model' : 'same_model';
}

export interface FailoverStepContext {
  step: number;
  sameRouteRetrySafe?: boolean;
  /** The step's own request when it differs from the turn's, which a Free hold is measured on. */
  request?: ProcessedRequest['llmRequest'];
  /** What the turn has already spent of its Free hold. */
  spentMicrousd?: number;
}

export interface FailoverRequestContext extends Partial<FailoverStepContext> {
  /** This step has already told the shared health data of this kind of failure on this route. */
  alreadyObserved?: boolean;
}

/**
 * However often one step asks one route, it is one piece of evidence of each kind of failure: a
 * person's own repeats must not be enough to close the route, or its account, to everybody else.
 * Returns whether this failure has been counted for the step before.
 */
export function countFailuresOncePerStep(): (
  route: { provider: string; model: string },
  error: unknown,
) => boolean {
  const counted = new Set<string>();
  return ({ provider, model }, error) => {
    const { category } = classifyError(error);
    const kind = routeOutcomeClassForCategory(category) ?? category;
    const key = JSON.stringify([provider, model, kind]);
    if (counted.has(key)) return true;
    counted.add(key);
    return false;
  };
}

/**
 * A first-step 400 the caller can still be answered from another route.
 *
 * Auto rotates because the user never named the route. An explicit selection
 * rotates only when the refusal came from a reseller GATEWAY: the gateway
 * re-serialises the request, so its 400 is evidence about that transport and
 * not about the model the user picked, and the plan it rotates onto serves
 * that same model. A vendor's own 400 still ends the turn, because the next
 * route would put the same request to the same vendor and get the same answer.
 *
 * "First step" means the first dispatch, so the AGI Work planning turn, which
 * runs ahead of step one, qualifies on the same reasoning.
 */
function isRotatableRequestRejection(
  processed: ProcessedRequest,
  classified: ReturnType<typeof classifyError>,
  context: FailoverStepContext | undefined,
  servingHarnessId: string | undefined,
): boolean {
  if (!context || context.step > FIRST_PROVIDER_STEP) return false;
  if (classified.category !== REQUEST_REJECTION_CATEGORY) return false;
  if (classified.status !== REQUEST_REJECTION_STATUS) return false;
  if (turnIsAuto(processed)) return true;
  return isGatewayBackedHarness(servingHarnessId);
}

function isRotatableAutoModelRefusal(
  processed: ProcessedRequest,
  classified: ReturnType<typeof classifyError>,
  context: FailoverStepContext | undefined,
): boolean {
  return (
    context !== undefined &&
    context.step <= FIRST_PROVIDER_STEP &&
    turnIsAuto(processed) &&
    classified.category === 'invalid_model' &&
    getModelMetadataById(processed.chatRequest.model) !== null
  );
}

/**
 * The account is not entitled to this model, so waiting and retrying it can
 * never work, and a route the account can reach is the only answer. Matched by
 * code rather than by category: `invalid_model` also covers a typo'd model id,
 * where rotating away would hide the user's mistake.
 */
const TIER_RESTRICTED_CODE = 'model_tier_restricted';

export function isFailoverEligibleError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return false;
  const classified = classifyError(error);
  if (NEVER_ROTATE_CATEGORIES.has(classified.category)) return false;
  if (classified.code === TIER_RESTRICTED_CODE) return true;
  // Deliberately does NOT consult `classified.fallbackable`. That flag answers
  // "should the caller swap models?" and is computed as `status >= 502 && <= 504`
  // for server errors, so honouring it here would stop rotation on a plain 500, on
  // ECONNRESET, and on a timeout - the exact failures cross-provider failover
  // exists to absorb. Rotation is decided by category alone.
  return FAILOVER_ELIGIBLE_CATEGORIES.has(classified.category);
}

export function isFreePostToolSameRouteRetryEligible(error: unknown): boolean {
  if (isOwnDeadlineExpiry(error)) return false;
  const { category, retryAfterSeconds, sameRouteSpent } = classifyError(error);
  if (sameRouteSpent) return false;
  if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) return false;
  return (
    category === 'connection' ||
    category === 'api_timeout' ||
    category === 'server_error' ||
    category === 'server_overload'
  );
}

export interface FailoverAttempt {
  model: string;
  provider: string;
  processed: ProcessedRequest;
}

/**
 * One entry of the plan, with whatever the caller knew about it.
 *
 * `fallbackRoutes` names the provider and harness the resolver admitted, so a
 * plan of same-model routes reaches a second route. A caller carrying only
 * model keys (the cloud-agent workflow) has the dispatch layer resolve the
 * provider from the model.
 */
type PlannedCandidate = Partial<FailoverRoute> & { modelKey: string };

function plannedCandidates(processed: ProcessedRequest): PlannedCandidate[] {
  if (processed.fallbackRoutes) return [...processed.fallbackRoutes];
  return (processed.fallbackModels ?? []).map((modelKey) => ({ modelKey }));
}

/**
 * Two plan entries of one canonical model differ only by provider, so the pair
 * is what identifies a route here. Rotating onto the pair that has already
 * failed is a retry of the same upstream, not a failover.
 */
function candidateIdentity(provider: string, model: string): string {
  return `${provider.toLowerCase()}\u0000${model.toLowerCase()}`;
}

function requestCarriesFunctionTools(processed: ProcessedRequest): boolean {
  const tools = processed.llmRequest.tools;
  if (!Array.isArray(tools) || tools.length === 0) return false;
  return tools.some((tool) => nativeSearchToolName(tool) === '');
}

/**
 * A function tool binds a turn to the provider that minted its tool-call ids,
 * but only once one has been minted.
 *
 * A request whose only tool is a provider-native search marker carries no
 * state to lose, because `appendWebSearchTool` rebuilds whichever native shape
 * the next provider needs. A real function tool does carry state, and the state
 * is the `tool_call` ids in the transcript, which the next provider would have
 * to accept as its own.
 *
 * None of that state exists at the first provider step. Both rotation paths in
 * `tool-loop.ts` are already gated on nothing having reached the client, so a
 * first-step rotation hands the next route exactly the request it would have
 * received had Auto selected it to begin with. Auto does that across providers
 * anyway, at turn boundaries, when a pinned model's routes are all unhealthy,
 * `request-processor.model-continuity.test.ts`.
 *
 * From the second step onward the transcript carries ids the previous provider
 * minted, so the pin stands. A caller that cannot say which step it is on gets
 * the pin too: the safe reading of an unknown step is the later one.
 *
 * A step BELOW the first one is the AGI Work planning turn, which runs before
 * any tool is offered and therefore before any id is minted, so it is not
 * pinned. Pinning it would spend the whole ladder on skips, because an
 * inadmissible candidate is dropped from the plan rather than deferred, and
 * leave the work step that follows nothing to rotate onto.
 */
function toolStateBindsProvider(
  processed: ProcessedRequest,
  context: FailoverStepContext | undefined,
): boolean {
  if (!requestCarriesFunctionTools(processed)) return false;
  return !context || context.step > FIRST_PROVIDER_STEP;
}

export function retargetMessagesToModel<T extends { role: string; content: unknown }>(
  messages: T[],
  renderedFor: {
    readonly chatRequest: Pick<ProcessedRequest['chatRequest'], 'model'>;
    readonly modelSelection?: ModelSelection | undefined;
  },
  model: string,
): T[] {
  const selection = renderedFor.modelSelection;
  if (!selection || renderedFor.chatRequest.model === model) return messages;
  return retargetServingModel(
    messages,
    servingModelFor(renderedFor.chatRequest.model, selection),
    servingModelFor(model, selection),
  );
}

function isFunctionTool(tool: unknown): boolean {
  return Boolean(tool && typeof tool === 'object' && 'function' in tool);
}

function isNativeFetchTool(tool: unknown): boolean {
  const type = tool && typeof tool === 'object' ? (tool as { type?: unknown }).type : undefined;
  return typeof type === 'string' && type.startsWith('web_fetch');
}

/**
 * Provider-native tools (Anthropic's web_search_20260209 and web_fetch, OpenAI's
 * web_search, Google's google_search) are shapes only their own provider
 * accepts. A rotation that kept them sent Anthropic's search tool to OpenAI,
 * the AI Gateway and Google, and every fallback failed with a 400. Function
 * tools carry over as they are; the native search is rebuilt for the new
 * provider and a native fetch becomes the platform URL fetch tool.
 */
export function retargetToolsToProvider(
  tools: unknown[] | undefined,
  fromProvider: string,
  toProvider: string,
  model: string,
): unknown[] | undefined {
  if (!tools || fromProvider.toLowerCase() === toProvider.toLowerCase()) return tools;
  if (tools.every(isFunctionTool)) return tools;
  const hadSearch = tools.some((tool) => nativeSearchToolName(tool) !== '');
  const hadNativeFetch = tools.some(isNativeFetchTool);
  let retargeted: unknown[] = tools.filter(isFunctionTool);
  if (hadSearch) {
    retargeted =
      appendWebSearchTool(toProvider.toLowerCase(), retargeted, {
        search: getModelMetadataById(model)?.capabilities?.search ?? true,
      }) ?? retargeted;
  }
  if (hadNativeFetch) {
    const fetchTool = urlFetchToolDef();
    const fetchName = (fetchTool as { function?: { name?: string } }).function?.name;
    const offered = retargeted.some(
      (tool) => (tool as { function?: { name?: string } }).function?.name === fetchName,
    );
    if (!offered) retargeted = [...retargeted, fetchTool];
  }
  return retargeted;
}

export function buildFailoverAttemptView(
  processed: ProcessedRequest,
  model: string,
  provider: string,
): ProcessedRequest {
  const providerLower = provider.toLowerCase();
  const effort = resolveRequestEffort(
    providerLower,
    model,
    processed.llmRequest.effort,
    processed.subscriptionTier,
  );
  const thinking = buildThinkingConfig({
    provider: providerLower,
    model,
    explicitThinking: processed.chatRequest.thinking,
    thinkingMode: processed.chatRequest.thinking_mode,
    effort,
  });
  return {
    ...processed,
    provider,
    usedFallback: true,
    fallbackReason: 'managed_failover',
    retries: (processed.retries ?? 0) + 1,
    chatRequest: { ...processed.chatRequest, model },
    llmRequest: {
      ...processed.llmRequest,
      tools: retargetToolsToProvider(
        processed.llmRequest.tools,
        processed.provider,
        provider,
        model,
      ),
      messages: retargetMessagesToModel(processed.llmRequest.messages, processed, model),
      model,
      effort,
      thinking: thinking ?? undefined,
      speed:
        processed.llmRequest.speed === 'fast' && fastTierFor(providerLower, model)
          ? 'fast'
          : undefined,
    },
  };
}

export function createFailoverPlan(
  processed: ProcessedRequest,
  options: {
    signal: AbortSignal;
    isProviderDispatchable: (provider: string) => boolean;
    /**
     * The workspace model policy snapshot the request processor already read.
     * Every hop is admitted against the turn's `routingPolicy`; a policy given
     * here takes that snapshot's place for the workspace rule, so a caller that
     * hands one in cannot be ungoverned by an older processed request.
     *
     * `null` or omitted means the snapshot's own organisation policy applies.
     */
    modelPolicy?: RouteAccessPolicy | null;
    /**
     * Observes every attempt failure with the classification already computed
     * here, before any rotation decision is taken.
     *
     * Handed in rather than imported so this module keeps no I/O dependency:
     * the free lane needs route health written from exactly this classification,
     * and classifying a second time at the call site would let the two answers
     * drift.
     */
    onAttemptFailure?: (failure: {
      provider: string;
      model: string;
      routeId: string | null;
      category: string;
      code: string;
      retryAfterSeconds?: number;
    }) => void;
    onResilienceObservation?: (observation: {
      scope: ResilienceScope;
      provider: string;
      model: string;
      routeId: string | null;
      category: string;
    }) => void;
    /**
     * Credentials the shared breaker already holds open, read once before
     * dispatch. Without it a key that has been dead since the last deploy is
     * rediscovered by every request, one refusal per route on that provider.
     */
    openCredentialProviders?: readonly string[];
    /**
     * Called the first time this request rejects a credential, so the rejection
     * outlives the request.
     */
    onCredentialRejected?: (provider: string) => void;
    /**
     * `true` when the route this candidate would dispatch on is in cooldown.
     * Consulted before the attempt, never after: a parked route that is only
     * discovered by failing on it is a breaker that does nothing.
     */
    isCandidateBreakerOpen?: (candidate: { modelKey: string; provider: string }) => boolean;
    isCredentialCooling?: (candidate: { modelKey: string; provider: string }) => boolean;
  },
): { next: (error: unknown, context?: FailoverRequestContext) => FailoverAttempt | null } {
  const remaining = plannedCandidates(processed);
  const attemptedRoutes = new Set<string>([
    candidateIdentity(processed.provider, processed.chatRequest.model),
  ]);
  const tier = processed.creditFunded ? CREDIT_MODEL_TIER : processed.subscriptionTier;
  let mustStayOnProvider = true;
  let stepContext: FailoverStepContext | undefined;
  const isGroundedRequest = (processed.llmRequest.tools ?? []).some(
    (tool) => nativeSearchToolName(tool) !== '',
  );
  let sameProviderAttempts = 0;
  const credentialFailover = new CredentialFailoverState({
    ...(options.openCredentialProviders
      ? { openCredentialIds: options.openCredentialProviders }
      : {}),
    ...(options.onCredentialRejected ? { onCredentialRejected: options.onCredentialRejected } : {}),
  });
  const freeLane = processed.freeLane;
  const transientSameRouteRetries =
    getModelMetadataById(processed.requestedModel)?.transientSameRouteRetries ?? 0;
  let transientSameRouteRetriesUsed = 0;
  const freeLaneAttempted: string[] = freeLane ? [freeLane.dispatchedRouteId] : [];
  let latestView: ProcessedRequest = processed;
  let latestRouteId: string | null = freeLane ? freeLane.dispatchedRouteId : null;
  let latestHarnessId = processed.servingHarnessId;
  let billingCrossModelUsed = false;
  const hopMayTrain = (model: string, provider: string): boolean =>
    processed.noTrainingOnly === true &&
    !(
      modelKeepsInputsOutOfTraining(model) &&
      providerKeepsInputsOutOfTraining(registryTransportForDispatchProvider(provider))
    );
  const hopPolicy = processed.routingPolicy
    ? {
        ...processed.routingPolicy,
        organizationPolicy: options.modelPolicy ?? processed.routingPolicy.organizationPolicy,
      }
    : undefined;
  // Judged at the hop, not at plan time: the routing owner's own route rules
  // against the turn's snapshot, the switches the turn read plus every switch
  // closed for everyone since, and the person's pinned route.
  const hopRefused = (hop: ManagedHop, label: string): boolean => {
    const routeId = managedRouteIdForHop(hop);
    const reasons =
      processed.pinnedRouteId && routeId !== processed.pinnedRouteId
        ? [`the person pinned ${processed.pinnedRouteId}`]
        : explainManagedHopAdmission({
            hop: { ...hop, routeId },
            policy: hopPolicy,
            subscriptionTier: tier,
            taskType: processed.resolvedTaskType,
            switchedOff: rereadInferenceKillSwitches(processed.switchedOff),
          });
    if (reasons.length === 0) return false;
    logger.warn(
      { requestId: processed.requestId, ...hop, routeId, reasons },
      `${label} candidate skipped: the hop is not admitted for this turn`,
    );
    return true;
  };

  /**
   * The attempt with its output fitted to the turn's Free hold, or null when the
   * hold cannot cover the call. A turn without a metered Free hold passes as it is.
   */
  const withinFreeHold = (view: ProcessedRequest): ProcessedRequest | null => {
    const reservation = processed.freeTrial;
    if (!reservation) return view;
    const model = view.chatRequest.model;
    const sent = stepContext?.request ?? latestView.llmRequest;
    const from = stepContext?.request ? processed : latestView;
    const fitted = fitFreeTrialFallback({
      reservation,
      provider: view.provider,
      request: {
        ...sent,
        model,
        messages: retargetMessagesToModel(sent.messages, from, model),
        tools: retargetToolsToProvider(sent.tools, from.provider, view.provider, model),
      },
      priorCostMicrousd: stepContext?.spentMicrousd ?? 0,
    });
    return (
      fitted && {
        ...view,
        llmRequest: { ...view.llmRequest, max_tokens: fitted.max_tokens },
      }
    );
  };

  const nextAdmissibleCandidate = (
    accepts: (modelKey: string) => boolean = () => true,
  ): FailoverAttempt | null => {
    for (let index = 0; index < remaining.length;) {
      const planned = remaining[index] as PlannedCandidate;
      if (!accepts(planned.modelKey)) {
        index += 1;
        continue;
      }
      remaining.splice(index, 1);
      const candidate = planned.modelKey;
      let provider: string;
      if (planned.provider) {
        provider = hopDispatchProvider({ provider: planned.provider, routeId: planned.routeId });
      } else {
        try {
          provider = resolveProviderFromModel(candidate);
        } catch {
          logger.warn(
            { requestId: processed.requestId, model: candidate },
            'Managed failover candidate skipped: provider resolution failed',
          );
          continue;
        }
      }
      const identity = candidateIdentity(provider, candidate);
      if (attemptedRoutes.has(identity)) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: this route has already been attempted',
        );
        continue;
      }
      if (credentialFailover.blocksRoute(credentialIdOf(provider))) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: provider credentials already rejected',
        );
        continue;
      }
      if (options.isCandidateBreakerOpen?.({ modelKey: candidate, provider })) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: route breaker is open',
        );
        continue;
      }
      if (
        options.isCredentialCooling?.({ modelKey: candidate, provider: credentialIdOf(provider) })
      ) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: credential is cooling down',
        );
        continue;
      }
      if (mustStayOnProvider && provider !== processed.provider) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: a function tool call already bound this turn to its provider',
        );
        continue;
      }
      if (
        isGroundedRequest &&
        provider === processed.provider &&
        sameProviderAttempts >= MAX_SAME_PROVIDER_RETRIES_FOR_GROUNDED_REQUEST
      ) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: grounded request already spent its same-provider retry',
        );
        continue;
      }
      if (!options.isProviderDispatchable(provider)) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: provider not dispatchable',
        );
        continue;
      }
      if (tier !== undefined && !canAccessModel(candidate, tier)) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, tier },
          'Managed failover candidate skipped: admission re-check failed',
        );
        continue;
      }
      if (
        hopRefused(
          { modelKey: candidate, provider, routeId: planned.routeId ?? null },
          'Managed failover',
        )
      ) {
        continue;
      }
      if (hopMayTrain(candidate, provider)) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: it may train on inputs and the account opted out',
        );
        continue;
      }
      if (
        !fitsModelContextWindow(
          latestView.llmRequest.messages,
          candidate,
          processed.maxTokens,
          failoverPlanBound(processed, latestView),
        )
      ) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: the fitted conversation is longer than its context window',
        );
        continue;
      }
      const attemptView = withinFreeHold(buildFailoverAttemptView(latestView, candidate, provider));
      if (!attemptView) {
        logger.warn(
          { requestId: processed.requestId, model: candidate, provider },
          'Managed failover candidate skipped: the call could cost more than the turn holds on Free',
        );
        continue;
      }
      latestView = attemptView;
      latestHarnessId = planned.harnessId;
      attemptedRoutes.add(identity);
      if (provider === processed.provider) sameProviderAttempts += 1;
      return {
        model: candidate,
        provider,
        processed: attemptView,
      };
    }
    return null;
  };

  /**
   * Rotation for a free-lane request: re-enter the stage, never the paid plan.
   *
   * `free-auto.ts` documents `excludeRouteIds` as the mechanism for exactly this:
   * pick the next eligible $0 route without handing back one that already
   * failed. Re-running the stage rather than walking a precomputed list is
   * what lets a route parked by THIS request's failures drop out of the running.
   *
   * When it returns null the request ends. It does not fall through to the paid
   * candidate plan or the OpenRouter route-retry in either mode: `strict` may
   * never spend, and in `prefer` the fall-through is the INITIAL decision, taken
   * before dispatch. Rotating a half-served free request onto paid capacity
   * would spend money on a turn the user was told was free, and the subsidized
   * trial path it would be falling back to is itself rotation-free.
   */
  const nextFreeLaneCandidate = (): FailoverAttempt | null => {
    if (!freeLane) return null;
    for (;;) {
      const planned = nextFreeLaneRoute(freeLane, freeLaneAttempted, Date.now());
      if (!planned) return null;
      freeLaneAttempted.push(planned.routeId);
      const route = { ...planned, provider: hopDispatchProvider(planned) };

      if (credentialFailover.blocksRoute(credentialIdOf(route.provider))) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: provider credentials already rejected',
        );
        continue;
      }
      if (
        options.isCandidateBreakerOpen?.({ modelKey: route.modelKey, provider: route.provider })
      ) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: route breaker is open',
        );
        continue;
      }
      if (
        options.isCredentialCooling?.({
          modelKey: route.modelKey,
          provider: credentialIdOf(route.provider),
        })
      ) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: credential is cooling down',
        );
        continue;
      }
      if (mustStayOnProvider && route.provider !== processed.provider) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: a function tool call already bound this turn to its provider',
        );
        continue;
      }
      if (!options.isProviderDispatchable(route.provider)) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: provider not dispatchable',
        );
        continue;
      }
      if (tier !== undefined && !canAccessModel(route.modelKey, tier)) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, tier },
          'Free-lane failover candidate skipped: admission re-check failed',
        );
        continue;
      }
      if (
        hopRefused(
          { modelKey: route.modelKey, provider: route.provider, routeId: route.routeId },
          'Free-lane failover',
        )
      ) {
        continue;
      }
      if (hopMayTrain(route.modelKey, route.provider)) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: it may train on inputs and the account opted out',
        );
        continue;
      }
      if (
        !fitsModelContextWindow(
          latestView.llmRequest.messages,
          route.modelKey,
          processed.maxTokens,
          failoverPlanBound(processed, latestView),
        )
      ) {
        logger.warn(
          { requestId: processed.requestId, routeId: route.routeId, provider: route.provider },
          'Free-lane failover candidate skipped: the fitted conversation is longer than its context window',
        );
        continue;
      }

      // The plan travels with the attempt so settlement and health writes name
      // the route that actually served, not the one this request opened with.
      const attemptView: ProcessedRequest = {
        ...buildFailoverAttemptView(latestView, route.modelKey, route.provider),
        freeLane: { ...freeLane, dispatchedRouteId: route.routeId },
      };
      latestView = attemptView;
      latestRouteId = route.routeId;
      latestHarnessId = route.harnessId;
      return { model: route.modelKey, provider: route.provider, processed: attemptView };
    }
  };

  const sameRouteRetryAttempt = (
    category: string,
    retryAfterSeconds: number | undefined,
    context: FailoverStepContext | undefined,
  ): FailoverAttempt | null => {
    if (!context?.sameRouteRetrySafe || context.step !== FIRST_PROVIDER_STEP) return null;
    if (freeLane || isAutoModeModelId(processed.requestedModel)) return null;
    if (transientSameRouteRetriesUsed >= transientSameRouteRetries) return null;
    if (
      category !== 'server_overload' &&
      category !== 'empty_response' &&
      category !== 'connection'
    )
      return null;
    if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) return null;
    if (
      latestView.provider !== processed.provider ||
      latestView.chatRequest.model !== processed.chatRequest.model
    ) {
      return null;
    }
    if (credentialFailover.blocksRoute(credentialIdOf(latestView.provider))) return null;
    if (
      options.isCandidateBreakerOpen?.({
        modelKey: latestView.chatRequest.model,
        provider: latestView.provider,
      }) ||
      options.isCredentialCooling?.({
        modelKey: latestView.chatRequest.model,
        provider: credentialIdOf(latestView.provider),
      }) ||
      !options.isProviderDispatchable(latestView.provider) ||
      hopRefused(
        {
          modelKey: latestView.chatRequest.model,
          provider: latestView.provider,
          routeId:
            latestRouteId ??
            (getRegistryRoute(processed.admittedRouteId ?? '')?.modelKey ===
            latestView.chatRequest.model
              ? (processed.admittedRouteId ?? null)
              : null),
        },
        'Same-route retry',
      )
    ) {
      return null;
    }

    transientSameRouteRetriesUsed += 1;
    const attemptView: ProcessedRequest = {
      ...latestView,
      retries: (latestView.retries ?? 0) + 1,
    };
    latestView = attemptView;
    return {
      model: attemptView.chatRequest.model,
      provider: attemptView.provider,
      processed: attemptView,
    };
  };

  const promotion = processed.freeTrial?.promotion;
  let promotionFallbackUsed = false;

  /**
   * The one move a promoted turn has: onto the Free plan's own model, which
   * costs nothing, exactly as the turn would have been served with no
   * promotion. Never another paid route or a retry, which would spend money
   * the promotion did not reserve. The view stops naming the promotion
   * credential, so the free route is built and judged as itself.
   */
  const promotionFallbackAttempt = (
    category: string,
    context: FailoverStepContext | undefined,
  ): FailoverAttempt | null => {
    if (!promotion || promotionFallbackUsed) return null;
    if (category !== BILLING_EXHAUSTED_CATEGORY && isNeverRotateCategory(category)) return null;
    if (toolStateBindsProvider(processed, context)) return null;
    let provider: string;
    try {
      provider = resolveProviderFromModel(FREE_TRIAL_MODEL);
    } catch {
      return null;
    }
    if (!options.isProviderDispatchable(provider)) return null;
    if (tier !== undefined && !canAccessModel(FREE_TRIAL_MODEL, tier)) return null;
    if (hopMayTrain(FREE_TRIAL_MODEL, provider)) return null;
    if (hopRefused({ modelKey: FREE_TRIAL_MODEL, provider }, 'Promotion fallback')) return null;
    promotionFallbackUsed = true;
    const view = buildFailoverAttemptView(latestView, FREE_TRIAL_MODEL, provider);
    const attemptView: ProcessedRequest = {
      ...view,
      ...(view.freeTrial
        ? { freeTrial: { ...view.freeTrial, promotion: { ...promotion, isolated: false } } }
        : {}),
    };
    latestView = attemptView;
    latestRouteId = null;
    latestHarnessId = undefined;
    return { model: FREE_TRIAL_MODEL, provider, processed: attemptView };
  };

  return {
    next: (error: unknown, given?: FailoverRequestContext): FailoverAttempt | null => {
      if (options.signal.aborted) return null;
      const context = given?.step === undefined ? undefined : { ...given, step: given.step };
      const observed = given?.alreadyObserved === true;
      if (isOwnDeadlineExpiry(error)) {
        logger.warn(
          {
            requestId: processed.requestId,
            provider: latestView.provider,
            model: latestView.chatRequest.model,
            routeId: latestRouteId,
          },
          'Managed failover refused: our own first-token deadline expired, which is not a provider failure',
        );
        return null;
      }
      // A promoted turn is bounded by the spend it reserved on one credential,
      // and its failures describe that credential rather than the managed one,
      // so nothing is reported to shared health and the only move is the free
      // route.
      if (promotion) {
        const category = classifyError(error).category;
        const fallback = promotionFallbackAttempt(category, context);
        logger.warn(
          {
            requestId: processed.requestId,
            provider: latestView.provider,
            model: latestView.chatRequest.model,
            category,
            paidBy: promotion.credentialId,
            fallback: fallback?.model ?? null,
          },
          fallback
            ? 'Managed failover: a promoted turn moves to the Free plan model'
            : 'Managed failover refused: a promoted turn has no free route left',
        );
        return fallback;
      }
      mustStayOnProvider = toolStateBindsProvider(processed, context);
      stepContext = context;
      const classified = classifyError(error);
      const category = classified.category;
      // Reported before any rotation branch, so a class that must never rotate
      // still records why the route stopped serving.
      if (!observed) {
        options.onAttemptFailure?.({
          provider: latestView.provider,
          model: latestView.chatRequest.model,
          routeId: latestRouteId,
          category,
          code: classified.code,
          ...(classified.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: classified.retryAfterSeconds }
            : {}),
        });
      }
      const resilienceScope = resilienceScopeForCategory(category);
      if (resilienceScope && !observed) {
        options.onResilienceObservation?.({
          scope: resilienceScope,
          provider: latestView.provider,
          model: latestView.chatRequest.model,
          routeId: latestRouteId,
          category,
        });
      }
      if (category === BILLING_EXHAUSTED_CATEGORY) {
        // Our own managed account (a gateway's prepaid balance included) has
        // run out: an operator has to top it up, whatever the turn does next.
        logger.error(
          {
            requestId: processed.requestId,
            operationsAlert: MANAGED_ACCOUNT_UNFUNDED_ALERT,
            provider: latestView.provider,
            routeId: latestRouteId,
            viaGateway:
              isGatewayBackedHarness(latestHarnessId) || isGatewayTransport(latestView.provider),
            code: classified.code,
          },
          'Operations alert: a managed provider account cannot fund the turn',
        );
      }
      // Checked FIRST and unconditionally: the credential-rotation path below
      // must not be able to re-open a class we have decided may never rotate.
      // This is the guard that stops an exhausted paid account from quietly
      // spending through a different paid provider.
      const billingScope = billingRotationScope(processed, category, billingCrossModelUsed);
      if (isNeverRotateCategory(category) && billingScope === 'none') {
        logger.warn(
          {
            requestId: processed.requestId,
            provider: latestView.provider,
            model: latestView.chatRequest.model,
            category,
            code: classified.code,
          },
          'Managed failover refused: failure class must never rotate',
        );
        return null;
      }
      const credentialRotation = credentialFailover.recordFailure(
        credentialIdOf(latestView.provider),
        category,
      );
      if (
        !credentialRotation &&
        billingScope === 'none' &&
        !isFailoverEligibleError(error, options.signal) &&
        !isRotatableAutoModelRefusal(latestView, classified, context) &&
        !isRotatableRequestRejection(processed, classified, context, latestHarnessId)
      ) {
        return null;
      }

      if (freeLane) {
        const fromRouteId = latestRouteId;
        const fromProvider = latestView.provider;
        const viaFreeLane = nextFreeLaneCandidate();
        logger.warn(
          {
            requestId: processed.requestId,
            fromRouteId,
            fromProvider,
            toRouteId: viaFreeLane ? latestRouteId : null,
            category,
            mode: freeLane.mode,
          },
          viaFreeLane
            ? 'Free-lane failover: re-entered the stage for the next zero-cost route'
            : 'Free-lane failover: the stage has no further zero-cost route; refusing to rotate onto paid capacity',
        );
        return viaFreeLane;
      }

      const viaSameRoute = classified.sameRouteSpent
        ? null
        : sameRouteRetryAttempt(category, classified.retryAfterSeconds, context);
      if (viaSameRoute) {
        logger.warn(
          {
            requestId: processed.requestId,
            provider: viaSameRoute.provider,
            model: viaSameRoute.model,
            category,
            attempt: transientSameRouteRetriesUsed + 1,
          },
          'Managed failover: retrying transient failure on the same route',
        );
        return viaSameRoute;
      }

      if (remaining.length === 0) return null;
      let attempt: FailoverAttempt | null;
      if (billingScope === 'none') {
        attempt = nextAdmissibleCandidate();
      } else {
        const servingModel = latestView.chatRequest.model;
        attempt = nextAdmissibleCandidate((modelKey) => modelKey === servingModel);
        if (!attempt && billingScope === 'any_model') {
          billingCrossModelUsed = true;
          attempt = nextAdmissibleCandidate();
        }
        logger.warn(
          {
            requestId: processed.requestId,
            provider: latestView.provider,
            model: servingModel,
            category,
            toModel: attempt?.model ?? null,
            toProvider: attempt?.provider ?? null,
          },
          attempt
            ? 'Managed failover: an exhausted provider account moves the turn to another route'
            : 'Managed failover refused: no other route may serve the turn after an exhausted account',
        );
      }
      if (attempt) {
        logger.warn(
          {
            requestId: processed.requestId,
            fromModel: processed.chatRequest.model,
            fromProvider: processed.provider,
            toModel: attempt.model,
            toProvider: attempt.provider,
            category,
            credentialRejectedProviders: credentialFailover.rejectedProviders(),
          },
          'Managed failover: rotating to fallback route',
        );
      }
      return attempt;
    },
  };
}
