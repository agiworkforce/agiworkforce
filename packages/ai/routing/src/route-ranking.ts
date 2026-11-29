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
  regions?: readonly string[];
}

/** Where a gateway route is held to run, as the route declares it. */
export interface RouteUpstreamPinView {
  region: string;
  endpoints?: readonly string[];
}

export interface ResidencyAdmissionPolicyView {
  enforcedRegions: readonly string[];
  exemptRoutes: readonly { routeId: string }[];
}

export { UPSTREAM_ENDPOINT_PIN_FEATURE, UPSTREAM_REGION_PIN_FEATURE };

/**
 * The phrase every region refusal ends with, so a caller can tell a model that
 * is missing only because of where it runs from one the plan lacks.
 */
export const NOT_RUN_IN_REGION_REASON = 'is not documented to run inference in the request region';

export interface InferenceRegionAdmission {
  routeId: string;
  transport: string;
  region: string | null | undefined;
  policy: ResidencyAdmissionPolicyView | undefined;
  location: TransportInferenceLocation | null | undefined;
  pin: RouteUpstreamPinView | null | undefined;
  /** Whether the route's harness sends a pin of this shape on the wire. */
  harnessSendsPin: (feature: string) => boolean;
}

/**
 * Decision 1 of the data-residency record: managed inference for a request in an
 * enforced region runs only where it is documented to run there.
 *
 * A transport with a fixed location is in the region when its list names it. A
 * gateway (`route_pin`) is in the region only through the route's own pin, and
 * only when the harness sends that pin, because a pin the adapter drops would
 * label an unpinned request. An `undocumented` transport is refused. A transport
 * that declares nothing has had no source read for it, so this rule leaves it to
 * `residencyRejection`, which is what keeps the direct developer APIs served
 * until the owner decides them.
 */
export function inferenceRegionRejection(input: InferenceRegionAdmission): string | null {
  const { region, policy, location } = input;
  if (!region || !policy?.enforcedRegions.includes(region)) return null;
  if (policy.exemptRoutes.some((exemption) => exemption.routeId === input.routeId)) return null;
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
