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
});
