import { z } from 'zod';
import {
  ConnectorGrantedPermissionSchema,
  type ConnectorGrantedPermission,
} from '@agiworkforce/cloud-contracts';

/**
 * What a connector's authorize request will really carry, described in plain
 * language, keyed by connector id. GET /api/connectors is gaining it as
 * `requestedPermissions`, shaped like a connection's `grantedPermissions`.
 * Declared here until that field lands in the shared contract; the client
 * treats it as optional and shows no permission list when it is absent.
 */
export type RequestedConnectorPermissions = Readonly<
  Record<string, readonly ConnectorGrantedPermission[]>
>;

export const RequestedConnectorPermissionsSchema = z.record(
  z.string(),
  z.array(ConnectorGrantedPermissionSchema),
);

const RequestedPermissionsBodySchema = z.object({
  requestedPermissions: RequestedConnectorPermissionsSchema,
});

/** The requested permissions a connectors response carries, or null when it carries none. */
export function readRequestedPermissions(body: unknown): RequestedConnectorPermissions | null {
  const parsed = RequestedPermissionsBodySchema.safeParse(body);
  return parsed.success ? parsed.data.requestedPermissions : null;
}
