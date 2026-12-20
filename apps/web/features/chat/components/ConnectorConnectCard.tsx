'use client';

import { useMemo } from 'react';
import {
  ConnectorConnectCard as SharedConnectorConnectCard,
  type ConnectorConnectCardProps,
} from '@agiworkforce/unified-chat';

import { useRequestedConnectorPermissions } from '@/features/connectors/hooks/use-connectors';

export type { ConnectorConnectCardProps };

/**
 * The card's "This will request" list arrives with the tool failure and can
 * carry scopes a provider's challenge named, which the Reconnect link never
 * asks for. On web the list is replaced by the scopes the connector's
 * authorize request really carries, as GET /api/connectors reports them, and
 * left empty until it does: provider text is never shown as what will be asked.
 */
export function ConnectorConnectCard({ request, ...rest }: ConnectorConnectCardProps) {
  const requestedPermissions = useRequestedConnectorPermissions(request.connectUrl !== null);
  const requested = requestedPermissions?.[request.connectorId];
  const shown = useMemo(
    () => ({
      ...request,
      scopes: requested ? requested.map((permission) => permission.scope) : [],
    }),
    [request, requested],
  );
  return <SharedConnectorConnectCard request={shown} {...rest} />;
}
