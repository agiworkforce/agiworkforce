'use client';

import { cn } from '@shared/lib/utils';
import {
  CONNECTOR_ACCESS_PENDING_NOTE,
  connectorAccessSentence,
  type ConnectorGrantedPermission,
} from '@agiworkforce/cloud-contracts';
import { getConnectorCapability } from '@/lib/connectors/catalog';
import { describeGrantedConnectorScopes } from '@/lib/connectors/scope-descriptions';

const ACCESS_BADGE_LABEL: Record<'read' | 'write', string> = { read: 'Read', write: 'Write' };

const ACCESS_BADGE_CLASS: Record<'read' | 'write', string> = {
  read: 'border-border text-muted-foreground',
  write: 'border-warning-fill/40 text-warning-text',
};

function AccessExplanation({ connectorId, pending }: { connectorId: string; pending: boolean }) {
  const riskClass = getConnectorCapability(connectorId)?.riskClass;
  return (
    <div
      className="space-y-1 rounded-lg border border-border/80 p-3 text-xs text-muted-foreground"
      aria-label="What this connector can do"
    >
      <p>{connectorAccessSentence(riskClass)}</p>
      {pending ? <p>{CONNECTOR_ACCESS_PENDING_NOTE}</p> : null}
    </div>
  );
}

/**
 * What connecting asks the provider for. Only `requested`, the permissions the
 * authorize request will really carry, is listed: the connector's declared
 * permissions can name more than the request asks for. Without it the list is
 * left out and the provider's own consent screen is named as the full list.
 */
export function ConnectorScopeList({
  connectorId,
  requested,
}: {
  connectorId: string;
  requested?: readonly ConnectorGrantedPermission[] | null;
}) {
  if (!requested) return <AccessExplanation connectorId={connectorId} pending />;

  if (requested.length === 0) {
    return (
      <div
        className="rounded-lg border border-border/80 p-3 text-xs text-muted-foreground"
        aria-label="Permissions requested"
      >
        This provider does not use OAuth scopes. Capabilities are set on its own side, not requested
        here.
      </div>
    );
  }

  return (
    <div
      className="space-y-1.5 rounded-lg border border-border/80 p-3"
      aria-label="Permissions requested"
    >
      <h4 className="text-xs font-semibold text-foreground">Permissions requested</h4>
      <ul className="space-y-1.5">
        {requested.map((entry) => (
          <li key={entry.scope} className="flex items-start justify-between gap-2 text-xs">
            <span className="text-muted-foreground">{entry.sentence}</span>
            <span
              className={cn(
                'shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium',
                ACCESS_BADGE_CLASS[entry.access],
              )}
            >
              {ACCESS_BADGE_LABEL[entry.access]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ConnectorGrantedScopeList({ scopes }: { scopes: readonly string[] }) {
  if (scopes.length === 0) return null;
  return (
    <div
      className="space-y-1.5 rounded-lg border border-border/80 p-3"
      aria-label="Permissions granted"
    >
      <h4 className="text-xs font-semibold text-foreground">Permissions granted</h4>
      <ul className="space-y-1.5">
        {describeGrantedConnectorScopes(scopes).map((entry) => (
          <li key={entry.scope} className="flex items-start justify-between gap-2 text-xs">
            <span className="text-muted-foreground">{entry.sentence}</span>
            <span
              className={cn(
                'shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium',
                ACCESS_BADGE_CLASS[entry.access],
              )}
            >
              {ACCESS_BADGE_LABEL[entry.access]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
