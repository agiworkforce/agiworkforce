import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MeRoutingPreferencesSchema } from '@agiworkforce/cloud-contracts';
import { logger } from '@/lib/logger';

/**
 * @file The routing preferences a user saved, read where routing happens.
 *
 * `us_only` is a real provider-exclusion overlay: the policy is in
 * `routing-policies.json`, both resolvers enforce it, and TS and Rust tests
 * cover it. The routing-preferences endpoint under `me` persists the user's
 * choice. Nothing ever read it back on the chat path, so a `max` or
 * `enterprise` user who excluded those providers was still routed to them.
 *
 * The path is deliberately not written out above. `routes-without-callers`
 * scans raw file text for a route's literal URL, so naming it here would count
 * as a caller and retire a ledger entry that is still true: the route has no
 * caller, because nothing yet offers the control.
 *
 * The gap was one missing read, not a missing feature, and the shape to copy
 * was already beside it: `zeroDataRetentionOnly` is resolved from stored policy
 * in the same parallel block and threaded through
 * `buildWebCloudAutoRoutingRequest` into the resolver. This does the same for
 * the preference the user set themselves.
 *
 * Fail-open on a read failure, deliberately, and unlike the org policy gate: an
 * unreachable profile row must not stop a turn, and the consequence of missing
 * the preference is a provider the user would rather avoid, not a policy
 * breach. A workspace-level prohibition belongs in the organization policy,
 * which is fail-closed and evaluated separately.
 */
export interface UserRoutingPreferences {
  /** Exclude the providers `routing-policies.json` lists under `usOnly`. */
  usOnly: boolean;
}

export const NO_USER_ROUTING_PREFERENCES: UserRoutingPreferences = { usOnly: false };

export async function resolveUserRoutingPreferences(
  db: DatabaseAdapter,
  userId: string,
): Promise<UserRoutingPreferences> {
  if (!userId) return NO_USER_ROUTING_PREFERENCES;

  try {
    const [row] = await db.query<{ routing_preferences: unknown }>(
      'select routing_preferences from profiles where id = $1 limit 1',
      [userId],
    );
    const parsed = MeRoutingPreferencesSchema.safeParse(row?.routing_preferences ?? {});
    if (!parsed.success) return NO_USER_ROUTING_PREFERENCES;
    return { usOnly: parsed.data.us_only === true };
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error), userId },
      '[routing-preferences] read failed; routing proceeds without the user preference',
    );
    return NO_USER_ROUTING_PREFERENCES;
  }
}

export interface UserMediaModelPreferences {
  /** The saved image model id, or null for Automatic. */
  imageModel: string | null;
  /** The saved video model id, or null for Automatic. */
  videoModel: string | null;
}

/**
 * The image and video models the account chose in Settings. A read failure
 * means Automatic, like the routing overlay above: the preference picks among
 * models the plan already allows, so missing it never runs a model the plan
 * does not, and the generation is still billed as the model it runs on.
 */
export async function resolveUserMediaModelPreferences(
  db: Pick<DatabaseAdapter, 'query'>,
  userId: string,
): Promise<UserMediaModelPreferences> {
  const none: UserMediaModelPreferences = { imageModel: null, videoModel: null };
  if (!userId) return none;
  try {
    const [row] = await db.query<{ routing_preferences: unknown }>(
      'select routing_preferences from profiles where id = $1 limit 1',
      [userId],
    );
    const parsed = MeRoutingPreferencesSchema.safeParse(row?.routing_preferences ?? {});
    if (!parsed.success) return none;
    return {
      imageModel: parsed.data.image_model?.trim() || null,
      videoModel: parsed.data.video_model?.trim() || null,
    };
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error), userId },
      '[routing-preferences] media model read failed; Automatic is used',
    );
    return none;
  }
}
