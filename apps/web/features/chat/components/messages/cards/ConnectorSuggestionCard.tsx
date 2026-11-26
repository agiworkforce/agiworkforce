'use client';

import { useMemo } from 'react';

import { OfficialConnectorLogo } from '@/features/connectors/components/OfficialConnectorLogo';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { useConnectors } from '@/features/connectors/hooks/use-connectors';

/**
 * Offered under a reply to a question about the user's own schedule, mail or
 * files when the app that would answer it is not connected, so the next step
 * is one click in the chat rather than a trip to Settings. Apps already
 * connected, or not available to this account, are left out; with none left
 * the card does not render.
 */
export function ConnectorSuggestionCard({ connectorIds }: { connectorIds: readonly string[] }) {
  const { connectedIds, availableIds, loading, error, mutatingIds, connect } = useConnectors();

  const offered = useMemo(
    () =>
      connectorIds
        .map((id) => CONNECTORS.find((connector) => connector.id === id))
        .filter(
          (connector): connector is (typeof CONNECTORS)[number] =>
            connector !== undefined &&
            availableIds.has(connector.id) &&
            !connectedIds.has(connector.id),
        ),
    [availableIds, connectedIds, connectorIds],
  );

  if (loading || error || offered.length === 0) return null;

  return (
    <section
      aria-label="Connect an app to answer this"
      data-testid="connector-suggestion-card"
      className="my-3 max-w-md rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] p-3"
    >
      <p className="mb-2 text-xs font-medium text-[color:var(--chat-text-muted)]">
        Connect to answer from your own data
      </p>
      <ul className="flex flex-col gap-1.5">
        {offered.map((connector) => {
          const busy = mutatingIds.has(connector.id);
          return (
            <li key={connector.id} className="flex items-center gap-2.5">
              <OfficialConnectorLogo
                connector={connector}
                className="h-7 w-7 shrink-0 rounded-md shadow-none [&>img]:max-h-4 [&>img]:max-w-4 [&>svg]:h-4 [&>svg]:w-4"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-[color:var(--chat-text-primary)]">
                  {connector.name}
                </span>
                <span className="block truncate text-xs text-[color:var(--chat-text-muted)]">
                  {connector.capabilitySummary}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void connect(connector.id, connector.authType);
                }}
                className="shrink-0 rounded-md border border-[var(--chat-border)] px-3 py-1 text-sm font-medium text-[color:var(--chat-text-primary)] transition-colors hover:bg-[var(--chat-border)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:opacity-60 pointer-coarse:min-h-11"
              >
                {busy ? 'Connecting…' : 'Connect'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
