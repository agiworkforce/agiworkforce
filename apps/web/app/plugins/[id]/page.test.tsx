import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginRegistryEntry } from '@agiworkforce/types';
import type { PluginVersionRecord } from '@/lib/services/plugin-lifecycle';

const loadPluginEntryMock = vi.hoisted(() => vi.fn());
const loadPluginCatalogMock = vi.hoisted(() => vi.fn());
const loadPluginReleaseHistoryMock = vi.hoisted(() =>
  vi.fn<() => Promise<PluginVersionRecord[]>>(async () => []),
);

vi.mock('@/features/plugins/server/registry-source', () => ({
  loadPluginEntry: loadPluginEntryMock,
  loadPluginCatalog: loadPluginCatalogMock,
  loadPluginReleaseHistory: loadPluginReleaseHistoryMock,
  detailInstallCommand: (entry: { installCommand?: string | null }) => entry.installCommand ?? null,
}));
vi.mock('@shared/components/layout/Header', () => ({ Header: () => <div /> }));
vi.mock('./ConnectorChecklist', () => ({ ConnectorChecklist: () => <div /> }));
vi.mock('@/lib/identity/client', () => ({
  useCurrentUser: () => ({ isLoaded: true, isSignedIn: false, user: null }),
}));

import {
  pluginCliInstallNote,
  pluginRequiredConnectorsHeading,
  pluginStatusLabel,
} from '@/features/plugins/availability';
import { PLUGIN_STATE_DESKTOP_AND_CLI } from '@/features/directory/constants';
import { CLI_AVAILABILITY_NOTE, SURFACE_STATUS } from '@/lib/surface-status';
import PluginDetailPage from './page';
import PluginsPage from '../page';

const BASE_ENTRY: PluginRegistryEntry = {
  id: 'fixture-research-pack',
  name: 'Research Pack',
  version: '1.0.0',
  description: 'A reviewed workflow pack.',
  category: 'Research',
  publisher: { id: 'agi', name: 'AGI', kind: 'first-party' },
  source: 'builtin',
  status: 'published',
  webInstallable: true,
  declaredSkills: ['literature-review'],
  requiredConnectors: [],
  capabilities: [],
  permissions: [],
  examplePrompts: [],
  versions: [],
  distribution: null,
  integrity: { sha256: null, signature: null, signatureAlgorithm: null },
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
};

describe('PluginDetailPage', () => {
  it('routes a Web-installable pack to the real Plugins settings entry point', async () => {
    const entry = BASE_ENTRY;
    loadPluginEntryMock.mockResolvedValue({ status: 'ok', entry, manifestPublished: false });

    render(
      await PluginDetailPage({
        params: Promise.resolve({ id: entry.id }),
      }),
    );

    expect(screen.getByText('Managed in Website Settings.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open Plugin settings' })).toHaveAttribute(
      'href',
      '/apps',
    );
  });

  it('shows the release history and says which version was stopped and why', async () => {
    const entry = BASE_ENTRY;
    loadPluginEntryMock.mockResolvedValue({ status: 'ok', entry, manifestPublished: false });
    const history: PluginVersionRecord[] = [
      {
        pluginId: entry.id,
        version: '1.1.0',
        status: 'suspended',
        manifestUrl: null,
        sha256: null,
        signature: null,
        signatureAlgorithm: null,
        declaredSkills: [],
        permissions: [],
        changelog: 'Adds citation formatting.',
        lifecycleReason: 'Leaks the connector token into its logs.',
        publishedAt: '2026-09-05T00:00:00.000Z',
        createdAt: '2026-09-05T00:00:00.000Z',
      },
      {
        pluginId: entry.id,
        version: '1.0.0',
        status: 'published',
        manifestUrl: null,
        sha256: null,
        signature: null,
        signatureAlgorithm: null,
        declaredSkills: [],
        permissions: [],
        changelog: 'First release.',
        lifecycleReason: null,
        publishedAt: '2026-09-01T00:00:00.000Z',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
    ];
    loadPluginReleaseHistoryMock.mockResolvedValueOnce(history);

    render(await PluginDetailPage({ params: Promise.resolve({ id: entry.id }) }));

    expect(screen.getByText('v1.1.0')).toBeVisible();
    expect(
      screen.getByText(/Suspended, installs stopped\. Leaks the connector token into its logs\./),
    ).toBeVisible();
    expect(screen.getByText(/Published, current\. First release\./)).toBeVisible();
  });

  it('lets the pinned install command wrap instead of widening a 390px page', async () => {
    const published = {
      ...BASE_ENTRY,
      webInstallable: false,
      distribution: {
        manifestUrl: 'https://example.com/packs/research/manifest.json',
        sha256: 'a'.repeat(64),
      },
    };
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: published,
      manifestPublished: false,
    });

    render(await PluginDetailPage({ params: Promise.resolve({ id: published.id }) }));

    const command = screen.getByTestId('plugin-install-command');
    expect(command.textContent).toContain(`--integrity sha256:${'a'.repeat(64)}`);
    expect(command.style.overflowWrap).toBe('anywhere');
  });

  it('states a CLI-published pack through the surface registry, never as plainly installable', async () => {
    const published = {
      ...BASE_ENTRY,
      webInstallable: false,
      distribution: {
        manifestUrl: 'https://example.com/packs/research/manifest.json',
        sha256: 'a'.repeat(64),
      },
    };
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: published,
      manifestPublished: false,
    });

    render(await PluginDetailPage({ params: Promise.resolve({ id: published.id }) }));

    expect(screen.getByText(`Published. ${pluginCliInstallNote()}`)).toBeVisible();
    expect(screen.queryByText(/Install it with the AGI CLI \(see below\)/)).not.toBeInTheDocument();
    expect(screen.queryByText('Installable')).not.toBeInTheDocument();
    expect(screen.getByText(pluginStatusLabel(published))).toBeVisible();
    expect(screen.getByRole('list', { name: `What ${published.name} contains` })).toBeVisible();
    if (CLI_AVAILABILITY_NOTE) {
      expect(screen.getByText(CLI_AVAILABILITY_NOTE)).toBeVisible();
      expect(pluginCliInstallNote()).toContain(CLI_AVAILABILITY_NOTE);
    }
  });

  it('heads the required connectors with the wording the connector release state allows', async () => {
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: BASE_ENTRY,
      manifestPublished: false,
    });

    render(await PluginDetailPage({ params: Promise.resolve({ id: BASE_ENTRY.id }) }));

    expect(screen.getByRole('heading', { name: pluginRequiredConnectorsHeading() })).toBeVisible();
  });

  it('sends a declared-only pack to a fragment the plugins page actually has', async () => {
    const declared = {
      ...BASE_ENTRY,
      status: 'preview' as const,
      webInstallable: false,
      distribution: null,
    };
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: declared,
      manifestPublished: false,
    });
    loadPluginCatalogMock.mockResolvedValue({ status: 'ok', entries: [declared] });

    const detail = render(await PluginDetailPage({ params: Promise.resolve({ id: declared.id }) }));
    const href = detail.getByRole('link', { name: 'How installation works' }).getAttribute('href');
    const [path, fragment] = (href ?? '').split('#');
    expect(path).toBe('/plugins');
    expect(fragment).toBeTruthy();

    const list = render(await PluginsPage());
    expect(list.container.querySelector(`[id="${fragment}"]`)).not.toBeNull();
  });
});

const DIRECTORY_BASE = {
  ...BASE_ENTRY,
  source: 'marketplace' as const,
  status: 'published' as const,
  distribution: null,
  slug: 'frontend-design',
  verified: true,
  installs: 1134112,
  repositoryUrl: 'https://github.com/anthropics/claude-plugins-official',
  marketplace: {
    name: 'claude-plugins-official',
    repositoryUrl: 'https://github.com/anthropics/claude-plugins-official',
    manifestUrl: null,
    contentHash: null,
  },
  sourceLocation: null,
  runtime: {
    webInstallable: true,
    inspected: true,
    components: {
      skills: ['frontend-design'],
      skillPaths: [],
      commands: 0,
      agents: 0,
      hooks: false,
      mcpServers: [],
      lspServers: [],
    },
    note: null,
  },
};

describe('PluginDetailPage for ids that only the directory serves', () => {
  it('renders a marketplace pack instead of the not-found page', async () => {
    const marketplace = {
      ...DIRECTORY_BASE,
      id: 'frontend-design',
      name: 'Frontend Design',
      sourceFacet: 'marketplace' as const,
      worksWith: ['web' as const, 'claude-code' as const],
      webInstallable: true,
      installCommand: 'claude plugin install frontend-design@claude-plugins-official',
    };
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: marketplace,
      manifestPublished: false,
    });

    render(await PluginDetailPage({ params: Promise.resolve({ id: 'frontend-design' }) }));

    expect(screen.getByRole('heading', { name: 'Frontend Design' })).toBeVisible();
    expect(screen.getByTestId('plugin-install-command').textContent).toBe(
      'claude plugin install frontend-design@claude-plugins-official',
    );
  });

  it('renders a partner pack and offers no install it cannot honour', async () => {
    const partner = {
      ...DIRECTORY_BASE,
      id: 'superpowers',
      name: 'Superpowers',
      slug: 'superpowers',
      sourceFacet: 'partner' as const,
      worksWith: ['cowork' as const],
      webInstallable: false,
      installCommand: null,
      runtime: { ...DIRECTORY_BASE.runtime, webInstallable: false, note: 'Cowork only.' },
    };
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: partner,
      manifestPublished: false,
    });

    render(await PluginDetailPage({ params: Promise.resolve({ id: 'superpowers' }) }));

    expect(screen.getByRole('heading', { name: 'Superpowers' })).toBeVisible();
    expect(screen.queryByTestId('plugin-install-command')).not.toBeInTheDocument();
    expect(screen.getAllByText('Coming soon').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'How installation works' })).toHaveAttribute(
      'href',
      '/plugins#install',
    );
  });
});

describe('a marketplace pack the web app cannot run', () => {
  it('never calls a pack with a working CLI command not installable', async () => {
    const cliOnly = {
      ...DIRECTORY_BASE,
      id: 'superpowers',
      name: 'Superpowers',
      slug: 'superpowers',
      sourceFacet: 'marketplace' as const,
      worksWith: ['claude-code' as const],
      webInstallable: false,
      installCommand: 'claude plugin install superpowers@claude-plugins-official',
      runtime: { ...DIRECTORY_BASE.runtime, webInstallable: false, note: 'Runs CLI hooks.' },
    };
    loadPluginEntryMock.mockResolvedValue({
      status: 'ok',
      entry: cliOnly,
      manifestPublished: false,
    });

    render(await PluginDetailPage({ params: Promise.resolve({ id: 'superpowers' }) }));

    expect(screen.getByTestId('plugin-install-command').textContent).toContain(
      'claude plugin install superpowers',
    );
    expect(screen.queryByText('Coming soon')).not.toBeInTheDocument();
    const label = pluginStatusLabel(cliOnly, { cliCommand: cliOnly.installCommand });
    expect(label).toContain(PLUGIN_STATE_DESKTOP_AND_CLI);
    if (CLI_AVAILABILITY_NOTE) expect(label).toContain(SURFACE_STATUS.cli.toLowerCase());
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  });
});
