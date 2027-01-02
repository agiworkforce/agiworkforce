import { describe, expect, it, vi } from 'vitest';
import type { DirectoryAdapter, DirectoryDetail } from '@agiworkforce/ui';

import {
  PLUGIN_CONNECTORS_COMING_SOON_NOTE,
  lockConnectorDirectory,
} from '../connector-release-lock';

const DETAILS: Record<string, DirectoryDetail> = {
  cloudflare: {
    kind: 'connector',
    id: 'cloudflare',
    name: 'Cloudflare',
    summary: 'Documents',
    connectableMode: 'connect',
    related: [{ id: 'box', name: 'Box', description: 'Chat', connectableMode: 'connect' }],
  },
  box: {
    kind: 'connector',
    id: 'box',
    name: 'Box',
    summary: 'Chat',
    connectableMode: 'connect',
    related: [
      { id: 'drive', name: 'Google Drive', description: 'Files', connectableMode: 'connect' },
    ],
  },
  bundles: {
    kind: 'plugin',
    id: 'bundles',
    name: 'Bundles',
    description: 'Ships an MCP server',
    examplePrompts: [],
    components: {
      skills: [],
      commands: 0,
      agents: 0,
      hooks: false,
      mcpServers: [{ name: 'drive', transport: 'http' }],
      lspServers: [],
    },
  },
  plain: {
    kind: 'plugin',
    id: 'plain',
    name: 'Plain',
    description: 'Only skills',
    examplePrompts: [],
  },
  needs: {
    kind: 'plugin',
    id: 'needs',
    name: 'Needs',
    description: 'Needs a directory connector',
    examplePrompts: [],
    connectors: [{ id: 'box', name: 'Box', connected: false, status: 'not-added' }],
  },
  mixed: {
    kind: 'plugin',
    id: 'mixed',
    name: 'Mixed',
    description: 'Needs one released and one unreleased connector, and ships a server',
    examplePrompts: [],
    connectors: [
      { id: 'cloudflare', name: 'Cloudflare', connected: false, status: 'not-added' },
      { id: 'box', name: 'Box', connected: false, status: 'not-added' },
      { id: 'bundled:cloudflare', name: 'cloudflare', connected: false, bundled: true },
    ],
  },
};

function adapter(): DirectoryAdapter {
  return {
    sections: ['skills', 'connectors', 'plugins'],
    connectors: {
      installable: true,
      entries: [
        {
          id: 'box',
          name: 'Box',
          description: 'Chat',
          connectableMode: 'connect',
          statusLabel: 'Connectors are unavailable right now',
          installNotice: 'Grants read access',
        },
        {
          id: 'cloudflare',
          name: 'Cloudflare',
          description: 'Documents',
          connectableMode: 'connect',
          installNotice: 'Grants read access',
        },
      ],
    },
    plugins: { installable: true, entries: [] },
    loadDetail: vi.fn(async (_section, id) => DETAILS[id] ?? null),
    install: vi.fn(async () => undefined),
    requestCredentials: vi.fn(),
    createEntry: vi.fn(),
  };
}

describe('lockConnectorDirectory', () => {
  it('keeps selected entries available and locks unreleased entries without stale unavailable copy', () => {
    const locked = lockConnectorDirectory(adapter());

    expect(locked.connectors?.locked).toBeUndefined();
    expect(locked.connectors?.entries).toEqual([
      { id: 'box', name: 'Box', description: 'Chat', connectableMode: 'coming-soon' },
      {
        id: 'cloudflare',
        name: 'Cloudflare',
        description: 'Documents',
        connectableMode: 'connect',
        installNotice: 'Grants read access',
      },
    ]);
  });

  it('refuses unreleased and custom actions while leaving the other sections working', async () => {
    const source = adapter();
    const locked = lockConnectorDirectory(source);

    await expect(locked.install?.('connectors', 'box')).resolves.toBe(
      'Connectors are coming soon.',
    );
    locked.requestCredentials?.('connectors', 'box');
    locked.createEntry?.('connectors');
    expect(source.install).not.toHaveBeenCalled();
    expect(source.requestCredentials).not.toHaveBeenCalled();
    expect(source.createEntry).not.toHaveBeenCalled();

    await locked.install?.('plugins', 'bundles');
    locked.createEntry?.('skills');
    expect(source.install).toHaveBeenCalledWith('plugins', 'bundles');
    expect(source.createEntry).toHaveBeenCalledWith('skills');
  });

  it('locks a connector detail and the related connectors it suggests', async () => {
    const detail = await lockConnectorDirectory(adapter()).loadDetail?.('connectors', 'box');

    expect(detail).toMatchObject({
      kind: 'connector',
      connectableMode: 'coming-soon',
      related: [{ id: 'drive', connectableMode: 'coming-soon' }],
    });
    expect(detail).not.toHaveProperty('setupNotice');
  });

  it('notes on a plugin that its bundled servers will not be added, and only then', async () => {
    const locked = lockConnectorDirectory(adapter());

    await expect(locked.loadDetail?.('plugins', 'bundles')).resolves.toMatchObject({
      connectorsNote: PLUGIN_CONNECTORS_COMING_SOON_NOTE,
    });
    await expect(locked.loadDetail?.('plugins', 'plain')).resolves.not.toHaveProperty(
      'connectorsNote',
    );
  });

  it('keeps one detail loader across re-wraps so an open detail does not reload forever', () => {
    const source = adapter();
    const first = lockConnectorDirectory(source).loadDetail;
    const second = lockConnectorDirectory({ ...source, plugins: { entries: [] } }).loadDetail;
    expect(second).toBe(first);
    expect(lockConnectorDirectory({ ...source, loadDetail: vi.fn() }).loadDetail).not.toBe(first);
  });

  it('opens a released connector on a plugin and locks the rest row by row', async () => {
    const detail = await lockConnectorDirectory(adapter()).loadDetail?.('plugins', 'mixed');

    expect(detail).not.toHaveProperty('connectorsLocked');
    expect(detail).toMatchObject({
      connectors: [
        { id: 'cloudflare', status: 'not-added' },
        { id: 'box', lockedLabel: 'Coming soon' },
        { id: 'bundled:cloudflare', lockedLabel: 'Coming soon' },
      ],
    });
    expect(detail).not.toHaveProperty('connectors.0.lockedLabel');
  });

  it('locks a plugin whose connectors are all unreleased, and leaves a plugin with none untouched', async () => {
    const locked = lockConnectorDirectory(adapter());
    const lock = {
      label: 'Coming soon',
      message: 'Some apps connect today. More connectors are coming soon.',
    };

    await expect(locked.loadDetail?.('plugins', 'needs')).resolves.toMatchObject({
      connectorsLocked: lock,
    });
    await expect(locked.loadDetail?.('plugins', 'needs')).resolves.not.toHaveProperty(
      'connectorsNote',
    );
    await expect(locked.loadDetail?.('plugins', 'bundles')).resolves.toMatchObject({
      connectorsLocked: lock,
    });
    await expect(locked.loadDetail?.('plugins', 'plain')).resolves.not.toHaveProperty(
      'connectorsLocked',
    );
  });
});

describe('selective connector directory actions', () => {
  it('delegates only exact released installs and retains the native connection path', async () => {
    const source = adapter();
    const locked = lockConnectorDirectory(source);
    await locked.install?.('connectors', 'cloudflare');
    expect(source.install).toHaveBeenCalledExactlyOnceWith('connectors', 'cloudflare');
    await expect(locked.loadDetail?.('connectors', 'cloudflare')).resolves.toMatchObject({
      kind: 'connector',
      id: 'cloudflare',
      connectableMode: 'connect',
      related: [{ id: 'box', connectableMode: 'coming-soon' }],
    });
    locked.requestCredentials?.('connectors', 'cloudflare');
    locked.createEntry?.('connectors');
    expect(source.requestCredentials).not.toHaveBeenCalled();
    expect(source.createEntry).not.toHaveBeenCalled();
  });

  it.each([
    'huggingface',
    'paypal',
    'io.cloudflare/mcp',
    'dir-cloudflare',
    'custom-cloudflare',
    'orgmcp-abc123def0',
    'Cloudflare',
    ' cloudflare',
  ])('refuses %s instead of accepting an alias or unknown entry', async (connectorId) => {
    const source = adapter();
    await expect(lockConnectorDirectory(source).install?.('connectors', connectorId)).resolves.toBe(
      'Connectors are coming soon.',
    );
    expect(source.install).not.toHaveBeenCalled();
  });

  it('preserves an existing capability lock and the selected entry state', () => {
    const source = adapter();
    source.connectors = {
      ...source.connectors!,
      locked: { label: 'Unavailable', message: 'Account availability could not be checked.' },
    };
    const locked = lockConnectorDirectory(source);
    expect(locked.connectors?.locked).toEqual(source.connectors.locked);
    expect(locked.connectors?.entries[1]).toBe(source.connectors.entries[1]);
  });
});
