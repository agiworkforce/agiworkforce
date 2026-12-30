import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { isValidElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DirectoryActionConfirmation,
  DirectoryActionNotice,
  type DirectoryMarketplaceResult,
} from '@agiworkforce/ui';

import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import type { PluginDirectoryEntry } from '@/features/plugins/server/directory/types';
import type { ManagedSkillSummary } from '@agiworkforce/cloud-contracts';

import { announceSkillCatalogChanged } from '@shared/events/skill-catalog-events';
import { useChatStore } from '@shared/stores/web-chat-store';

import { useDirectoryAdapter } from '../hooks/useDirectoryAdapter';
import {
  CONNECTOR_SHORT_LIST_NOTICE,
  DEFAULT_DIRECTORY_QUERY,
} from '../services/connectors-directory';
import { DEFAULT_PLUGIN_QUERY } from '../services/plugins-directory';

const routerPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  usePathname: () => '/chat',
}));

vi.mock('@features/skills/services/skills-catalog', () => ({
  invalidateSkillsCatalog: vi.fn(),
}));

vi.mock('@/lib/client/csrf', () => ({
  getCsrfToken: vi.fn().mockResolvedValue('token'),
}));

const askConnectorConsent = vi.hoisted(() =>
  vi.fn<(connector: { id: string; name: string }) => Promise<boolean>>(),
);
vi.mock('@/features/connectors/components/ConnectorConsentDialog', () => ({
  askConnectorConsent,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

function record(id: string, patch: Partial<DirectoryRecord> = {}): DirectoryRecord {
  return {
    id,
    name: id,
    publisher: id,
    description: `${id} description`,
    categories: ['Data'],
    remotes: [],
    authMode: 'oauth',
    connectable: 'connect',
    toolNames: [],
    repositoryUrl: null,
    version: null,
    sourceRegistry: 'mcp-registry',
    badge: 'community',
    iconUrl: null,
    monogram: id.slice(0, 2).toUpperCase(),
    documentationUrl: null,
    iconSource: 'monogram',
    brandSlug: null,
    authorName: null,
    authorUrl: null,
    websiteUrl: null,
    supportUrl: null,
    privacyPolicyUrl: null,
    ...patch,
  };
}

function page(
  entries: DirectoryRecord[],
  total: number,
  nextCursor: string | null,
  stats: Record<string, unknown> = {},
) {
  return {
    ok: true,
    json: () =>
      Promise.resolve({
        entries,
        total,
        nextCursor,
        categories: ['Data', 'Productivity'],
        stats: { totalRecords: total, ...stats },
      }),
  };
}

function credentialsResponse(connectorId: string) {
  return {
    ok: true,
    json: () =>
      Promise.resolve({
        connectorId,
        name: connectorId,
        documentationUrl: null,
        connected: false,
        headerName: 'Authorization',
        valuePrefix: 'Bearer ',
        placement: 'header',
        source: 'registry',
        description: null,
      }),
  };
}

function connectedResponse(ids: string[]) {
  return {
    ok: true,
    json: () => Promise.resolve({ connectors: ids.map((connectorId) => ({ connectorId })) }),
  };
}

function stubDirectory(pages: Record<string, ReturnType<typeof page>>, connected: string[] = []) {
  const calls: string[] = [];
  const fetchMock = vi.fn((input: string) => {
    calls.push(input);
    if (input.endsWith('/credentials')) {
      return Promise.resolve(credentialsResponse(decodeURIComponent(input.split('/')[3] ?? '')));
    }
    if (input.startsWith('/api/connectors/directory')) {
      const cursor = new URL(input, 'http://localhost').searchParams.get('cursor') ?? '';
      const response = pages[cursor];
      if (!response) return Promise.resolve({ ok: false, status: 404 });
      return Promise.resolve(response);
    }
    return Promise.resolve(connectedResponse(connected));
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

async function confirmationOf(action: () => unknown): Promise<DirectoryActionConfirmation> {
  let thrown: unknown;
  await act(async () => {
    try {
      await action();
    } catch (caught: unknown) {
      thrown = caught;
    }
  });
  expect(thrown).toBeInstanceOf(DirectoryActionConfirmation);
  return thrown as DirectoryActionConfirmation;
}

describe('useDirectoryAdapter connectors paging', () => {
  it('ranks connectors by the measured popularity it reads once', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        calls.push(input);
        if (input === '/api/connectors/directory/popularity') {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({ ranked: ['b'] }) });
        }
        if (input.startsWith('/api/connectors/directory?')) {
          return Promise.resolve(page([record('a'), record('b')], 2, null));
        }
        return Promise.resolve(connectedResponse([]));
      }),
    );
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() =>
      expect(
        result.current.connectors?.entries.map((entry) => [entry.id, entry.popularRank]),
      ).toEqual([
        ['b', 1],
        ['a', undefined],
      ]),
    );
    await act(async () => {
      await result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'x',
      });
    });
    expect(calls.filter((call) => call === '/api/connectors/directory/popularity')).toHaveLength(1);
  });

  it('fetches the first page for a query and appends the next page on load more', async () => {
    const calls = stubDirectory(
      {
        '': page([record('a'), record('b')], 3, '2'),
        '2': page([record('c')], 3, null),
      },
      ['a'],
    );
    const { result } = renderHook(() => useDirectoryAdapter());

    expect(result.current.connectors?.remote).toBe(true);
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(2));
    expect(calls[0]).toBe('/api/connectors/directory?connectableOnly=true&sort=popular&limit=100');
    expect(result.current.connectors).toMatchObject({
      hasMore: true,
      total: 3,
      countLabel: '3 connectors',
      loading: false,
    });
    expect(result.current.connectors?.entries[0]).toMatchObject({ id: 'a', installed: true });
    expect(result.current.connectors?.filterGroups?.map((group) => group.id)).toEqual([
      'connection',
      'type',
      'category',
    ]);
    expect(result.current.connectors?.filterGroups?.[2]?.options.map((o) => o.value)).toEqual([
      'Data',
      'Productivity',
    ]);

    await act(async () => {
      await result.current.loadMore?.('connectors');
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(3));
    expect(calls.some((call) => call.includes('cursor=2'))).toBe(true);
    expect(result.current.connectors?.hasMore).toBe(false);
    expect(result.current.connectors?.loadingMore).toBe(false);
  });

  it('pins a connected registry connector the first page did not carry', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn((input: string) => {
      calls.push(input);
      if (input === '/api/connectors/directory/acme/learn') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ entry: record('acme/learn') }),
        });
      }
      if (input.startsWith('/api/connectors/directory')) {
        return Promise.resolve(page([record('a')], 1, null));
      }
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            connectors: [{ connectorId: 'acme/learn', directoryId: 'acme/learn' }],
          }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(2));
    expect(result.current.connectors?.entries[0]).toMatchObject({
      id: 'acme/learn',
      installed: true,
    });

    await act(async () => {
      await result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'a',
      });
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));
    expect(calls.filter((call) => call === '/api/connectors/directory/acme/learn')).toHaveLength(1);
  });

  it('sends the search, tab and toggle as api parameters and replaces the page', async () => {
    const calls = stubDirectory({
      '': page([record('a')], 1, null),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'mail',
        selection: { type: ['community'] },
        toggles: { 'include-local': true },
      });
    });
    expect(calls[0]).toBe(
      '/api/connectors/directory?search=mail&badge=community&sort=popular&limit=100',
    );
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));
  });

  it('collapses an identical query that is already in flight into one request', async () => {
    const calls = stubDirectory({ '': page([record('a')], 1, null) });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await Promise.all([
        result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY),
        result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY),
      ]);
    });
    expect(calls.filter((call) => call.startsWith('/api/connectors/directory?'))).toHaveLength(1);
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));
  });

  it('keeps only the latest response when queries overlap', async () => {
    let resolveFirst: ((value: ReturnType<typeof page>) => void) | null = null;
    const first = new Promise<ReturnType<typeof page>>((resolve) => {
      resolveFirst = resolve;
    });
    const fetchMock = vi.fn((input: string) => {
      if (input.startsWith('/api/connectors/directory')) {
        if (input.includes('search=slow')) return first;
        return Promise.resolve(page([record('fast')], 1, null));
      }
      return Promise.resolve(connectedResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter());

    let slow: Promise<void> | void;
    act(() => {
      slow = result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'slow',
      });
    });
    await act(async () => {
      await result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'fast',
      });
    });
    await waitFor(() =>
      expect(result.current.connectors?.entries.map((entry) => entry.id)).toEqual(['fast']),
    );
    await act(async () => {
      resolveFirst?.(page([record('slow')], 1, null));
      await slow;
    });
    expect(result.current.connectors?.entries.map((entry) => entry.id)).toEqual(['fast']);
  });

  it('degrades to the curated list when the registry is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.startsWith('/api/connectors/directory')
          ? Promise.resolve({ ok: false, status: 503 })
          : Promise.resolve(connectedResponse([])),
      ),
    );
    const { result } = renderHook(() =>
      useDirectoryAdapter({
        curatedConnectors: [
          {
            id: 'gmail',
            name: 'Gmail',
            description: 'Mail',
            category: 'Communication',
            authType: 'oauth',
            actionCount: 0,
            phase: 1,
            iconBg: 'bg-red-500',
            iconText: 'GM',
            canConnect: false,
          },
        ],
      }),
    );
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.loading).toBe(false));
    expect(result.current.connectors?.error).toBeUndefined();
    expect(result.current.connectors?.notice).toContain(
      'The connector directory is unavailable right now.',
    );
    expect(result.current.connectors?.notice).toContain(CONNECTOR_SHORT_LIST_NOTICE);
    expect(result.current.connectors?.entries.map((entry) => entry.id)).toEqual(['gmail']);
  });

  it('reports an error when nothing at all can be shown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.startsWith('/api/connectors/directory')
          ? Promise.resolve({ ok: false, status: 503 })
          : Promise.resolve(connectedResponse([])),
      ),
    );
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() =>
      expect(result.current.connectors?.error).toBe(
        'The connector directory is unavailable right now.',
      ),
    );
  });
});

describe('useDirectoryAdapter settings deep link', () => {
  const REGISTRY_ID = 'com.microsoft/microsoft-learn-mcp';

  function setHash(hash: string): void {
    window.location.hash = hash;
  }

  afterEach(() => {
    setHash('');
  });

  it('carries the entry a registry-id deep link names', () => {
    setHash(`#settings/customize-connectors/browse/${encodeURIComponent(REGISTRY_ID)}`);
    const { result } = renderHook(() => useDirectoryAdapter());

    expect(result.current.openEntry).toEqual({ section: 'connectors', entryId: REGISTRY_ID });
  });

  it('reads an unencoded slash in the hash the same way', () => {
    setHash(`#settings/customize-connectors/browse/${REGISTRY_ID}`);
    const { result } = renderHook(() => useDirectoryAdapter());

    expect(result.current.openEntry).toEqual({ section: 'connectors', entryId: REGISTRY_ID });
  });

  it('carries no entry for a section link with no id', () => {
    setHash('#settings/customize-connectors');
    const { result } = renderHook(() => useDirectoryAdapter());

    expect(result.current.openEntry).toBeNull();
  });

  it('follows a later hash change', async () => {
    const { result } = renderHook(() => useDirectoryAdapter());
    expect(result.current.openEntry).toBeNull();

    await act(async () => {
      setHash(`#settings/customize-skills/browse/canvas-design`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(result.current.openEntry).toEqual({ section: 'skills', entryId: 'canvas-design' });
  });
});

describe('useDirectoryAdapter directory still indexing', () => {
  it('keeps the indexing notice off the plain list and shows the partial count instead', async () => {
    stubDirectory({ '': page([record('a')], 412, null, { bootstrapComplete: false }) });
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));

    expect(result.current.connectors?.countLabel).toBe('412 connectors indexed so far');
    expect(result.current.connectors?.notice).toBeUndefined();
  });

  it('says a search may miss servers while the directory is still indexing', async () => {
    stubDirectory({ '': page([record('a')], 412, null, { bootstrapComplete: false }) });
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'notion',
      });
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));

    expect(result.current.connectors?.countLabel).toBe('412 connectors indexed so far');
    expect(result.current.connectors?.notice).toContain(
      'The connector directory is still loading, so a search can miss some servers.',
    );
    expect(typeof result.current.connectors?.noticeRetry).toBe('function');
    expect(result.current.connectors?.error).toBeUndefined();
  });

  it('names the outage instead of the stale indexing notice when the network drops', async () => {
    stubDirectory({ '': page([record('a')], 412, null, { bootstrapComplete: false }) });
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await act(async () => {
      await result.current.queryEntries?.('connectors', {
        ...DEFAULT_DIRECTORY_QUERY,
        search: 'notion',
      });
    });
    await waitFor(() => expect(result.current.connectors?.loading).toBe(false));

    expect(result.current.connectors?.notice).toContain(
      'The connector directory is unavailable right now.',
    );
    expect(result.current.connectors?.notice).not.toContain(
      'The connector directory is still loading, so a search can miss some servers.',
    );
    expect(typeof result.current.connectors?.noticeRetry).toBe('function');
  });

  it('keeps the short-list notice without the indexing notice on the plain list', async () => {
    stubDirectory({ '': page([record('a')], 3, null, { bootstrapComplete: false }) });
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));

    expect(result.current.connectors?.notice).toContain(CONNECTOR_SHORT_LIST_NOTICE);
    expect(result.current.connectors?.notice).not.toContain(
      'The connector directory is still loading, so a search can miss some servers.',
    );
  });

  it('says nothing once the crawl has finished', async () => {
    stubDirectory({ '': page([record('a')], 17_204, null, { bootstrapComplete: true }) });
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await waitFor(() => expect(result.current.connectors?.entries).toHaveLength(1));

    expect(result.current.connectors?.countLabel).toBe('17,204 connectors');
    expect(result.current.connectors?.notice).toBeUndefined();
  });
});

describe('useDirectoryAdapter connector credentials', () => {
  it('renders the api key form for the connector the detail asked about', async () => {
    stubDirectory({ '': page([record('a', { connectable: 'api-key-form' })], 1, null) });
    const { result } = renderHook(() => useDirectoryAdapter());
    expect(result.current.renderCredentialForm?.('connectors', 'a')).toBeNull();
    act(() => result.current.requestCredentials?.('connectors', 'a'));
    const form = result.current.renderCredentialForm?.('connectors', 'a');
    expect(isValidElement(form)).toBe(true);
    render(<>{form}</>);
    expect(await screen.findByLabelText('API key')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Test and save' })).toBeTruthy();
    expect(result.current.renderCredentialForm?.('connectors', 'b')).toBeNull();
    expect(result.current.renderCredentialForm?.('skills', 'a')).toBeNull();
  });

  it('opens the form when the connect post answers with a credentials path', async () => {
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input === '/api/connectors' && init?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 409,
          json: () =>
            Promise.resolve({
              error: 'Needs an API key',
              message: 'Needs an API key',
              connectorId: 'a',
              credentialsPath: '/api/connectors/a/credentials',
            }),
        });
      }
      if (input.startsWith('/api/connectors/directory')) {
        return Promise.resolve(page([record('a')], 1, null));
      }
      return Promise.resolve(connectedResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.install?.('connectors', 'a');
    });
    expect(isValidElement(result.current.renderCredentialForm?.('connectors', 'a'))).toBe(true);
  });

  it('names the server in the consent request and starts no sign-in when denied', async () => {
    askConnectorConsent.mockResolvedValue(false);
    const before = window.location.href;
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input === '/api/connectors' && init?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 409,
          json: () =>
            Promise.resolve({
              error: 'Needs a sign-in',
              connectorId: 'a',
              oauthStartPath: '/api/connectors/oauth/start?connectorId=a',
            }),
        });
      }
      if (input.startsWith('/api/connectors/directory')) {
        return Promise.resolve(page([record('a', { name: 'Acme Data' })], 1, null));
      }
      return Promise.resolve(connectedResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await act(async () => {
      await result.current.install?.('connectors', 'a');
    });
    expect(askConnectorConsent).toHaveBeenCalledWith({
      id: 'a',
      name: 'Acme Data',
      requestedPermissions: null,
    });
    expect(window.location.href).toBe(before);
    expect(fetchMock.mock.calls.some(([input]) => input.includes('oauth/start'))).toBe(false);
  });

  it('hands the consent dialog the permissions the sign-in requests, when they are known', async () => {
    askConnectorConsent.mockResolvedValue(false);
    const requested = [{ scope: 'read', sentence: 'Reads your data.', access: 'read' as const }];
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit) => {
        if (input === '/api/connectors' && init?.method === 'POST') {
          return Promise.resolve({
            ok: false,
            status: 409,
            json: () =>
              Promise.resolve({
                error: 'Needs a sign-in',
                connectorId: 'a',
                oauthStartPath: '/api/connectors/oauth/start?connectorId=a',
              }),
          });
        }
        if (input.startsWith('/api/connectors/directory')) {
          return Promise.resolve(page([record('a', { name: 'Acme Data' })], 1, null));
        }
        return Promise.resolve(connectedResponse([]));
      }),
    );
    const { result } = renderHook(() =>
      useDirectoryAdapter({ requestedPermissions: { a: requested } }),
    );
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await act(async () => {
      await result.current.install?.('connectors', 'a');
    });
    expect(askConnectorConsent).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a', requestedPermissions: requested }),
    );
  });

  it('keeps Top connectors to the first page even when later pages are featured', async () => {
    stubDirectory({
      '': page([record('a', { featured: true })], 2, '1'),
      '1': page([record('b', { featured: true })], 2, null),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    await act(async () => {
      await result.current.loadMore?.('connectors');
    });
    expect(result.current.connectors?.entries.map((entry) => [entry.id, entry.popular])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });

  it('loads related connectors that share the first category and drops the record itself', async () => {
    const fetchMock = vi.fn((input: string) => {
      if (input.startsWith('/api/connectors/directory?')) {
        const category = new URL(input, 'http://localhost').searchParams.get('category');
        return Promise.resolve(
          category === 'Data'
            ? page([record('a'), record('b'), record('c')], 3, null)
            : page([record('a')], 1, null),
        );
      }
      return Promise.resolve(connectedResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    const detail = await result.current.loadDetail?.('connectors', 'a');
    expect(detail).toMatchObject({ kind: 'connector', related: [{ id: 'b' }, { id: 'c' }] });
    expect(fetchMock.mock.calls.map((call) => call[0])).toContain(
      '/api/connectors/directory?category=Data&sort=popular&limit=25',
    );
  });

  it('marks a curated connector connected when the settings list learns of it after the query', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.startsWith('/api/connectors/directory')
          ? Promise.resolve(page([], 0, null))
          : Promise.resolve(connectedResponse([])),
      ),
    );
    const github = {
      id: 'github',
      name: 'GitHub',
      description: 'Code',
      category: 'Developer',
      authType: 'oauth',
      actionCount: 0,
      phase: 1,
      iconBg: 'bg-black',
      iconText: 'GH',
      canConnect: false,
    };
    const { result, rerender } = renderHook(
      ({ connected }: { connected: { connectorId: string }[] }) =>
        useDirectoryAdapter({ curatedConnectors: [github], connectedConnectors: connected }),
      { initialProps: { connected: [] as { connectorId: string }[] } },
    );
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    expect(result.current.connectors?.entries[0]?.installed).toBe(false);
    rerender({ connected: [{ connectorId: 'github' }] });
    await waitFor(() => expect(result.current.connectors?.entries[0]?.installed).toBe(true));
    const detail = await result.current.loadDetail?.('connectors', 'github');
    expect(detail).toMatchObject({ kind: 'connector', connected: true });
  });

  it('turns a rate limited skill install into a sentence the user can act on', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit) =>
        input === '/api/skills/installs' && init?.method === 'POST'
          ? Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({}) })
          : Promise.resolve({
              ok: true,
              json: () => Promise.resolve({ skills: [], installed: [] }),
            }),
      ),
    );
    const { result } = renderHook(() => useDirectoryAdapter());
    await expect(result.current.install?.('skills', 'ab-testing')).rejects.toThrow(
      'Too many requests. Wait a minute and try again.',
    );
  });

  it('names a failed plugin install rather than blaming the catalog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string, init?: RequestInit) =>
        input === '/api/plugins/marketplace-installations' && init?.method === 'POST'
          ? Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) })
          : Promise.resolve({ ok: true, json: () => Promise.resolve({ entries: [] }) }),
      ),
    );
    const { result } = renderHook(() => useDirectoryAdapter());
    await expect(result.current.install?.('plugins', 'data-pack')).rejects.toThrow(
      'Could not install this plugin. Try again.',
    );
  });

  it('reads the deployment setup message into a curated detail that needs setup', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input.startsWith('/api/connectors/directory')
          ? Promise.resolve(page([], 0, null))
          : Promise.resolve({
              ok: true,
              json: () =>
                Promise.resolve({
                  connectors: [],
                  setup: {
                    gmail: {
                      kind: 'oauth',
                      missingEnv: ['GMAIL_CLIENT_ID'],
                      message: 'Gmail needs GMAIL_CLIENT_ID before anyone can connect it.',
                    },
                  },
                }),
            }),
      ),
    );
    const { result } = renderHook(() =>
      useDirectoryAdapter({
        curatedConnectors: [
          {
            id: 'gmail',
            name: 'Gmail',
            description: 'Mail',
            category: 'Communication',
            authType: 'oauth',
            actionCount: 0,
            phase: 1,
            iconBg: 'bg-red-500',
            iconText: 'GM',
            canConnect: false,
          },
        ],
      }),
    );
    await act(async () => {
      await result.current.queryEntries?.('connectors', DEFAULT_DIRECTORY_QUERY);
    });
    const detail = await result.current.loadDetail?.('connectors', 'gmail');
    expect(detail).toMatchObject({
      kind: 'connector',
      connectableMode: 'needs-setup',
      setupNotice: 'Gmail needs GMAIL_CLIENT_ID before anyone can connect it.',
    });
  });
});

const PLUGIN_STATS = {
  totalPlugins: 5,
  verified: 5,
  bySource: { builtin: 1, partner: 1, marketplace: 3 },
  byWorksWith: { 'claude-code': 3, cowork: 1, web: 2 },
};
const INSTALL_COMMAND = 'claude plugin install frontend-design@claude-plugins-official';

function pluginEntry(id: string, patch: Partial<PluginDirectoryEntry> = {}): PluginDirectoryEntry {
  return {
    id,
    slug: id,
    name: id,
    version: '1.0.0',
    description: `${id} description`,
    category: 'development',
    publisher: { id: 'anthropic', name: 'Anthropic', kind: 'third-party', url: null },
    source: 'marketplace',
    status: 'published',
    webInstallable: true,
    declaredSkills: [id],
    requiredConnectors: [],
    capabilities: [],
    permissions: [],
    examplePrompts: [],
    versions: [],
    distribution: null,
    integrity: { sha256: null, signature: null, signatureAlgorithm: null },
    homepageUrl: null,
    installCount: 10,
    createdAt: '2026-09-06T00:00:00.000Z',
    updatedAt: '2026-09-06T00:00:00.000Z',
    sourceFacet: 'marketplace',
    verified: true,
    installs: 10,
    worksWith: ['claude-code', 'web'],
    repositoryUrl: null,
    marketplace: null,
    installCommand: INSTALL_COMMAND,
    runtime: {
      webInstallable: true,
      inspected: true,
      components: {
        skills: [id],
        skillPaths: [],
        commands: 0,
        agents: 0,
        hooks: false,
        mcpServers: [],
        lspServers: [],
      },
      note: null,
    },
    sourceLocation: null,
    ...patch,
  } as PluginDirectoryEntry;
}

function json(body: unknown, status = 200) {
  return { ok: status < 400, status, json: () => Promise.resolve(body) };
}

function pluginPage(entries: PluginDirectoryEntry[], total: number, nextCursor: string | null) {
  return json({ entries, total, nextCursor, stats: PLUGIN_STATS });
}

type RouteHandler = (url: URL, init?: RequestInit) => ReturnType<typeof json>;

function stubPluginRoutes(overrides: Record<string, RouteHandler> = {}) {
  const calls: string[] = [];
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${input}`);
    const url = new URL(input, 'http://localhost');
    const override = overrides[`${method} ${url.pathname}`];
    if (override) return Promise.resolve(override(url, init));
    if (method === 'GET' && url.pathname === '/api/plugins') {
      const source = url.searchParams.get('source');
      if (source === 'builtin') {
        return Promise.resolve(
          pluginPage(
            [
              pluginEntry('data-pack', {
                source: 'builtin',
                sourceFacet: 'builtin',
                publisher: { id: 'agi', name: 'AGI', kind: 'first-party', url: null },
                installCommand: null,
              }),
            ],
            1,
            null,
          ),
        );
      }
      if (source === 'partner') {
        return Promise.resolve(
          pluginPage(
            [pluginEntry('bio-research', { sourceFacet: 'partner', webInstallable: false })],
            1,
            null,
          ),
        );
      }
      if (url.searchParams.get('cursor') === '2') {
        return Promise.resolve(pluginPage([pluginEntry('third')], 3, null));
      }
      if (url.searchParams.get('search') === 'front') {
        return Promise.resolve(pluginPage([pluginEntry('frontend-design')], 1, null));
      }
      return Promise.resolve(
        pluginPage([pluginEntry('frontend-design'), pluginEntry('second')], 3, '2'),
      );
    }
    if (url.pathname === '/api/plugins/installations')
      return Promise.resolve(json({ installations: [] }));
    if (url.pathname === '/api/plugins/marketplace-installations') {
      return Promise.resolve(json({ installations: [] }));
    }
    if (url.pathname === '/api/plugins/marketplaces') return Promise.resolve(json({ sources: [] }));
    if (url.pathname === '/api/plugins/marketplaces/entries')
      return Promise.resolve(json({ entries: [] }));
    return Promise.resolve(json({}, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

function installationOf(pluginKey: string) {
  return {
    id: 'inst-1',
    entryId: 'entry-1',
    sourceId: 'source-1',
    pluginKey,
    installedVersion: '1.0.0',
    enabled: true,
    enabledSkills: [pluginKey],
    customExamplePrompts: null,
    installedAt: '2026-09-06T00:00:00.000Z',
    updatedAt: '2026-09-06T00:00:00.000Z',
  };
}

describe('the skills installed table', () => {
  const AUTHORING = { onCreateSkill: vi.fn() };
  function stubSkillRoutes(skills: unknown[], canAuthorSkills = true) {
    const fetchMock = vi.fn((input: string) => {
      if (input === '/api/skills/installs') {
        return Promise.resolve(json({ installed: ['fixture-installed', 'fixture-from-plugin'] }));
      }
      if (input.startsWith('/api/skills')) {
        return Promise.resolve(json({ skills, canAuthorSkills }));
      }
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  const bundled = {
    name: 'fixture-installed',
    description: 'An installed fixture.',
    source: 'bundled',
    lifecycle: 'included',
    downloadable: false,
  };
  const authored = {
    name: 'fixture-authored',
    description: 'An authored fixture.',
    source: 'personal',
    lifecycle: 'included',
    downloadable: false,
    editable: true,
  };
  const fromPlugin = {
    name: 'fixture-from-plugin',
    description: 'Arrived with a plugin.',
    source: 'extra',
    lifecycle: 'included',
    downloadable: false,
  };
  const uninstalled = {
    name: 'fixture-elsewhere',
    description: 'Not installed here.',
    source: 'bundled',
    lifecycle: 'included',
    downloadable: false,
  };

  it('groups every skill by how it reached the account, with a switch on the built-in ones', async () => {
    const fromWorkspace = {
      name: 'fixture-from-workspace',
      description: 'Provided by the workspace.',
      source: 'extra',
      lifecycle: 'included',
      downloadable: false,
      origin: { kind: 'workspace', pluginId: 'fixture-pack', pluginName: 'Fixture pack' },
    };
    const draft = { ...uninstalled, name: 'fixture-draft', lifecycle: 'draft' };
    stubSkillRoutes([bundled, authored, fromPlugin, uninstalled, fromWorkspace, draft]);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.loadSection?.('skills');
    });
    await waitFor(() => expect(result.current.skills?.manage?.rows).toHaveLength(5));
    expect(result.current.skills?.manage?.groups?.map((group) => group.heading)).toEqual([
      'Created by you',
      'From your workspace',
      'From plugins',
      'From AGI Workforce',
    ]);
    expect(result.current.skills?.manage?.rows).toEqual([
      {
        id: 'fixture-authored',
        name: 'fixture-authored',
        slashName: true,
        author: 'You',
        groupId: 'created',
      },
      {
        id: 'fixture-elsewhere',
        name: 'fixture-elsewhere',
        slashName: true,
        author: 'AGI',
        groupId: 'agi',
        enabled: false,
      },
      {
        id: 'fixture-from-plugin',
        name: 'fixture-from-plugin',
        slashName: true,
        author: 'Plugin',
        groupId: 'plugins',
      },
      {
        id: 'fixture-from-workspace',
        name: 'fixture-from-workspace',
        slashName: true,
        author: 'Fixture pack',
        groupId: 'workspace',
      },
      {
        id: 'fixture-installed',
        name: 'fixture-installed',
        slashName: true,
        author: 'AGI',
        groupId: 'agi',
        enabled: true,
      },
    ]);
  });

  it('offers no way to make a skill until the server allows authoring', async () => {
    stubSkillRoutes([bundled]);
    const { result, rerender } = renderHook(
      (props: { onCreateSkill?: () => void }) => useDirectoryAdapter(props),
      { initialProps: {} },
    );
    await act(async () => {
      await result.current.loadSection?.('skills');
    });
    await waitFor(() => expect(result.current.skills?.manage?.actions).toBeDefined());
    expect(result.current.skills?.manage?.actions).toEqual([]);
    expect(result.current.uploadSkillFile).toBeUndefined();

    const onCreateSkill = vi.fn();
    rerender({ onCreateSkill });
    await waitFor(() =>
      expect(result.current.skills?.manage?.actions?.map((action) => action.label)).toEqual([
        'Create with AGI',
        'Create a skill',
      ]),
    );
    expect(result.current.skills?.manage?.actions?.map((action) => action.description)).toEqual([
      'Describe it in a chat and get a draft.',
      'Write the instructions yourself.',
    ]);
    expect(result.current.uploadSkillFile).toBeDefined();
    result.current.skills?.manage?.actions?.[1]?.onSelect();
    expect(onCreateSkill).toHaveBeenCalledTimes(1);
  });

  it('shows the skills when the server allows authoring while they are still loading', async () => {
    let answerInstalls: (response: ReturnType<typeof json>) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        input === '/api/skills/installs'
          ? new Promise<ReturnType<typeof json>>((resolve) => {
              answerInstalls = resolve;
            })
          : Promise.resolve(json({ skills: [bundled], canAuthorSkills: true })),
      ),
    );
    const { result, rerender } = renderHook(
      (props: { onCreateSkill?: () => void; createSkillLabel?: string }) =>
        useDirectoryAdapter(props),
      { initialProps: {} },
    );
    let loading: Promise<void> | void;
    act(() => {
      loading = result.current.loadSection?.('skills');
    });

    rerender({ onCreateSkill: vi.fn(), createSkillLabel: 'New skill' });
    await act(async () => {
      answerInstalls(json({ installed: [] }));
      await loading;
    });

    expect(result.current.skills?.loading ?? false).toBe(false);
    expect(result.current.skills?.manage?.rows).toHaveLength(1);
    expect(result.current.skills?.createLabel).toBe('New skill');
  });

  it('opens a new chat with skill-creator selected and a starter prompt on Create with AGI', async () => {
    routerPush.mockClear();
    useChatStore.getState().setComposerToggles({ selectedSkillName: null }, null);
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) =>
        Promise.resolve(
          input === '/api/skills/installs'
            ? json({ installed: ['skill-creator'] })
            : json({ skills: [{ ...bundled, name: 'skill-creator' }], canAuthorSkills: true }),
        ),
      ),
    );
    const { result } = renderHook(() => useDirectoryAdapter(AUTHORING));
    await act(async () => {
      await result.current.loadSection?.('skills');
    });
    await waitFor(() => expect(result.current.skills?.manage?.actions).toHaveLength(2));
    const compose = result.current.skills?.manage?.actions?.find(
      (action) => action.label === 'Create with AGI',
    );
    act(() => compose?.onSelect());
    expect(useChatStore.getState().getComposerToggles(null).selectedSkillName).toBe(
      'skill-creator',
    );
    expect(routerPush).toHaveBeenCalledWith(
      '/chat?starterPrompt=Help%20me%20create%20a%20skill%20that%20',
    );
  });

  it('starts Create with AGI without a skill pick when skill-creator is turned off', async () => {
    routerPush.mockClear();
    useChatStore.getState().setComposerToggles({ selectedSkillName: 'stale' }, null);
    stubSkillRoutes([{ ...bundled, name: 'skill-creator' }]);
    const { result } = renderHook(() => useDirectoryAdapter(AUTHORING));
    await act(async () => {
      await result.current.loadSection?.('skills');
    });
    await waitFor(() => expect(result.current.skills?.manage?.actions).toHaveLength(2));
    act(() => result.current.skills?.manage?.actions?.[0]?.onSelect());
    expect(useChatStore.getState().getComposerToggles(null).selectedSkillName).toBeNull();
    expect(routerPush).toHaveBeenCalledTimes(1);
  });

  it('says a skill file over the upload limit is too large without sending it', async () => {
    stubSkillRoutes([bundled]);
    const { result } = renderHook(() => useDirectoryAdapter(AUTHORING));
    const oversized = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'fixture.skill');
    await expect(result.current.uploadSkillFile?.(oversized)).rejects.toThrow(
      'This file is larger than 4 MB.',
    );
    expect(vi.mocked(fetch).mock.calls.some(([input]) => input === '/api/skills')).toBe(false);
  });

  it('maps a 413 from the server to the size message', async () => {
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input === '/api/skills' && init?.method === 'POST') {
        return Promise.resolve(json({ error: { message: 'Payload too large' } }, 413));
      }
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter(AUTHORING));
    await expect(
      result.current.uploadSkillFile?.(new File(['x'], 'fixture.skill')),
    ).rejects.toThrow('This file is larger than 4 MB.');
  });

  it('passes the server reason for a refused upload through word for word', async () => {
    const reason =
      'The folder "fixture" does not match the skill name "other" in SKILL.md. Give the folder and the name the same value, then zip the folder again.';
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      if (input === '/api/skills' && init?.method === 'POST') {
        return Promise.resolve(json({ error: { message: reason } }, 400));
      }
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useDirectoryAdapter(AUTHORING));
    await expect(result.current.uploadSkillFile?.(new File(['x'], 'fixture.zip'))).rejects.toThrow(
      reason,
    );
  });

  it('turns a skill off through the uninstall route and back on through install', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn((input: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${input}`);
      if (input === '/api/skills/installs' && init?.method === 'POST') {
        return Promise.resolve(json({}));
      }
      if (input.startsWith('/api/skills/installs/')) return Promise.resolve(json({}));
      if (input === '/api/skills/installs') return Promise.resolve(json({ installed: [] }));
      if (input.startsWith('/api/skills')) {
        return Promise.resolve(json({ skills: [authored], canAuthorSkills: true }));
      }
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.setSkillEnabled?.('fixture-authored', false);
    });
    expect(calls).toContain('DELETE /api/skills/installs/fixture-authored');

    await act(async () => {
      await result.current.setSkillEnabled?.('fixture-authored', true);
    });
    expect(calls).toContain('POST /api/skills/installs');
  });

  it('selects the skill in the composer and leaves settings on Try in chat', async () => {
    routerPush.mockClear();
    stubSkillRoutes([authored]);
    const { result } = renderHook(() => useDirectoryAdapter());
    act(() => result.current.trySkillInChat?.('fixture-authored'));
    expect(useChatStore.getState().getComposerToggles(null).selectedSkillName).toBe(
      'fixture-authored',
    );
    expect(routerPush).toHaveBeenCalledWith('/chat');
  });

  it('primes the catalog so a deep link to a skill detail resolves', async () => {
    stubSkillRoutes([authored]);
    const { result } = renderHook(() => useDirectoryAdapter());
    const detail = await act(async () => result.current.loadDetail?.('skills', 'fixture-authored'));
    expect(detail).toMatchObject({ kind: 'skill', id: 'fixture-authored' });
  });

  it('carries a catalog failure onto the table with its retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json({}, 503))),
    );
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.loadSection?.('skills');
    });
    await waitFor(() => expect(result.current.skills?.manage?.error).toBeTruthy());
    expect(result.current.skills?.manage?.rows).toEqual([]);
    expect(result.current.skills?.manage?.retry).toBeDefined();
  });
});

describe('the plugins installed table', () => {
  it('is empty and not loading once the install state says nothing is installed', async () => {
    stubPluginRoutes();
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await waitFor(() => expect(result.current.plugins?.manage?.loading).toBe(false));
    expect(result.current.plugins?.manage?.rows).toEqual([]);
  });

  it('lists an installed plugin with its author, skill count and install date', async () => {
    stubPluginRoutes({
      'GET /api/plugins/marketplace-installations': () =>
        json({ installations: [installationOf('frontend-design')] }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await waitFor(() => expect(result.current.plugins?.manage?.rows).toHaveLength(1));
    expect(result.current.plugins?.manage?.rows[0]).toMatchObject({
      id: 'frontend-design',
      author: 'Anthropic',
      updatedAt: '2026-09-06T00:00:00.000Z',
    });
  });

  it('keeps its callbacks stable when the router object is recreated', async () => {
    stubPluginRoutes();
    const { result, rerender } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await waitFor(() => expect(result.current.plugins?.manage?.loading).toBe(false));
    const before = result.current.loadSection;
    rerender();
    expect(result.current.loadSection).toBe(before);
  });

  it('sends Create with AGI to the composer with a prefilled prompt', async () => {
    routerPush.mockClear();
    stubPluginRoutes();
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await waitFor(() => expect(result.current.plugins?.manage?.actions).toBeDefined());
    const action = result.current.plugins?.manage?.actions?.[0];
    expect(action?.label).toBe('Create with AGI');
    act(() => action?.onSelect());
    expect(routerPush).toHaveBeenCalledWith(
      '/chat?starterPrompt=Build%20a%20plugin%20for%20me%3A%20',
    );
  });
});

describe('useDirectoryAdapter plugins', () => {
  it('primes the built-in and partner packs once, pages the marketplace and groups them', async () => {
    const calls = stubPluginRoutes();
    const { result } = renderHook(() => useDirectoryAdapter());
    expect(result.current.plugins?.remote).toBe(true);
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await waitFor(() => expect(result.current.plugins?.entries).toHaveLength(4));
    expect(result.current.plugins?.entries.map((entry) => [entry.id, entry.groupId])).toEqual([
      ['data-pack', 'builtin'],
      ['bio-research', 'partner'],
      ['frontend-design', 'marketplace'],
      ['second', 'marketplace'],
    ]);
    expect(result.current.plugins).toMatchObject({
      total: 5,
      hasMore: true,
      countLabel: '5 plugins',
      loading: false,
    });
    expect(result.current.plugins?.groups?.map((group) => group.heading)).toEqual([
      'Built-in packs',
      'Partner plugins',
      'Marketplace plugins',
    ]);
    expect(calls).toContain('GET /api/plugins?source=marketplace&sort=name&limit=100');
    expect(calls.some((call) => call.startsWith('GET /api/plugins?sort='))).toBe(false);

    await act(async () => {
      await result.current.loadMore?.('plugins');
    });
    await waitFor(() => expect(result.current.plugins?.entries).toHaveLength(5));
    expect(result.current.plugins?.hasMore).toBe(false);

    await act(async () => {
      await result.current.queryEntries?.('plugins', { ...DEFAULT_PLUGIN_QUERY, search: 'front' });
    });
    await waitFor(() =>
      expect(result.current.plugins?.entries.map((entry) => entry.id)).toEqual(['frontend-design']),
    );
    expect(calls.filter((call) => call.includes('source=builtin'))).toHaveLength(1);
  });

  it('serves a built-in tab from the primed packs without a marketplace request', async () => {
    const calls = stubPluginRoutes();
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', {
        ...DEFAULT_PLUGIN_QUERY,
        sourceId: 'builtin',
      });
    });
    await waitFor(() => expect(result.current.plugins?.loading).toBe(false));
    expect(result.current.plugins?.entries.map((entry) => entry.id)).toEqual(['data-pack']);
    expect(result.current.plugins?.catalogHeading).toBe('Built-in packs');
    expect(calls.filter((call) => call.startsWith('GET /api/plugins?'))).toEqual([
      'GET /api/plugins?source=builtin&sort=name&limit=100',
      'GET /api/plugins?source=partner&sort=name&limit=100',
    ]);
  });

  it('installs a marketplace plugin and marks it installed by plugin key', async () => {
    let installed: ReturnType<typeof installationOf>[] = [];
    const calls = stubPluginRoutes({
      'POST /api/plugins/marketplace-installations': () => {
        installed = [installationOf('frontend-design')];
        return json({ installation: installed[0], skills: ['frontend-design'] }, 201);
      },
      'GET /api/plugins/marketplace-installations': () => json({ installations: installed }),
      'DELETE /api/plugins/marketplace-installations/inst-1': () => {
        installed = [];
        return json(null, 204);
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await act(async () => {
      await result.current.install?.('plugins', 'frontend-design');
    });
    expect(calls).toContain('POST /api/plugins/marketplace-installations');
    await waitFor(() =>
      expect(
        result.current.plugins?.entries.find((entry) => entry.id === 'frontend-design'),
      ).toMatchObject({ installed: true, statusLabel: 'Installed' }),
    );
    const detail = await result.current.loadDetail?.('plugins', 'frontend-design');
    expect(detail).toMatchObject({ kind: 'plugin', installed: true });

    const asked = await confirmationOf(() =>
      result.current.uninstall?.('plugins', 'frontend-design'),
    );
    expect(asked.message).toContain('Connectors it added are disconnected.');
    expect(asked.message).toContain(
      "What this Google connector added to your chats is deleted too. This can't be undone.",
    );
    expect(calls.filter((call) => call.startsWith('DELETE'))).toEqual([]);
    await act(async () => {
      await asked.run();
    });
    expect(calls).toContain('DELETE /api/plugins/marketplace-installations/inst-1');
    await waitFor(() =>
      expect(
        result.current.plugins?.entries.find((entry) => entry.id === 'frontend-design'),
      ).toMatchObject({ installed: false, statusLabel: 'Install' }),
    );
  });

  it('offers to remove a plugin together with the ones that need it', async () => {
    let installed = [installationOf('frontend-design')];
    const calls = stubPluginRoutes({
      'GET /api/plugins/marketplace-installations': () => json({ installations: installed }),
      'DELETE /api/plugins/marketplace-installations/inst-1': (url) => {
        if (url.searchParams.get('withDependents') === 'true') {
          installed = [];
          return json(null, 204);
        }
        return json(
          {
            error: {
              code: 'PLUGIN_HAS_DEPENDENTS',
              message: 'Frontend Design cannot be removed yet because Review Kit needs it.',
              dependents: [{ id: 'inst-2', name: 'Review Kit' }],
            },
          },
          409,
        );
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });

    const first = await confirmationOf(() =>
      result.current.uninstall?.('plugins', 'frontend-design'),
    );
    const asked = await confirmationOf(() => first.run());
    expect(asked.message).toContain('Review Kit');
    expect(asked.message).toContain("can't be undone");
    expect(calls.filter((call) => call.startsWith('DELETE'))).toHaveLength(1);

    await act(async () => {
      await asked.run();
    });
    expect(calls).toContain(
      'DELETE /api/plugins/marketplace-installations/inst-1?withDependents=true',
    );
  });

  it('installs a built-in pack through the plugin installations route', async () => {
    const calls = stubPluginRoutes({
      'POST /api/plugins/installations': () => json({}, 201),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await act(async () => {
      await result.current.install?.('plugins', 'data-pack');
    });
    expect(calls).toContain('POST /api/plugins/installations');
    expect(calls).not.toContain('POST /api/plugins/marketplace-installations');
  });

  it('turns a refused install into a desktop entry with the command', async () => {
    stubPluginRoutes({
      'POST /api/plugins/marketplace-installations': () =>
        json(
          {
            error: {
              code: 'PLUGIN_NOT_INSTALLABLE',
              message: 'This plugin runs hooks the web app cannot execute.',
              installCommand: INSTALL_COMMAND,
            },
          },
          409,
        ),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    const failure = await Promise.resolve(
      result.current.install?.('plugins', 'frontend-design'),
    ).catch((caught: unknown) => caught);
    expect(failure).toBeInstanceOf(DirectoryActionNotice);
    await waitFor(() =>
      expect(
        result.current.plugins?.entries.find((entry) => entry.id === 'frontend-design'),
      ).toMatchObject({ installable: false, statusLabel: 'Desktop and CLI' }),
    );
    const detail = await result.current.loadDetail?.('plugins', 'frontend-design');
    expect(detail).toMatchObject({
      installable: false,
      runtimeNote: 'This plugin runs hooks the web app cannot execute.',
      installCommand: INSTALL_COMMAND,
    });
  });

  it('fetches a deep-linked plugin that is not on the current page', async () => {
    stubPluginRoutes({
      'GET /api/plugins/elsewhere': () => json({ entry: pluginEntry('elsewhere'), manifest: null }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    const detail = await result.current.loadDetail?.('plugins', 'elsewhere');
    expect(detail).toMatchObject({ kind: 'plugin', id: 'elsewhere', installable: true });
    expect(await result.current.loadDetail?.('plugins', 'missing')).toBeNull();
  });
});

describe('useDirectoryAdapter plugin settings and enable', () => {
  const SETTINGS = {
    pluginId: 'data-pack',
    enabledSkills: ['data-pack'],
    examplePrompts: [],
    connectors: [{ connectorId: 'github', connected: false }],
    agents: [],
  };

  function stubInstalledBuiltin(overrides: Record<string, RouteHandler> = {}) {
    return stubPluginRoutes({
      'GET /api/plugins/installations': () =>
        json({
          installations: [
            {
              pluginId: 'data-pack',
              installedVersion: '1.0.0',
              enabled: false,
              installedAt: '2026-09-06T00:00:00.000Z',
              updatedAt: '2026-09-06T00:00:00.000Z',
            },
          ],
        }),
      'GET /api/plugins/data-pack/settings': () => json({ settings: SETTINGS }),
      ...overrides,
    });
  }

  it('carries the stored enable position and the declared skills onto the detail', async () => {
    stubInstalledBuiltin();
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });

    let detail;
    await act(async () => {
      detail = await result.current.loadDetail?.('plugins', 'data-pack');
    });

    expect(detail).toMatchObject({ installed: true, enabled: false, version: '1.0.0' });
    await waitFor(() =>
      expect(result.current.pluginSettings).toMatchObject({
        pluginId: 'data-pack',
        skills: [{ name: 'data-pack', enabled: true }],
        connectors: [{ id: 'github', connected: false }],
      }),
    );
  });

  it('patches the installation when the enable switch moves', async () => {
    const calls = stubInstalledBuiltin({
      'PATCH /api/plugins/installations/data-pack': () =>
        json({ installation: { pluginId: 'data-pack', enabled: true } }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'data-pack');
    });

    await act(async () => {
      await result.current.setPluginEnabled?.('data-pack', true);
    });

    expect(calls).toContain('PATCH /api/plugins/installations/data-pack');
  });

  it('gives each installed row its enable position and turns it on without opening it', async () => {
    const calls = stubInstalledBuiltin({
      'PATCH /api/plugins/installations/data-pack': () =>
        json({ installation: { pluginId: 'data-pack', enabled: true } }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    await waitFor(() =>
      expect(result.current.plugins?.manage?.rows).toEqual([
        expect.objectContaining({ id: 'data-pack', enabled: false }),
      ]),
    );

    await act(async () => {
      await result.current.setPluginEnabled?.('data-pack', true);
    });

    expect(calls).toContain('PATCH /api/plugins/installations/data-pack');
    expect(calls).not.toContain('GET /api/plugins/data-pack/settings');
  });

  it('asks before a row switch turns off plugins that depend on this one', async () => {
    const bodies: unknown[] = [];
    const conflict = {
      error: {
        code: 'PLUGIN_HAS_DEPENDENTS',
        message: 'Review Kit needs Data Pack.',
        dependents: [{ id: 'review-kit', name: 'Review Kit' }],
      },
    };
    stubInstalledBuiltin({
      'GET /api/plugins/installations': () =>
        json({
          installations: [
            {
              pluginId: 'data-pack',
              installedVersion: '1.0.0',
              enabled: true,
              installedAt: '2026-09-06T00:00:00.000Z',
              updatedAt: '2026-09-06T00:00:00.000Z',
            },
          ],
        }),
      'PATCH /api/plugins/installations/data-pack': (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { withDependents?: boolean };
        bodies.push(body);
        if (body.withDependents) {
          return json({ installation: { pluginId: 'data-pack', enabled: false } });
        }
        const response = json(conflict, 409);
        return Object.assign(response, { clone: () => response });
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });

    let confirmation: unknown;
    await act(async () => {
      try {
        await result.current.setPluginEnabled?.('data-pack', false);
      } catch (caught: unknown) {
        confirmation = caught;
      }
    });
    expect(confirmation).toBeInstanceOf(DirectoryActionConfirmation);
    expect((confirmation as DirectoryActionConfirmation).message).toContain('Review Kit');

    await act(async () => {
      await (confirmation as DirectoryActionConfirmation).run();
    });
    expect(bodies).toEqual([{ enabled: false }, { enabled: false, withDependents: true }]);
  });

  it('patches the settings route when a skill is turned off', async () => {
    const calls = stubInstalledBuiltin({
      'PATCH /api/plugins/data-pack/settings': () =>
        json({ settings: { ...SETTINGS, enabledSkills: [] } }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'data-pack');
    });
    await waitFor(() => expect(result.current.pluginSettings?.skills).toHaveLength(1));

    await act(async () => {
      await result.current.setPluginSkillEnabled?.('data-pack', 'data-pack', false);
    });

    expect(calls).toContain('PATCH /api/plugins/data-pack/settings');
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills).toEqual([
        { name: 'data-pack', enabled: false },
      ]),
    );
  });

  it('reads each plugin skill description from the skill catalog', async () => {
    stubInstalledBuiltin({
      'GET /api/skills': () =>
        json({
          skills: [
            {
              name: 'data-pack',
              description: 'Analyse datasets and write them up.',
              source: 'bundled',
              lifecycle: 'included',
              downloadable: false,
            },
          ],
          canAuthorSkills: false,
        }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'data-pack');
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills).toEqual([
        { name: 'data-pack', enabled: true, description: 'Analyse datasets and write them up.' },
      ]),
    );
  });

  it('leaves a skill description out when the catalog cannot be read', async () => {
    stubInstalledBuiltin({ 'GET /api/skills': () => json({}, 503) });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'data-pack');
    });
    await waitFor(() => expect(result.current.pluginSettings?.skills).toHaveLength(1));
    expect(result.current.pluginSettings?.skills[0]).toEqual({ name: 'data-pack', enabled: true });
  });

  it('sends Connect on a required connector to that connector detail', async () => {
    stubInstalledBuiltin();
    const { result } = renderHook(() => useDirectoryAdapter());
    result.current.openConnector?.('linear');
    expect(window.location.hash).toBe('#settings/customize-connectors/browse/linear');
  });

  it('refreshes a registered marketplace through its refresh route', async () => {
    const calls = stubPluginRoutes({
      'POST /api/plugins/marketplaces/source-1/refresh': () => json({ source: { id: 'source-1' } }),
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });

    await act(async () => {
      await result.current.refreshMarketplace?.('source-1');
    });

    expect(calls).toContain('POST /api/plugins/marketplaces/source-1/refresh');
  });
});

describe('useDirectoryAdapter plugin catalog refresh', () => {
  const otherSkill: ManagedSkillSummary = {
    name: 'fixture-other',
    description: 'Another available skill.',
    source: 'bundled',
    lifecycle: 'included',
    downloadable: true,
  };
  const researchSkill: ManagedSkillSummary = {
    name: 'literature-review',
    description: 'Synthesize supplied research evidence.',
    source: 'bundled',
    lifecycle: 'included',
    downloadable: true,
  };

  function stubResearchPack(
    state: {
      installed: boolean;
      skills: ManagedSkillSummary[];
      enabled?: boolean;
      enabledSkills?: string[];
    },
    overrides: Record<string, RouteHandler> = {},
  ) {
    const entry = pluginEntry('research-pack', {
      source: 'builtin',
      sourceFacet: 'builtin',
      publisher: { id: 'agi', name: 'AGI', kind: 'first-party', url: null },
      installCommand: null,
      declaredSkills: [researchSkill.name],
    });
    const installation = {
      pluginId: entry.id,
      installedVersion: entry.version,
      enabled: true,
      installedAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
    return stubPluginRoutes({
      'GET /api/plugins': (url) =>
        pluginPage(url.searchParams.get('source') === 'builtin' ? [entry] : [], 1, null),
      'GET /api/plugins/installations': () =>
        json({
          installations: state.installed
            ? [{ ...installation, enabled: state.enabled !== false }]
            : [],
        }),
      'POST /api/plugins/installations': () => {
        state.installed = true;
        return json({ installation }, 201);
      },
      'GET /api/plugins/research-pack/settings': () =>
        json({
          settings: {
            pluginId: entry.id,
            enabledSkills: state.enabledSkills ?? [researchSkill.name],
            examplePrompts: [],
            connectors: [],
            agents: [],
          },
        }),
      'GET /api/skills': () => json({ skills: state.skills, canAuthorSkills: false }),
      'GET /api/skills/installs': () =>
        json({ installed: state.skills.map((skill) => skill.name) }),
      ...overrides,
    });
  }

  it('refreshes a nonempty preinstall catalog when a pack unlocks its skill', async () => {
    const state = { installed: false, skills: [otherSkill] };
    const calls = stubResearchPack(state);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadSection?.('skills');
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    expect(calls.filter((call) => call === 'GET /api/skills?catalog=all')).toHaveLength(1);

    state.skills = [otherSkill, researchSkill];
    await act(async () => {
      await result.current.install?.('plugins', 'research-pack');
      await result.current.loadDetail?.('plugins', 'research-pack');
    });

    await waitFor(() =>
      expect(result.current.pluginSettings?.skills).toEqual([
        { name: researchSkill.name, enabled: true, description: researchSkill.description },
      ]),
    );
    expect(result.current.pluginSettings?.repairs).toBeUndefined();
    expect(calls.filter((call) => call === 'POST /api/plugins/installations')).toHaveLength(1);
  });

  it('refreshes skill removal and readdition announced while the plugin stays open', async () => {
    const state = { installed: true, skills: [otherSkill, researchSkill] };
    const calls = stubResearchPack(state);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description),
    );

    state.skills = [otherSkill];
    act(() => announceSkillCatalogChanged());
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBeUndefined(),
    );
    expect(result.current.pluginSettings?.repairs?.[0]?.label).toContain(researchSkill.name);

    state.skills = [otherSkill, { ...researchSkill, description: 'The refreshed description.' }];
    act(() => announceSkillCatalogChanged());
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBe(
        'The refreshed description.',
      ),
    );
    expect(result.current.pluginSettings?.repairs).toBeUndefined();
    expect(calls.some((call) => call.startsWith('POST '))).toBe(false);
  });

  it('keeps a newer catalog when a preinstall response arrives after installation', async () => {
    let resolveFirst!: (body: unknown) => void;
    const firstBody = new Promise<unknown>((resolve) => {
      resolveFirst = resolve;
    });
    let reads = 0;
    const state = { installed: false, skills: [otherSkill] };
    stubResearchPack(state, {
      'GET /api/skills': () => {
        reads += 1;
        return reads === 1
          ? { ok: true, status: 200, json: () => firstBody }
          : json({ skills: state.skills, canAuthorSkills: false });
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    await waitFor(() => expect(reads).toBe(1));

    state.skills = [otherSkill, researchSkill];
    await act(async () => {
      await result.current.install?.('plugins', 'research-pack');
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description),
    );

    await act(async () => {
      resolveFirst({ skills: [otherSkill], canAuthorSkills: false });
    });
    expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description);
    expect(result.current.pluginSettings?.repairs).toBeUndefined();
  });

  it('does not flag a pack switched off when its skill leaves the catalog', async () => {
    const state = { installed: true, enabled: true, skills: [otherSkill, researchSkill] };
    stubResearchPack(state, {
      'PATCH /api/plugins/installations/research-pack': (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { enabled: boolean };
        state.enabled = body.enabled;
        state.skills = body.enabled ? [otherSkill, researchSkill] : [otherSkill];
        return json({ installation: { pluginId: 'research-pack', enabled: body.enabled } });
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description),
    );

    await act(async () => {
      await result.current.setPluginEnabled?.('research-pack', false);
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBeUndefined(),
    );
    expect(result.current.pluginSettings?.repairs).toBeUndefined();

    await act(async () => {
      await result.current.setPluginEnabled?.('research-pack', true);
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description),
    );
    expect(result.current.pluginSettings?.repairs).toBeUndefined();
  });

  it('does not flag a skill switched off and refreshes it when switched back on', async () => {
    const state = {
      installed: true,
      enabledSkills: [researchSkill.name],
      skills: [otherSkill, researchSkill],
    };
    stubResearchPack(state, {
      'PATCH /api/plugins/research-pack/settings': (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { enabledSkills: string[] };
        state.enabledSkills = body.enabledSkills;
        state.skills = body.enabledSkills.length > 0 ? [otherSkill, researchSkill] : [otherSkill];
        return json({
          settings: {
            pluginId: 'research-pack',
            enabledSkills: body.enabledSkills,
            examplePrompts: [],
            connectors: [],
            agents: [],
          },
        });
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description),
    );

    await act(async () => {
      await result.current.setPluginSkillEnabled?.('research-pack', researchSkill.name, false);
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills).toEqual([
        { name: researchSkill.name, enabled: false },
      ]),
    );
    expect(result.current.pluginSettings?.repairs).toBeUndefined();

    await act(async () => {
      await result.current.setPluginSkillEnabled?.('research-pack', researchSkill.name, true);
    });
    await waitFor(() =>
      expect(result.current.pluginSettings?.skills).toEqual([
        { name: researchSkill.name, enabled: true, description: researchSkill.description },
      ]),
    );
    expect(result.current.pluginSettings?.repairs).toBeUndefined();
  });

  it('reloads missing skill metadata without reinstalling the plugin', async () => {
    const state = { installed: true, skills: [otherSkill] };
    const calls = stubResearchPack(state);
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
      await result.current.loadDetail?.('plugins', 'research-pack');
    });
    await waitFor(() => expect(result.current.pluginSettings?.repairs).toHaveLength(1));
    expect(result.current.pluginSettings?.repairs?.[0]?.actionLabel).toBe('Reload skills');

    state.skills = [otherSkill, researchSkill];
    await act(async () => {
      await result.current.pluginSettings?.repairs?.[0]?.run();
    });

    expect(calls.some((call) => call.startsWith('POST '))).toBe(false);
    expect(result.current.pluginSettings?.skills[0]?.description).toBe(researchSkill.description);
    expect(result.current.pluginSettings?.repairs).toBeUndefined();
  });
});

describe('adding a marketplace surfaces it immediately', () => {
  const SOURCE = {
    id: 'source-1',
    name: 'claude-plugins-official',
    repositoryUrl: 'https://github.com/anthropics/claude-plugins-official',
    ref: 'main',
    status: 'active' as const,
    lastError: null,
    contentHash: 'a'.repeat(64),
    entryCount: 2,
    lastSyncedAt: '2026-09-07T00:00:00.000Z',
    createdAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
  };
  const ENTRIES = [
    {
      id: 'entry-1',
      sourceId: 'source-1',
      pluginKey: 'frontend-design',
      name: 'Frontend Design',
      description: 'Design interfaces.',
      version: '0.0.0',
      declaredSkills: ['frontend-design'],
      requiredConnectors: [],
      agents: [],
      examplePrompts: [],
      permissions: [],
      updatedAt: '2026-09-07T00:00:00.000Z',
    },
    {
      id: 'entry-2',
      sourceId: 'source-1',
      pluginKey: 'superpowers',
      name: 'Superpowers',
      description: 'Do more.',
      version: '0.0.0',
      declaredSkills: [],
      requiredConnectors: [],
      agents: [],
      examplePrompts: [],
      permissions: [],
      updatedAt: '2026-09-07T00:00:00.000Z',
    },
  ];

  function stubAfterAdd() {
    let added = false;
    return stubPluginRoutes({
      'POST /api/plugins/marketplaces': () => {
        added = true;
        return json({ source: { id: SOURCE.id, name: SOURCE.name } }, 201);
      },
      'GET /api/plugins/marketplaces': () => json({ sources: added ? [SOURCE] : [] }),
      'GET /api/plugins/marketplaces/entries': () => json({ entries: added ? ENTRIES : [] }),
    });
  }

  it('returns the new marketplace entries to the dialog', async () => {
    stubAfterAdd();
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });

    let added: DirectoryMarketplaceResult | undefined;
    await act(async () => {
      added = await result.current.addMarketplace?.({
        repositoryUrl: 'https://github.com/anthropics/claude-plugins-official',
      });
    });

    expect(added).toMatchObject({ id: 'source-1', name: 'claude-plugins-official' });
    expect(added?.entries.map((entry) => entry.name)).toEqual(['Frontend Design', 'Superpowers']);
  });

  it('adds a removable source chip to the plugins section', async () => {
    stubAfterAdd();
    const { result } = renderHook(() => useDirectoryAdapter());
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    expect(result.current.plugins?.sources?.some((source) => source.id === 'source-1')).toBe(false);

    await act(async () => {
      await result.current.addMarketplace?.({
        repositoryUrl: 'https://github.com/anthropics/claude-plugins-official',
      });
    });

    await waitFor(() => {
      const chip = result.current.plugins?.sources?.find((source) => source.id === 'source-1');
      expect(chip).toMatchObject({ label: 'claude-plugins-official', removable: true });
    });
  });
});

describe('removing a marketplace reports what happened', () => {
  it('reports an unsent request when the csrf token cannot be read', async () => {
    stubPluginRoutes();
    const { getCsrfToken } = await import('@/lib/client/csrf');
    vi.mocked(getCsrfToken).mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useDirectoryAdapter());

    await expect(result.current.removeMarketplace?.('source-1')).rejects.toThrow(
      /Couldn['’]t remove it\. Check your connection and try again\./i,
    );
  });

  it('reports an unsent request when the delete never reaches the server', async () => {
    stubPluginRoutes({
      'DELETE /api/plugins/marketplaces/source-1': () => {
        throw new Error('network down');
      },
    });
    const { result } = renderHook(() => useDirectoryAdapter());

    await expect(result.current.removeMarketplace?.('source-1')).rejects.toThrow(
      /Couldn['’]t remove it\. Check your connection and try again\./i,
    );
  });

  it('repeats the server sentence when the delete is refused', async () => {
    stubPluginRoutes({
      'DELETE /api/plugins/marketplaces/source-1': () =>
        json({ error: { message: 'Marketplace source not found.' } }, 404),
    });
    const { result } = renderHook(() => useDirectoryAdapter());

    await expect(result.current.removeMarketplace?.('source-1')).rejects.toThrow(
      'Marketplace source not found.',
    );
  });

  it('resolves and refreshes the list when the delete succeeds', async () => {
    const calls = stubPluginRoutes({
      'DELETE /api/plugins/marketplaces/source-1': () => json({}, 204),
    });
    const { result } = renderHook(() => useDirectoryAdapter());

    await act(async () => {
      await result.current.removeMarketplace?.('source-1');
    });

    expect(calls).toContain('DELETE /api/plugins/marketplaces/source-1');
    expect(calls.filter((call) => call === 'GET /api/plugins/marketplaces')).not.toHaveLength(0);
  });
});

describe('an uploaded or authored plugin reaches the installed table without a reload', () => {
  const UPLOAD_SOURCE = {
    id: 'source-9',
    name: 'release-notes-pack',
    kind: 'upload' as const,
    repositoryUrl: null,
    ref: null,
    status: 'active' as const,
    lastError: null,
    contentHash: 'a'.repeat(64),
    entryCount: 1,
    lastSyncedAt: null,
    createdAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
  };
  const UPLOAD_ENTRY = {
    id: 'entry-9',
    sourceId: UPLOAD_SOURCE.id,
    pluginKey: 'release-notes-pack',
    name: 'release-notes-pack',
    description: 'Turns a changelog into release notes',
    version: '1.2.0',
    declaredSkills: ['draft-release-notes'],
    requiredConnectors: [],
    agents: [],
    examplePrompts: [],
    permissions: [],
    contentHash: 'b'.repeat(64),
    createdAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
  };
  const INSTALLATION = {
    id: 'installation-9',
    entryId: UPLOAD_ENTRY.id,
    sourceId: UPLOAD_SOURCE.id,
    pluginKey: 'release-notes-pack',
    installedVersion: '1.2.0',
    enabled: true,
    enabledSkills: ['draft-release-notes'],
    customExamplePrompts: null,
    installedAt: '2026-09-07T00:00:00.000Z',
    updatedAt: '2026-09-07T00:00:00.000Z',
  };

  function stubAfterUpload(): string[] {
    let uploaded = false;
    return stubPluginRoutes({
      'POST /api/plugins/uploads': () => {
        uploaded = true;
        return json(
          {
            sourceName: UPLOAD_SOURCE.name,
            kind: 'upload',
            plugins: [
              {
                entryId: UPLOAD_ENTRY.id,
                pluginKey: UPLOAD_ENTRY.pluginKey,
                name: UPLOAD_ENTRY.name,
                skills: ['draft-release-notes'],
                installation: INSTALLATION,
              },
            ],
          },
          201,
        );
      },
      'GET /api/plugins/marketplaces': () => json({ sources: uploaded ? [UPLOAD_SOURCE] : [] }),
      'GET /api/plugins/marketplaces/entries': () =>
        json({ entries: uploaded ? [UPLOAD_ENTRY] : [] }),
      'GET /api/plugins/marketplace-installations': () =>
        json({ installations: uploaded ? [INSTALLATION] : [] }),
    });
  }

  it('refetches the install state, so the manage table gains the row', async () => {
    const calls = stubAfterUpload();
    const onCreateSkill = vi.fn();
    const { result } = renderHook(() => useDirectoryAdapter({ onCreateSkill }));
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });
    expect(result.current.plugins?.manage?.rows.some((row) => row.id === 'entry-9')).toBe(false);

    await act(async () => {
      await result.current.uploadPluginArchive?.(
        new File([new Uint8Array([1, 2, 3])], 'release-notes-pack.zip'),
      );
    });

    await waitFor(() => {
      expect(
        result.current.plugins?.manage?.rows.some((row) => row.name === 'release-notes-pack'),
      ).toBe(true);
    });
    expect(calls).toContain('GET /api/plugins/marketplace-installations');
  });

  it('reports what was installed to the dialog', async () => {
    stubAfterUpload();
    const onCreateSkill = vi.fn();
    const { result } = renderHook(() => useDirectoryAdapter({ onCreateSkill }));
    await act(async () => {
      await result.current.queryEntries?.('plugins', DEFAULT_PLUGIN_QUERY);
    });

    let outcome;
    await act(async () => {
      outcome = await result.current.uploadPluginArchive?.(
        new File([new Uint8Array([1, 2, 3])], 'release-notes-pack.zip'),
      );
    });

    expect(outcome).toEqual({
      title: 'Plugin installed',
      lines: ['release-notes-pack', '1 skill is now available in chat.'],
    });
  });

  it('raises the server rejection to the dialog', async () => {
    stubPluginRoutes({
      'POST /api/plugins/uploads': () =>
        json(
          {
            error: {
              code: 'PLUGIN_UPLOAD_REJECTED',
              message: 'That file is not a readable zip archive.',
            },
          },
          422,
        ),
    });
    const onCreateSkill = vi.fn();
    const { result } = renderHook(() => useDirectoryAdapter({ onCreateSkill }));
    await expect(
      result.current.uploadPluginArchive?.(new File([new Uint8Array([1])], 'broken.zip')),
    ).rejects.toThrow('That file is not a readable zip archive.');
  });
});
