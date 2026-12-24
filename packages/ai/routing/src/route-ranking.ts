/**
 * The two facts about a route that the catalog has always published and that
 * ranking never read: where it processes requests, and what kind of cache it
 * keeps.
 *
 * Kept out of `auto.ts` so both are pure functions of their inputs rather than
 * of the compiled registry, which is what lets the residency rules be tested
 * against a region the production catalog does not serve.
 *
 * @module route-ranking
 */

import {
  UPSTREAM_ENDPOINT_PIN_FEATURE,
  UPSTREAM_REGION_PIN_FEATURE,
} from '@agiworkforce/model-registry';

/**
 * What a provider or model publishes about where it processes requests. `null`
 * and `undefined` both mean "no verified answer", which is the case the two
 * rules below disagree about, and the whole reason they are two rules.
 */
export type ResidencyPublication = readonly string[] | null | undefined;

export interface ResidencyAdmission {
  /** The route id, for the rejection reason. */
  routeId: string;
  /** What publishes the list: `route` for the transport, `model` for the model. */
  subject: 'route' | 'model';
  region: string | null | undefined;
  published: ResidencyPublication;
}

/**
 * The home region's rule: a transport that publishes a region list without this
 * region is refused, and one that publishes nothing is admitted.
 *
 * An unpublished region is an evidence gap rather than a known violation, and
 * refusing every unpublished transport would refuse most of the catalog for a
 * deployment that has asked for nothing beyond the region it already runs in.
 */
export function residencyRejection(input: ResidencyAdmission): string | null {
  if (!input.region || !input.published) return null;
  if (input.published.includes(input.region)) return null;
  return `${input.subject} ${input.routeId} does not process requests in region ${input.region}`;
}

/**
 * A pinned workspace's rule: every route must PROVE it processes in the
 * workspace's region, so an unpublished list is a refusal rather than a pass.
 *
 * Fail-closed on purpose and not symmetrical with `residencyRejection` above:
 * that one governs the deployment's own home region, where an unpublished
 * answer costs nothing to admit; this one governs a workspace that has pinned
 * its data to a region, where admitting an unpublished answer is exactly the
 * silent violation the pin exists to prevent.
 */
export function strictResidencyRejection(input: ResidencyAdmission): string | null {
  if (!input.region) return null;
  if (input.published && input.published.includes(input.region)) return null;
  const detail = input.published ? 'does not process' : 'publishes no residency answer for';
  return `${input.subject} ${input.routeId} ${detail} requests in region ${input.region}`;
}

/** Where a transport runs inference, as its provider governance declares it. */
export interface TransportInferenceLocation {
  scope: 'fixed' | 'route_pin' | 'undocumented';
  /**
   * Fixed: where every request runs. Route pin: where an unpinned route runs,
   * when the gateway publishes it.
   */
  regions?: readonly string[];
}

/** Where a gateway route is held to run, as the route declares it. */
export interface RouteUpstreamPinView {
  /**
   * Where the pinned upstream runs. Absent on a pin that names exact endpoints
   * whose location is not published (a developer's own global endpoint); such a
   * pin places a request nowhere, so it never satisfies a named region.
   */
  region?: string;
  endpoints?: readonly string[];
  /** Country of the company that operates the pinned endpoints, when the pin names them. */
  operatorJurisdiction?: string;
}

export interface ResidencyAdmissionPolicyView {
  /** Regions governed for every request by default. Empty: no user is region-gated unless a policy asks. */
  enforcedRegions: readonly string[];
  /** Countries of concern. A route operated or processed in one is refused for every managed request. */
  excludedJurisdictions: { countries: readonly string[] };
  /**
   * Routes the owner let through. A `legalOnly` exemption lifts the legal exclusion alone: a
   * workspace that names a region still refuses the route when it runs elsewhere.
   */
  exemptRoutes: readonly { routeId: string; legalOnly?: boolean }[];
}

export { UPSTREAM_ENDPOINT_PIN_FEATURE, UPSTREAM_REGION_PIN_FEATURE };

/**
 * The phrase every region refusal ends with, so a caller can tell a model that
 * is missing only because of where it runs from one the plan lacks.
 */
export const NOT_RUN_IN_REGION_REASON = 'is not admitted for the request region';

export interface LegalExclusionAdmission {
  routeId: string;
  policy: ResidencyAdmissionPolicyView | undefined;
  location: TransportInferenceLocation | null | undefined;
  /** Country of the company that operates the transport. */
  operatorCountry: string | null | undefined;
  pin: RouteUpstreamPinView | null | undefined;
  /** Whether the route's harness sends a pin of this shape on the wire. */
  harnessSendsPin: (feature: string) => boolean;
}

export interface InferenceRegionAdmission {
  routeId: string;
  transport: string;
  /** The region an account's policy names, or a region listed in enforcedRegions. */
  region: string | null | undefined;
  policy: ResidencyAdmissionPolicyView | undefined;
  location: TransportInferenceLocation | null | undefined;
  pin: RouteUpstreamPinView | null | undefined;
  harnessSendsPin: (feature: string) => boolean;
}

function fullyExempt(policy: ResidencyAdmissionPolicyView, routeId: string): boolean {
  return policy.exemptRoutes.some(
    (exemption) => exemption.routeId === routeId && !exemption.legalOnly,
  );
}

function sameCode(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function pinIsSent(
  pin: RouteUpstreamPinView | null | undefined,
  harnessSendsPin: (feature: string) => boolean,
): pin is RouteUpstreamPinView {
  if (!pin) return false;
  return harnessSendsPin(
    pin.endpoints ? UPSTREAM_ENDPOINT_PIN_FEATURE : UPSTREAM_REGION_PIN_FEATURE,
  );
}

/**
 * The legal exclusion list, for every managed route (owner direction of
 * 2026-11-29, pending counsel review): a route is refused when the operator of
 * its transport or of the hosts its pin names, or the place it processes, is in
 * an excluded jurisdiction (the countries of concern under 28 CFR 202.601).
 *
 * It is judged on operator and processing location only, never on who
 * developed the model: an independently hosted model does not inherit its
 * developer's own API. A gateway route reaches only the endpoints its pin
 * names, so the pin is what keeps a gateway from an excluded operator; a route
 * with no pin is judged on what the registry records for its transport.
 */
export function legalExclusionRejection(input: LegalExclusionAdmission): string | null {
  const { policy, location } = input;
  if (!policy) return null;
  if (policy.exemptRoutes.some((exemption) => exemption.routeId === input.routeId)) return null;
  const excluded = policy.excludedJurisdictions.countries;
  const inExcluded = (code: string | null | undefined): code is string =>
    code !== null && code !== undefined && excluded.some((country) => sameCode(country, code));
  const refusal = (detail: string) =>
    `route ${input.routeId} ${detail}, so it ${NOT_RUN_IN_REGION_REASON}`;
  if (inExcluded(input.operatorCountry)) {
    return refusal(`is operated from ${input.operatorCountry}, a country of concern`);
  }
  const pinned = pinIsSent(input.pin, input.harnessSendsPin) ? input.pin : null;
  if (pinned && inExcluded(pinned.operatorJurisdiction)) {
    return refusal(
      `is pinned to hosts operated from ${pinned.operatorJurisdiction}, a country of concern`,
    );
  }
  const places = pinned ? (pinned.region ? [pinned.region] : []) : (location?.regions ?? []);
  const concern = places.find((place) => inExcluded(place));
  if (concern) return refusal(`runs inference in ${concern}, a country of concern`);
  return null;
}

export interface ConstrainedGatewayAdmission {
  routeId: string;
  transport: string;
  policy: ResidencyAdmissionPolicyView | undefined;
  location: TransportInferenceLocation | null | undefined;
  pin: RouteUpstreamPinView | null | undefined;
  harnessSendsPin: (feature: string) => boolean;
}

/** What a refusal of an unconstrained gateway route says, so callers can tell it apart. */
export const UNCONSTRAINED_DOWNSTREAM_REASON =
  'has no endpoint pin, so its downstream operator is unconstrained';

/**
 * A gateway route is qualified for managed traffic only when it is held to
 * named downstream endpoints (phase 1g of the policy plan). A gateway is a
 * transport whose location depends on the upstream it picks (`route_pin`); with
 * no endpoint list on the wire it can hand the request to any operator,
 * including one the legal list excludes, and the legal check could judge it on
 * the gateway's own record only. A region-only pin narrows where, not who, so
 * it does not qualify the route. An exempt route keeps today's behaviour.
 */
export function unconstrainedGatewayRejection(input: ConstrainedGatewayAdmission): string | null {
  if (input.location?.scope !== 'route_pin') return null;
  if (input.policy && fullyExempt(input.policy, input.routeId)) return null;
  const pin = input.pin;
  if (
    pin?.endpoints &&
    pin.endpoints.length > 0 &&
    input.harnessSendsPin(UPSTREAM_ENDPOINT_PIN_FEATURE)
  ) {
    return null;
  }
  return `route ${input.routeId} goes through gateway ${input.transport} and ${UNCONSTRAINED_DOWNSTREAM_REASON}`;
}

/**
 * The region pin, applied only when an account's policy names a region (or the
 * region is in enforcedRegions, which is empty by default): inference must be
 * documented to run in that region, by the transport's fixed location or by the
 * route's own pin on a harness that sends it. Zero data retention does not
 * qualify a route, and an undocumented or unpinned route is refused. A
 * transport that declares no location is left to `strictResidencyRejection`,
 * which refuses a route with no published answer for the named region.
 */
export function inferenceRegionRejection(input: InferenceRegionAdmission): string | null {
  const { region, policy, location } = input;
  if (!region || !policy?.enforcedRegions.includes(region)) return null;
  if (fullyExempt(policy, input.routeId)) return null;
  if (!location) return null;
  const refusal = (detail: string) =>
    `route ${input.routeId} ${detail}, so it ${NOT_RUN_IN_REGION_REASON} ${region}`;
  if (location.scope === 'fixed') {
    return location.regions?.includes(region)
      ? null
      : refusal(`runs inference only in ${(location.regions ?? []).join(', ')}`);
  }
  if (location.scope === 'route_pin') {
    const pin = input.pin;
    if (!pin) return refusal(`has no upstream pin on gateway ${input.transport}`);
    if (!pin.region) return refusal('is pinned to endpoints that publish no region');
    if (pin.region !== region) return refusal(`is pinned to ${pin.region}`);
    const feature = pin.endpoints ? UPSTREAM_ENDPOINT_PIN_FEATURE : UPSTREAM_REGION_PIN_FEATURE;
    return input.harnessSendsPin(feature)
      ? null
      : refusal(`is pinned on a harness that does not send ${feature}`);
  }
  return refusal(`goes through ${input.transport}, which documents no inference location`);
}

const NO_ROUTE_CACHE_CLASS = 'no_provider_cache';

/**
 * Whether staying on this route can read anything back.
 *
 * The one question cache affinity actually turns on: a preference for the route
 * a conversation already warmed is worth a cost premium exactly when that route
 * keeps a cache, and worth nothing when the catalog says it keeps none. Ranking
 * never uses it to reorder two routes on cache class alone, because a discount
 * on the dearer route is not a saving, and because route order is a contract the
 * Rust resolver reproduces.
 */
export function routeKeepsCache(cacheClass: string): boolean {
  return cacheClass !== NO_ROUTE_CACHE_CLASS;
}
