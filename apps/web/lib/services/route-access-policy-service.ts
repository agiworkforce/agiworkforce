import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { RouteAccessPolicy } from '@agiworkforce/routing';

import { readModelPolicy } from './model-policy-service';
import { readMemberInferenceRestrictions } from './organization-policy-gate';

const NO_MODEL_LISTS: RouteAccessPolicy = {
  allowedProviders: [],
  blockedProviders: [],
  allowedModels: [],
  blockedModels: [],
};

/**
 * The route policy that binds one member's request: the organisation's model
 * policy plus the inference block (developer, operator, gateway, processing
 * and storage location) after every layer that applies to the member has
 * narrowed it. One read serves admission, Auto ranking, every failover hop
 * and the downgrade, because all of them carry this object in the turn's
 * policy snapshot.
 *
 * `null` means ungoverned: no model policy row and no inference restriction.
 * Either read failing throws, so the caller refuses the request.
 */
export async function readRouteAccessPolicy(
  db: DatabaseAdapter,
  organizationId: string,
  userId: string,
): Promise<RouteAccessPolicy | null> {
  const [modelPolicy, inference] = await Promise.all([
    readModelPolicy(db, organizationId),
    readMemberInferenceRestrictions(db, organizationId, userId),
  ]);
  if (!modelPolicy && !inference) return null;
  return { ...(modelPolicy ?? NO_MODEL_LISTS), inference };
}
