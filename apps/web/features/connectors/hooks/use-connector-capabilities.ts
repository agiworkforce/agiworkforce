'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectorCapabilityCatalogSchema,
  connectorCapabilitiesPath,
  type ConnectorCapabilityCatalog,
} from '@agiworkforce/cloud-contracts';

import {
  CONNECTOR_NEEDS_UPDATE_COPY,
  CONNECTOR_NEEDS_UPDATE_REASON,
} from '@/lib/connectors/mcp-endpoint-failure';
import { toUserMessage } from '@/lib/user-error-message';

const CACHE_TTL_MS = 30_000;

/** The server answered and refused the protocol for good, so a retry cannot help. */
class ConnectorNeedsUpdateResponse extends Error {
  constructor() {
    super(CONNECTOR_NEEDS_UPDATE_COPY);
    this.name = 'ConnectorNeedsUpdateResponse';
  }
}

async function discoveryFailure(response: Response): Promise<Error> {
  let reason: unknown;
  try {
    const body = (await response.json()) as { error?: { details?: { reason?: unknown } } } | null;
    reason = body?.error?.details?.reason;
  } catch {
    reason = undefined;
  }
  return reason === CONNECTOR_NEEDS_UPDATE_REASON
    ? new ConnectorNeedsUpdateResponse()
    : new Error(`Capability discovery failed (${response.status})`);
}
const cache = new Map<string, { value: ConnectorCapabilityCatalog; fetchedAt: number }>();
const inFlight = new Map<string, Promise<ConnectorCapabilityCatalog>>();
let generation = 0;

async function fetchCatalog(connectorRef: string): Promise<ConnectorCapabilityCatalog> {
  const cached = cache.get(connectorRef);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.value;
  const pending = inFlight.get(connectorRef);
  if (pending) return pending;

  const requestGeneration = generation;
  const request = fetch(connectorCapabilitiesPath(connectorRef), {
    credentials: 'include',
    cache: 'no-store',
  })
    .then(async (response) => {
      if (!response.ok) throw await discoveryFailure(response);
      const parsed = ConnectorCapabilityCatalogSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error('Capability discovery returned invalid data');
      if (requestGeneration !== generation) return fetchCatalog(connectorRef);
      cache.set(connectorRef, { value: parsed.data, fetchedAt: Date.now() });
      return parsed.data;
    })
    .finally(() => {
      if (inFlight.get(connectorRef) === request) inFlight.delete(connectorRef);
    });
  inFlight.set(connectorRef, request);
  return request;
}

export function invalidateConnectorCapabilityCatalog(connectorRef?: string): void {
  if (connectorRef) cache.delete(connectorRef);
  else cache.clear();
  generation += 1;
  inFlight.clear();
}

/**
 * `revision` names the grant the catalog was read under, such as its scopes; when it changes
 * the cached catalog is dropped, so a reconnect that added a permission shows at once.
 */
export function useConnectorCapabilities(
  connectorRef: string | null,
  enabled = true,
  revision?: string,
) {
  const [catalog, setCatalog] = useState<ConnectorCapabilityCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const readRevision = useRef(revision);

  useEffect(() => {
    let cancelled = false;
    if (readRevision.current !== revision) {
      readRevision.current = revision;
      if (connectorRef) invalidateConnectorCapabilityCatalog(connectorRef);
    }
    if (!enabled || !connectorRef) {
      setCatalog(null);
      setLoading(false);
      setError(null);
      setNeedsUpdate(false);
      return () => {
        cancelled = true;
      };
    }
    setLoading(true);
    setError(null);
    setNeedsUpdate(false);
    void fetchCatalog(connectorRef)
      .then((value) => {
        if (!cancelled) setCatalog(value);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setCatalog(null);
          setNeedsUpdate(reason instanceof ConnectorNeedsUpdateResponse);
          setError(toUserMessage(reason, 'Capability discovery failed'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, connectorRef, enabled, revision]);

  const retry = useCallback(() => {
    if (connectorRef) invalidateConnectorCapabilityCatalog(connectorRef);
    setAttempt((value) => value + 1);
  }, [connectorRef]);

  return { catalog, loading, error, needsUpdate, retry };
}
