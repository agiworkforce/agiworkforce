import { describe, expect, it } from 'vitest';
import type { PluginRegistryEntry } from '@agiworkforce/types';
import {
  AVAILABLE_NOW_LABEL,
  COMING_SOON_LABEL,
  SURFACE_STATUS,
  cliAvailabilityNote,
  type SurfaceStatusMap,
} from '@/lib/surface-status';
import { PLUGIN_STATE_DESKTOP_AND_CLI } from '@/features/directory/constants';
import { CONNECTORS_COMING_SOON_MESSAGE, connectorsAvailabilityNote } from '@agiworkforce/types';
import {
  pluginAvailabilityClaim,
  pluginCliInstallNote,
  pluginClientAvailabilityNote,
  pluginConnectorWiringNote,
  pluginModelHeading,
  pluginRequiredConnectorsHeading,
  pluginStatusLabel,
  pluginStatusMeaningNote,
} from '../availability';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const RELEASED_CLI: SurfaceStatusMap = { ...SURFACE_STATUS, cli: AVAILABLE_NOW_LABEL };
const UNRELEASED_CLIENTS: SurfaceStatusMap = {
  ...SURFACE_STATUS,
  desktop: COMING_SOON_LABEL,
  cli: COMING_SOON_LABEL,
};
const RELEASED_CLI_ONLY: SurfaceStatusMap = {
  ...SURFACE_STATUS,
  desktop: COMING_SOON_LABEL,
  cli: AVAILABLE_NOW_LABEL,
};
const RELEASED_CLIENTS: SurfaceStatusMap = {
  ...SURFACE_STATUS,
  desktop: AVAILABLE_NOW_LABEL,
  cli: AVAILABLE_NOW_LABEL,
};
const MAPS = [
  ['the real registry', SURFACE_STATUS],
  ['a simulated released CLI', RELEASED_CLI],
] as const;

function entry(overrides: Partial<PluginRegistryEntry> = {}): PluginRegistryEntry {
  return {
    id: 'github-automation',
    name: 'GitHub Automation',
    version: '1.0.0',
    description: 'Automate pull request reviews.',
    category: 'Developer',
    publisher: { id: 'agi', name: 'AGI', kind: 'first-party' },
    source: 'builtin',
    status: 'preview',
    webInstallable: false,
    declaredSkills: [],
    requiredConnectors: [],
    capabilities: [],
    permissions: [],
    examplePrompts: [],
    versions: [],
    distribution: null,
    integrity: { sha256: null, signature: null, signatureAlgorithm: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const webPack = (id: string) => entry({ id, status: 'published', webInstallable: true });
const cliPack = (id: string) =>
  entry({
    id,
    status: 'published',
    distribution: { manifestUrl: 'https://example.com/plugin.json', sha256: null },
  });
const declaredPack = (id: string) => entry({ id });

const ok = (entries: PluginRegistryEntry[]) => ({ status: 'ok' as const, entries });

describe('pluginAvailabilityClaim', () => {
  it.each(MAPS)('keeps the unavailable, empty and declared-only sentences under %s', (_, map) => {
    expect(pluginAvailabilityClaim({ status: 'unavailable' }, map)).toBe(
      'The registry is unreachable right now, so this page cannot say which packs are installable.',
    );
    expect(pluginAvailabilityClaim(ok([]), map)).toBe('The registry holds no packs yet.');
    expect(pluginAvailabilityClaim(ok([declaredPack('a')]), map)).toBe(
      'No pack is installable in this environment yet.',
    );
  });

  it.each(MAPS)('states an all-web registry in web terms under %s', (_, map) => {
    expect(pluginAvailabilityClaim(ok([webPack('a')]), map)).toBe(
      'One pack is ready to install from Settings on the web.',
    );
    expect(pluginAvailabilityClaim(ok([webPack('a'), webPack('b'), webPack('c')]), map)).toBe(
      'All three packs are ready to install from Settings on the web.',
    );
  });

  it.each(MAPS)(
    'counts web packs against the rows read and names the remainder under %s',
    (_, map) => {
      expect(pluginAvailabilityClaim(ok([webPack('a'), declaredPack('b')]), map)).toBe(
        'One pack is ready to install from Settings on the web. One more is listed and not available yet.',
      );
      expect(
        pluginAvailabilityClaim(
          ok([webPack('a'), declaredPack('b'), declaredPack('c'), declaredPack('d')]),
          map,
        ),
      ).toBe(
        'One pack is ready to install from Settings on the web. Three more are listed and not available yet.',
      );
    },
  );

  it('puts CLI-published packs in their own sentence with the registry status word', () => {
    const entries = [webPack('a'), cliPack('b'), declaredPack('c')];
    expect(pluginAvailabilityClaim(ok(entries), UNRELEASED_CLIENTS)).toBe(
      'One pack is ready to install from Settings on the web. One more is published for the CLI, which is coming soon. One more is listed and not available yet.',
    );
    expect(pluginAvailabilityClaim(ok(entries), RELEASED_CLI)).toBe(
      'One pack is ready to install from Settings on the web. One more is published for the CLI. One more is listed and not available yet.',
    );
  });

  it('says no pack installs on the web when only the CLI has one', () => {
    const entries = [cliPack('a'), cliPack('b'), declaredPack('c')];
    expect(pluginAvailabilityClaim(ok(entries), UNRELEASED_CLIENTS)).toBe(
      'No pack installs on the web yet. Two are published for the CLI, which is coming soon. One more is listed and not available yet.',
    );
    expect(pluginAvailabilityClaim(ok([cliPack('a')]), RELEASED_CLI)).toBe(
      'No pack installs on the web yet. One is published for the CLI.',
    );
  });

  it.each(MAPS)('does not call deprecated, suspended or draft rows declared under %s', (_, map) => {
    expect(
      pluginAvailabilityClaim(ok([webPack('a'), entry({ id: 'b', status: 'deprecated' })]), map),
    ).toBe('One pack is ready to install from Settings on the web. One more cannot be installed.');
    expect(
      pluginAvailabilityClaim(
        ok([
          webPack('a'),
          entry({ id: 'b', status: 'suspended' }),
          entry({ id: 'c', status: 'draft' }),
          declaredPack('d'),
        ]),
        map,
      ),
    ).toBe(
      'One pack is ready to install from Settings on the web. Three more cannot be installed.',
    );
  });

  it.each(MAPS)('never says installable today and always names the web under %s', (_, map) => {
    const catalogs = [
      ok([webPack('a'), cliPack('b'), declaredPack('c')]),
      ok([cliPack('a')]),
      ok([webPack('a'), webPack('b')]),
      ok([webPack('a'), entry({ id: 'b', status: 'suspended' })]),
    ];
    for (const catalog of catalogs) {
      const claim = pluginAvailabilityClaim(catalog, map);
      expect(claim).not.toMatch(/installable today/i);
      const clauses = claim.split(/[.;()]\s*/).filter(Boolean);
      for (const clause of clauses) {
        if (/\b(installs? on|ready to install)\b/.test(clause))
          expect(clause).toMatch(/\bthe web\b/);
        if (/\b(CLI|Desktop)\b/.test(clause) && !map.cli.includes('Available')) {
          expect(clause).not.toMatch(/\b(today|released|available now)\b/i);
        }
      }
    }
  });
});

describe('pluginStatusLabel', () => {
  it('labels web-installable and CLI-published packs by surface', () => {
    expect(pluginStatusLabel(webPack('a'))).toBe('Available on Web');
    expect(pluginStatusLabel(cliPack('a'), { statuses: UNRELEASED_CLIENTS })).toBe(
      'Published for the CLI',
    );
    expect(pluginStatusLabel(cliPack('a'), { statuses: RELEASED_CLI })).toBe(
      'Installable from the CLI',
    );
  });

  it('never returns the bare word Installable', () => {
    const entries = [
      webPack('a'),
      cliPack('b'),
      declaredPack('c'),
      entry({ status: 'deprecated' }),
      entry({ status: 'suspended' }),
      entry({ status: 'draft' }),
      entry({ status: 'in_review' }),
    ];
    for (const [, map] of MAPS) {
      for (const e of entries) {
        expect(pluginStatusLabel(e, { statuses: map })).not.toBe('Installable');
      }
    }
  });

  it('labels every non-installable status', () => {
    expect(pluginStatusLabel(declaredPack('a'))).toBe('Coming soon');
    expect(pluginStatusLabel(entry({ status: 'deprecated' }))).toBe('Deprecated: do not install');
    expect(pluginStatusLabel(entry({ status: 'suspended' }))).toBe('Suspended: installs stopped');
    expect(pluginStatusLabel(entry({ status: 'draft' }))).toBe('Not offered yet');
    expect(pluginStatusLabel(entry({ status: 'in_review' }))).toBe('Not offered yet');
  });

  it('uses the desktop and CLI label for a declared pack that has a CLI command', () => {
    const cliCommand = 'agi plugin install a';
    expect(pluginStatusLabel(declaredPack('a'), { cliCommand, statuses: RELEASED_CLIENTS })).toBe(
      PLUGIN_STATE_DESKTOP_AND_CLI,
    );
    expect(pluginStatusLabel(entry({ status: 'suspended' }), { cliCommand })).toBe(
      'Suspended: installs stopped',
    );
  });

  it('carries the registry status on the desktop and CLI label until both clients are released', () => {
    const cliCommand = 'agi plugin install a';
    const status = COMING_SOON_LABEL.toLowerCase();
    expect(pluginStatusLabel(declaredPack('a'), { cliCommand, statuses: UNRELEASED_CLIENTS })).toBe(
      `${PLUGIN_STATE_DESKTOP_AND_CLI}, ${status}`,
    );
    expect(pluginStatusLabel(declaredPack('a'), { cliCommand, statuses: RELEASED_CLI_ONLY })).toBe(
      `${PLUGIN_STATE_DESKTOP_AND_CLI}, Desktop ${status}`,
    );
  });
});

describe('pluginStatusMeaningNote', () => {
  it('states the release status of the clients it names, read from the registry', () => {
    expect(pluginClientAvailabilityNote(UNRELEASED_CLIENTS)).toBe(
      `Desktop and CLI are ${COMING_SOON_LABEL.toLowerCase()}.`,
    );
    expect(pluginClientAvailabilityNote(RELEASED_CLI_ONLY)).toBe(
      `Desktop is ${COMING_SOON_LABEL.toLowerCase()}.`,
    );
    expect(pluginClientAvailabilityNote(RELEASED_CLIENTS)).toBe('');
    expect(pluginStatusMeaningNote(UNRELEASED_CLIENTS)).toBe(
      `Some packs are ready now. The others are coming soon. ${pluginClientAvailabilityNote(UNRELEASED_CLIENTS)}`,
    );
    expect(pluginStatusMeaningNote(RELEASED_CLIENTS)).toBe(
      'Some packs are ready now. The others are coming soon.',
    );
  });
});

describe('pluginCliInstallNote', () => {
  it('carries the registry availability note while the CLI is unreleased', () => {
    const note = pluginCliInstallNote(UNRELEASED_CLIENTS);
    expect(note).toContain(cliAvailabilityNote(UNRELEASED_CLIENTS));
    expect(note).toBe(`The command below is for the ${PRODUCT_NAMES.cli}. The CLI is coming soon.`);
  });

  it('drops the status clause once the registry releases the CLI', () => {
    const note = pluginCliInstallNote(RELEASED_CLI);
    expect(note).toBe(`Install it with the ${PRODUCT_NAMES.cli}, using the command below.`);
    expect(note).not.toMatch(/coming soon/i);
  });
});

describe('plugin connector wording', () => {
  it('states the connector release status while connectors are unreleased', () => {
    expect(pluginConnectorWiringNote('coming_soon')).toBe(
      `A plugin declares which connectors it needs. ${connectorsAvailabilityNote('coming_soon')}`,
    );
    expect(pluginConnectorWiringNote('coming_soon')).not.toMatch(/connect once/i);
    expect(pluginModelHeading('coming_soon')).not.toMatch(/wired once/i);
    expect(pluginRequiredConnectorsHeading('coming_soon')).not.toMatch(/connect once/i);
  });

  it('describes connecting only once connectors are released', () => {
    expect(pluginConnectorWiringNote('released')).toMatch(/Connect once, and every skill/);
    expect(pluginConnectorWiringNote('released')).not.toContain(CONNECTORS_COMING_SOON_MESSAGE);
    expect(pluginModelHeading('released')).toBe('Skills plus connectors, wired once.');
    expect(pluginRequiredConnectorsHeading('released')).toBe(
      'Connect once, use everywhere in the pack.',
    );
  });
});
