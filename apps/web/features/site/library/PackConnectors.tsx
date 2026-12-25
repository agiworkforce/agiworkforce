'use client';

import { OfficialConnectorLogo } from '@/features/connectors/components/OfficialConnectorLogo';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import styles from './plugins.module.css';

const BY_ID = new Map(CONNECTORS.map((connector) => [connector.id, connector]));

/** The apps a pack asks for, by their own logos. */
export function PackConnectors({ connectorIds }: { connectorIds: readonly string[] }) {
  const connectors = connectorIds.flatMap((id) => BY_ID.get(id) ?? []);
  if (connectors.length === 0) return null;
  return (
    <ul className={styles['connectors']} role="list" aria-label="Connectors it asks for">
      {connectors.map((connector) => (
        <li key={connector.id}>
          <OfficialConnectorLogo connector={connector} className="h-9 w-9 rounded-[10px]" />
          <span className="sr-only">{connector.name}</span>
        </li>
      ))}
    </ul>
  );
}
