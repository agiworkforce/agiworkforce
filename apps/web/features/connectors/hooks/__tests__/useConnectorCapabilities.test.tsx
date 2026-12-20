import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  invalidateConnectorCapabilityCatalog,
  useConnectorCapabilities,
} from '../use-connector-capabilities';

function catalog(label: string) {
  return {
    connectorId: 'shared-ref',
    connectorLabel: label,
    source: 'oauth' as const,
    generatedAt: Date.now(),
    protocolEra: 'modern' as const,
    capabilityKeys: [],
    tasksSupported: false,
    tools: [],
    resources: [],
    resourceTemplates: [],
    prompts: [],
    apps: [],
    discoveryErrors: [],
  };
}

describe('connector capability cache isolation', () => {
  beforeEach(() => {
    invalidateConnectorCapabilityCatalog();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not let a response from the previous account refill the cleared cache', async () => {
    let releaseFirst!: (value: unknown) => void;
    const firstBody = new Promise((resolve) => {
      releaseFirst = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: () => firstBody })
      .mockResolvedValueOnce({ ok: true, json: async () => catalog('Second account') });
    vi.stubGlobal('fetch', fetchMock);

    const first = renderHook(() => useConnectorCapabilities('shared-ref'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    act(() => invalidateConnectorCapabilityCatalog());
    await act(async () => {
      releaseFirst(catalog('First account'));
      await Promise.resolve();
    });
    first.unmount();

    const second = renderHook(() => useConnectorCapabilities('shared-ref'));
    await waitFor(() =>
      expect(second.result.current.catalog?.connectorLabel).toBe('Second account'),
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never delivers the previous account’s catalog to a panel that stays mounted', async () => {
    let releaseFirst!: (value: unknown) => void;
    const firstBody = new Promise((resolve) => {
      releaseFirst = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: () => firstBody })
      .mockResolvedValueOnce({ ok: true, json: async () => catalog('Second account') });
    vi.stubGlobal('fetch', fetchMock);

    const panel = renderHook(() => useConnectorCapabilities('shared-ref'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    act(() => invalidateConnectorCapabilityCatalog());
    await act(async () => {
      releaseFirst(catalog('First account'));
    });

    await waitFor(() =>
      expect(panel.result.current.catalog?.connectorLabel).toBe('Second account'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// WEB-CONNECTOR-PAGE-LISTS-WITHHELD-TOOLS-01
describe('connector capability cache across a reconnect', () => {
  beforeEach(() => {
    invalidateConnectorCapabilityCatalog();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the catalog again when the grant changes, and not before', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => catalog('Before reconnect') })
      .mockResolvedValueOnce({ ok: true, json: async () => catalog('After reconnect') });
    vi.stubGlobal('fetch', fetchMock);

    const view = renderHook(
      ({ revision }: { revision: string }) =>
        useConnectorCapabilities('shared-ref', true, revision),
      { initialProps: { revision: 'gmail.readonly' } },
    );
    await waitFor(() =>
      expect(view.result.current.catalog?.connectorLabel).toBe('Before reconnect'),
    );

    view.rerender({ revision: 'gmail.readonly' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    view.rerender({ revision: 'gmail.readonly gmail.compose' });
    await waitFor(() =>
      expect(view.result.current.catalog?.connectorLabel).toBe('After reconnect'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// CONNECTOR-RETIRED-ENDPOINT-SAID-TEMPORARY-01
describe('connector capability discovery that the server refused for good', () => {
  beforeEach(() => {
    invalidateConnectorCapabilityCatalog();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says the connector needs an update when the route names that reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => ({
          error: {
            code: 'CAPABILITY_UNAVAILABLE',
            message: 'Datadog changed how it connects.',
            details: { reason: 'connector_needs_update' },
          },
        }),
      }),
    );

    const view = renderHook(() => useConnectorCapabilities('retired-ref'));

    await waitFor(() => expect(view.result.current.error).not.toBeNull());
    expect(view.result.current.needsUpdate).toBe(true);
    expect(view.result.current.catalog).toBeNull();
  });

  it('keeps an outage, or an unreadable error body, as a plain failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          json: async () => ({ error: { code: 'SERVICE_UNAVAILABLE', message: 'later' } }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 502,
          json: async () => {
            throw new SyntaxError('not json');
          },
        }),
    );

    const outage = renderHook(() => useConnectorCapabilities('busy-ref'));
    await waitFor(() => expect(outage.result.current.error).not.toBeNull());
    expect(outage.result.current.needsUpdate).toBe(false);

    const garbled = renderHook(() => useConnectorCapabilities('garbled-ref'));
    await waitFor(() => expect(garbled.result.current.error).not.toBeNull());
    expect(garbled.result.current.needsUpdate).toBe(false);
  });
});
