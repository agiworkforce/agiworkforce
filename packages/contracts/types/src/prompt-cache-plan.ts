// A cache key must fold in the tenant, user, plan version and toolset before hashing,
// or two workspaces served through one upstream account share a cache namespace.
// No Node builtins: the types barrel is imported by browser code; adapters hash the material.

import { modelRegistry } from '@agiworkforce/model-registry';

import type { ChatRequest, EphemeralCacheControl, ToolDef } from './provider-adapter';

/**
 * How much of a turn may survive it.
 *
 * `standard` is an ordinary conversation. `temporary` is a Temporary Chat, our
 * own no-history mode: it keeps nothing in the user's history, but it is not a
 * retention contract with the provider, so it caches like any other chat.
 * `zero_retention` is a workspace or route under a zero-retention obligation:
 * it caches only where the provider documents its prompt cache as eligible
 * under zero data retention, which the adapter that knows its provider states.
 */
export type PromptCachePrivacyClass = 'standard' | 'temporary' | 'zero_retention';

export type PromptCacheRetention = 'short' | 'long' | 'none';

export type PromptCacheSkipReason = 'zero_data_retention' | 'no_stable_prefix' | 'unscoped_tenant';

/**
 * Who is asking. Supplied by the surface that knows, never inferred from the
 * prompt: a request that carries none of these identifiers is unscoped, and an
 * unscoped request gets no shared cache key.
 */
export interface PromptCacheScope {
  organizationId?: string | null;
  userId?: string | null;
  workspaceId?: string | null;
  privacyClass?: PromptCachePrivacyClass;
  /** The prompt manifest version this turn serves, when the surface pins one. */
  promptVersion?: string | null;
  /**
   * `single_use` marks a request no later request repeats, such as a title,
   * follow-up or summary call: writing its prefix to the cache only adds the
   * write rate. Absent means a conversation whose later turns repeat it.
   */
  reuse?: 'conversation' | 'single_use';
  /**
   * How often the cached prefixes were needed afresh lately: in the trailing
   * long lifetime of the provider serving the turn, the number of separate
   * sessions, each starting after more than the short lifetime without one.
   * `personal` counts this user's turns, `shared` every turn on the model.
   * Absent where the surface could not tell; the adapter keeps its default.
   */
  recentSessions?: { personal?: number; shared?: number };
  /**
   * The client sends each replayed reply's own effort, so a provider that
   * changes effort by message can rebuild earlier changes in place. A client
   * that does not would drop them from the history on its next turn.
   */
  repliesRecordEffort?: boolean;
}

/**
 * The two lifetimes a provider writes, in minutes, as its prompt caching page
 * documents them: Anthropic's 5-minute default and 1-hour `ttl`, OpenAI's
 * 30-minute default and 12-hour `ttl` (Responses API, newer models only).
 */
export const PROMPT_CACHE_LIFETIMES = {
  anthropic: { shortMinutes: 5, longMinutes: 60 },
  openai: { shortMinutes: 30, longMinutes: 720 },
} as const;

export type PromptCacheLifetimeDialect = keyof typeof PROMPT_CACHE_LIFETIMES;

/** Per-million-token rates of one model: a read, and a write at each lifetime. */
export interface PromptCacheLifetimePrices {
  read: number;
  shortWrite: number;
  longWrite: number;
}

/**
 * Whether the long lifetime is cheaper for a prefix needed afresh `sessions`
 * times within one long lifetime. Short: each session writes it again. Long:
 * one write, and every later session reads it. Pays when
 * longWrite + (n - 1) x read < n x shortWrite; at OpenAI's 2.5x, 1.25x and
 * 0.1x that is three sessions, at Anthropic's 2x, 1.25x and 0.1x two.
 */
export function longCacheLifetimePays(
  sessions: number | undefined,
  prices: PromptCacheLifetimePrices | undefined,
): boolean {
  if (!prices || sessions === undefined || !Number.isFinite(sessions) || sessions < 2) {
    return false;
  }
  const { read, shortWrite, longWrite } = prices;
  if (!(read >= 0 && shortWrite > read && longWrite > shortWrite)) return false;
  return longWrite + (sessions - 1) * read < sessions * shortWrite;
}

/**
 * The lifetime one breakpoint's prefix is written for. `shared` is the prefix
 * every user is sent (tools, global system text): the long lifetime only when
 * traffic is too thin to keep a short entry warm, which the session count
 * already says, since steady traffic is one session. `personal` is one user's
 * stable prefix, the long lifetime when that user came back often enough.
 * Extended retention is never chosen for a zero-retention or Temporary Chat
 * turn, or a request nothing repeats, whatever the provider allows.
 */
export function chooseCacheLifetime(
  req: ChatRequest,
  layer: 'shared' | 'personal',
  prices: PromptCacheLifetimePrices | undefined,
): 'short' | 'long' {
  const privacyClass = resolvePrivacyClass(req);
  if (privacyClass !== 'standard' || req.promptCache?.reuse === 'single_use') return 'short';
  const sessions = req.promptCache?.recentSessions?.[layer];
  return longCacheLifetimePays(sessions, prices) ? 'long' : 'short';
}

/**
 * The number of sessions in a run of activity buckets, each bucket one short
 * lifetime wide: consecutive buckets keep one entry warm, a gap starts again.
 */
export function countCacheSessions(buckets: readonly number[]): number {
  const sorted = [...new Set(buckets)].sort((left, right) => left - right);
  let sessions = 0;
  for (const [index, bucket] of sorted.entries()) {
    if (index === 0 || bucket - sorted[index - 1]! > 1) sessions += 1;
  }
  return sessions;
}

export interface PromptCachePlan {
  /** Whether this turn's content may be cached at all. */
  cacheable: boolean;
  privacyClass: PromptCachePrivacyClass;
  /** Why this plan carries no `keyMaterial`; absent when it carries one. */
  skipReason?: PromptCacheSkipReason;
  /**
   * The canonical, tenant-scoped material a provider hashes into its cache
   * key. Absent whenever the turn may not be cached or the caller named no
   * tenant, which is why an unscoped request can never collide with another.
   */
  keyMaterial?: string;
  retention: PromptCacheRetention;
  ttl: EphemeralCacheControl['ttl'];
  /** Anthropic refuses more than this many `cache_control` breakpoints. */
  maxBreakpoints: number;
}

export interface PromptCachePlanOptions {
  /**
   * The part of the system prompt that is stable across turns, already split
   * on the cache boundary by the caller that owns that marker.
   */
  stablePrefix?: string | undefined;
  /**
   * The provider documents its prompt cache as eligible under zero data
   * retention, for every lifetime this adapter writes. Absent, a
   * zero-retention turn is not cached.
   */
  zeroRetentionCaching?: boolean;
}

const PROMPT_CACHE_PLAN_VERSION = 'v1';
const PROMPT_CACHE_MAX_BREAKPOINTS = 4;
const PROMPT_CACHE_TTL_LONG = '1h' as const;

/**
 * A toolset is part of the cached prefix on every provider that caches at all,
 * so two turns with different tools must not share a key. Sorted so tool order
 * alone never invalidates a cache.
 */
function toolsetVersion(tools: readonly ToolDef[] | undefined, rawVendorToolCount: number): string {
  const named = (tools ?? [])
    .map((tool) => `${tool.name}${tool.strict ? '!' : ''}`)
    .sort()
    .join(',');
  return `${named}#${rawVendorToolCount}`;
}

/**
 * Length-prefixed so no value can impersonate a delimiter and shift the
 * meaning of the fields after it.
 */
function segment(label: string, value: string): string {
  return `${label}:${value.length}:${value}`;
}

function resolvePrivacyClass(req: ChatRequest): PromptCachePrivacyClass {
  const declared = req.promptCache?.privacyClass;
  if (declared === 'zero_retention' || req.zeroDataRetentionOnly) return 'zero_retention';
  return declared ?? 'standard';
}

// Zero retention binds the provider; a Temporary Chat binds only our own
// history, so a temporary turn in a zero-retention workspace is zero retention.
export function resolvePromptCachePrivacyClass(input: {
  temporaryChat?: boolean;
  zeroDataRetentionOnly?: boolean;
}): PromptCachePrivacyClass {
  if (input.zeroDataRetentionOnly) return 'zero_retention';
  if (input.temporaryChat) return 'temporary';
  return 'standard';
}

function scopeIdentifiers(scope: PromptCacheScope | undefined): {
  organizationId: string;
  userId: string;
  workspaceId: string;
} | null {
  const organizationId = scope?.organizationId ?? '';
  const userId = scope?.userId ?? '';
  const workspaceId = scope?.workspaceId ?? '';
  if (!organizationId && !userId && !workspaceId) return null;
  return { organizationId, userId, workspaceId };
}

function unusablePlan(
  privacyClass: PromptCachePrivacyClass,
  skipReason: PromptCacheSkipReason,
): PromptCachePlan {
  return {
    cacheable: false,
    privacyClass,
    skipReason,
    retention: 'none',
    ttl: undefined,
    maxBreakpoints: 0,
  };
}

/**
 * The cache plan for one turn.
 *
 * `cacheable` answers the content-addressed caches (Anthropic's
 * `cache_control`), which are already scoped to the upstream account and only
 * need the privacy class. `keyMaterial` answers the caches that take an
 * explicit namespace key (OpenAI's `prompt_cache_key`), which additionally
 * need the tenant, and is withheld when the caller named none.
 */
export function buildPromptCachePlan(
  req: ChatRequest,
  options: PromptCachePlanOptions = {},
): PromptCachePlan {
  const privacyClass = resolvePrivacyClass(req);
  if (privacyClass === 'zero_retention' && options.zeroRetentionCaching !== true) {
    return unusablePlan(privacyClass, 'zero_data_retention');
  }

  const hasTools = (req.tools?.length ?? 0) + (req.rawVendorTools?.length ?? 0) > 0;
  const retention: PromptCacheRetention = hasTools ? 'long' : 'short';
  const ttl = retention === 'long' ? PROMPT_CACHE_TTL_LONG : undefined;
  const base = {
    cacheable: true as const,
    privacyClass,
    retention,
    ttl,
    maxBreakpoints: PROMPT_CACHE_MAX_BREAKPOINTS,
  };

  const stablePrefix = options.stablePrefix;
  if (!stablePrefix) return { ...base, skipReason: 'no_stable_prefix' };

  const identifiers = scopeIdentifiers(req.promptCache);
  if (!identifiers) return { ...base, skipReason: 'unscoped_tenant' };

  return {
    ...base,
    keyMaterial: [
      segment('v', PROMPT_CACHE_PLAN_VERSION),
      segment('org', identifiers.organizationId),
      segment('user', identifiers.userId),
      segment('ws', identifiers.workspaceId),
      segment('pv', req.promptCache?.promptVersion ?? ''),
      segment('tv', toolsetVersion(req.tools, req.rawVendorTools?.length ?? 0)),
      segment('sp', stablePrefix),
    ].join('|'),
  };
}

/**
 * Route cache classes whose cache is written only where the request marks it:
 * the provider's own explicit cache, or a gateway's cache in front of one. A
 * route of either class that sends no marker caches nothing, while routing and
 * cost ranking count on its cache.
 */
const MARKED_CACHE_CLASSES: ReadonlySet<string> = new Set([
  'provider_explicit_prompt_cache',
  'gateway_prompt_cache',
]);

export interface RouteCacheRecord {
  provider: string;
  providerModelId: string;
  cacheClass: string;
}

/** Every registry route of a provider with the upstream id it sends and its cache class. */
export function listRouteCacheClasses(provider: string): RouteCacheRecord[] {
  return Object.values(
    modelRegistry.routes as unknown as Readonly<Record<string, RouteCacheRecord>>,
  )
    .filter((route) => route.provider === provider)
    .map(({ providerModelId, cacheClass }) => ({ provider, providerModelId, cacheClass }));
}

/**
 * Whether the registry route that sends `upstreamModelId` through `provider`
 * caches only behind request markers. A gateway adapter sees the upstream id,
 * not the route, so the route is found by both.
 */
export function routeCachesOnlyWhenMarked(provider: string, upstreamModelId: string): boolean {
  return listRouteCacheClasses(provider).some(
    (route) =>
      route.providerModelId === upstreamModelId && MARKED_CACHE_CLASSES.has(route.cacheClass),
  );
}

export { PROMPT_CACHE_MAX_BREAKPOINTS, PROMPT_CACHE_PLAN_VERSION };
