/**
 * @file Where a request is physically processed, as opposed to who owns the model.
 *
 * These are two different facts and this repository already treats them as two,
 * in `routeAdmissionRejections`: "the VENDOR that owns the model and the
 * TRANSPORT this route dispatches through". `provider-jurisdiction.ts` beside
 * this file answers the first question. This file answers the second.
 *
 * The distinction is not academic. The same model reaches a United States
 * gateway on one subscription tier and the model vendor's own endpoint on
 * another, so a single classification would describe one of those two routes
 * wrongly. "Where does this transport run inference, and who operates it" is a
 * question about this file and the registry's provider governance; "we do not
 * use Chinese vendors" is a question about the other one. Managed inference is
 * not required to run in the United States (owner direction of 2026-11-29): the
 * registry's `auto.residencyAdmission` holds the legal exclusion list, which
 * gates every managed route, and the region pin, which applies only when an
 * account's policy names a region.
 *
 * WHAT THIS IS NOT: a complete jurisdiction map. Of the transports this product
 * dispatches through, roughly half publish nothing about where inference runs.
 * A list of everything known to be outside the United States is defensible with
 * today's evidence; a list claiming to place every transport is not, and would
 * be worse than nothing because it would read as authoritative.
 */

/**
 * Transports a model vendor operates itself, where the vendor is domiciled
 * outside the United States and the endpoint is documented as processing
 * outside it.
 *
 * Verified 2026-09-08 against the catalog's own pricing notes and vendor
 * documentation:
 *   - `deepseek` dispatches to `api.deepseek.com`, processed in China.
 *   - `qwen` dispatches to `dashscope-intl.aliyuncs.com`, an endpoint of
 *     Alibaba's Singapore region. Re-read 2026-10-05: the vendor's region page
 *     makes Singapore the access point and the place request data is stored,
 *     and separately says the model runs on an inference node within the
 *     "International (global nodes excluding Chinese mainland)" scope. So the
 *     request leaves the United States; nothing places the computation in one
 *     country. The adapter defaulted to the Chinese-mainland
 *     `dashscope.aliyuncs.com` until 2026-08-30.
 *   - `zhipu`, `moonshot` and `minimax` each publish a mainland endpoint and an
 *     "international" one; no vendor document states the international
 *     endpoint's country, so neither is treated as United States processing.
 * The `_anthropic` suffixed entries are the same vendors' Anthropic-protocol
 * endpoints and carry the same answer.
 *
 * Most models reachable through these are also carried by gateways that
 * re-host them, so excluding these transports usually costs no capability. It
 * is not true of every model: whether a model still has a managed route is
 * what `pnpm check:model-catalog` and the registry's availability invariant
 * report, and a model whose only other hosts are operated from a country of
 * concern has none. The registry's operatorJurisdiction records, per
 * transport, the same operator fact this list encodes.
 */
export const NON_US_VENDOR_TRANSPORTS = Object.freeze([
  'deepseek',
  'deepseek_anthropic',
  'qwen',
  'zhipu',
  'zhipu_anthropic',
  'moonshot',
  'moonshot_anthropic',
  'minimax',
] as const);

export type NonUsVendorTransport = (typeof NON_US_VENDOR_TRANSPORTS)[number];

export function isNonUsVendorTransport(transport: string): transport is NonUsVendorTransport {
  return (NON_US_VENDOR_TRANSPORTS as readonly string[]).includes(transport);
}

export interface VendorTransportDeployment {
  /** The vendor region the endpoint belongs to: where a request enters. */
  readonly accessRegion: string;
  /** Where the vendor says the request and its result are kept. */
  readonly storageRegion: string;
  /** Where the vendor says the model may run, worded for a sentence. */
  readonly inferenceScope: string;
  /** The vendor's own name for that scope, kept as the evidence for it. */
  readonly vendorScopeLabel: string;
  readonly source: string;
  readonly verifiedOn: string;
}

// Each entry is repeated to users in a provider notice and on public pages, so
// it carries only what the vendor's own region page states, with the page and
// the day it was read. The three places are separate facts and must stay
// separate: an access region is not a promise about where the model runs. A
// transport whose vendor publishes no region for its endpoint stays out.
export const NON_US_VENDOR_TRANSPORT_DEPLOYMENTS = Object.freeze({
  qwen: Object.freeze({
    accessRegion: 'Singapore',
    storageRegion: 'Singapore',
    inferenceScope: 'anywhere outside mainland China',
    vendorScopeLabel: 'International (global nodes excluding Chinese mainland)',
    source: 'https://help.aliyun.com/en/model-studio/singapore-regional-access-information',
    verifiedOn: '2026-10-05',
  }),
} as const satisfies Partial<Record<NonUsVendorTransport, VendorTransportDeployment>>);

export function nonUsVendorTransportDeployment(
  transport: string,
): VendorTransportDeployment | null {
  const deployments: Readonly<Partial<Record<string, VendorTransportDeployment>>> =
    NON_US_VENDOR_TRANSPORT_DEPLOYMENTS;
  return Object.prototype.hasOwnProperty.call(deployments, transport)
    ? (deployments[transport] ?? null)
    : null;
}
