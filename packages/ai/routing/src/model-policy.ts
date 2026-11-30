/**
 * Which models a workspace may run.
 *
 * Pure and total: no I/O, no throw, every input yields a decision. It is the
 * single evaluator for model access, so the answer is identical whether the
 * request came from chat, a scheduled task, an agent run, the CLI, or a raw API
 * call, and identical whether it is asked before routing (as an admission input
 * to `resolveAutoRoute`) or after.
 *
 * @module routing/model-policy
 * @packageDocumentation
 */
import type { InferenceRouteRestrictions, Provider } from '@agiworkforce/types';

export type { InferenceRouteRestrictions };

export interface ModelAccessPolicy {
  allowedProviders: Provider[];
  blockedProviders: Provider[];
  allowedModels: string[];
  blockedModels: string[];
}

/** The workspace model policy plus its inference block, as one admission input. */
export interface RouteAccessPolicy extends ModelAccessPolicy {
  inference?: InferenceRouteRestrictions | null;
}

/**
 * The compiled dimensions of one route, as the registry records them. `null`
 * is an evidence gap (unknown operator, unpublished location), which every
 * restriction on that dimension refuses.
 */
export interface RouteDimensions {
  developer: string | null;
  operator: string | null;
  gateway: string | null;
  downstream: { mode: 'pinned' | 'unconstrained'; operators: readonly string[] } | null;
  processingLocations: readonly string[] | null;
  storageLocations: readonly string[] | null;
}

export interface RouteAccessAsk extends ModelAccessAsk {
  /** The route's own dimensions. Absent, only the model and provider lists are judged. */
  route?: RouteDimensions | null;
}

export interface ModelAccessAsk {
  /**
   * The VENDOR that owns the model, the catalog's `provider` field, which is
   * the identity a policy row is written about. `"minimax"` for a MiniMax
   * model, whatever wire carries it.
   */
  provider: string | null;
  modelId: string | null;
  /**
   * The TRANSPORT actually carrying the request, when it differs from the
   * vendor: the aggregator the dispatch layer resolved to. A MiniMax model
   * dispatched through OpenRouter asks with `provider: 'minimax'` and
   * `transportProvider: 'openrouter'`.
   *
   * Optional, and omitting it means "vendor and transport are the same thing",
   * which is true of every direct-dispatch route.
   */
  transportProvider?: string | null;
}

export type ModelAccessCode =
  | 'allowed'
  | 'ungoverned'
  | 'model_blocked'
  | 'provider_blocked'
  | 'model_not_allowed'
  | 'provider_not_allowed'
  | 'developer_blocked'
  | 'developer_not_allowed'
  | 'operator_blocked'
  | 'operator_not_allowed'
  | 'operator_unknown'
  | 'gateway_blocked'
  | 'gateway_not_allowed'
  | 'processing_location_not_allowed'
  | 'storage_location_not_allowed'
  | 'policy_unavailable';

/** Which restriction refused, so a caller can say so without parsing the reason. */
export type RouteAccessDimension =
  | 'model'
  | 'provider'
  | 'developer'
  | 'operator'
  | 'gateway'
  | 'processing_location'
  | 'storage_location';

export interface ModelAccessDecision {
  allowed: boolean;
  code: ModelAccessCode;
  reason: string;
  dimension?: RouteAccessDimension;
}

const ALLOWED: ModelAccessDecision = {
  allowed: true,
  code: 'allowed',
  reason: 'Permitted by workspace model policy.',
};

const UNGOVERNED: ModelAccessDecision = {
  allowed: true,
  code: 'ungoverned',
  reason: 'No workspace model policy applies to this request.',
};

export const MODEL_POLICY_UNAVAILABLE: ModelAccessDecision = Object.freeze({
  allowed: false,
  code: 'policy_unavailable',
  reason:
    'We could not confirm which models your workspace allows, so this request was stopped. Try again in a moment, and contact your workspace administrator if it keeps happening.',
});

function normalize(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * The four lists as lists, whatever arrived.
 *
 * Totality is this module's contract, and a policy object reaches it from a
 * database row: a column that is null, a row written before a list existed, or
 * a caller that built the object by hand all produce a policy with a list
 * missing. Reading `.some` off that turns an admission decision into a
 * TypeError inside routing, which the caller can only report as a failure of
 * the whole request rather than as a refusal with a reason.
 *
 * Absent reads as empty, which is the same answer this module already gives an
 * empty list: denial is something an administrator writes down, never
 * something a blank field implies.
 */
function list(value: readonly string[] | null | undefined): readonly string[] {
  return Array.isArray(value) ? value : [];
}

function has(candidates: readonly string[] | null | undefined, value: string): boolean {
  if (!value) return false;
  return list(candidates).some((entry) => normalize(entry) === value);
}

/**
 * Provider identifiers reach this evaluator in two different spellings, and a
 * policy that fails to match is a policy that silently permits.
 *
 * A saved policy row holds the CATALOG spelling, the `Provider` union in
 * packages/contracts/types/src/provider.ts, which the workspace console writes
 *, so an administrator blocking OpenRouter stores `"open_router"`. The ask,
 * however, arrives from the dispatch layer, and `resolveProviderFromModel`
 * (lib/services/provider-adapter-service.ts) returns the ADAPTER spelling
 * `"openrouter"`, because that is the key of its server provider config. Plain
 * lowercase equality between those two strings is false, so a provider BLOCK
 * matched nothing at all. An allowlist still denied correctly, the ask simply
 * failed to appear on the approved list, which is exactly why the hole was
 * invisible: the deny direction looked healthy while the block direction was
 * inert.
 *
 * Two stages, so the general case is covered rather than the one pair:
 *
 *   1. SEPARATOR SQUASH. Case, whitespace, hyphens and underscores carry no
 *      meaning in a provider id, so they are removed before comparing. That
 *      alone unifies every separator variant in the tree at once.
 *      open_router/open-router/openrouter, managed_cloud/managed-cloud/
 *      managedcloud, nvidia_nim/nvidia-nim, ollama_cloud/ollama-cloud,
 *      lmstudio/lm-studio/lm_studio, x_ai/x-ai/xai, zhipu_ai/zhipuai, without
 *      needing an entry per spelling. No two distinct providers in the catalog
 *      union collide once squashed, which is what makes this safe.
 *   2. SYNONYMS. Genuinely different words for the same provider, which no
 *      amount of punctuation stripping can join.
 *
 * Both the ask and every stored list entry go through this, so the comparison
 * is symmetric: it does not matter which side was written in which dialect.
 * MODEL ids are deliberately NOT squashed, separators are load-bearing in a
 * model id, and folding them would let one model's rule capture another's.
 */
const PROVIDER_SYNONYMS: Readonly<Record<string, string>> = {
  // xAI: the vendor, the brand, and the model family are used interchangeably.
  grok: 'xai',
  // Zhipu: the company suffixes its name; the catalog does not.
  zhipuai: 'zhipu',
  // Google: `gemini` and `googleai` appear as provider-shaped ids on the client.
  gemini: 'google',
  googleai: 'google',
  // Anthropic / OpenAI: the consumer-facing product names.
  claude: 'anthropic',
  chatgpt: 'openai',
  // NVIDIA: the catalog spells the NIM surface out, the client says `nvidia`.
  nvidia: 'nvidianim',
  // Bedrock: the catalog uses the bare service name, callers often qualify it.
  awsbedrock: 'bedrock',
  amazonbedrock: 'bedrock',
};

export function canonicalProvider(value: string | null | undefined): string {
  const squashed = (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return PROVIDER_SYNONYMS[squashed] ?? squashed;
}

function hasProvider(candidates: readonly string[] | null | undefined, value: string): boolean {
  if (!value) return false;
  return list(candidates).some((entry) => canonicalProvider(entry) === value);
}

function providerBlocked(label: string | null | undefined): ModelAccessDecision {
  return {
    allowed: false,
    code: 'provider_blocked',
    dimension: 'provider',
    reason: `Your workspace administrator has blocked the provider "${label}". Choose a model from an approved provider.`,
  };
}

/**
 * Decides whether one workspace may run one model.
 *
 * PRECEDENCE, which is the whole contract of this file:
 *
 *   1. An explicit model block wins over everything. An administrator who names
 *      a model has said something more specific than any provider rule, and a
 *      deny is the direction that must never be overridden by accident.
 *   2. A transport block. An aggregator the administrator blocked carries
 *      nothing, an allowlisted model included.
 *   3. An explicit model allow beats a vendor block: "no Provider X except this
 *      one model" is a real policy an enterprise writes, and it cannot be
 *      expressed if the vendor block swallows it.
 *   4. Vendor blocks.
 *   5. Allowlists, model then provider.
 *
 * TWO PROVIDER IDENTITIES, ASYMMETRICALLY HONOURED. A model has a VENDOR (who
 * built it) and a TRANSPORT (who carries the bytes), and when an aggregator is
 * in the path those are different strings for the same request. An
 * administrator can mean either one:
 *
 *   "do not use MiniMax models"       -> the VENDOR
 *   "do not route through OpenRouter" -> the TRANSPORT
 *
 * The rule, plainly:
 *
 *   A BLOCK matches EITHER identity. Naming MiniMax stops MiniMax models even
 *   when an aggregator carries them; naming OpenRouter stops everything the
 *   aggregator carries. A blocklist is a statement about what must not happen,
 *   and an administrator who names one identity has not consented to the other
 *   smuggling it back in.
 *
 *   An ALLOWLIST is satisfied by the VENDOR alone. An aggregator the
 *   administrator never thought about must not DEFEAT an allow, approving
 *   MiniMax has to keep working after someone sets `OPENROUTER_API_KEY`, and,
 *   symmetrically, must not SATISFY one: `allowedProviders: ['open_router']`
 *   approves genuine OpenRouter catalog models, not every vendor whose traffic
 *   happens to be routed that way. The allow direction resolves ambiguity by
 *   denying, which is the safe direction for an allowlist.
 *
 * A caller that supplies only `provider` gets the old behaviour exactly, which
 * is correct for every direct-dispatch route.
 *
 * AN EMPTY ALLOWLIST MEANS UNRESTRICTED, NOT DENY-ALL. A row that arrives empty
 *, a fresh insert, a failed migration, a UI that saved before the user chose
 * anything, must not silently lock every member out of every model. Denial is
 * something an administrator says, never something a blank field implies. The
 * same reasoning governs a missing policy row upstream of this function.
 *
 * This is pure and total: no I/O, no throw, and every input yields a decision.
 * It is the single evaluator for model access, so the answer is identical
 * whether the request came from chat, a scheduled task, an agent run, the CLI,
 * or a raw API call.
 */
export function evaluateModelAccess(
  policy: ModelAccessPolicy | null,
  ask: ModelAccessAsk,
): ModelAccessDecision {
  return evaluateRouteAccess(policy, ask);
}

/**
 * Registry ids fold case and separators only, the same rule the Rust mirror
 * applies, so `open_router`, `open-router` and `OpenRouter` are one gateway.
 */
export function squashRegistryId(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function inIds(entries: readonly string[] | null | undefined, value: string | null): boolean {
  if (!value) return false;
  const target = squashRegistryId(value);
  return list(entries).some((entry) => squashRegistryId(entry) === target);
}

function restricted(entries: readonly string[] | null | undefined): entries is readonly string[] {
  return Array.isArray(entries);
}

function refusal(
  code: ModelAccessCode,
  dimension: RouteAccessDimension,
  reason: string,
): ModelAccessDecision {
  return { allowed: false, code, dimension, reason };
}

/**
 * The operators a route can reach: its own operator for a direct route, every
 * pinned downstream operator through a gateway. `null` when unknown, which is
 * an unconstrained gateway or a route the registry names no operator for.
 */
function reachableOperators(route: RouteDimensions): readonly string[] | null {
  if (route.gateway) {
    if (route.downstream?.mode !== 'pinned' || route.downstream.operators.length === 0) return null;
    return route.downstream.operators;
  }
  return route.operator ? [route.operator] : null;
}

function locationsWithin(published: readonly string[] | null, allowed: readonly string[]): boolean {
  if (!published || published.length === 0) return false;
  const permitted = new Set(allowed.map(normalize));
  return published.every((place) => permitted.has(normalize(place)));
}

/**
 * Decides whether one workspace may use one route.
 *
 * PRECEDENCE, the whole contract of this function:
 *
 *   1. An explicit model block wins over everything.
 *   2. A legacy TRANSPORT block (the provider list naming the aggregator).
 *   3. Route blocks and location rules: a blocked operator (the route's own,
 *      or any pinned downstream operator), a blocked gateway, an operator rule
 *      on a route whose operators are unknown, and the processing and storage
 *      allow-lists. No model allow overrides any of these.
 *   4. An explicit model allow excepts the DEVELOPER dimension only: "no
 *      Provider X except this one model" stays expressible.
 *   5. Developer blocks (the legacy vendor block, then `blockedDevelopers`).
 *   6. Allow-lists: models, then the legacy provider list (vendor), then
 *      developers (all skipped for an explicitly allowed model), then
 *      operators (every reachable operator must be listed) and gateways (a
 *      direct route passes; `[]` therefore means direct routes only).
 *
 * A policy with no inference block, or an ask with no route, answers exactly
 * as the legacy model evaluator did. See `evaluateModelAccess`'s identity rule:
 * a legacy BLOCK matches the vendor or the transport, a legacy ALLOW is
 * satisfied by the vendor alone.
 *
 * Pure and total: no I/O, no throw, every input yields a decision.
 */
export function evaluateRouteAccess(
  policy: RouteAccessPolicy | null,
  ask: RouteAccessAsk,
): ModelAccessDecision {
  if (!policy) return UNGOVERNED;

  const model = normalize(ask.modelId);
  const vendor = canonicalProvider(ask.provider);
  const transport = canonicalProvider(ask.transportProvider);
  const inference = policy.inference ?? null;
  const route = ask.route ?? null;

  if (has(policy.blockedModels, model)) {
    return refusal(
      'model_blocked',
      'model',
      `Your workspace administrator has blocked the model "${ask.modelId}". Choose another model.`,
    );
  }

  // A model allow excepts its vendor from a vendor block, never the transport:
  // the administrator who blocked the aggregator did not approve this model
  // travelling through it. The message names the identity the rule was written
  // about, since "minimax" for a rule that said "open_router" is unactionable.
  if (transport !== vendor && hasProvider(policy.blockedProviders, transport)) {
    return providerBlocked(ask.transportProvider);
  }

  if (inference && route) {
    const operators = reachableOperators(route);
    const operatorRule =
      restricted(inference.allowedOperators) || list(inference.blockedOperators).length > 0;
    if (operatorRule && !operators) {
      return refusal(
        'operator_unknown',
        'operator',
        `Your workspace administrator restricts which companies may serve requests, and the company serving "${ask.modelId}" on this route is not known.`,
      );
    }
    const blockedOperator = operators?.find((operator) =>
      inIds(inference.blockedOperators, operator),
    );
    if (blockedOperator) {
      return refusal(
        'operator_blocked',
        'operator',
        `Your workspace administrator has blocked the inference provider "${blockedOperator}", which serves "${ask.modelId}" on this route.`,
      );
    }
    if (route.gateway && inIds(inference.blockedGateways, route.gateway)) {
      return refusal(
        'gateway_blocked',
        'gateway',
        `Your workspace administrator has blocked the gateway "${route.gateway}".`,
      );
    }
    if (
      restricted(inference.processingLocations) &&
      !locationsWithin(route.processingLocations, inference.processingLocations)
    ) {
      return refusal(
        'processing_location_not_allowed',
        'processing_location',
        `"${ask.modelId}" is not available where your workspace requires requests to be processed.`,
      );
    }
    if (
      restricted(inference.storageLocations) &&
      !locationsWithin(route.storageLocations, inference.storageLocations)
    ) {
      return refusal(
        'storage_location_not_allowed',
        'storage_location',
        `"${ask.modelId}" is not available where your workspace requires request data to be stored.`,
      );
    }
  }

  const modelAllowed = has(policy.allowedModels, model);
  const developer = route?.developer ?? ask.provider ?? null;

  if (!modelAllowed) {
    if (hasProvider(policy.blockedProviders, vendor)) {
      return providerBlocked(ask.provider);
    }
    if (inference && inIds(inference.blockedDevelopers, developer)) {
      return refusal(
        'developer_blocked',
        'developer',
        `Your workspace administrator has blocked models from "${developer}". Choose another model.`,
      );
    }
    if (list(policy.allowedModels).length > 0) {
      return {
        allowed: false,
        code: 'model_not_allowed',
        dimension: 'model',
        reason: `Your workspace administrator restricts which models may be used, and "${ask.modelId}" is not on the approved list.`,
      };
    }
    // Vendor only. See the identity rule above: a transport neither satisfies an
    // allowlist nor defeats one.
    if (list(policy.allowedProviders).length > 0 && !hasProvider(policy.allowedProviders, vendor)) {
      return {
        allowed: false,
        code: 'provider_not_allowed',
        dimension: 'provider',
        reason: `Your workspace administrator restricts which providers may be used, and "${ask.provider}" is not on the approved list.`,
      };
    }
    if (
      inference &&
      restricted(inference.allowedDevelopers) &&
      !inIds(inference.allowedDevelopers, developer)
    ) {
      return refusal(
        'developer_not_allowed',
        'developer',
        `Your workspace administrator restricts which model developers may be used, and "${developer}" is not on the approved list.`,
      );
    }
  }

  if (inference && route) {
    if (restricted(inference.allowedOperators)) {
      const outside = reachableOperators(route)?.find(
        (operator) => !inIds(inference.allowedOperators, operator),
      );
      if (outside) {
        return refusal(
          'operator_not_allowed',
          'operator',
          `Your workspace administrator restricts which inference providers may serve requests, and "${outside}" is not on the approved list.`,
        );
      }
    }
    if (
      route.gateway &&
      restricted(inference.allowedGateways) &&
      !inIds(inference.allowedGateways, route.gateway)
    ) {
      return refusal(
        'gateway_not_allowed',
        'gateway',
        inference.allowedGateways.length === 0
          ? 'Your workspace administrator allows only direct connections to inference providers, and this route goes through a gateway.'
          : `Your workspace administrator restricts which gateways may be used, and "${route.gateway}" is not on the approved list.`,
      );
    }
  }

  return ALLOWED;
}

/**
 * True when the policy would deny at least one thing.
 *
 * A row of four empty arrays is a saved row that governs nothing, and surfaces
 * that report posture must be able to tell that apart from real restriction
 * rather than showing "policy saved" as if it were a control.
 */
export function policyRestrictsAnything(policy: RouteAccessPolicy | null): boolean {
  if (!policy) return false;
  return (
    inferenceRestrictsAnything(policy.inference) ||
    list(policy.allowedProviders).length > 0 ||
    list(policy.blockedProviders).length > 0 ||
    list(policy.allowedModels).length > 0 ||
    list(policy.blockedModels).length > 0
  );
}

/** True when an inference block holds any restriction at all. */
export function inferenceRestrictsAnything(
  inference: InferenceRouteRestrictions | null | undefined,
): boolean {
  if (!inference) return false;
  return (
    restricted(inference.allowedDevelopers) ||
    restricted(inference.allowedOperators) ||
    restricted(inference.allowedGateways) ||
    restricted(inference.processingLocations) ||
    restricted(inference.storageLocations) ||
    list(inference.blockedDevelopers).length > 0 ||
    list(inference.blockedOperators).length > 0 ||
    list(inference.blockedGateways).length > 0
  );
}
