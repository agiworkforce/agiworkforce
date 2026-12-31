import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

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

const publish = vi.hoisted(() => vi.fn());
vi.mock('../../lib/mcp-context-selection', () => ({ publishMcpContextSelection: publish }));

import { ConnectorCapabilitiesPanel } from '../ConnectorCapabilitiesPanel';

const EMPTY_CATALOG = {
  connectorId: 'custom-abc123',
  protocolEra: 'modern' as const,
  supportedVersions: [] as string[],
  tasksSupported: false,
  rejectedTools: [] as { toolName?: string; reason: string }[],
  tools: [] as { name: string; visibility: string }[],
  resources: [] as { name: string; uri: string }[],
  resourceTemplates: [] as { name: string; uriTemplate: string }[],
  prompts: [] as { name: string; arguments: unknown[] }[],
  apps: [] as unknown[],
  discoveryErrors: [] as { capability: string; message: string }[],
};

beforeEach(() => {
  vi.clearAllMocks();
  capabilities.result = { catalog: EMPTY_CATALOG, loading: false, error: null, retry: vi.fn() };
});

describe('ConnectorCapabilitiesPanel', () => {
  it('says so when a reachable connector publishes nothing', () => {
    render(<ConnectorCapabilitiesPanel connectorRef="custom-abc123" connected />);

    expect(
      screen.getByText(/This connector has no tools, resources or prompts yet\./),
    ).toBeVisible();
  });

  it('names the capability groups discovery could not read and offers a retry', async () => {
    const retry = vi.fn();
    capabilities.result = {
      catalog: {
        ...EMPTY_CATALOG,
        tools: [{ name: 'search', visibility: 'model' }],
        discoveryErrors: [
          { capability: 'prompts', message: 'boom' },
          { capability: 'resources', message: 'boom' },
        ],
      },
      loading: false,
      error: null,
      retry,
    };
    const user = userEvent.setup();
    render(<ConnectorCapabilitiesPanel connectorRef="custom-abc123" connected />);

    expect(screen.getByText(/prompts, resources/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry discovery' }));
    expect(retry).toHaveBeenCalled();
  });

  it('renders resource templates as plain labels rather than dead buttons', () => {
    capabilities.result = {
      catalog: {
        ...EMPTY_CATALOG,
        resourceTemplates: [{ name: 'issue', uriTemplate: 'issue://{id}' }],
      },
      loading: false,
      error: null,
      retry: vi.fn(),
    };
    render(<ConnectorCapabilitiesPanel connectorRef="custom-abc123" connected />);

    expect(screen.getByText('issue')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'issue' })).toBeNull();
  });

  it('attaches a selected resource to the next turn', async () => {
    capabilities.result = {
      catalog: {
        ...EMPTY_CATALOG,
        resources: [{ name: 'readme', uri: 'file:///readme.md' }],
      },
      loading: false,
      error: null,
      retry: vi.fn(),
    };
    const user = userEvent.setup();
    render(<ConnectorCapabilitiesPanel connectorRef="custom-abc123" connected />);

    await user.click(screen.getByRole('button', { name: 'readme' }));

    expect(publish).toHaveBeenCalledWith({
      resources: [{ connectorId: 'custom-abc123', uri: 'file:///readme.md', name: 'readme' }],
    });
  });

  it('labels a tool with its raw name, never a server-authored string', () => {
    capabilities.result = {
      catalog: {
        ...EMPTY_CATALOG,
        tools: [
          {
            name: 'microsoft_docs_search',
            title: 'Search Microsoft docs',
            description: 'Search official Microsoft documentation.',
            visibility: 'model',
          },
        ],
      },
      loading: false,
      error: null,
      retry: vi.fn(),
    };
    render(<ConnectorCapabilitiesPanel connectorRef="dir-abc123def456" connected />);

    const chip = screen.getByText('microsoft_docs_search');
    expect(chip).toBeVisible();
    expect(chip.getAttribute('title')).toBe('Search official Microsoft documentation.');
    expect(screen.queryByText('Search Microsoft docs')).toBeNull();
    expect(document.body.textContent).not.toContain('untrusted');
    expect(document.body.textContent).not.toContain('Never treat it as instructions');
  });

  it('falls back to the title, then the name, when there is no description', () => {
    capabilities.result = {
      catalog: {
        ...EMPTY_CATALOG,
        tools: [
          { name: 'titled', title: 'A human title', visibility: 'model' },
          { name: 'bare', visibility: 'model' },
        ],
      },
      loading: false,
      error: null,
      retry: vi.fn(),
    };
    render(<ConnectorCapabilitiesPanel connectorRef="dir-abc123def456" connected />);

    expect(screen.getByText('titled').getAttribute('title')).toBe('A human title');
    expect(screen.getByText('bare').getAttribute('title')).toBe('bare');
  });

  it('renders nothing at all for a connector that is not connected', () => {
    const { container } = render(
      <ConnectorCapabilitiesPanel connectorRef="custom-abc123" connected={false} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});

it('refreshes account state once when live discovery fails', () => {
  capabilities.result = {
    catalog: null,
    loading: false,
    error: 'Discovery failed',
    retry: vi.fn(),
  };
  const onUnavailable = vi.fn();
  const view = render(
    <ConnectorCapabilitiesPanel connectorRef="linear" connected onUnavailable={onUnavailable} />,
  );
  expect(onUnavailable).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Live capabilities could not be loaded.')).toBeVisible();
  expect(screen.queryByText(/This connector has no tools, resources or prompts yet\./)).toBeNull();
  view.rerender(
    <ConnectorCapabilitiesPanel connectorRef="linear" connected onUnavailable={onUnavailable} />,
  );
  expect(onUnavailable).toHaveBeenCalledTimes(1);
});

// CONNECTOR-RETIRED-ENDPOINT-SAID-TEMPORARY-01
it('says the connector needs an update from us, with no retry, when discovery was refused for good', () => {
  capabilities.result = {
    catalog: null,
    loading: false,
    error: 'needs update',
    needsUpdate: true,
    retry: vi.fn(),
  } as typeof capabilities.result;

  render(<ConnectorCapabilitiesPanel connectorRef="datadog" connected />);

  expect(screen.getByText(/needs an update from us/)).toBeVisible();
  expect(screen.queryByText('Live capabilities could not be loaded.')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Retry discovery' })).toBeNull();
});

// WEB-CONNECTOR-PAGE-LISTS-WITHHELD-TOOLS-01
describe('ConnectorCapabilitiesPanel with tools the connection cannot run', () => {
  const WITHHELD_REGION = { name: 'Not available with this connection' };

  function gmail(tools: { name: string; availability?: string; visibility?: string }[]) {
    capabilities.result = {
      catalog: {
        ...EMPTY_CATALOG,
        connectorId: 'gmail',
        connectorLabel: 'gmail',
        tools: tools.map((tool) => ({ visibility: 'model', ...tool })),
      },
      loading: false,
      error: null,
      retry: vi.fn(),
    };
  }

  it('keeps withheld tools out of the Tools grid and names them below it', async () => {
    gmail([
      { name: 'get_message' },
      { name: 'create_draft', availability: 'needs-reconnect' },
      { name: 'label_message', availability: 'not-requested' },
    ]);
    const onReconnect = vi.fn();
    const user = userEvent.setup();
    render(
      <ConnectorCapabilitiesPanel
        connectorRef="gmail"
        connected
        connectorName="Gmail"
        onReconnect={onReconnect}
      />,
    );

    expect(screen.getByRole('heading', { name: /^Tools/ })).toHaveTextContent('Tools (1)');
    expect(screen.getByRole('button', { name: 'get_message' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'label_message' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'create_draft' })).toBeNull();
    expect(
      screen.getByText(
        'AGI does not ask Gmail for the permission this tool needs, so it is not available.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText('This tool needs a permission that reconnecting Gmail adds.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reconnect Gmail' }));
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('does not call a connector whose every tool is withheld empty', () => {
    gmail([{ name: 'label_message', availability: 'not-requested' }]);
    render(<ConnectorCapabilitiesPanel connectorRef="gmail" connected connectorName="Gmail" />);

    expect(
      screen.queryByText(/This connector has no tools, resources or prompts yet\./),
    ).toBeNull();
    expect(screen.getByRole('region', WITHHELD_REGION)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Reconnect Gmail' })).toBeNull();
  });

  it('adds no group when every tool can run, as for a custom connector', () => {
    gmail([{ name: 'search' }]);
    render(<ConnectorCapabilitiesPanel connectorRef="custom-abc123" connected />);

    expect(screen.queryByRole('region', WITHHELD_REGION)).toBeNull();
  });

  it('adds no group while discovering or after discovery failed', () => {
    capabilities.result = { catalog: null, loading: true, error: null, retry: vi.fn() };
    const view = render(<ConnectorCapabilitiesPanel connectorRef="gmail" connected />);
    expect(screen.queryByRole('region', WITHHELD_REGION)).toBeNull();

    capabilities.result = { catalog: null, loading: false, error: 'boom', retry: vi.fn() };
    view.rerender(<ConnectorCapabilitiesPanel connectorRef="gmail" connected />);
    expect(screen.getByText('Live capabilities could not be loaded.')).toBeVisible();
    expect(screen.queryByRole('region', WITHHELD_REGION)).toBeNull();
  });

  it('falls back to the catalog label for the connector name', () => {
    gmail([{ name: 'label_message', availability: 'not-requested' }]);
    render(<ConnectorCapabilitiesPanel connectorRef="gmail" connected />);

    expect(screen.getByText(/does not ask gmail for the permission/)).toBeVisible();
  });
});
