import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn().mockResolvedValue('csrf-1') }));
vi.mock('@shared/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const capabilities = vi.hoisted(() => ({
  result: {
    catalog: null as unknown,
    loading: false,
    error: null as string | null,
    retry: vi.fn(),
  },
}));

vi.mock('../../hooks/use-connector-capabilities', () => ({
  useConnectorCapabilities: () => capabilities.result,
}));

import { ToolPermissionsPanel } from '../ToolPermissionsPanel';
import {
  useToolPermissionsStore,
  PERMISSION_SAVE_FAILED_COPY,
} from '../../stores/tool-permissions-store';

const CONNECTOR = { id: 'github', name: 'GitHub', iconText: 'GH', iconBg: 'from-a to-b' };

const fetchMock = vi.fn();

function catalogWith(tools: string[]) {
  return {
    connectorId: CONNECTOR.id,
    tools: tools.map((name) => ({ name })),
  };
}

beforeEach(() => {
  useToolPermissionsStore.setState({ permissions: {}, saving: {}, saveError: {} });
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal('fetch', fetchMock);
  capabilities.result = {
    catalog: catalogWith(['create_issue']),
    loading: false,
    error: null,
    retry: vi.fn(),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ToolPermissionsPanel', () => {
  it('writes the chosen level and marks the pressed verdict', async () => {
    const user = userEvent.setup();
    render(<ToolPermissionsPanel connector={CONNECTOR} open onOpenChange={() => {}} />);

    await user.click(screen.getByRole('button', { name: 'Deny' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Deny' })).toHaveAttribute('aria-pressed', 'true');
    });
    const put = fetchMock.mock.calls.find((call) => (call[1] as RequestInit)?.method === 'PUT');
    expect(JSON.parse((put![1] as RequestInit).body as string)).toMatchObject({
      connectorId: 'github',
      toolName: 'create_issue',
      level: 'deny',
    });
  });

  it('disables Allow for a critical tool with the reason, and shows a saved allow as always asking', async () => {
    capabilities.result = {
      ...capabilities.result,
      catalog: {
        connectorId: CONNECTOR.id,
        tools: [{ name: 'post_issue_comment', riskTier: 'critical' }],
      },
    };
    useToolPermissionsStore.setState({
      permissions: { github: { post_issue_comment: 'allow' } },
      saving: {},
      saveError: {},
    });
    render(<ToolPermissionsPanel connector={CONNECTOR} open onOpenChange={() => {}} />);

    const allow = screen.getByRole('button', { name: 'Allow' });
    expect(allow).toBeDisabled();
    expect(allow).toHaveAttribute('title', expect.stringMatching(/asks every time/));
    expect(allow).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Ask' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Always asks: destructive')).toBeInTheDocument();
  });

  it('keeps Allow available for a high-risk tool', () => {
    capabilities.result = {
      ...capabilities.result,
      catalog: { connectorId: CONNECTOR.id, tools: [{ name: 'do_thing', riskTier: 'high' }] },
    };
    render(<ToolPermissionsPanel connector={CONNECTOR} open onOpenChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled();
    expect(screen.queryByText('Always asks: destructive')).toBeNull();
  });

  it('shows the failure notice and the enforced level when the server refuses the write', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    useToolPermissionsStore.setState({
      permissions: { github: { create_issue: 'allow' } },
      saving: {},
      saveError: {},
    });
    const user = userEvent.setup();
    render(<ToolPermissionsPanel connector={CONNECTOR} open onOpenChange={() => {}} />);

    await user.click(screen.getByRole('button', { name: 'Deny' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(PERMISSION_SAVE_FAILED_COPY);
    expect(screen.getByRole('button', { name: 'Allow' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Deny' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks for confirmation before resetting every verdict, and does nothing if cancelled', async () => {
    useToolPermissionsStore.setState({
      permissions: { github: { create_issue: 'allow' } },
      saving: {},
      saveError: {},
    });
    const user = userEvent.setup();
    render(<ToolPermissionsPanel connector={CONNECTOR} open onOpenChange={() => {}} />);

    await user.click(screen.getByRole('button', { name: /Reset all to default/ }));
    expect(await screen.findByText(/Reset every tool permission\?/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(fetchMock.mock.calls.some((call) => (call[1] as RequestInit)?.method === 'DELETE')).toBe(
      false,
    );
    expect(useToolPermissionsStore.getState().getToolPermission('github', 'create_issue')).toBe(
      'allow',
    );
  });

  it('revokes on the server once the reset is confirmed', async () => {
    useToolPermissionsStore.setState({
      permissions: { github: { create_issue: 'allow' } },
      saving: {},
      saveError: {},
    });
    const user = userEvent.setup();
    render(<ToolPermissionsPanel connector={CONNECTOR} open onOpenChange={() => {}} />);

    await user.click(screen.getByRole('button', { name: /Reset all to default/ }));
    await user.click(await screen.findByRole('button', { name: 'Reset permissions' }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        (entry) => (entry[1] as RequestInit)?.method === 'DELETE',
      );
      expect(String(call?.[0])).toContain('connectorId=github');
    });
    expect(useToolPermissionsStore.getState().getToolPermission('github', 'create_issue')).toBe(
      'ask',
    );
  });

  it('offers a retry when discovery fails with no known tools to fall back on', async () => {
    const retry = vi.fn();
    capabilities.result = { catalog: null, loading: false, error: 'boom', retry };
    const user = userEvent.setup();
    render(
      <ToolPermissionsPanel
        connector={{ ...CONNECTOR, id: 'dir-abcdef123456' }}
        open
        onOpenChange={() => {}}
      />,
    );

    expect(screen.getByText('Tool discovery could not be loaded.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalled();
  });

  // CONNECTOR-RETIRED-ENDPOINT-SAID-TEMPORARY-01
  it('says the connector needs an update from us instead of offering a retry', () => {
    capabilities.result = {
      catalog: null,
      loading: false,
      error: 'needs update',
      needsUpdate: true,
      retry: vi.fn(),
    } as typeof capabilities.result;
    render(
      <ToolPermissionsPanel
        connector={{ ...CONNECTOR, id: 'dir-abcdef123456' }}
        open
        onOpenChange={() => {}}
      />,
    );

    expect(screen.getByText(/needs an update from us/)).toBeVisible();
    expect(screen.queryByText('Tool discovery could not be loaded.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  describe('a tool with no saved level', () => {
    const GMAIL = { id: 'gmail', name: 'Gmail', iconText: 'GM', iconBg: 'from-a to-b' };

    const UNSAVED_READS_ALLOWED = {
      connectorId: 'gmail',
      levels: { get_draft: 'allow', list_filters: 'allow', send_message: 'ask' },
    };

    function gmailCatalog() {
      capabilities.result = {
        ...capabilities.result,
        catalog: {
          connectorId: 'gmail',
          tools: [
            { name: 'get_draft', readOnly: true, riskTier: 'low' },
            { name: 'list_filters', readOnly: true, riskTier: 'low' },
            { name: 'send_message', readOnly: false, riskTier: 'high' },
          ],
        },
      };
    }

    function unsavedLevels(response: { ok: boolean; status?: number; body?: unknown }) {
      fetchMock.mockImplementation(async (url: string) =>
        String(url).startsWith('/api/connectors/permissions/unsaved-levels?')
          ? { ok: response.ok, status: response.status ?? 200, json: async () => response.body }
          : { ok: true, json: async () => ({}) },
      );
    }

    function pressed(group: string): string | null {
      const row = screen.getByRole('group', { name: group });
      const active = within(row)
        .getAllByRole('button')
        .find((button) => button.getAttribute('aria-pressed') === 'true');
      return active?.textContent ?? null;
    }

    it('shows the level the account applies: reads that run unasked as Allow, the rest as Ask', async () => {
      gmailCatalog();
      unsavedLevels({ ok: true, body: UNSAVED_READS_ALLOWED });
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      await waitFor(() => expect(pressed('Permission for get_draft')).toBe('Allow'));
      expect(pressed('Permission for list_filters')).toBe('Allow');
      expect(pressed('Permission for all read-only tools')).toBe('Allow');
      expect(pressed('Permission for send_message')).toBe('Ask');
      expect(pressed('Permission for all write and delete tools')).toBe('Ask');
    });

    it('groups declared Gmail reads under read-only tools', () => {
      gmailCatalog();
      unsavedLevels({ ok: true, body: { connectorId: 'gmail', levels: {} } });
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);
      expect(screen.getByText('Read-only tools (2)')).toBeInTheDocument();
      expect(screen.getByText('Write and delete tools (1)')).toBeInTheDocument();
    });

    it('lets a saved level win over the unsaved one', async () => {
      gmailCatalog();
      unsavedLevels({ ok: true, body: UNSAVED_READS_ALLOWED });
      useToolPermissionsStore.setState({
        permissions: { gmail: { get_draft: 'deny' } },
        saving: {},
        saveError: {},
      });
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      await waitFor(() => expect(pressed('Permission for list_filters')).toBe('Allow'));
      expect(pressed('Permission for get_draft')).toBe('Deny');
    });

    it('shows Ask when the unsaved levels cannot be read', async () => {
      gmailCatalog();
      unsavedLevels({ ok: false, status: 500, body: {} });
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      await waitFor(() =>
        expect(
          fetchMock.mock.calls.some((call) =>
            String(call[0]).startsWith('/api/connectors/permissions/unsaved-levels?'),
          ),
        ).toBe(true),
      );
      expect(pressed('Permission for get_draft')).toBe('Ask');
      expect(pressed('Permission for send_message')).toBe('Ask');
    });

    it('asks for the catalog tools of this connector and shows a workspace block', async () => {
      gmailCatalog();
      unsavedLevels({
        ok: true,
        body: { connectorId: 'gmail', levels: { get_draft: 'deny', list_filters: 'allow' } },
      });
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      await waitFor(() => expect(pressed('Permission for get_draft')).toBe('Deny'));
      const call = fetchMock.mock.calls.find((entry) =>
        String(entry[0]).startsWith('/api/connectors/permissions/unsaved-levels?'),
      );
      const query = new URLSearchParams(String(call?.[0]).split('?')[1]);
      expect(query.get('connectorId')).toBe('gmail');
      expect(query.getAll('tool')).toEqual(['get_draft', 'list_filters', 'send_message']);
    });
  });

  // WEB-CONNECTOR-PAGE-LISTS-WITHHELD-TOOLS-01
  describe('tools the connection cannot run', () => {
    const GMAIL = { id: 'gmail', name: 'Gmail', iconText: 'GM', iconBg: 'from-a to-b' };
    const NOT_REQUESTED =
      'AGI does not ask Gmail for the permission these tools need, so they are not available.';
    const NEEDS_RECONNECT = 'This tool needs a permission that reconnecting Gmail adds.';

    function withheldCatalog(tools: { name: string; readOnly?: boolean; availability?: string }[]) {
      capabilities.result = {
        ...capabilities.result,
        catalog: { connectorId: 'gmail', tools },
      };
    }

    const MIXED = [
      { name: 'get_message', readOnly: true, availability: 'available' },
      { name: 'send_message', readOnly: false },
      { name: 'create_draft', readOnly: false, availability: 'needs-reconnect' },
      { name: 'label_message', readOnly: false, availability: 'not-requested' },
      { name: 'trash_message', readOnly: false, availability: 'not-requested' },
    ];

    it('offers a control only for the tools it can run and counts only those', async () => {
      withheldCatalog(MIXED);
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      expect(screen.getByText('Read-only tools (1)')).toBeInTheDocument();
      expect(screen.getByText('Write and delete tools (1)')).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Permission for send_message' })).toBeVisible();
      for (const name of ['create_draft', 'label_message', 'trash_message']) {
        expect(screen.queryByRole('group', { name: `Permission for ${name}` })).toBeNull();
      }
      const withheld = screen.getByRole('region', { name: 'Not available with this connection' });
      expect(within(withheld).getByText(NOT_REQUESTED)).toBeVisible();
      expect(within(withheld).getByText(NEEDS_RECONNECT)).toBeVisible();
      expect(within(withheld).getByText('label_message')).toBeVisible();
      expect(within(withheld).queryAllByRole('button', { name: /Allow|Ask|Deny/ })).toHaveLength(0);
      await waitFor(() => {
        const call = fetchMock.mock.calls.find((entry) =>
          String(entry[0]).startsWith('/api/connectors/permissions/unsaved-levels?'),
        );
        const query = new URLSearchParams(String(call?.[0]).split('?')[1]);
        expect(query.getAll('tool')).toEqual(['get_message', 'send_message']);
      });
    });

    it('bulk writes only the runnable tools of a category', async () => {
      withheldCatalog(MIXED);
      const user = userEvent.setup();
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      await user.click(screen.getByRole('button', { name: 'Deny all write and delete tools' }));
      await waitFor(() =>
        expect(
          fetchMock.mock.calls.some((call) => (call[1] as RequestInit)?.method === 'PUT'),
        ).toBe(true),
      );
      const written = fetchMock.mock.calls
        .filter((call) => (call[1] as RequestInit)?.method === 'PUT')
        .map((call) => (call[1] as RequestInit).body as string)
        .join(' ');
      expect(written).toContain('send_message');
      for (const name of ['create_draft', 'label_message', 'trash_message']) {
        expect(written).not.toContain(name);
      }
    });

    it('leaves a saved level for a withheld tool in place without showing it', () => {
      withheldCatalog(MIXED);
      useToolPermissionsStore.setState({
        permissions: { gmail: { label_message: 'allow' } },
        saving: {},
        saveError: {},
      });
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      expect(screen.queryByRole('group', { name: 'Permission for label_message' })).toBeNull();
      expect(useToolPermissionsStore.getState().getToolPermission('gmail', 'label_message')).toBe(
        'allow',
      );
      expect(
        fetchMock.mock.calls.some((call) => (call[1] as RequestInit)?.method === 'DELETE'),
      ).toBe(false);
    });

    it('starts the reconnect from the unlockable group', async () => {
      withheldCatalog(MIXED);
      const onReconnect = vi.fn().mockResolvedValue(undefined);
      const user = userEvent.setup();
      render(
        <ToolPermissionsPanel
          connector={GMAIL}
          open
          onOpenChange={() => {}}
          onReconnect={onReconnect}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Reconnect Gmail' }));
      expect(onReconnect).toHaveBeenCalledTimes(1);
    });

    it('says why when the reconnect could not start', async () => {
      withheldCatalog(MIXED);
      const user = userEvent.setup();
      render(
        <ToolPermissionsPanel
          connector={GMAIL}
          open
          onOpenChange={() => {}}
          onReconnect={() => Promise.resolve('Connectors are coming soon.')}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Reconnect Gmail' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Connectors are coming soon.');
    });

    it('shows only the not-requested sentence, with no action, when nothing can be unlocked', () => {
      withheldCatalog([
        { name: 'get_message', readOnly: true },
        { name: 'label_message', availability: 'not-requested' },
        { name: 'trash_message', availability: 'not-requested' },
      ]);
      render(
        <ToolPermissionsPanel
          connector={GMAIL}
          open
          onOpenChange={() => {}}
          onReconnect={vi.fn()}
        />,
      );

      expect(screen.getByText(NOT_REQUESTED)).toBeVisible();
      expect(screen.queryByText(/reconnecting Gmail adds/)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Reconnect Gmail' })).toBeNull();
    });

    it('shows only the reconnect sentence when every withheld tool can be unlocked', () => {
      withheldCatalog([
        { name: 'get_message', readOnly: true },
        { name: 'create_draft', availability: 'needs-reconnect' },
        { name: 'update_draft', availability: 'needs-reconnect' },
      ]);
      render(
        <ToolPermissionsPanel
          connector={GMAIL}
          open
          onOpenChange={() => {}}
          onReconnect={vi.fn()}
        />,
      );

      expect(
        screen.getByText('These tools need a permission that reconnecting Gmail adds.'),
      ).toBeVisible();
      expect(screen.queryByText(/does not ask Gmail/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Reconnect Gmail' })).toBeVisible();
    });

    it('shows the withheld group in place of the empty notice when no tool can run', () => {
      withheldCatalog([{ name: 'label_message', availability: 'not-requested' }]);
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      expect(
        screen.getByText(
          'AGI does not ask Gmail for the permission this tool needs, so it is not available.',
        ),
      ).toBeVisible();
      expect(screen.queryByRole('group', { name: /Permission for/ })).toBeNull();
    });

    it('adds no group when every tool can run', () => {
      withheldCatalog([{ name: 'get_message', readOnly: true }]);
      render(<ToolPermissionsPanel connector={GMAIL} open onOpenChange={() => {}} />);

      expect(
        screen.queryByRole('region', { name: 'Not available with this connection' }),
      ).toBeNull();
    });

    it('adds no group while tools are loading or when discovery failed', () => {
      capabilities.result = { catalog: null, loading: true, error: null, retry: vi.fn() };
      const { rerender } = render(
        <ToolPermissionsPanel
          connector={{ ...GMAIL, id: 'dir-abcdef123456' }}
          open
          onOpenChange={() => {}}
        />,
      );
      expect(screen.getByText('Discovering connector tools')).toBeInTheDocument();
      expect(
        screen.queryByRole('region', { name: 'Not available with this connection' }),
      ).toBeNull();

      capabilities.result = { catalog: null, loading: false, error: 'boom', retry: vi.fn() };
      rerender(
        <ToolPermissionsPanel
          connector={{ ...GMAIL, id: 'dir-abcdef123456' }}
          open
          onOpenChange={() => {}}
        />,
      );
      expect(screen.getByText('Tool discovery could not be loaded.')).toBeVisible();
      expect(
        screen.queryByRole('region', { name: 'Not available with this connection' }),
      ).toBeNull();
    });
  });
});
