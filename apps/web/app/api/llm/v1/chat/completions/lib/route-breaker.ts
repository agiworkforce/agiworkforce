import 'server-only';

/**
 * The failover loop's view of the shared breakers.
 *
 * Read once, before the first attempt, and consulted synchronously from there:
 * the rotation path runs inside a live stream's failure handler, where a round
 * trip per candidate would put the store on a real user's latency budget.
 */
import {
  isRouteBreakerOpen,
  routeOutcomeClassForCategory,
  type ResilienceScope,
} from '@agiworkforce/routing';

import { logger } from '@/lib/logger';
import { reportProviderAccountFault } from '@/lib/server/incident/provider-account';
import { registryTransportForDispatchProvider } from '@/lib/services/aggregator-routing';
import { resolveProviderFromModel } from '@/lib/services/provider-adapter-service';
import {
  admitRouteRateBudgets,
  getCredentialCooldownSnapshot,
  getCredentialHealthSnapshot,
  getRouteHealthSnapshot,
  providerOfRouteId,
  recordCredentialCooldownOutcome,
  recordCredentialOutcome,
  recordRouteOutcome,
} from '@/lib/services/free-lane/runtime-state-service';

import { buildServingRouteId } from './tool-loop-anthropic';
import type { ProcessedRequest } from './request-processor';

const CREDENTIAL_REJECTED_OUTCOME = { class: 'credential_rejected' } as const;
const BILLING_EXHAUSTED_CATEGORY = 'billing_exhausted';

export interface FailoverBreakerView {
  openCredentialProviders: readonly string[];
  onCredentialRejected: (provider: string) => void;
  isCandidateBreakerOpen: (candidate: { modelKey: string; provider: string }) => boolean;
  isCredentialCooling: (candidate: { modelKey: string; provider: string }) => boolean;
  /** The refusal name when this candidate is over its own dispatch budget. */
  rateLimitRefusal: (candidate: { modelKey: string; provider: string }) => string | null;
}

function providerOfCandidate(modelKey: string, fallbackProvider: string): string {
  try {
    return resolveProviderFromModel(modelKey);
  } catch {
    return fallbackProvider;
  }
}

function candidateRouteIds(processed: ProcessedRequest): readonly string[] {
  const routeIds = new Set<string>([
    buildServingRouteId(processed.provider, processed.chatRequest.model),
  ]);
  for (const route of processed.fallbackRoutes ?? []) {
    routeIds.add(buildServingRouteId(route.provider, route.modelKey));
  }
  if (!processed.fallbackRoutes) {
    for (const modelKey of processed.fallbackModels ?? []) {
      routeIds.add(
        buildServingRouteId(providerOfCandidate(modelKey, processed.provider), modelKey),
      );
    }
  }
  for (const routeId of processed.freeLane?.routesByRouteId.keys() ?? []) {
    routeIds.add(routeId);
  }
  return [...routeIds];
}

export function recordCredentialRejection(provider: string): void {
  reportProviderAccountFault(provider, 'rejected');
  void recordCredentialOutcome(provider, CREDENTIAL_REJECTED_OUTCOME).catch((error: unknown) => {
    logger.warn({ error, provider }, '[route-breaker] credential rejection was not recorded');
  });
}

/**
 * Writes one failover observation where the next request's breaker view reads
 * it. The loop reports the dispatch provider (`openrouter`), but the view reads
 * credentials by registry transport (`open_router`, from route ids), so
 * credential health is stored under that spelling or the cooldown is never seen.
 */
export function recordResilienceObservation(observation: {
  scope: ResilienceScope;
  provider: string;
  model: string;
  routeId: string | null;
  category: string;
}): void {
  if (observation.category === BILLING_EXHAUSTED_CATEGORY) {
    reportProviderAccountFault(observation.provider, 'unfunded');
  }
  const outcomeClass = routeOutcomeClassForCategory(observation.category);
  if (!outcomeClass) return;
  const outcome = { class: outcomeClass };
  const credentialId = registryTransportForDispatchProvider(observation.provider);
  const persist =
    observation.scope === 'provider'
      ? recordCredentialOutcome(credentialId, outcome)
      : observation.scope === 'credential'
        ? recordCredentialCooldownOutcome(credentialId, outcome)
        : recordRouteOutcome(
            observation.routeId ?? buildServingRouteId(observation.provider, observation.model),
            outcome,
          );
  void persist.catch((error: unknown) => {
    logger.warn(
      { error, observation },
      'Managed failover: resilience observation was not recorded',
    );
  });
}

/**
 * Fails OPEN throughout: an unreadable store yields an empty open set and a
 * predicate that admits everything, so a breaker that cannot see its own memory
 * never becomes the outage. The store logs the one line that says so.
 */
export async function resolveFailoverBreakerView(
  processed: ProcessedRequest,
  nowMs: number = Date.now(),
): Promise<FailoverBreakerView> {
  const routeIds = candidateRouteIds(processed);
  const providerIds = [...new Set(routeIds.map(providerOfRouteId))];

  const [routeSnapshots, credentialSnapshots, cooldownSnapshots, rateBudgets] = await Promise.all([
    getRouteHealthSnapshot(routeIds, nowMs),
    getCredentialHealthSnapshot(providerIds, nowMs),
    getCredentialCooldownSnapshot(providerIds, nowMs),
    admitRouteRateBudgets(
      buildServingRouteId(processed.provider, processed.chatRequest.model),
      routeIds,
      { nowMs, requestTokens: processed.estimatedPromptTokens },
    ),
  ]);

  const openCredentialProviders = providerIds.filter((providerId) =>
    isRouteBreakerOpen(credentialSnapshots[providerId]),
  );

  const refusalFor = ({ modelKey, provider }: { modelKey: string; provider: string }) => {
    const budget = rateBudgets[buildServingRouteId(provider, modelKey)];
    return budget === undefined || budget.admitted ? null : (budget.refusal ?? null);
  };

  return {
    openCredentialProviders,
    onCredentialRejected: recordCredentialRejection,
    // Over budget is unselectable for this turn, so rotation moves on rather
    // than spending an attempt discovering the same ceiling as a 429.
    isCandidateBreakerOpen: (candidate) =>
      isRouteBreakerOpen(
        routeSnapshots[buildServingRouteId(candidate.provider, candidate.modelKey)],
      ) || refusalFor(candidate) !== null,
    isCredentialCooling: ({ provider }) => isRouteBreakerOpen(cooldownSnapshots[provider]),
    rateLimitRefusal: refusalFor,
  };
}
