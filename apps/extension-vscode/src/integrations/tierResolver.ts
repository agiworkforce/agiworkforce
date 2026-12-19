import * as vscode from 'vscode';
import {
  EffectiveCapabilityDocumentSchema,
  type EffectiveCapabilityDocumentWire,
} from '@agiworkforce/cloud-contracts';
import {
  parseBillingPlanTier,
  resolveCapabilityDocumentDecision,
  type CapabilityDecision,
  type PlatformCapability,
  type UIPlanTier,
} from '@agiworkforce/types';
import { fetchTierInfo, getAccountAuthState, type TierInfo } from '../utils/api';
import { onAccountTierMayHaveChanged } from './tierRevalidation';

/**
 * Local alias for the canonical {@link UIPlanTier} from `@agiworkforce/types`.
 * Re-exported so existing call sites can keep `import type { Tier }` working.
 */
export type Tier = UIPlanTier;

const VALID_TIERS: ReadonlySet<string> = new Set<UIPlanTier>([
  'local',
  'byok',
  'free',
  'basic',
  'premium',
  'max',
  'ultra',
  'team',
  'team_premium',
  'enterprise',
]);

export function coerceTier(raw: string | undefined): Tier | undefined {
  if (raw === undefined) return undefined;
  if (raw.trim().toLowerCase() === 'local') return 'local';
  const parsed = parseBillingPlanTier(raw);
  return parsed.status === 'plan' && VALID_TIERS.has(parsed.plan)
    ? (parsed.plan as Tier)
    : undefined;
}

const CACHED_TIER_KEY = 'tierStatus.cachedTier';
const CACHED_AT_KEY = 'tierStatus.cachedAtMs';
const CAPABILITY_DOCUMENT_KEY = 'tierStatus.capabilityDocument';

/**
 * Matches the CLI's own tier cache (`apps/cli/src/tier_cache.rs`), so a plan
 * change reaches both surfaces inside the same window.
 */
export const TIER_CACHE_TTL_MS = 300_000;

export type AccountTierLoader = (secrets: vscode.SecretStorage) => Promise<TierInfo | undefined>;

function cachedAtMs(context: vscode.ExtensionContext): number {
  const stored = context.globalState.get<number>(CACHED_AT_KEY);
  return typeof stored === 'number' && Number.isFinite(stored) ? stored : 0;
}

export function isAccountTierStale(context: vscode.ExtensionContext): boolean {
  return Date.now() - cachedAtMs(context) >= TIER_CACHE_TTL_MS;
}

/** Drops the freshness stamp, not the tier: the next read revalidates. */
export async function markAccountTierStale(context: vscode.ExtensionContext): Promise<void> {
  if (cachedAtMs(context) !== 0) await context.globalState.update(CACHED_AT_KEY, undefined);
}

/**
 * A plan bought or changed in the browser is checked when the person comes back
 * to the editor, at most this often, so the editor follows the backend without a
 * reload and without polling.
 */
export const FOCUS_REVALIDATION_AFTER_MS = 30_000;

const accountTierChanged = new vscode.EventEmitter<Tier | undefined>();

/**
 * Fires with the new tier whenever the cached plan tier changes (or is cleared),
 * so surfaces that show the plan (the sidebar header, the model picker) redraw
 * from the backend's answer instead of keeping the one they started with.
 */
export const onDidChangeAccountTier = accountTierChanged.event;

export function watchAccountTierInvalidation(
  context: vscode.ExtensionContext,
  loadTier: AccountTierLoader = fetchTierInfo,
): void {
  onAccountTierMayHaveChanged(() => {
    void markAccountTierStale(context);
  });
  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((state) => {
      if (!state.focused) return;
      if (Date.now() - cachedAtMs(context) < FOCUS_REVALIDATION_AFTER_MS) return;
      void markAccountTierStale(context)
        .then(() => revalidateAccountTier(context, loadTier))
        .catch(() => undefined);
    }),
  );
}

const inFlight = new WeakMap<vscode.ExtensionContext, Promise<Tier | undefined>>();

/**
 * Re-reads the account tier when the cache has aged past the TTL.
 *
 * Unlike {@link refreshAccountTierCache}, an unreachable account API leaves the
 * cached tier in place: an offline editor must keep working at the plan the
 * user last verified, and the stamp stays stale so the next read retries.
 */
export async function revalidateAccountTier(
  context: vscode.ExtensionContext,
  loadTier: AccountTierLoader = fetchTierInfo,
): Promise<Tier | undefined> {
  const cached = coerceTier(context.globalState.get<string>(CACHED_TIER_KEY));
  if (!isAccountTierStale(context)) return cached;

  const pending = inFlight.get(context);
  if (pending) return pending;

  const run = (async (): Promise<Tier | undefined> => {
    let tierInfo: TierInfo | undefined;
    try {
      tierInfo = await loadTier(context.secrets);
    } catch {
      tierInfo = undefined;
    }
    const tier = coerceTier(tierInfo?.tier);
    if (tier === undefined) return cached;
    await writeAccountTier(context, tier);
    return tier;
  })().finally(() => inFlight.delete(context));

  inFlight.set(context, run);
  return run;
}

async function writeAccountTier(context: vscode.ExtensionContext, tier: Tier): Promise<void> {
  const updates: Thenable<void>[] = [];
  const changed = context.globalState.get<string>(CACHED_TIER_KEY) !== tier;
  if (changed) {
    updates.push(context.globalState.update(CACHED_TIER_KEY, tier));
  }
  updates.push(context.globalState.update(CACHED_AT_KEY, Date.now()));
  await Promise.all(updates);
  if (changed) accountTierChanged.fire(tier);
}

export function cachedAccountTier(context: vscode.ExtensionContext): Tier | undefined {
  return coerceTier(context.globalState.get<string>(CACHED_TIER_KEY));
}

/**
 * Records the tier that a successful `GET /api/me` already reported, so the
 * account read the extension performs anyway doubles as the revalidation and
 * a plan change never waits for the TTL.
 */
export async function recordAccountIdentityTier(
  context: vscode.ExtensionContext,
  rawTier: string | undefined,
  capabilityDocument?: EffectiveCapabilityDocumentWire | null,
): Promise<Tier | undefined> {
  if (capabilityDocument !== undefined) {
    await context.globalState.update(CAPABILITY_DOCUMENT_KEY, capabilityDocument ?? undefined);
  }
  const tier = coerceTier(rawTier);
  if (tier === undefined) return undefined;
  await writeAccountTier(context, tier);
  return tier;
}

/**
 * What the server decided this account may do, from the capability document
 * the last `GET /api/me` carried. `null` when no document is held, and the
 * caller keeps its own behaviour.
 */
export function accountCapabilityDecision(
  context: vscode.ExtensionContext,
  capability: PlatformCapability,
): CapabilityDecision | null {
  const stored = EffectiveCapabilityDocumentSchema.safeParse(
    context.globalState.get<unknown>(CAPABILITY_DOCUMENT_KEY),
  );
  return stored.success ? resolveCapabilityDocumentDecision(stored.data, capability) : null;
}

export async function clearAccountTierCache(context: vscode.ExtensionContext): Promise<void> {
  const updates: Thenable<void>[] = [];
  const hadTier = context.globalState.get<string>(CACHED_TIER_KEY) !== undefined;
  if (hadTier) {
    updates.push(context.globalState.update(CACHED_TIER_KEY, undefined));
  }
  if (context.globalState.get<unknown>(CAPABILITY_DOCUMENT_KEY) !== undefined) {
    updates.push(context.globalState.update(CAPABILITY_DOCUMENT_KEY, undefined));
  }
  if (cachedAtMs(context) !== 0) updates.push(context.globalState.update(CACHED_AT_KEY, undefined));
  await Promise.all(updates);
  if (hadTier) accountTierChanged.fire(undefined);
}

/**
 * A failed read keeps the cached tier while the account session is still held:
 * an outage, a lockdown or a policy refusal says nothing about the plan, and
 * only a signed-out or expired session means the tier no longer belongs here.
 */
export async function refreshAccountTierCache(
  context: vscode.ExtensionContext,
  loadTier: AccountTierLoader = fetchTierInfo,
): Promise<Tier | undefined> {
  let tierInfo: TierInfo | undefined;
  try {
    tierInfo = await loadTier(context.secrets);
  } catch {
    tierInfo = undefined;
  }
  const tier = coerceTier(tierInfo?.tier);
  if (tier === undefined) {
    if ((await getAccountAuthState(context.secrets)).status === 'signed-in') {
      await markAccountTierStale(context);
      return coerceTier(context.globalState.get<string>(CACHED_TIER_KEY));
    }
    await clearAccountTierCache(context);
    return undefined;
  }

  await writeAccountTier(context, tier);
  return tier;
}

/**
 * Cached tier for callers that cannot await, currently the webview HTML
 * builders; it starts a background revalidation and returns what is cached.
 */
export function resolveTierSync(context: vscode.ExtensionContext): Tier {
  void revalidateAccountTier(context).catch(() => undefined);
  return coerceTier(context.globalState.get<string>(CACHED_TIER_KEY)) ?? 'byok';
}

/**
 * Resolve the current subscription tier.
 *
 * @param context - ExtensionContext used to read cached globalState tier.
 */
export async function resolveTier(
  context: vscode.ExtensionContext,
  loadTier: AccountTierLoader = fetchTierInfo,
): Promise<Tier> {
  return (await revalidateAccountTier(context, loadTier)) ?? 'byok';
}
