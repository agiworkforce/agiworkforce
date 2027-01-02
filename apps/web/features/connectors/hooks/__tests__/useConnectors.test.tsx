import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const toastError = vi.fn();
const toastSuccess = vi.fn();
const toastInfo = vi.fn();
const toastWarning = vi.fn();
const routerPush = vi.hoisted(() => vi.fn());
const clerkUserState = vi.hoisted(() => ({
  isLoaded: true,
  isSignedIn: true,
  user: { id: 'user-1' } as { id: string } | null,
}));
const askConnectorConsent = vi.hoisted(() =>
  vi.fn<(connector: { id: string; name: string }) => Promise<boolean>>(),
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
}));

vi.mock('sonner', () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    success: (...args: unknown[]) => toastSuccess(...args),
    info: (...args: unknown[]) => toastInfo(...args),
    warning: (...args: unknown[]) => toastWarning(...args),
  },
}));

vi.mock('@clerk/nextjs', () => ({
  useUser: () => clerkUserState,
}));

vi.mock('@/features/connectors/components/ConnectorConsentDialog', () => ({
  askConnectorConsent,
}));

vi.mock('@/lib/client/csrf', () => ({
  getCsrfToken: vi.fn().mockResolvedValue('test-csrf-token'),
}));

import {
  beginConnectIntent,
  peekConnectIntent,
  resetConnectIntentForTests,
  setConnectIntentAccount,
} from '@/features/connectors/lib/connect-intent';
import {
  connectorOfferDismissed,
  dismissConnectorOffer,
} from '@/features/connectors/lib/connector-offer-dismissals';
import {
  replyConnectHandler,
  useConnectors,
  useBrokerOutcome,
  invalidateConnectorsCache,
  withConnectorReturnPath,
  currentConnectorReturnPath,
  settingsConnectorReturnPath,
} from '../use-connectors';
import type { ReactNode } from 'react';
import { CapabilityProvider } from '@agiworkforce/unified-chat';

function stubLocation(href: string): { current: string } {
  const url = new URL(href);
  const record = { current: url.toString() };
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: {
      origin: url.origin,
      pathname: url.pathname,
      search: url.search,
      get href() {
        return record.current;
      },
      set href(next: string) {
        record.current = next;
      },
      hash: url.hash,
    },
  });
  return record;
}

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  };
}

const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');

beforeEach(() => {
  askConnectorConsent.mockResolvedValue(true);
});

describe('useConnectors, OAuth grants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clerkUserState.isLoaded = true;
    clerkUserState.isSignedIn = true;
    invalidateConnectorsCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
  });

  it('carries source, granted scopes and needsReauthorization from GET /api/connectors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          connectors: [
            {
              connectorId: 'linear',
              connectedAt: '2026-08-01T00:00:00.000Z',
              updatedAt: '2026-08-01T00:00:00.000Z',
              source: 'oauth',
              scopes: ['read', 'write:issue'],
              needsReauthorization: false,
            },
            {
              connectorId: 'cloudflare',
              connectedAt: '2026-07-01T00:00:00.000Z',
              source: 'oauth',
              scopes: ['read_content'],
              needsReauthorization: true,
            },
          ],
          available: ['linear', 'cloudflare'],
        }),
      ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.sources['linear']).toBe('oauth');
    expect(result.current.grantedScopes['linear']).toEqual(['read', 'write:issue']);
    expect(result.current.needsReauthorizationIds.has('linear')).toBe(false);
    expect(result.current.needsReauthorizationIds.has('cloudflare')).toBe(true);
    expect(result.current.availableIds.has('linear')).toBe(true);
  });

  it('turns a connector-list server failure into safe status-aware copy', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500, { error: 'trace' })));

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('Something went wrong on our side. Try again shortly.');
    expect(result.current.error).not.toContain('500');
  });

  it('names an unreachable connector service without showing browser wording', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('Could not reach the server.');
    expect(result.current.error).not.toContain('Failed to fetch');
  });

  it('maps each display id to the id the chat tool loop uses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          connectors: [
            { connectorId: 'linear', source: 'oauth' },
            {
              connectorId: 'io.datadog/mcp',
              toolConnectorId: 'custom-abc123def0',
              source: 'custom',
              name: 'Datadog',
            },
            {
              connectorId: 'ch.cowork24/booking',
              toolConnectorId: 'dir-0123456789ab',
              source: 'oauth',
            },
          ],
          available: ['linear'],
        }),
      ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.toolConnectorIds).toEqual({
      linear: 'linear',
      'io.datadog/mcp': 'custom-abc123def0',
      'ch.cowork24/booking': 'dir-0123456789ab',
    });
  });

  it('uses App Router navigation for a signed-out connector action', async () => {
    clerkUserState.isSignedIn = false;
    stubLocation('https://app.example.com/connectors?category=Developer');

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.connect('linear', 'oauth');
    });

    expect(routerPush).toHaveBeenCalledWith(
      '/login?redirectTo=%2Fconnectors%3Fcategory%3DDeveloper',
    );
  });

  it('follows oauthStartPath on a 409 and appends the current page as returnPath', async () => {
    const location = stubLocation('https://app.example.com/connectors?category=Developer');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: ['linear'] }))
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'This connector connects through OAuth authorization, not a directory toggle.',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.connect('linear', 'oauth');
    });

    const target = new URL(location.current, 'https://app.example.com');
    expect(target.pathname).toBe('/api/connectors/oauth/start');
    expect(target.searchParams.get('connectorId')).toBe('linear');
    expect(target.searchParams.get('returnPath')).toBe('/connectors?category=Developer');
    expect(toastError).not.toHaveBeenCalled();
    expect(askConnectorConsent).toHaveBeenCalledWith({
      id: 'linear',
      name: 'Linear',
      requestedPermissions: null,
    });
  });

  it('hands the consent dialog what the authorize request will carry, when the server says', async () => {
    stubLocation('https://app.example.com/connectors');
    const requested = [
      {
        scope: 'read',
        sentence: 'Reads your Linear issues and projects.',
        access: 'read' as const,
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            connectors: [],
            available: ['linear'],
            requestedPermissions: { linear: requested },
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'This connector connects through OAuth authorization, not a directory toggle.',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.requestedPermissions).toEqual({ linear: requested }));

    await act(async () => {
      await result.current.connect('linear', 'oauth');
    });

    expect(askConnectorConsent).toHaveBeenCalledWith({
      id: 'linear',
      name: 'Linear',
      requestedPermissions: requested,
    });
  });

  it('a card press carries a fresh intent nonce in the return path and keeps the row unconnected', async () => {
    resetConnectIntentForTests();
    const location = stubLocation('https://app.example.com/chat/conv-1');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: ['linear'] }))
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'OAuth',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.connect('linear', 'oauth', {
        intent: { conversationId: 'conv-1', messageId: 'reply-1' },
      });
    });

    const intent = peekConnectIntent();
    expect(intent).toMatchObject({
      connectorId: 'linear',
      conversationId: 'conv-1',
      messageId: 'reply-1',
    });
    const target = new URL(location.current, 'https://app.example.com');
    expect(target.searchParams.get('returnPath')).toBe(
      `/chat/conv-1?connect_intent=${intent?.nonce ?? ''}`,
    );
    expect(result.current.connectedIds.has('linear')).toBe(false);
    resetConnectIntentForTests();
  });

  it('a card press the user declines at consent leaves no intent behind', async () => {
    resetConnectIntentForTests();
    stubLocation('https://app.example.com/chat/conv-1');
    askConnectorConsent.mockResolvedValue(false);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: ['linear'] }))
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'OAuth',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.connect('linear', 'oauth', {
        intent: { conversationId: 'conv-1', messageId: 'reply-1' },
      });
    });
    expect(peekConnectIntent()).toBeNull();
  });

  it('a connect started from Settings replaces a card intent for the same connector', async () => {
    resetConnectIntentForTests();
    setConnectIntentAccount('user-1');
    beginConnectIntent('linear', { conversationId: 'conv-1', messageId: 'reply-1' });
    const location = stubLocation('https://app.example.com/connectors');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: ['linear'] }))
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'OAuth',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.connect('linear', 'oauth');
    });

    expect(peekConnectIntent()).toBeNull();
    const target = new URL(location.current, 'https://app.example.com');
    expect(target.searchParams.get('returnPath')).toBe('/connectors');
  });

  it('a tool step card on a reply that is not the last starts no continuation', async () => {
    resetConnectIntentForTests();
    setConnectIntentAccount('user-1');
    const location = stubLocation('https://app.example.com/chat/conv-1');
    replyConnectHandler({
      conversationId: 'conv-1',
      messageId: 'reply-1',
      isLatestTurn: false,
    }).connect({
      connectorId: 'linear',
      connectorName: 'Linear',
      toolName: 'search_issues',
      qualifiedToolName: 'mcp__linear__search_issues',
      reason: 'not_connected',
      connectUrl: '/api/connectors/oauth/start?connectorId=linear',
      scopes: [],
    });
    await waitFor(() => expect(location.current).toContain('/api/connectors/oauth/start'));
    expect(peekConnectIntent()).toBeNull();
    const target = new URL(location.current, 'https://app.example.com');
    expect(target.searchParams.get('returnPath')).toBe('/chat/conv-1');
  });

  it('a tool step card hands the consent dialog what the authorize request will carry', async () => {
    resetConnectIntentForTests();
    invalidateConnectorsCache();
    const requested = [
      {
        scope: 'read',
        sentence: 'Reads your Linear issues and projects.',
        access: 'read' as const,
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { connectors: [], requestedPermissions: { linear: requested } }),
        ),
    );
    const location = stubLocation('https://app.example.com/chat/conv-1');
    replyConnectHandler({
      conversationId: 'conv-1',
      messageId: 'reply-1',
      isLatestTurn: false,
    }).connect({
      connectorId: 'linear',
      connectorName: 'Linear',
      toolName: 'search_issues',
      qualifiedToolName: 'mcp__linear__search_issues',
      reason: 'not_connected',
      connectUrl: '/api/connectors/oauth/start?connectorId=linear',
      scopes: [],
    });
    await waitFor(() => expect(location.current).toContain('/api/connectors/oauth/start'));
    expect(askConnectorConsent).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'linear', requestedPermissions: requested }),
    );
    vi.unstubAllGlobals();
    invalidateConnectorsCache();
  });

  it('a tool step card on the last reply names that reply as the one to continue', async () => {
    resetConnectIntentForTests();
    setConnectIntentAccount('user-1');
    const location = stubLocation('https://app.example.com/chat/conv-1');
    replyConnectHandler({
      conversationId: 'conv-1',
      messageId: 'reply-1',
      isLatestTurn: true,
    }).connect({
      connectorId: 'linear',
      connectorName: 'Linear',
      toolName: 'search_issues',
      qualifiedToolName: 'mcp__linear__search_issues',
      reason: 'not_connected',
      connectUrl: '/api/connectors/oauth/start?connectorId=linear',
      scopes: [],
    });
    await waitFor(() => expect(location.current).toContain('/api/connectors/oauth/start'));
    expect(peekConnectIntent()).toMatchObject({ messageId: 'reply-1', userId: 'user-1' });
    resetConnectIntentForTests();
  });

  it('a sign-out clears a card intent and the Not now list', async () => {
    resetConnectIntentForTests();
    setConnectIntentAccount('user-1');
    beginConnectIntent('linear', { conversationId: 'conv-1', messageId: 'reply-1' });
    dismissConnectorOffer('reply-1');
    clerkUserState.isSignedIn = false;
    clerkUserState.user = null;
    vi.stubGlobal('fetch', vi.fn());
    renderHook(() => useConnectors());
    await waitFor(() => expect(peekConnectIntent()).toBeNull());
    expect(connectorOfferDismissed('reply-1')).toBe(false);
    clerkUserState.isSignedIn = true;
    clerkUserState.user = { id: 'user-1' };
  });

  it('never carries an old intent nonce into a new return path', () => {
    stubLocation(`https://app.example.com/chat/conv-1?x=1&connect_intent=${'ab'.repeat(16)}`);
    expect(currentConnectorReturnPath()).toBe('/chat/conv-1?x=1');
  });

  it('stays on the page and lists nothing as connected when the user denies consent', async () => {
    const location = stubLocation('https://app.example.com/connectors');
    askConnectorConsent.mockResolvedValue(false);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: ['linear'] }))
      .mockResolvedValueOnce(
        jsonResponse(409, {
          error: 'This connector connects through OAuth authorization, not a directory toggle.',
          connectorId: 'linear',
          oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.connect('linear', 'oauth');
    });

    expect(location.current).toBe('https://app.example.com/connectors');
    expect(result.current.connectedIds.has('linear')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('still follows installStartPath for the GitHub App install flow', async () => {
    const location = stubLocation('https://app.example.com/connectors');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: ['github'] }))
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'GitHub connects through the GitHub App install flow, not a directory toggle.',
            connectorId: 'github',
            installStartPath: '/api/github/install/start',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.connect('github', 'oauth');
    });

    expect(location.current).toBe('/api/github/install/start');
  });

  it('surfaces the server message and rolls back when no flow exists', async () => {
    stubLocation('https://app.example.com/connectors');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { connectors: [], available: [] }))
        .mockResolvedValueOnce(
          jsonResponse(501, {
            error: "This provider can't be connected here. Use its own sign-in or credentials.",
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.connect('asana', 'oauth');
    });

    expect(result.current.connectedIds.has('asana')).toBe(false);
    expect(toastError).toHaveBeenCalledWith(
      expect.stringContaining(
        "This provider can't be connected here. Use its own sign-in or credentials.",
      ),
    );
  });

  it('reconnect keeps the connector listed while sending the user back to the provider', async () => {
    const location = stubLocation('https://app.example.com/connectors');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            connectors: [
              {
                connectorId: 'linear',
                source: 'oauth',
                scopes: ['read'],
                needsReauthorization: true,
              },
            ],
            available: ['linear'],
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(409, {
            error: 'This connector connects through OAuth authorization, not a directory toggle.',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.connectedIds.has('linear')).toBe(true);

    await act(async () => {
      await result.current.reconnect('linear');
    });

    expect(result.current.connectedIds.has('linear')).toBe(true);
    expect(location.current).toContain('/api/connectors/oauth/start');
  });

  it('drops the cached scopes once a disconnect succeeds', async () => {
    stubLocation('https://app.example.com/connectors');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            connectors: [
              {
                connectorId: 'linear',
                source: 'oauth',
                scopes: ['read'],
                needsReauthorization: true,
              },
            ],
            available: ['linear'],
          }),
        )
        .mockResolvedValueOnce(jsonResponse(200, { success: true })),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.disconnect('linear');
    });

    expect(result.current.connectedIds.has('linear')).toBe(false);
    expect(result.current.grantedScopes['linear']).toBeUndefined();
    expect(result.current.needsReauthorizationIds.has('linear')).toBe(false);
    expect(toastWarning).not.toHaveBeenCalled();
  });

  it('keeps a notice on screen when the vendor did not confirm the revocation', async () => {
    const notice =
      'Disconnected here, but access was not revoked at Linear, so access may remain until you ' +
      'remove it in your Linear account settings.';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(200, {
            connectors: [{ connectorId: 'linear', source: 'oauth', scopes: ['read'] }],
            available: ['linear'],
          }),
        )
        .mockResolvedValueOnce(jsonResponse(200, { success: true, vendorNotice: notice })),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.disconnect('linear');
    });

    expect(result.current.connectedIds.has('linear')).toBe(false);
    expect(toastWarning).toHaveBeenCalledWith(notice, {
      id: 'connector-vendor-notice-linear',
      duration: Infinity,
    });
    expect(toastError).not.toHaveBeenCalled();
  });
});

describe('WEB-CONNECTORS-SSR-HANG-2026-07-11 · the shared connector cache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateConnectorsCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // The cache is module scope and keyed by nothing, so a response that lands
  // after the cache was cleared used to repopulate it with the account that had
  // just been left, and the next account read those connectors for the whole TTL.
  it('refuses to fill a cache that was cleared while the request was in flight', async () => {
    let releaseFirst!: (value: unknown) => void;
    const firstBody = new Promise((resolve) => {
      releaseFirst = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => firstBody })
      .mockResolvedValue(
        jsonResponse(200, { connectors: [{ connectorId: 'second-account-connector' }] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const first = renderHook(() => useConnectors());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    // The account changes; the earlier request has not answered yet.
    act(() => {
      invalidateConnectorsCache();
    });
    await act(async () => {
      releaseFirst({ connectors: [{ connectorId: 'first-account-connector' }] });
      await Promise.resolve();
    });
    first.unmount();

    const second = renderHook(() => useConnectors());
    await waitFor(() => expect(second.result.current.loading).toBe(false));

    expect(second.result.current.connectedIds.has('first-account-connector')).toBe(false);
    expect(second.result.current.connectedIds.has('second-account-connector')).toBe(true);
  });

  it('serves one request to concurrent consumers and still answers a later one', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { connectors: [{ connectorId: 'shared' }] }));
    vi.stubGlobal('fetch', fetchMock);

    const a = renderHook(() => useConnectors());
    const b = renderHook(() => useConnectors());
    await waitFor(() => expect(a.result.current.loading).toBe(false));
    await waitFor(() => expect(b.result.current.loading).toBe(false));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(b.result.current.connectedIds.has('shared')).toBe(true);
  });
});

describe('connector OAuth start-path helpers', () => {
  afterEach(() => {
    if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
  });

  it('adds returnPath to the server-built start path without touching its other params', () => {
    stubLocation('https://app.example.com/connectors');
    expect(
      withConnectorReturnPath('/api/connectors/oauth/start?connectorId=linear', '/connectors'),
    ).toBe('/api/connectors/oauth/start?connectorId=linear&returnPath=%2Fconnectors');
  });

  it.each(['https://evil.example.com/steal', '//evil.example.com/steal', '\\/evil', 'relative'])(
    'refuses %s as a start path',
    (candidate) => {
      stubLocation('https://app.example.com/connectors');
      expect(withConnectorReturnPath(candidate, '/connectors')).toBeNull();
    },
  );

  it('strips a previous broker outcome out of the return path', () => {
    stubLocation('https://app.example.com/connectors?status=denied&connector=linear&tab=all');
    expect(currentConnectorReturnPath()).toBe('/connectors?tab=all');
  });
});

describe('useBrokerOutcome', () => {
  const replaceState = vi.fn();
  const originalReplaceState = window.history.replaceState;

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState = replaceState as typeof window.history.replaceState;
  });

  afterEach(() => {
    window.history.replaceState = originalReplaceState;
    if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
  });

  it.each([
    ['connected', 'success', 'Cloudflare is connected.'],
    ['denied', 'error', 'Authorization for Cloudflare was declined. Nothing was connected.'],
    ['failed', 'error', 'Cloudflare did not finish authorizing. Try connecting it again.'],
    [
      'invalid_state',
      'error',
      'The authorization for Cloudflare expired before it completed. Start the connection again.',
    ],
    ['unavailable', 'error', 'Cloudflare cannot be connected right now. Try again later.'],
    ['error', 'error', 'Something went wrong connecting Cloudflare. Try again.'],
    ['open', 'info', 'Cloudflare needs no authorization and is ready to use.'],
  ])('announces %s', (status, tone, message) => {
    stubLocation(`https://app.example.com/chat?connector=cloudflare&status=${status}`);
    const onConnected = vi.fn();

    renderHook(() => useBrokerOutcome(onConnected));

    const sink = tone === 'success' ? toastSuccess : tone === 'info' ? toastInfo : toastError;
    expect(sink).toHaveBeenCalledWith(message);
    expect(onConnected).toHaveBeenCalledTimes(tone === 'success' ? 1 : 0);
  });

  it('names an unrecognised connector generically rather than printing its id', () => {
    stubLocation('https://app.example.com/chat?connector=not-a-real-one&status=denied');

    renderHook(() => useBrokerOutcome(vi.fn()));

    expect(toastError).toHaveBeenCalledWith(
      'Authorization for This connector was declined. Nothing was connected.',
    );
  });

  it('clears the outcome params so a reload does not replay the toast', () => {
    stubLocation('https://app.example.com/chat?connector=cloudflare&status=denied&tab=all');

    renderHook(() => useBrokerOutcome(vi.fn()));

    expect(replaceState).toHaveBeenCalledWith(null, '', '/chat?tab=all');
  });

  it('stays silent when there is no outcome to report', () => {
    stubLocation('https://app.example.com/chat');

    renderHook(() => useBrokerOutcome(vi.fn()));

    expect(toastError).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('clears an unknown status without announcing anything', () => {
    stubLocation('https://app.example.com/chat?connector=cloudflare&status=weird');

    renderHook(() => useBrokerOutcome(vi.fn()));

    expect(replaceState).toHaveBeenCalledWith(null, '', '/chat');
    expect(toastError).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});

describe('useConnectors, deployment setup requirements', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clerkUserState.isLoaded = true;
    clerkUserState.isSignedIn = true;
    invalidateConnectorsCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('carries the setup notice each curated connector still needs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(200, {
          connectors: [],
          available: ['cloudflare'],
          setup: {
            gmail: {
              kind: 'oauth-client-pair',
              missingEnv: [],
              message: 'Connecting Gmail needs setup by the operator of this deployment.',
            },
          },
        }),
      ),
    );

    const { result } = renderHook(() => useConnectors());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.setupRequirements['gmail']?.message).toBe(
      'Connecting Gmail needs setup by the operator of this deployment.',
    );
    expect(result.current.setupRequirements['cloudflare']).toBeUndefined();
  });
});

describe('useBrokerOutcome for a directory record', () => {
  const replaceState = vi.fn();
  const originalReplaceState = window.history.replaceState;

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState = replaceState as typeof window.history.replaceState;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState = originalReplaceState;
    if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
  });

  it('names the server from the directory and links its documentation when registration is refused', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(200, {
        entry: { name: 'Cowork24', documentationUrl: 'https://cowork24.ch/docs/mcp' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    stubLocation(
      'https://app.example.com/chat?connector=ch.cowork24%2Fbooking&status=registration_rejected',
    );

    renderHook(() => useBrokerOutcome(vi.fn()));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Cowork24 refused to register AGI, so it can’t be connected here.',
        expect.objectContaining({
          action: expect.objectContaining({ label: 'Open documentation' }),
        }),
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/connectors/directory/ch.cowork24/booking',
      expect.anything(),
    );
    expect(replaceState).toHaveBeenCalledWith(null, '', '/chat');
  });

  it.each([
    ['removed', 'The account you used before was disconnected'],
    ['remains', "Remove it in that account's settings."],
    ['in_use', 'stays signed in for another connector'],
    ['unknown', 'the approvals you saved for it were cleared'],
  ])('says what became of a replaced account (%s)', (previous, sentence) => {
    stubLocation(
      `https://app.example.com/chat?connector=cloudflare&status=connected&previous=${previous}`,
    );
    const onConnected = vi.fn();

    renderHook(() => useBrokerOutcome(onConnected));

    expect(toastSuccess).toHaveBeenCalledWith(expect.stringContaining('Cloudflare is connected. '));
    expect(toastSuccess).toHaveBeenCalledWith(expect.stringContaining(sentence));
    expect(onConnected).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/chat');
  });

  it.each(['constructor', 'toString'])(
    'takes no built-in name from the address for an outcome or an account state (%s)',
    (name) => {
      stubLocation(`https://app.example.com/chat?connector=cloudflare&status=${name}`);
      renderHook(() => useBrokerOutcome(vi.fn()));
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();

      stubLocation(
        `https://app.example.com/chat?connector=cloudflare&status=connected&previous=${name}`,
      );
      renderHook(() => useBrokerOutcome(vi.fn()));
      expect(toastSuccess).toHaveBeenCalledExactlyOnceWith('Cloudflare is connected.');
    },
  );

  it('announces a connected directory record by its real name', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { entry: { name: 'Tandem Docs MCP', documentationUrl: null } }),
        ),
    );
    stubLocation('https://app.example.com/chat?connector=ac.tandem%2Fdocs-mcp&status=connected');
    const onConnected = vi.fn();

    renderHook(() => useBrokerOutcome(onConnected));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Tandem Docs MCP is connected.'));
    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it('falls back to a generic name when the directory lookup fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(404, {})));
    stubLocation('https://app.example.com/chat?connector=io.github.x%2Fy&status=denied');

    renderHook(() => useBrokerOutcome(vi.fn()));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Authorization for This connector was declined. Nothing was connected.',
      ),
    );
  });
});

describe('settingsConnectorReturnPath', () => {
  it('comes back to this page with Settings open on the connector, without broker params', () => {
    stubLocation('https://app.example.com/chat/abc?tab=all&connector=x&status=connected');
    expect(settingsConnectorReturnPath('gmail')).toBe(
      '/chat/abc?tab=all#settings/customize-connectors/browse/gmail',
    );
    expect(settingsConnectorReturnPath(null)).toBe(
      '/chat/abc?tab=all#settings/customize-connectors',
    );
  });
});

describe('a connector sign-in the server refused before it began', () => {
  const replaceState = vi.fn();
  const originalReplaceState = window.history.replaceState;

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState = replaceState as typeof window.history.replaceState;
  });

  afterEach(() => {
    window.history.replaceState = originalReplaceState;
    if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
  });

  function lastRefusal(): { message: string; action: { label: string; onClick: () => void } } {
    const call = toastError.mock.calls.at(-1) as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    return { message: call[0], action: call[1].action };
  }

  it('names the plan as the reason and offers Upgrade', () => {
    stubLocation('https://app.example.com/chat?connector=cloudflare&status=policy_blocked');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CapabilityProvider
        platform="web"
        document={{
          granted: [],
          deniedBy: { canUseConnectors: ['tier'] },
          sources: { model: 'm', tier: 'tier:free', surface: 'surface:web', settings: 's' },
        }}
      >
        {children}
      </CapabilityProvider>
    );

    renderHook(() => useBrokerOutcome(vi.fn()), { wrapper });

    const refusal = lastRefusal();
    expect(refusal.message).toContain('Cloudflare was not connected.');
    expect(refusal.message).toContain('Your current plan does not include this.');
    expect(refusal.action.label).toBe('Upgrade');
  });

  it('says a connector that is not open yet is coming soon and offers the others', () => {
    stubLocation('https://app.example.com/chat?connector=box&status=policy_blocked');

    renderHook(() => useBrokerOutcome(vi.fn()));

    const refusal = lastRefusal();
    expect(refusal.message).toContain('cannot be connected yet');
    expect(refusal.action.label).toBe('Browse connectors');
  });

  it("gives Google's limit on new sign-ins as the reason when the refusal names it", () => {
    stubLocation(
      'https://app.example.com/chat?connector=gmail&status=policy_blocked&reason=google_account_cap',
    );

    renderHook(() => useBrokerOutcome(vi.fn()));

    const refusal = lastRefusal();
    expect(refusal.message).toContain('Gmail was not connected.');
    expect(refusal.message).toContain('Google is still verifying this app');
    expect(refusal.message).not.toContain(
      "wasn't connected. Your workspace rules or an unconfirmed email may block it.",
    );
    expect(refusal.action.label).toBe('Browse connectors');
  });

  it('points to the connector page for a workspace rule or an unconfirmed email', () => {
    const location = stubLocation(
      'https://app.example.com/chat?connector=cloudflare&status=policy_blocked',
    );

    renderHook(() => useBrokerOutcome(vi.fn()));

    const refusal = lastRefusal();
    expect(refusal.message).toContain(
      "wasn't connected. Your workspace rules or an unconfirmed email may block it.",
    );
    expect(refusal.action.label).toBe('See why');
    refusal.action.onClick();
    expect((window.location as unknown as { hash: string }).hash).toBe(
      '#settings/customize-connectors/browse/cloudflare',
    );
    expect(location).toBeDefined();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/chat');
  });
});
