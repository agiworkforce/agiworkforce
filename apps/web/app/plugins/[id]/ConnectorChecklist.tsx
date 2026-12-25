'use client';

import Link from 'next/link';
import { CheckCircle2, Circle, Lock } from 'lucide-react';
import {
  CONNECTOR_RELEASE_STATE,
  CONNECTORS_COMING_SOON_LABEL,
  connectorReleased,
  connectorsAvailabilityNote,
  connectorsReleased,
  type ConnectorReleaseState,
} from '@agiworkforce/types';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { OfficialConnectorLogo } from '@/features/connectors/components/OfficialConnectorLogo';
import { useConnectors } from '@/features/connectors/hooks/use-connectors';
import styles from '@/features/site/library/plugins.module.css';

const CONNECTORS_BY_ID = new Map(CONNECTORS.map((connector) => [connector.id, connector]));

const STATUS_UNREADABLE_COPY =
  'Your connections could not be read just now, so this list shows what the pack needs rather than what you have already connected.';

const LIST_LABEL = 'Required connectors';
const ICON_CLASS = 'h-4 w-4 shrink-0';

function ConnectorIdentity({ connectorId }: { connectorId: string }) {
  const connector = CONNECTORS_BY_ID.get(connectorId);
  return (
    <>
      {connector ? (
        <OfficialConnectorLogo connector={connector} className="h-6 w-6 rounded-md" />
      ) : null}
      <span>{connector?.name ?? connectorId}</span>
    </>
  );
}

function LockedRow({ connectorId }: { connectorId: string }) {
  return (
    <li>
      <span>
        <Lock className={ICON_CLASS} aria-hidden="true" />
        <ConnectorIdentity connectorId={connectorId} />
      </span>
      <span>{CONNECTORS_COMING_SOON_LABEL}</span>
    </li>
  );
}

function LiveRow({
  connectorId,
  connected,
  loading,
}: {
  connectorId: string;
  connected: boolean;
  loading: boolean;
}) {
  return (
    <li>
      <span>
        {connected ? (
          <CheckCircle2 className={ICON_CLASS} aria-hidden="true" />
        ) : (
          <Circle className={ICON_CLASS} aria-hidden="true" />
        )}
        <ConnectorIdentity connectorId={connectorId} />
      </span>
      <span>
        {loading ? 'Checking…' : connected ? 'Connected' : <Link href="/connectors">Connect</Link>}
      </span>
    </li>
  );
}

function ReleaseNote({ note }: { note: string }) {
  return note ? <p>{note}</p> : null;
}

function LockedConnectorList({ connectorIds, note }: { connectorIds: string[]; note: string }) {
  return (
    <>
      <ReleaseNote note={note} />
      <ul className={styles['record']} data-wide="" role="list" aria-label={LIST_LABEL}>
        {connectorIds.map((connectorId) => (
          <LockedRow key={connectorId} connectorId={connectorId} />
        ))}
      </ul>
    </>
  );
}

function LiveConnectorChecklist({
  connectorIds,
  lockedIds,
  note,
}: {
  connectorIds: string[];
  lockedIds: ReadonlySet<string>;
  note: string;
}) {
  const { connectedIds, loading: connectorsLoading, error } = useConnectors();

  return (
    <>
      {error ? <p role="status">{STATUS_UNREADABLE_COPY}</p> : null}
      <ReleaseNote note={note} />
      <ul className={styles['record']} data-wide="" role="list" aria-label={LIST_LABEL}>
        {connectorIds.map((connectorId) =>
          lockedIds.has(connectorId) ? (
            <LockedRow key={connectorId} connectorId={connectorId} />
          ) : (
            <LiveRow
              key={connectorId}
              connectorId={connectorId}
              connected={!connectorsLoading && connectedIds.has(connectorId)}
              loading={connectorsLoading}
            />
          ),
        )}
      </ul>
    </>
  );
}

/**
 * A connector the plugin needs is offered a Connect link once that connector is released, and
 * shown as coming soon until then, so a plugin whose connectors are partly open says which.
 */
export function ConnectorChecklist({
  connectorIds,
  releaseState = CONNECTOR_RELEASE_STATE,
}: {
  connectorIds: string[];
  releaseState?: ConnectorReleaseState;
}) {
  if (connectorIds.length === 0) {
    return <p>This plugin does not require any connectors.</p>;
  }
  const lockedIds = new Set(
    connectorsReleased(releaseState)
      ? []
      : connectorIds.filter((connectorId) => !connectorReleased(connectorId)),
  );
  const note = lockedIds.size > 0 ? connectorsAvailabilityNote(releaseState) : '';
  return lockedIds.size === connectorIds.length ? (
    <LockedConnectorList connectorIds={connectorIds} note={note} />
  ) : (
    <LiveConnectorChecklist connectorIds={connectorIds} lockedIds={lockedIds} note={note} />
  );
}
