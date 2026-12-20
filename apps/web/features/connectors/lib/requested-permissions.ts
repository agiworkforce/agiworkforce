import { z } from 'zod';
import {
  ListConnectorsResponseSchema,
  type ListConnectorsResponse,
} from '@agiworkforce/cloud-contracts';

/**
 * What each connector's authorize request will really carry, in plain
 * language, keyed by connector id. A connector with no entry discovers its
 * scopes at connect time, so nothing can be listed for it in advance.
 */
export type RequestedConnectorPermissions = NonNullable<
  ListConnectorsResponse['requestedPermissions']
>;

export const RequestedConnectorPermissionsSchema =
  ListConnectorsResponseSchema.shape.requestedPermissions.unwrap();

const RequestedPermissionsBodySchema = z.object({
  requestedPermissions: RequestedConnectorPermissionsSchema,
});

/** The requested permissions a connectors response carries, or null when it carries none. */
export function readRequestedPermissions(body: unknown): RequestedConnectorPermissions | null {
  const parsed = RequestedPermissionsBodySchema.safeParse(body);
  return parsed.success ? parsed.data.requestedPermissions : null;
}
