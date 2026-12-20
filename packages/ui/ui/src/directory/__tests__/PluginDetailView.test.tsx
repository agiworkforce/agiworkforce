import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PluginDetailView } from '../PluginDetailView';
import type { DirectoryPluginDetail } from '../types';

afterEach(cleanup);

const COMMAND = 'claude plugin install frontend-design@claude-plugins-official';

const detail: DirectoryPluginDetail = {
  kind: 'plugin',
  id: 'frontend-design',
  name: 'Frontend Design',
  publisher: 'Anthropic',
  description: 'Create distinctive frontend interfaces.',
  verified: true,
  examplePrompts: ['Design a pricing page'],
  components: {
    skills: ['frontend-design', 'design-review'],
    commands: 2,
    agents: 0,
    hooks: true,
    mcpServers: [{ name: 'github', transport: 'http' }],
    lspServers: [],
  },
  installCommand: COMMAND,
  runtimeNote: null,
  homepageUrl: 'https://example.invalid/frontend-design',
  repositoryUrl: 'https://github.com/example/plugins',
  marketplaceName: 'example-marketplace',
  marketplaceUrl: 'https://github.com/example/plugins',
  worksWith: ['Web', 'CLI'],
  installed: false,
  installable: true,
};

function selectTab(name: string) {
  fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 });
}

function renderDetail(
  patch: Partial<DirectoryPluginDetail> = {},
  props: Partial<Parameters<typeof PluginDetailView>[0]> = {},
) {
  return render(<PluginDetailView detail={{ ...detail, ...patch }} onBack={vi.fn()} {...props} />);
}

describe('WEB-WEB-SETTINGS-MODAL-INSTALLED-PLUGIN-01', () => {
  it('offers the enable switch for an installed plugin the server still runs', () => {
    renderDetail({ installed: true, installable: true }, { onSetEnabled: vi.fn() });

    expect(screen.getByRole('switch', { name: 'Enabled' })).toBeTruthy();
  });

  // Installed, deprecated, and gated off server-side. The switch claimed the
  // plugin was on for something no turn would ever run.
  it('states the plugin is not run here instead of claiming it is enabled', () => {
    const onSetEnabled = vi.fn();
    renderDetail({ installed: true, installable: false }, { onSetEnabled });

    expect(screen.queryByRole('switch', { name: 'Enabled' })).toBeNull();
    expect(screen.getByText('Not available on this surface')).toBeTruthy();
    expect(onSetEnabled).not.toHaveBeenCalled();
  });

  it('prefers the availability note the entry carries over the generic line', () => {
    renderDetail(
      {
        installed: true,
        installable: false,
        availabilityNote: 'Retired by its publisher in August.',
      },
      { onSetEnabled: vi.fn() },
    );

    expect(screen.getByText('Retired by its publisher in August.')).toBeTruthy();
  });
});

describe('PluginDetailView', () => {
  it('leads with the name, publisher, verified glyph and Install', () => {
    const onInstall = vi.fn();
    renderDetail({}, { onInstall });
    expect(screen.getByRole('heading', { name: 'Frontend Design' })).toBeTruthy();
    expect(screen.getByText('Anthropic')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Verified' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(onInstall).toHaveBeenCalled();
    expect(screen.queryByTestId('plugin-install-command')).toBeNull();
  });

  it('shows Installed with an Uninstall control once installed', () => {
    const onUninstall = vi.fn();
    renderDetail({ installed: true }, { onUninstall });
    expect(screen.getByText('Installed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Uninstall' }));
    expect(onUninstall).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('explains a plugin the web cannot install and offers the command with a copy control', async () => {
    const onCopyValue = vi.fn().mockResolvedValue(undefined);
    renderDetail(
      {
        installable: false,
        availabilityNote: 'Desktop and CLI',
        runtimeNote: 'This plugin runs CLI hooks the web app cannot execute.',
      },
      { onCopyValue, onInstall: vi.fn() },
    );
    expect(screen.getByText('Desktop and CLI')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    expect(screen.getByText('This plugin runs CLI hooks the web app cannot execute.')).toBeTruthy();
    expect(screen.getByTestId('plugin-install-command').textContent).toBe(COMMAND);
    fireEvent.click(screen.getByRole('button', { name: 'Copy install command' }));
    expect(onCopyValue).toHaveBeenCalledWith(COMMAND);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Copied'));
  });

  it('summarises only the components the plugin ships', () => {
    renderDetail();
    expect(screen.getByRole('heading', { name: 'Includes' })).toBeTruthy();
    expect(screen.getByText('frontend-design')).toBeTruthy();
    expect(screen.getByText('design-review')).toBeTruthy();
    expect(screen.getByText('Commands').nextElementSibling?.textContent).toBe('2');
    expect(screen.getByText('github via http')).toBeTruthy();
    expect(screen.getByText('Hooks').nextElementSibling?.textContent).toBe(
      'Included. Hooks run in the agi CLI, not in chat.',
    );
    expect(screen.queryByText('Agents')).toBeNull();
    expect(screen.queryByText('Language servers')).toBeNull();
  });

  it('hides the components section when nothing was inspected', () => {
    renderDetail({
      components: {
        skills: [],
        commands: 0,
        agents: 0,
        hooks: false,
        mcpServers: [],
        lspServers: [],
      },
    });
    expect(screen.queryByRole('heading', { name: 'Includes' })).toBeNull();
  });

  it('lists example prompts under Try asking', () => {
    renderDetail();
    expect(screen.getByRole('heading', { name: 'Try asking' })).toBeTruthy();
    expect(screen.getByText('Design a pricing page')).toBeTruthy();
  });

  it('links the homepage, repository and marketplace once each', () => {
    const onOpenHref = vi.fn();
    renderDetail({}, { onOpenHref });
    fireEvent.click(screen.getByRole('button', { name: 'Homepage' }));
    expect(onOpenHref).toHaveBeenCalledWith('https://example.invalid/frontend-design');
    expect(screen.getByRole('button', { name: 'Repository' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'example-marketplace' })).toBeNull();
  });

  it('links a marketplace whose repository differs from the plugin repository', () => {
    renderDetail({ marketplaceUrl: 'https://github.com/example/marketplace' });
    expect(screen.getByRole('button', { name: 'example-marketplace' })).toBeTruthy();
  });

  it('renders the works-with chips', () => {
    renderDetail();
    expect(screen.getByText('Works with')).toBeTruthy();
    expect(screen.getByText('Web')).toBeTruthy();
    expect(screen.getByText('CLI')).toBeTruthy();
  });
});

describe('PluginDetailView installed controls', () => {
  const settings = {
    pluginId: 'frontend-design',
    skills: [
      { name: 'frontend-design', enabled: true },
      { name: 'design-review', enabled: false },
    ],
    connectors: [
      { id: 'github', name: 'GitHub', connected: true },
      { id: 'linear', name: 'Linear', connected: false },
    ],
    loading: false,
    saving: false,
    error: null,
  };

  it('offers no enable switch until the plugin is installed', () => {
    renderDetail({ installed: false }, { onSetEnabled: vi.fn() });
    expect(screen.queryByRole('switch', { name: 'Enabled' })).toBeNull();
  });

  it('shows the stored enable position and reports a change once', () => {
    const onSetEnabled = vi.fn();
    renderDetail({ installed: true, enabled: false }, { onSetEnabled });
    const toggle = screen.getByRole('switch', { name: 'Enabled' });
    expect(toggle.getAttribute('data-state')).toBe('unchecked');
    fireEvent.click(toggle);
    expect(onSetEnabled).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('treats a missing enabled field as on rather than off', () => {
    renderDetail({ installed: true }, { onSetEnabled: vi.fn() });
    expect(screen.getByRole('switch', { name: 'Enabled' }).getAttribute('data-state')).toBe(
      'checked',
    );
  });

  it('lists each declared skill at its stored position and reports a change', () => {
    const onSetSkillEnabled = vi.fn();
    renderDetail({ installed: true }, { settings, onSetSkillEnabled });
    expect(
      screen.getByRole('switch', { name: 'Use frontend-design' }).getAttribute('data-state'),
    ).toBe('checked');
    const off = screen.getByRole('switch', { name: 'Use design-review' });
    expect(off.getAttribute('data-state')).toBe('unchecked');
    fireEvent.click(off);
    expect(onSetSkillEnabled).toHaveBeenCalledExactlyOnceWith('design-review', true);
  });

  it('says which required connectors are missing under the Connectors tab', () => {
    renderDetail({ installed: true }, { settings });
    selectTab('Connectors');
    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();
  });

  it('opens the Skills tab first and carries the leader copy on both', () => {
    renderDetail({ installed: true }, { settings });
    expect(screen.getByRole('tab', { name: 'Skills' }).getAttribute('data-state')).toBe('active');
    expect(
      screen.getByText(
        'Invoke by typing / in chat, or let AGI use them automatically for relevant tasks.',
      ),
    ).toBeTruthy();
    selectTab('Connectors');
    expect(
      screen.getByText(
        'Tools and data sources this plugin connects to. Connect each one so AGI can use it.',
      ),
    ).toBeTruthy();
  });

  it('writes each skill as a slash command with its description', () => {
    renderDetail(
      { installed: true },
      {
        settings: {
          ...settings,
          skills: [
            { name: 'frontend-design', enabled: true, description: 'Create distinctive pages.' },
          ],
        },
      },
    );
    expect(screen.getByText('/frontend-design')).toBeTruthy();
    expect(screen.getByText('Create distinctive pages.')).toBeTruthy();
  });

  it('offers Connect beside the status of a connector that is not connected', () => {
    const onOpenConnector = vi.fn();
    renderDetail({ installed: true }, { settings, onOpenConnector });
    selectTab('Connectors');
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(onOpenConnector).toHaveBeenCalledExactlyOnceWith('linear');
    expect(screen.getByText('Not connected')).toBeTruthy();
  });

  it('drops the Includes skill chips once the tabs list the same skills', () => {
    renderDetail({ installed: true }, { settings });
    expect(screen.getByRole('heading', { name: 'Includes' })).toBeTruthy();
    expect(screen.getByText('Commands').nextElementSibling?.textContent).toBe('2');
    expect(screen.getByText('Hooks').nextElementSibling?.textContent).toBe(
      'Included. Hooks run in the agi CLI, not in chat.',
    );
    expect(screen.queryByText('frontend-design')).toBeNull();
    expect(screen.getByText('/frontend-design')).toBeTruthy();
  });

  it('keeps the Includes skill chips when no tabs are shown', () => {
    renderDetail({ installed: true });
    expect(screen.queryByRole('tab', { name: 'Skills' })).toBeNull();
    expect(screen.getByText('frontend-design')).toBeTruthy();
    expect(screen.getByText('design-review')).toBeTruthy();
  });

  it('states the source and the last updated date as facts', () => {
    renderDetail({
      installed: true,
      sourceLabel: 'Marketplace',
      sourceUrl: 'https://github.com/example/plugins',
      updatedAt: '2026-09-04T00:00:00.000Z',
    });
    expect(screen.getByText('Source')).toBeTruthy();
    expect(screen.getByText('Last updated')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Marketplace/ }).length).toBeGreaterThan(0);
  });

  it('freezes the skill switches while a save is in flight', () => {
    renderDetail(
      { installed: true },
      { settings: { ...settings, saving: true }, onSetSkillEnabled: vi.fn() },
    );
    expect(screen.getByRole('switch', { name: 'Use design-review' }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('shows a failed settings read as an alert instead of an empty skill list', () => {
    renderDetail(
      { installed: true },
      { settings: { ...settings, skills: [], connectors: [], error: 'Could not read settings.' } },
    );
    expect(screen.getByRole('alert').textContent).toContain('Could not read settings.');
  });

  it('renders the version the adapter supplies', () => {
    renderDetail({ version: '2.1.0' });
    expect(screen.getByText('2.1.0')).toBeTruthy();
  });
});

describe('the Connectors section on a plugin page', () => {
  const connectors = [
    { id: 'gmail', name: 'Gmail', connected: true, status: 'connected' as const },
    { id: 'drive', name: 'Google Drive', connected: false, status: 'not-connected' as const },
    { id: 'slack', name: 'Slack', connected: false, status: 'not-added' as const },
    { id: 'bundled:github', name: 'github', connected: false, bundled: true },
  ];

  it('gives each connector its own status before the plugin is installed', () => {
    const onOpenConnector = vi.fn();
    renderDetail({ connectors }, { onOpenConnector });

    const section = screen.getByTestId('plugin-connectors');
    expect(section.textContent).toContain('Connected');
    expect(section.textContent).toContain('Not connected');
    expect(section.textContent).toContain('Not added');
    expect(section.textContent).toContain('Installing never connects a service.');
    fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[0]!);
    expect(onOpenConnector).toHaveBeenCalledWith('drive');
    expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(2);
  });

  it('locks every row with no Connect while connectors are coming soon', () => {
    const onOpenConnector = vi.fn();
    renderDetail(
      {
        connectors,
        connectorsLocked: { label: 'Coming soon', message: 'Connectors are coming soon.' },
      },
      { onOpenConnector },
    );

    expect(screen.getAllByText('Coming soon')).toHaveLength(connectors.length);
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
    expect(screen.getByTestId('plugin-connectors-note').textContent).toBe(
      'Connectors are coming soon.',
    );
    expect(screen.queryByText('Not added')).toBeNull();
  });

  it('locks only the rows that carry their own lock and keeps Connect on the rest', () => {
    const onOpenConnector = vi.fn();
    renderDetail(
      {
        connectors: connectors.map((connector) =>
          connector.id === 'slack' ? { ...connector, lockedLabel: 'Coming soon' } : connector,
        ),
      },
      { onOpenConnector },
    );

    expect(screen.getAllByText('Coming soon')).toHaveLength(1);
    expect(screen.queryByTestId('plugin-connectors-note')).toBeNull();
    expect(screen.queryByText('Not added')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(onOpenConnector).toHaveBeenCalledExactlyOnceWith('drive');
  });

  it('keeps the same locked list under the Connectors tab once installed', () => {
    renderDetail(
      {
        installed: true,
        connectors,
        connectorsLocked: { label: 'Coming soon', message: 'Connectors are coming soon.' },
      },
      {
        settings: {
          pluginId: 'frontend-design',
          skills: [{ name: 'frontend-design', enabled: true }],
          connectors: [],
          loading: false,
          saving: false,
          error: null,
        },
      },
    );
    selectTab('Connectors');
    expect(screen.getAllByText('Coming soon')).toHaveLength(connectors.length);
  });

  it('marks a plugin the account added itself as not reviewed', () => {
    renderDetail({ verified: false, unreviewed: true });
    expect(screen.getByText('Not reviewed')).toBeTruthy();
    expect(screen.getByTestId('plugin-unreviewed-note')).toBeTruthy();
  });
});

describe('the Commands, Skills and Agents tabs', () => {
  const named = {
    skills: ['frontend-design', 'design-review'],
    commands: 2,
    commandNames: ['income-statement', 'close:accruals'],
    agents: 1,
    agentNames: ['reviewer'],
    hooks: false,
    mcpServers: [],
    lspServers: [],
  };

  function tabNames() {
    return screen.getAllByRole('tab').map((tab) => tab.textContent);
  }

  it('orders the tabs Commands, Skills, Agents and opens Commands with a card per command', () => {
    renderDetail({ components: named });
    expect(tabNames()).toEqual(['Commands', 'Skills', 'Agents']);
    expect(screen.getByRole('tab', { name: 'Commands' }).getAttribute('data-state')).toBe('active');
    const cards = screen.getByTestId('plugin-commands').querySelectorAll('li');
    expect([...cards].map((card) => card.textContent)).toEqual([
      '/income-statement',
      '/close:accruals',
    ]);
  });

  it('lists skills and agents by name under their own tabs', () => {
    renderDetail({ components: named });
    selectTab('Skills');
    expect(screen.getByText('frontend-design')).toBeTruthy();
    expect(screen.getByText('design-review')).toBeTruthy();
    selectTab('Agents');
    expect(screen.getByText('reviewer')).toBeTruthy();
    expect(screen.getByText('Agents run in the agi CLI, not in chat.')).toBeTruthy();
  });

  it('drops the counts the tabs already list from the Includes summary', () => {
    renderDetail({ components: { ...named, hooks: true } });
    expect(screen.getByRole('heading', { name: 'Includes' })).toBeTruthy();
    expect(screen.getAllByText('Commands')).toHaveLength(1);
    expect(screen.getAllByText('Agents')).toHaveLength(1);
  });

  it('titles a command card with the description the installed plugin loaded', () => {
    renderDetail(
      { installed: true, components: named },
      {
        settings: {
          pluginId: 'frontend-design',
          skills: [
            { name: 'income-statement', enabled: true, description: 'Build an income statement.' },
            { name: 'frontend-design', enabled: true },
          ],
          connectors: [],
          loading: false,
          saving: false,
          error: null,
        },
      },
    );
    expect(tabNames()).toEqual(['Commands', 'Skills', 'Agents', 'Connectors']);
    const first = screen.getByTestId('plugin-commands').querySelector('li');
    expect(first?.textContent).toBe('Build an income statement./income-statement');
    selectTab('Skills');
    expect(screen.getByRole('switch', { name: 'Use frontend-design' })).toBeTruthy();
  });

  it('shows no tab set when the plugin names no commands or agents and is not installed', () => {
    renderDetail();
    expect(screen.queryByRole('tablist')).toBeNull();
  });
});
