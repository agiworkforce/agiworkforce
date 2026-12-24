#!/usr/bin/env node
// Compares the hosts each OpenRouter route is held to with today's public price list, so the
// cheapest approved host stays first. OpenRouter's own price sort (`:floor`) would do this per
// request, but over every host, including ones the legal exclusion and the subprocessor page
// rule out. Reads a free listing, sends no prompt and changes nothing.
import console from 'node:console';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const API = 'https://openrouter.ai/api';
const REGISTRY = new URL('../generated/registry.json', import.meta.url);
const ROUTING_POLICIES = new URL('../catalog/routing-policies.json', import.meta.url);
const PER_MILLION = 1_000_000;
const MIN_UPTIME_PERCENT = 99;
// A tier or speed variant is another product at another price, so only plain endpoints compare.
const SERVICE_VARIANTS = new Set(['flex', 'priority', 'fast', 'ultrafast', 'spot']);

/** What the cost guard's reference turn costs at an endpoint, in USD. */
export function referenceTurnCost(pricing, reference) {
  const input = Number(pricing.prompt);
  const output = Number(pricing.completion);
  const cached = pricing.input_cache_read === undefined ? input : Number(pricing.input_cache_read);
  const share = reference.cachedShareOfInput;
  return (
    reference.referenceInputTokens * (share * cached + (1 - share) * input) +
    reference.referenceOutputTokens * output
  );
}

/** Whether a host could be proposed: known operator country, no training, no retention. */
export function isCandidateHost(endpoint, provider, { excludedCountries, zeroRetentionTags }) {
  const variants = endpoint.tag.split('/').slice(1);
  return (
    Boolean(provider?.headquarters) &&
    !excludedCountries.includes(provider.headquarters) &&
    provider.isProvisional !== true &&
    provider.dataPolicy?.hasRecordedPolicy === true &&
    provider.dataPolicy.training === false &&
    provider.dataPolicy.retainsPrompts === false &&
    zeroRetentionTags.has(endpoint.tag) &&
    (endpoint.supported_parameters ?? []).includes('tools') &&
    Number(endpoint.uptime_last_1d) >= MIN_UPTIME_PERCENT &&
    !variants.some((variant) => SERVICE_VARIANTS.has(variant))
  );
}

/** The findings for one route: problems with its own hosts, and cheaper hosts to consider. */
export function reviewRoute({ route, endpoints, providers, reference, context }) {
  const byTag = new Map(endpoints.map((endpoint) => [endpoint.tag, endpoint]));
  const problems = [];
  const pinned = [];
  for (const tag of route.upstreamPin.endpoints) {
    const endpoint = byTag.get(tag);
    if (!endpoint) {
      problems.push(`${tag} is no longer listed`);
      continue;
    }
    const overCeiling =
      Number(endpoint.pricing.prompt) * PER_MILLION > route.pricing.inputPerMillion + 1e-9 ||
      Number(endpoint.pricing.completion) * PER_MILLION > route.pricing.outputPerMillion + 1e-9;
    if (overCeiling) problems.push(`${tag} charges more than the route's price ceiling`);
    pinned.push({ tag, cost: referenceTurnCost(endpoint.pricing, reference) });
  }
  for (const [index, host] of pinned.entries()) {
    const cheaperLater = pinned.slice(index + 1).find((later) => later.cost < host.cost);
    if (cheaperLater) problems.push(`${cheaperLater.tag} is now cheaper than ${host.tag}`);
  }
  const best = Math.min(...pinned.map((host) => host.cost));
  const cheaper = endpoints
    .filter(
      (endpoint) =>
        !route.upstreamPin.endpoints.includes(endpoint.tag) &&
        isCandidateHost(endpoint, providers.get(endpoint.tag.split('/')[0]), context),
    )
    .map((endpoint) => ({
      tag: endpoint.tag,
      quantization: endpoint.quantization,
      saving: 1 - referenceTurnCost(endpoint.pricing, reference) / best,
    }))
    .filter((host) => host.saving > 0)
    .sort((left, right) => right.saving - left.saving);
  return { problems, cheaper };
}

async function getJson(path) {
  const response = await globalThis.fetch(`${API}${path}`);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()).data;
}

async function main() {
  const registry = JSON.parse(readFileSync(REGISTRY, 'utf8'));
  const { auto } = JSON.parse(readFileSync(ROUTING_POLICIES, 'utf8'));
  const routes = Object.entries(registry.routes).filter(
    ([, route]) =>
      route.provider === 'open_router' &&
      route.selectable &&
      route.trustModes.includes('managed_cloud') &&
      route.commercialStatus !== 'blocked' &&
      route.upstreamPin?.endpoints &&
      registry.models[route.modelKey]?.identity.openWeight === true,
  );
  if (routes.length === 0) throw new Error('no managed open-weight OpenRouter route was found');
  const [providerList, zeroRetention] = await Promise.all([
    getJson('/frontend/v1/public/catalog/all-providers'),
    getJson('/v1/endpoints/zdr'),
  ]);
  const providers = new Map(providerList.map((provider) => [provider.slug, provider]));
  let failed = false;
  const reviews = await Promise.all(
    routes.map(async ([routeId, route]) => {
      const { endpoints } = await getJson(`/v1/models/${route.providerModelId}/endpoints`);
      const context = {
        excludedCountries: auto.residencyAdmission.excludedJurisdictions.countries,
        zeroRetentionTags: new Set(
          zeroRetention
            .filter((entry) => entry.model_id === route.providerModelId)
            .map((entry) => entry.tag),
        ),
      };
      return [
        routeId,
        reviewRoute({
          route,
          endpoints,
          providers,
          reference: auto.managedRouteCostGuard,
          context,
        }),
      ];
    }),
  );
  for (const [routeId, { problems, cheaper }] of reviews) {
    console.log(`${routeId}: ${problems.length === 0 ? 'cheapest approved host is first' : ''}`);
    for (const problem of problems) {
      failed = true;
      console.log(`  fix: ${problem}`);
    }
    for (const host of cheaper.slice(0, 3)) {
      console.log(
        `  not approved yet: ${host.tag} (${host.quantization}) would cost ${Math.round(host.saving * 100)}% less`,
      );
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
