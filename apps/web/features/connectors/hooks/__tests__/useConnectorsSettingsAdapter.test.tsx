import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import {
  billingPlanCapabilityUpgradeMessage,
  type CapabilityDocumentWireView,
} from '@agiworkforce/types';
import { CapabilityProvider } from '@agiworkforce/unified-chat';
import { DirectoryActionConfirmation } from '@agiworkforce/ui';
import { onAppCommand } from '@shared/lib/app-commands';
import { CONNECTORS_PLAN_LOCK } from '@/features/directory/services/connectors-directory';

type TypesModule = typeof import('@agiworkforce/types');

const connectorRelease = vi.hoisted(() => ({ released: null as boolean | null }));
vi.mock('@agiworkforce/types', async (original) => {
  const actual = await original<TypesModule>();
  return {
    ...actual,
    connectorsReleased: (...args: Parameters<typeof actual.connectorsReleased>) =>
      connectorRelease.released ?? actual.connectorsReleased(...args),
  };
});

const directoryOptions = vi.hoisted(() => ({
  current: null as null | Record<string, unknown>,
}));
const directoryInstall = vi.hoisted(() => vi.fn());

vi.mock('@/features/directory', () => ({
  CONNECTOR_REAUTHORIZATION_COPY: 'Reconnect this connector.',
  CONNECTOR_NOT_RESPONDING_COPY: 'Not responding to recent requests.',
  useDirectoryAdapter: (options: Record<string, unknown>) => {
    directoryOptions.current = options;
    return {
      loadSection: vi.fn(),
      install: directoryInstall,
      sections: ['connectors'],
      connectors: { entries: [], installable: true },
    };
  },
}));

const toastWarning = vi.hoisted(() => vi.fn());
const askConnectorConsent = vi.hoisted(() =>
  vi.fn<(connector: { id: string; name: string }) => Promise<boolean>>(),
);
vi.mock('@/features/connectors/components/ConnectorConsentDialog', () => ({
  askConnectorConsent,
}));
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: toastWarning },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn().mockResolvedValue('csrf-1') }));

vi.mock('@/features/connectors/components/ConnectorApiKeyForm', () => ({
  ConnectorApiKeyForm: () => <div data-testid="api-key-form" />,
}));
vi.mock('@/features/connectors/components/ConnectorCapabilitiesPanel', () => ({
  ConnectorCapabilitiesPanel: ({
    connectorRef,
    connectorName,
    onReconnect,
    grantRevision,
  }: {
    connectorRef: string;
    connectorName?: string;
    onReconnect?: () => unknown;
    grantRevision?: string;
  }) => (
    <div
      data-testid="capabilities"
      data-ref={connectorRef}
      data-name={connectorName}
      data-revision={grantRevision}
    >
      {onReconnect ? (
        <button type="button" onClick={() => void onReconnect()}>
          reconnect from capabilities
        </button>
      ) : null}
    </div>
  ),
}));
vi.mock('@/features/connectors/components/ToolPermissionsPanel', () => ({
  ToolPermissionsPanel: ({
    connector,
    inline,
    onOpenChange,
  }: {
    connector: { id: string; name: string; iconText: string };
    inline?: boolean;
    onOpenChange: (open: boolean) => void;
  }) => (
    <div
      data-testid="tool-permissions"
      data-id={connector.id}
      data-name={connector.name}
      data-icon-text={connector.iconText}
      data-inline={String(inline === true)}
    >
      <button type="button" onClick={() => onOpenChange(false)}>
        close permissions
      </button>
    </div>
  ),
}));
vi.mock('@/features/connectors/components/ConnectorConsentSummary', () => ({
  ConnectorConsentSummary: () => <div data-testid="consent" />,
}));
vi.mock('@/features/connectors/components/ConnectorScopeList', () => ({
  ConnectorScopeList: ({ connectorId }: { connectorId: string }) => (
    <div data-testid="scopes" data-id={connectorId} />
  ),
  ConnectorGrantedScopeList: ({ scopes }: { scopes: readonly string[] }) => (
    <div data-testid="granted-scopes" data-count={scopes.length} />
  ),
}));

import {
  disconnectConfirmDescription,
  useConnectorsSettingsAdapter,
  type ConnectorsSettingsAdapterResult,
} from '../useConnectorsSettingsAdapter';

const CONNECTED_BODY = {
  connectors: [
    {
      connectorId: 'io.sentry/mcp',
      connectedAt: '2026-09-05T00:00:00.000Z',
      needsReauthorization: false,
    },
  ],
  available: [],
};

const LINKED_ROW = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Sentry',
  url: 'https://mcp.sentry.dev/mcp',
  createdAt: '2026-09-05T00:00:00.000Z',
  directoryId: 'io.sentry/mcp',
};

const SELF_ADDED_ROW = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'My own MCP',
  url: 'https://mcp.example.com/mcp',
  createdAt: '2026-09-05T00:00:00.000Z',
};

function stubFetch(customRows: unknown[], connectedBody: unknown = CONNECTED_BODY) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown) => {
      const url = String(input);
      const body = url.includes('/api/connectors/custom')
        ? { connectors: customRows }
        : url.includes('/api/github/installations')
          ? { installations: [] }
          : connectedBody;
      return { ok: true, status: 200, json: async () => body };
    }),
  );
}

/** Disconnect asks first; this is the person choosing Disconnect in that dialog. */
async function confirmAndRun(
  handler: (id: string) => Promise<void>,
  id: string,
): Promise<DirectoryActionConfirmation> {
  const caught = await handler(id).then(
    () => null,
    (error: unknown) => error,
  );
  expect(caught).toBeInstanceOf(DirectoryActionConfirmation);
  const confirmation = caught as DirectoryActionConfirmation;
  await confirmation.run();
  return confirmation;
}

function renderAdapter() {
  return renderHook(() =>
    useConnectorsSettingsAdapter({
      open: true,
      authedHeaders: async () => ({}),
    }),
  );
}

function footerFor(detail: Record<string, unknown>, connectorId: string): ReactNode {
  const render = directoryOptions.current?.['renderConnectorDetailFooter'] as (
    id: string,
    detail: unknown,
  ) => ReactNode;
  return render(connectorId, detail);
}

beforeEach(() => {
  vi.clearAllMocks();
  directoryOptions.current = null;
  connectorRelease.released = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('duplicate tiles', () => {
  it('does not list a directory-linked row as its own custom connector', async () => {
    stubFetch([LINKED_ROW, SELF_ADDED_ROW]);
    renderAdapter();

    await waitFor(() => {
      const curated = directoryOptions.current?.['curatedConnectors'] as { id: string }[];
      expect(curated.some((c) => c.id.endsWith(SELF_ADDED_ROW.id))).toBe(true);
    });

    const curated = directoryOptions.current?.['curatedConnectors'] as { id: string }[];
    expect(curated.some((c) => c.id.endsWith(LINKED_ROW.id))).toBe(false);

    const connected = directoryOptions.current?.['connectedConnectors'] as {
      connectorId: string;
    }[];
    expect(connected.map((c) => c.connectorId)).toContain('io.sentry/mcp');
    expect(connected.some((c) => c.connectorId.endsWith(LINKED_ROW.id))).toBe(false);
  });
});

describe('a refused connectors load', () => {
  const SESSION_EXPIRED = /Your session expired/;

  function stubRefusal(status: number, body: unknown) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes('/api/connectors/custom')) {
          return { ok: true, status: 200, json: async () => ({ connectors: [] }) };
        }
        if (url.includes('/api/github/installations')) {
          return { ok: true, status: 200, json: async () => ({ installations: [] }) };
        }
        return { ok: false, status, json: async () => body };
      }),
    );
  }

  async function shownError(): Promise<string> {
    renderAdapter();
    await waitFor(() => {
      expect(directoryOptions.current?.['connectorsError']).toEqual(expect.any(String));
    });
    return directoryOptions.current?.['connectorsError'] as string;
  }

  it('shows the workspace sentence for a workspace policy refusal', async () => {
    const sentence =
      'Your workspace administrator only allows access from certain countries, and this request came from somewhere else.';
    stubRefusal(403, {
      error: { type: 'organization_policy', code: 'region_not_allowed', message: sentence },
    });
    expect(await shownError()).toBe(sentence);
  });

  it('shows the lockdown sentence rather than asking to sign in again', async () => {
    const sentence =
      'This workspace is locked down while an incident is investigated. Contact support.';
    stubRefusal(403, { error: { code: 'FORBIDDEN', message: sentence } });
    expect(await shownError()).toBe(sentence);
  });

  it('does not read another refusal as an expired session', async () => {
    stubRefusal(403, {});
    expect(await shownError()).not.toMatch(SESSION_EXPIRED);
  });

  it('keeps the expired session wording for a 401', async () => {
    stubRefusal(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    expect(await shownError()).toMatch(SESSION_EXPIRED);
  });

  it('says a 503 is temporary', async () => {
    stubRefusal(503, {
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable' },
    });
    const shown = await shownError();
    expect(shown).toMatch(/temporarily unavailable. Try again/);
    expect(shown).not.toMatch(SESSION_EXPIRED);
  });
});

describe('a connector that has stopped answering', () => {
  it('warns on the row rather than leaving it reading as connected', async () => {
    stubFetch([], {
      connectors: [
        {
          connectorId: 'io.sentry/mcp',
          connectedAt: '2026-09-05T00:00:00.000Z',
          needsReauthorization: false,
          health: 'not-responding',
        },
      ],
      available: [],
    });
    renderAdapter();

    await waitFor(() => {
      expect(directoryOptions.current?.['connectedConnectors']).toBeDefined();
    });

    const connected = directoryOptions.current?.['connectedConnectors'] as {
      connectorId: string;
      status?: string;
      warningLabel?: string;
    }[];
    const row = connected.find((c) => c.connectorId === 'io.sentry/mcp');
    expect(row?.status).toBe('warning');
    expect(row?.warningLabel).toBe('Not responding to recent requests.');
  });

  it('keeps the reconnect warning ahead of it, because an expired grant is the actionable cause', async () => {
    stubFetch([], {
      connectors: [
        {
          connectorId: 'io.sentry/mcp',
          connectedAt: '2026-09-05T00:00:00.000Z',
          needsReauthorization: true,
          health: 'not-responding',
        },
      ],
      available: [],
    });
    renderAdapter();

    await waitFor(() => {
      expect(directoryOptions.current?.['connectedConnectors']).toBeDefined();
    });

    const connected = directoryOptions.current?.['connectedConnectors'] as {
      connectorId: string;
      warningLabel?: string;
    }[];
    expect(connected.find((c) => c.connectorId === 'io.sentry/mcp')?.warningLabel).toBe(
      'Reconnect this connector.',
    );
  });
});

describe('connector detail footer', () => {
  it('shows the consent summary and requested scopes before connecting', async () => {
    stubFetch([]);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    render(<>{footerFor({ connected: false, tools: [] }, 'gmail')}</>);

    expect(screen.getByTestId('consent')).toBeVisible();
    expect(screen.getByTestId('scopes').getAttribute('data-id')).toBe('gmail');
    expect(screen.queryByTestId('capabilities')).toBeNull();
    expect(screen.queryByRole('button', { name: /Tool permissions/ })).toBeNull();
  });

  it('shows live capabilities and the tool permissions entry once connected', async () => {
    stubFetch([]);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    render(<>{footerFor({ connected: true, tools: ['search'] }, 'io.sentry/mcp')}</>);

    expect(screen.getByTestId('capabilities').getAttribute('data-ref')).toBe('io.sentry/mcp');
    expect(screen.getByRole('button', { name: /Tool permissions/ })).toBeVisible();
    expect(screen.queryByTestId('consent')).toBeNull();
    expect(screen.queryByTestId('scopes')).toBeNull();
  });
});

describe('tool permissions for a directory-sourced connector', () => {
  const DIRECTORY_ID = 'com.microsoft/microsoft-learn-mcp';

  function detail(patch: Record<string, unknown> = {}) {
    return {
      kind: 'connector',
      id: DIRECTORY_ID,
      name: 'Microsoft Learn',
      monogram: 'ML',
      connected: true,
      tools: ['microsoft_docs_search'],
      ...patch,
    };
  }

  it('expands inline in the detail pane for a connector that is in no curated list', async () => {
    stubFetch([]);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    render(<>{footerFor(detail(), DIRECTORY_ID)}</>);
    const toggle = screen.getByRole('button', { name: /Tool permissions/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('tool-permissions')).toBeNull();

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByTestId('tool-permissions');
    expect(panel.getAttribute('data-id')).toBe(DIRECTORY_ID);
    expect(panel.getAttribute('data-name')).toBe('Microsoft Learn');
    expect(panel.getAttribute('data-icon-text')).toBe('ML');
    expect(panel.getAttribute('data-inline')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the connector name when the record carries no monogram', async () => {
    stubFetch([]);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    render(<>{footerFor(detail({ monogram: undefined }), DIRECTORY_ID)}</>);
    fireEvent.click(screen.getByRole('button', { name: /Tool permissions/ }));

    expect(screen.getByTestId('tool-permissions').getAttribute('data-icon-text')).toBe('MI');
  });

  it('collapses on request and leaves nothing mounted once the pane is gone', async () => {
    stubFetch([]);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const view = render(<>{footerFor(detail(), DIRECTORY_ID)}</>);
    const toggle = screen.getByRole('button', { name: /Tool permissions/ });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'close permissions' }));
    expect(screen.queryByTestId('tool-permissions')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);
    expect(screen.getByTestId('tool-permissions')).toBeTruthy();
    view.unmount();
    expect(screen.queryByTestId('tool-permissions')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('github disconnect partial state', () => {
  const INSTALLATIONS = [
    {
      id: 'row-1',
      installation_id: 111,
      account_login: 'acme',
      account_type: 'Organization',
      created_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'row-2',
      installation_id: 222,
      account_login: 'personal',
      account_type: 'User',
      created_at: '2026-02-02T00:00:00.000Z',
    },
  ];

  function stubGithubFetch(failOn: number, errorBody: { error?: string }) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/github/installations')) {
          if (init?.method === 'DELETE') {
            const body = JSON.parse(String(init.body)) as { installationId: number };
            if (body.installationId === failOn) {
              return { ok: false, status: 502, json: async () => errorBody };
            }
            return { ok: true, status: 200, json: async () => ({ success: true }) };
          }
          return { ok: true, status: 200, json: async () => ({ installations: INSTALLATIONS }) };
        }
        if (url.includes('/api/connectors/custom')) {
          return { ok: true, status: 200, json: async () => ({ connectors: [] }) };
        }
        return { ok: true, status: 200, json: async () => CONNECTED_BODY };
      }),
    );
  }

  function directoryOption<T>(key: string): T {
    return directoryOptions.current?.[key] as T;
  }

  it('surfaces the reason GitHub gave instead of a generic retry line', async () => {
    stubGithubFetch(222, { error: 'The GitHub App is still installed on your account.' });
    renderAdapter();

    await waitFor(() =>
      expect(
        directoryOption<Array<{ connectorId: string }>>('connectedConnectors').some(
          (c) => c.connectorId === 'github',
        ),
      ).toBe(true),
    );

    const disconnect = directoryOption<(id: string) => Promise<void>>('onDisconnectConnector');
    await expect(confirmAndRun(disconnect, 'github')).rejects.toThrow(
      'The GitHub App is still installed on your account.',
    );
  });
});

describe('a GitHub disconnect that only unlinks', () => {
  const UNLINKED =
    'GitHub is disconnected from AGI. The GitHub App stays installed on that account until an owner or admin removes it on GitHub.';
  const INSTALLATIONS = [
    {
      id: 'row-1',
      installation_id: 111,
      account_login: 'acme',
      account_type: 'Organization',
      created_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'row-2',
      installation_id: 222,
      account_login: 'other-org',
      account_type: 'Organization',
      created_at: '2026-02-02T00:00:00.000Z',
    },
  ];

  function stubGithub(deleteBody: (installationId: number) => unknown) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/github/installations')) {
          if (init?.method === 'DELETE') {
            const { installationId } = JSON.parse(String(init.body)) as { installationId: number };
            return { ok: true, status: 200, json: async () => deleteBody(installationId) };
          }
          return { ok: true, status: 200, json: async () => ({ installations: INSTALLATIONS }) };
        }
        if (url.includes('/api/connectors/custom')) {
          return { ok: true, status: 200, json: async () => ({ connectors: [] }) };
        }
        return { ok: true, status: 200, json: async () => CONNECTED_BODY };
      }),
    );
  }

  async function disconnectGithub() {
    renderAdapter();
    await waitFor(() =>
      expect(
        (directoryOptions.current?.['connectedConnectors'] as Array<{ connectorId: string }>).some(
          (c) => c.connectorId === 'github',
        ),
      ).toBe(true),
    );
    await confirmAndRun(
      directoryOptions.current?.['onDisconnectConnector'] as (id: string) => Promise<void>,
      'github',
    );
  }

  it('tells the user the App stays installed, once, when the server only unlinked it', async () => {
    stubGithub(() => ({ success: true, revoked: 'unlinked', notice: UNLINKED }));
    await disconnectGithub();

    expect(toastWarning).toHaveBeenCalledTimes(1);
    expect(toastWarning).toHaveBeenCalledWith(UNLINKED, {
      id: 'connector-vendor-notice-github',
      duration: Infinity,
    });
  });

  it('says nothing more when every installation was uninstalled', async () => {
    stubGithub(() => ({ success: true }));
    await disconnectGithub();

    expect(toastWarning).not.toHaveBeenCalled();
  });
});

describe('a disconnect the vendor did not confirm', () => {
  const NOTICE =
    'Disconnected here, but Sentry did not confirm that it revoked access, so access may remain ' +
    'until you remove it in your Sentry account settings.';

  function stubDisconnect(deleteBody: unknown) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'DELETE') {
          return { ok: true, status: 200, json: async () => deleteBody };
        }
        const body = url.includes('/api/connectors/custom')
          ? { connectors: [SELF_ADDED_ROW] }
          : url.includes('/api/github/installations')
            ? { installations: [] }
            : CONNECTED_BODY;
        return { ok: true, status: 200, json: async () => body };
      }),
    );
  }

  function disconnectHandler(): (id: string) => Promise<void> {
    return directoryOptions.current?.['onDisconnectConnector'] as (id: string) => Promise<void>;
  }

  it('keeps the vendor notice on screen after disconnecting a connector', async () => {
    stubDisconnect({ success: true, vendorNotice: NOTICE });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    await confirmAndRun(disconnectHandler(), 'io.sentry/mcp');

    expect(toastWarning).toHaveBeenCalledWith(NOTICE, {
      id: 'connector-vendor-notice-io.sentry/mcp',
      duration: Infinity,
    });
  });

  it('keeps the vendor notice on screen after removing a custom connector', async () => {
    stubDisconnect({ success: true, vendorNotice: NOTICE });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    await confirmAndRun(disconnectHandler(), `custom-${SELF_ADDED_ROW.id}`);

    expect(toastWarning).toHaveBeenCalledWith(
      NOTICE,
      expect.objectContaining({ duration: Infinity }),
    );
  });

  it('says nothing more when the vendor confirmed the revocation', async () => {
    stubDisconnect({ success: true });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    await confirmAndRun(disconnectHandler(), 'io.sentry/mcp');

    expect(toastWarning).not.toHaveBeenCalled();
  });
});

describe('github pull request review setting', () => {
  const INSTALLATIONS = [
    {
      id: 'row-1',
      installation_id: 111,
      account_login: 'acme',
      account_type: 'Organization',
      created_at: '2026-01-01T00:00:00.000Z',
      pr_review_enabled: false,
    },
  ];

  function stubGithubFetch(patchOk: boolean, patchBody: { error?: string } = {}) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.includes('/api/github/installations')) {
          if (init?.method === 'PATCH') {
            return patchOk
              ? { ok: true, status: 200, json: async () => ({}) }
              : { ok: false, status: 500, json: async () => patchBody };
          }
          return { ok: true, status: 200, json: async () => ({ installations: INSTALLATIONS }) };
        }
        if (url.includes('/api/connectors/custom')) {
          return { ok: true, status: 200, json: async () => ({ connectors: [] }) };
        }
        return { ok: true, status: 200, json: async () => CONNECTED_BODY };
      }),
    );
    return calls;
  }

  function githubFooter(): ReactNode {
    return footerFor({ connected: true, name: 'GitHub' }, 'github');
  }

  it('shows verified GitHub installations with repository access links and the review toggle', async () => {
    const calls = stubGithubFetch(true);
    renderAdapter();

    await waitFor(() => expect(directoryOptions.current).not.toBeNull());
    await waitFor(() => {
      render(<>{githubFooter()}</>);
      expect(screen.getByTestId('github-pr-review-111')).toBeTruthy();
    });
    expect(screen.getByTestId('github-pr-review-111')).not.toBeChecked();
    const section = screen.getByRole('region', { name: 'Verified GitHub App installations' });
    expect(section).toHaveTextContent('acme');
    expect(screen.getByRole('link', { name: 'Check repository access in Code' })).toHaveAttribute(
      'href',
      '/code',
    );
    expect(
      screen.getByRole('link', { name: 'Manage repository access on GitHub' }),
    ).toHaveAttribute('href', 'https://github.com/settings/installations');
    expect(calls.some(({ url }) => url.includes('/api/github/repositories'))).toBe(false);
  });

  it('writes the setting through the installations route with the csrf header', async () => {
    const calls = stubGithubFetch(true);
    renderAdapter();

    await waitFor(() => expect(directoryOptions.current).not.toBeNull());
    await waitFor(() => {
      render(<>{githubFooter()}</>);
      expect(screen.getByTestId('github-pr-review-111')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('github-pr-review-111'));

    await waitFor(() => {
      const patch = calls.find((call) => call.init?.method === 'PATCH');
      expect(patch).toBeDefined();
      expect(JSON.parse(String(patch?.init?.body))).toEqual({
        installationId: 111,
        prReviewEnabled: true,
      });
    });
    const { getCsrfToken } = await import('@/lib/client/csrf');
    expect(getCsrfToken).toHaveBeenCalled();
  });

  it('puts the toggle back when the write is refused, instead of showing it on', async () => {
    stubGithubFetch(false, { error: 'Installation not found' });
    renderAdapter();

    await waitFor(() => expect(directoryOptions.current).not.toBeNull());
    await waitFor(() => {
      render(<>{githubFooter()}</>);
      expect(screen.getByTestId('github-pr-review-111')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('github-pr-review-111'));

    await waitFor(() => {
      render(<>{githubFooter()}</>);
      for (const box of screen.getAllByTestId('github-pr-review-111')) {
        expect(box).not.toBeChecked();
      }
    });
  });
});

describe('account-wide connector switch', () => {
  type Call = { url: string; init?: RequestInit };

  function stubAccountFetch(options: {
    disabled?: string[];
    accountStateOk?: boolean;
    putOk?: boolean;
    customRows?: unknown[];
  }): Call[] {
    const calls: Call[] = [];
    let disabled = [...(options.disabled ?? [])];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.includes('/api/connectors/account-state')) {
          if (init?.method === 'PUT') {
            const sent = JSON.parse(String(init.body)) as { connectorId: string; enabled: boolean };
            if (options.putOk === false)
              return {
                ok: false,
                status: 500,
                json: async () => ({ error: 'Database unavailable' }),
              };
            disabled = sent.enabled
              ? disabled.filter((id) => id !== sent.connectorId)
              : [...disabled, sent.connectorId];
            return { ok: true, status: 200, json: async () => sent };
          }
          return options.accountStateOk === false
            ? { ok: false, status: 503, json: async () => ({}) }
            : {
                ok: true,
                status: 200,
                json: async () => ({ disabledConnectorIds: disabled }),
              };
        }
        const body = url.includes('/api/connectors/custom')
          ? { connectors: options.customRows ?? [] }
          : url.includes('/api/github/installations')
            ? { installations: [] }
            : CONNECTED_BODY;
        return { ok: true, status: 200, json: async () => body };
      }),
    );
    return calls;
  }

  function notionFooter(): ReactNode {
    return footerFor({ connected: true, name: 'Notion' }, 'notion');
  }

  it('shows the connector on when the account has not switched it off', async () => {
    stubAccountFetch({ disabled: ['github'] });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const view = render(<>{notionFooter()}</>);
    await waitFor(() => {
      view.rerender(<>{notionFooter()}</>);
      expect(screen.getByRole('switch', { name: /Notion/ })).toBeEnabled();
    });
    expect(screen.getByRole('switch', { name: /Notion/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the connector off when the account switched it off', async () => {
    stubAccountFetch({ disabled: ['notion'] });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const view = render(<>{notionFooter()}</>);
    await waitFor(() => {
      view.rerender(<>{notionFooter()}</>);
      expect(screen.getByRole('switch', { name: /Notion/ })).toBeEnabled();
    });
    expect(screen.getByRole('switch', { name: /Notion/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('is not offered before a connector is connected', async () => {
    stubAccountFetch({});
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    render(<>{footerFor({ connected: false, name: 'Notion' }, 'notion')}</>);

    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('saves the switch through the account-state route with the csrf header', async () => {
    const calls = stubAccountFetch({});
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const view = render(<>{notionFooter()}</>);
    await waitFor(() => {
      view.rerender(<>{notionFooter()}</>);
      expect(screen.getByRole('switch', { name: /Notion/ })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('switch', { name: /Notion/ }));

    await waitFor(() => {
      const write = calls.find((call) => call.init?.method === 'PUT');
      expect(write).toBeDefined();
      expect(JSON.parse(String(write?.init?.body))).toEqual({
        connectorId: 'notion',
        enabled: false,
      });
    });
    const { getCsrfToken } = await import('@/lib/client/csrf');
    expect(getCsrfToken).toHaveBeenCalled();
    await waitFor(() => {
      view.rerender(<>{notionFooter()}</>);
      expect(screen.getByRole('switch', { name: /Notion/ })).toHaveAttribute(
        'aria-checked',
        'false',
      );
    });
  });

  it('switches a directory-installed connector by the id chats use for it', async () => {
    const calls = stubAccountFetch({
      customRows: [{ ...LINKED_ROW, shortId: 'sentry1' }],
    });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const sentryFooter = () => footerFor({ connected: true, name: 'Sentry' }, 'io.sentry/mcp');
    const view = render(<>{sentryFooter()}</>);
    await waitFor(() => {
      view.rerender(<>{sentryFooter()}</>);
      expect(screen.getByRole('switch', { name: /Sentry/ })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('switch', { name: /Sentry/ }));

    await waitFor(() => {
      const write = calls.find((call) => call.init?.method === 'PUT');
      expect(JSON.parse(String(write?.init?.body))).toEqual({
        connectorId: 'custom-sentry1',
        enabled: false,
      });
    });
  });

  it('keeps the switch on and says so when the write is refused', async () => {
    stubAccountFetch({ putOk: false });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const view = render(<>{notionFooter()}</>);
    await waitFor(() => {
      view.rerender(<>{notionFooter()}</>);
      expect(screen.getByRole('switch', { name: /Notion/ })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('switch', { name: /Notion/ }));

    await waitFor(() => {
      view.rerender(<>{notionFooter()}</>);
      expect(screen.getByRole('alert')).toBeVisible();
    });
    expect(screen.getByRole('switch', { name: /Notion/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('disables the switch and offers a retry when the state cannot be loaded', async () => {
    const calls = stubAccountFetch({ accountStateOk: false });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());
    await waitFor(() =>
      expect(calls.some((call) => call.url.includes('/api/connectors/account-state'))).toBe(true),
    );

    const view = render(<>{notionFooter()}</>);
    view.rerender(<>{notionFooter()}</>);

    expect(screen.getByRole('switch', { name: /Notion/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});

describe('connecting through a provider sign-in', () => {
  it('asks for consent first and starts no sign-in when the user denies', async () => {
    askConnectorConsent.mockResolvedValue(false);
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/connectors' && init?.method === 'POST') {
        return {
          ok: false,
          status: 409,
          clone() {
            return this;
          },
          json: async () => ({
            error: 'This connector connects through OAuth authorization.',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        };
      }
      const body = url.includes('/api/connectors/custom')
        ? { connectors: [] }
        : url.includes('/api/github/installations')
          ? { installations: [] }
          : { connectors: [], available: [] };
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal('fetch', fetchMock);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const connect = directoryOptions.current?.['onConnectConnector'] as (
      id: string,
    ) => Promise<void>;
    await connect('linear');

    expect(askConnectorConsent).toHaveBeenCalledWith(expect.objectContaining({ id: 'linear' }));
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('oauth/start'))).toBe(
      false,
    );
  });
});

describe('the consent dialog lists what the authorize request carries', () => {
  function stubConnect(listBody: Record<string, unknown>) {
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/connectors' && init?.method === 'POST') {
        return {
          ok: false,
          status: 409,
          clone() {
            return this;
          },
          json: async () => ({
            error: 'This connector connects through OAuth authorization.',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        };
      }
      const body = url.includes('/api/connectors/custom')
        ? { connectors: [] }
        : url.includes('/api/github/installations')
          ? { installations: [] }
          : listBody;
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  it('passes the requested permissions the connectors read reports', async () => {
    askConnectorConsent.mockResolvedValue(false);
    const requested = [{ scope: 'read', sentence: 'Reads your Linear issues.', access: 'read' }];
    stubConnect({ connectors: [], available: [], requestedPermissions: { linear: requested } });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());
    await waitFor(() =>
      expect(
        vi.mocked(fetch).mock.calls.some(([input]) => String(input) === '/api/connectors'),
      ).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    const connect = directoryOptions.current?.['onConnectConnector'] as (
      id: string,
    ) => Promise<void>;
    await connect('linear');

    expect(askConnectorConsent).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'linear', requestedPermissions: requested }),
    );
  });

  it('passes none when the read does not report them', async () => {
    askConnectorConsent.mockResolvedValue(false);
    stubConnect({ connectors: [], available: [] });
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const connect = directoryOptions.current?.['onConnectConnector'] as (
      id: string,
    ) => Promise<void>;
    await connect('linear');

    expect(askConnectorConsent).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'linear', requestedPermissions: null }),
    );
  });
});

describe('coming back from a provider sign-in started in Settings', () => {
  it('returns to the same page with Settings open on that connector', async () => {
    askConnectorConsent.mockResolvedValue(true);
    window.history.replaceState(null, '', '/chat/abc?tab=all#settings/customize-plugins');
    const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/connectors' && init?.method === 'POST') {
        return {
          ok: false,
          status: 409,
          clone() {
            return this;
          },
          json: async () => ({
            error: 'This connector connects through OAuth authorization.',
            connectorId: 'linear',
            oauthStartPath: '/api/connectors/oauth/start?connectorId=linear',
          }),
        };
      }
      if (url.includes('oauth/start')) {
        return { ok: false, status: 502, json: async () => ({ error: 'stopped in test' }) };
      }
      const body = url.includes('/api/connectors/custom')
        ? { connectors: [] }
        : url.includes('/api/github/installations')
          ? { installations: [] }
          : { connectors: [], available: [] };
      return { ok: true, status: 200, json: async () => body };
    });
    vi.stubGlobal('fetch', fetchMock);
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    const connect = directoryOptions.current?.['onConnectConnector'] as (
      id: string,
    ) => Promise<void>;
    await connect('linear').catch(() => undefined);

    const start = fetchMock.mock.calls
      .map(([input]) => String(input))
      .find((url) => url.includes('oauth/start'));
    expect(start).toBeDefined();
    const returnPath = new URL(start!, 'https://app.example.test').searchParams.get('returnPath');
    expect(returnPath).toBe('/chat/abc?tab=all#settings/customize-connectors/browse/linear');
    window.history.replaceState(null, '', '/');
  });
});

const CAPABILITY_SOURCES = {
  model: 'models.json@test',
  tier: 'tier:test',
  surface: 'surface:web',
  settings: 'settings',
} as const;

function connectorsDocument(
  deniedBy: readonly string[],
  reason?: string,
): CapabilityDocumentWireView {
  return {
    granted: deniedBy.length === 0 ? ['canUseConnectors'] : [],
    deniedBy: deniedBy.length === 0 ? {} : { canUseConnectors: deniedBy },
    ...(reason ? { denialReasons: { canUseConnectors: reason } } : {}),
    sources: CAPABILITY_SOURCES,
  };
}

const stableHeaders = async () => ({});

function renderAdapterWith(document: CapabilityDocumentWireView) {
  return renderHook(
    () => useConnectorsSettingsAdapter({ open: true, authedHeaders: stableHeaders }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <CapabilityProvider platform="web" document={document}>
          {children}
        </CapabilityProvider>
      ),
    },
  );
}

function renderPlanPaneWith(document: CapabilityDocumentWireView) {
  const latest: { current: ConnectorsSettingsAdapterResult | null } = { current: null };
  function PlanPane() {
    const result = useConnectorsSettingsAdapter({ open: true, authedHeaders: stableHeaders });
    latest.current = result;
    return <>{result.planPane}</>;
  }
  render(
    <CapabilityProvider platform="web" document={document}>
      <PlanPane />
    </CapabilityProvider>,
  );
  return latest;
}

describe('connectors on a plan that does not include them', () => {
  const NOTHING_CONNECTED = { connectors: [], available: [] };

  function renderNode(node: ReactNode) {
    return render(<>{node}</>);
  }

  it('shows only the plan line with Upgrade once the lists show nothing connected', async () => {
    connectorRelease.released = true;
    stubFetch([], NOTHING_CONNECTED);
    const openPlans = vi.fn();
    const stop = onAppCommand('open-upgrade', openPlans);
    try {
      const latest = renderPlanPaneWith(connectorsDocument(['tier']));
      expect(screen.getByLabelText('Loading connectors')).toBeTruthy();
      expect(screen.queryByText(billingPlanCapabilityUpgradeMessage('connectors'))).toBeNull();

      expect(
        await screen.findByText(billingPlanCapabilityUpgradeMessage('connectors')),
      ).toBeTruthy();
      expect(screen.queryByLabelText('Loading connectors')).toBeNull();
      expect(screen.queryByText(/needs credentials this deployment/)).toBeNull();
      expect(latest.current?.adapter.addCustomConnector).toBeUndefined();
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    } finally {
      stop();
    }
    expect(openPlans).toHaveBeenCalledOnce();
  });

  it('keeps the directory for an account that still holds a connection, so it can disconnect', async () => {
    connectorRelease.released = true;
    stubFetch([]);
    const { result } = renderAdapterWith(connectorsDocument(['tier']));
    await waitFor(() =>
      expect(
        (directoryOptions.current?.['connectedConnectors'] as Array<{ connectorId: string }>)?.map(
          (row) => row.connectorId,
        ),
      ).toEqual(['io.sentry/mcp']),
    );
    await waitFor(() => expect(result.current.planPane).toBeNull());

    expect(result.current.adapter.addCustomConnector).toBeUndefined();
    expect(result.current.directoryAdapter.connectors?.locked).toEqual(CONNECTORS_PLAN_LOCK);
    expect(result.current.directoryAdapter.connectors?.installable).toBe(false);
    const openPlans = vi.fn();
    const stop = onAppCommand('open-upgrade', openPlans);
    try {
      renderNode(result.current.directoryHeaderActions?.['connectors']);
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
    } finally {
      stop();
    }
    expect(openPlans).toHaveBeenCalledOnce();

    const disconnect = directoryOptions.current?.['onDisconnectConnector'] as (
      id: string,
    ) => Promise<void>;
    await confirmAndRun(disconnect, 'io.sentry/mcp');
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      '/api/connectors?connectorId=io.sentry%2Fmcp',
      expect.objectContaining({ method: 'DELETE' }),
    );
    await waitFor(() => expect(result.current.planPane).not.toBeNull());
  });

  it('keeps the directory for an account with a self-added connector', async () => {
    connectorRelease.released = true;
    stubFetch([SELF_ADDED_ROW], NOTHING_CONNECTED);
    const { result } = renderAdapterWith(connectorsDocument(['tier']));
    await waitFor(() => expect(directoryOptions.current?.['connectedConnectors']).toHaveLength(1));
    await waitFor(() => expect(result.current.planPane).toBeNull());

    expect(result.current.directoryAdapter.connectors?.locked).toEqual(CONNECTORS_PLAN_LOCK);
  });

  it('keeps the directory with its retry when the connector lists could not be read', async () => {
    connectorRelease.released = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })),
    );
    const { result } = renderAdapterWith(connectorsDocument(['tier']));
    await waitFor(() => expect(directoryOptions.current?.['connectorsError']).toBeTruthy());
    await waitFor(() => expect(result.current.planPane).toBeNull());

    expect(result.current.directoryAdapter.connectors?.locked).toEqual(CONNECTORS_PLAN_LOCK);
  });

  it.each([
    ['allowed', connectorsDocument([])],
    ['coming soon', connectorsDocument(['model', 'tier'], 'feature_coming_soon')],
    ['turned off for the workspace', connectorsDocument(['settings'], 'disabled_by_organization')],
  ])('leaves the directory in place when connectors are %s', async (_, document) => {
    stubFetch([], NOTHING_CONNECTED);
    const { result } = renderAdapterWith(document);
    await waitFor(() => expect(directoryOptions.current?.['connectedConnectors']).toEqual([]));

    expect(result.current.planPane).toBeNull();
    expect(result.current.directoryHeaderActions).toBeUndefined();
    expect(result.current.directoryAdapter.connectors?.locked).not.toEqual(CONNECTORS_PLAN_LOCK);
  });

  it('keeps adding a custom connector where connectors are allowed', async () => {
    connectorRelease.released = true;
    stubFetch([]);
    const { result } = renderAdapterWith(connectorsDocument([]));
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());

    expect(result.current.adapter.addCustomConnector).toEqual(expect.any(Function));
  });
});

describe('disconnecting asks first', () => {
  it('removes nothing until the person confirms, and names what is lost', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'DELETE') return { ok: true, status: 200, json: async () => ({}) };
        const body = url.includes('/api/connectors/custom')
          ? { connectors: [] }
          : url.includes('/api/github/installations')
            ? { installations: [] }
            : CONNECTED_BODY;
        return { ok: true, status: 200, json: async () => body };
      }),
    );
    renderAdapter();
    await waitFor(() => expect(directoryOptions.current).not.toBeNull());
    const handler = directoryOptions.current?.['onDisconnectConnector'] as (
      id: string,
    ) => Promise<void>;

    const caught = await handler('notion').then(
      () => null,
      (error: unknown) => error,
    );

    expect(caught).toBeInstanceOf(DirectoryActionConfirmation);
    const confirmation = caught as DirectoryActionConfirmation;
    expect(confirmation.title).toBe('Disconnect Notion?');
    expect(confirmation.confirmLabel).toBe('Disconnect');
    expect(confirmation.message).toContain('tool permissions you set for it are removed');
    expect(confirmation.message).toContain('cannot be restored');
    expect(confirmation.message).toContain('Chats keep what it already fetched');
    expect(confirmation.message).toContain('asks for your consent again');
    const deletes = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE');
    expect(deletes()).toHaveLength(0);

    await confirmation.run();
    expect(deletes()).toHaveLength(1);
    expect(String(deletes()[0]?.[0])).toBe('/api/connectors?connectorId=notion');
  });

  it('names what a Google connector sent among what the disconnect removes', () => {
    const forGmail = disconnectConfirmDescription('Gmail', { id: 'gmail' });
    expect(forGmail).toContain('What Gmail sent to your chats is removed too');
    expect(forGmail).toContain('cannot be brought back');
    expect(forGmail).toContain('Your messages and the answers stay');
    expect(forGmail).not.toContain('Chats keep');
    const custom = (url: string | null) =>
      disconnectConfirmDescription('My server', { id: 'custom:1', url });
    expect(custom('https://drivemcp.googleapis.com/mcp')).toContain('What My server sent');
    expect(custom('https://googleapis.com.attacker.example/mcp')).toContain('Chats keep');
    expect(custom(null)).toContain('Chats keep');
  });
});

// WEB-CONNECTOR-PAGE-LISTS-WITHHELD-TOOLS-01
describe('reconnecting from the tools a connection cannot run', () => {
  const GRANTED = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.compose',
  ];

  it('starts the same reconnect as the detail header and keys the catalog to the grant', async () => {
    connectorRelease.released = true;
    stubFetch([], {
      connectors: [
        {
          connectorId: 'gmail',
          connectedAt: '2026-12-19T00:00:00.000Z',
          needsReauthorization: false,
          scopes: GRANTED,
        },
      ],
      available: [],
    });
    renderAdapter();
    await waitFor(() =>
      expect(
        (directoryOptions.current?.['connectedConnectors'] as { connectorId: string }[]).map(
          (connector) => connector.connectorId,
        ),
      ).toContain('gmail'),
    );

    render(<>{footerFor({ connected: true, name: 'Gmail', tools: [] }, 'gmail')}</>);
    const capabilities = screen.getByTestId('capabilities');
    expect(capabilities.getAttribute('data-name')).toBe('Gmail');
    expect(capabilities.getAttribute('data-revision')).toBe(GRANTED.join(' '));

    fireEvent.click(screen.getByRole('button', { name: 'reconnect from capabilities' }));
    expect(directoryInstall).toHaveBeenCalledWith('connectors', 'gmail');
  });
});
