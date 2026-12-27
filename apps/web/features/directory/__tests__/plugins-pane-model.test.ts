import { describe, expect, it } from 'vitest';
import type { DirectoryEntry, DirectorySection } from '@agiworkforce/ui';

import {
  CONNECTOR_NOT_RESPONDING_COPY,
  CONNECTOR_REAUTHORIZATION_COPY,
  PLUGIN_BUNDLED_CONNECTORS_FACET,
  PLUGIN_BUNDLED_SKILLS_FACET,
  PLUGIN_STATE_REQUIRED,
} from '../constants';
import {
  rowMeta,
  buildPluginsRows,
  filterPluginsRows,
  groupPluginsRows,
  needsAttentionCount,
} from '../lib/plugins-pane-model';

function entry(partial: Partial<DirectoryEntry> & Pick<DirectoryEntry, 'id'>): DirectoryEntry {
  return { name: partial.id, description: `${partial.id} description`, ...partial };
}

const connectors: DirectorySection = {
  entries: [
    entry({ id: 'github', name: 'GitHub', publisher: 'GitHub', installed: true }),
    entry({
      id: 'slack',
      name: 'Slack',
      publisher: 'Slack',
      installed: true,
      error: CONNECTOR_REAUTHORIZATION_COPY,
    }),
    entry({
      id: 'linear',
      name: 'Linear',
      installed: true,
      error: CONNECTOR_NOT_RESPONDING_COPY,
    }),
    entry({ id: 'notion', name: 'Notion', publisher: 'Notion Labs', connectableMode: 'connect' }),
    entry({ id: 'stripe', name: 'Stripe', connectableMode: 'api-key-form', popularRank: 2 }),
    entry({ id: 'airtable', name: 'Airtable', connectableMode: 'coming-soon', popularRank: 1 }),
    entry({ id: 'zoom', name: 'Zoom', connectableMode: 'connect', popularRank: 3 }),
    entry({ id: 'files', name: 'Files', connectableMode: 'desktop-and-cli' }),
    entry({ id: 'half', name: 'Half', connectableMode: 'connect', setupPending: true }),
  ],
};

const skills: DirectorySection = {
  entries: [
    entry({ id: 'pdf', name: 'pdf', publisher: 'Made by AGI', installed: true }),
    entry({ id: 'xlsx', name: 'xlsx', publisher: 'Made by AGI', installed: false }),
    entry({ id: 'mine', name: 'mine', publisher: 'Yours', installed: true, editable: true }),
    entry({
      id: 'draft',
      name: 'draft',
      installed: false,
      installable: false,
      statusLabel: 'Coming later',
    }),
  ],
  manage: {
    rows: [
      { id: 'pdf', name: 'pdf', groupId: 'agi', enabled: true },
      { id: 'xlsx', name: 'xlsx', groupId: 'agi', enabled: false },
      { id: 'mine', name: 'mine', groupId: 'created' },
    ],
  },
};

const plugins: DirectorySection = {
  entries: [
    entry({
      id: 'sales',
      name: 'Sales pack',
      publisher: 'AGI',
      installed: true,
      facets: {
        [PLUGIN_BUNDLED_SKILLS_FACET]: ['pipeline', 'forecast'],
        [PLUGIN_BUNDLED_CONNECTORS_FACET]: ['salesforce'],
      },
    }),
    entry({
      id: 'writer',
      name: 'Writer pack',
      publisher: 'AGI',
      installed: true,
      facets: { [PLUGIN_BUNDLED_SKILLS_FACET]: ['edit'] },
    }),
    entry({ id: 'ops', name: 'Ops pack', installed: false, installable: true }),
    entry({
      id: 'must',
      name: 'Required pack',
      installed: true,
      statusLabel: PLUGIN_STATE_REQUIRED,
    }),
    entry({
      id: 'later',
      name: 'Later pack',
      installed: false,
      installable: false,
      statusLabel: 'Coming later',
    }),
  ],
  manage: {
    rows: [
      { id: 'sales', name: 'Sales pack', enabled: true, skillCount: 2 },
      { id: 'writer', name: 'Writer pack', enabled: false, skillCount: 1 },
      { id: 'must', name: 'Required pack', enabled: true },
    ],
  },
};

const rows = buildPluginsRows({ connectors, skills, plugins });
const byKey = (key: string) => rows.find((row) => row.key === key)!;

describe('what a row says about itself', () => {
  it('reads as one phrase, with a small letter in the middle', () => {
    expect(rowMeta({ kindLabel: 'Skill', publisher: 'Made by AGI' })).toBe('Skill made by AGI');
    expect(rowMeta({ kindLabel: 'Connector', publisher: 'by Gmail' })).toBe('Connector by Gmail');
    expect(rowMeta({ kindLabel: 'Skill', publisher: 'Maya' })).toBe('Skill Maya');
    expect(rowMeta({ kindLabel: 'Plugin', publisher: null })).toBe('Plugin');
  });
});

describe('connector rows', () => {
  it('puts an expired or failing connection under Needs attention with Reconnect', () => {
    expect(byKey('connectors:slack')).toMatchObject({
      group: 'attention',
      statusChip: 'Sign-in expired',
      action: { type: 'reconnect', label: 'Reconnect' },
      error: null,
    });
    expect(byKey('connectors:linear')).toMatchObject({
      group: 'attention',
      statusChip: 'Not responding',
    });
  });

  it('puts a healthy connection under Active with no action', () => {
    expect(byKey('connectors:github')).toMatchObject({ group: 'active', action: { type: 'none' } });
  });

  it('offers Connect, Add API key or Finish setup by how the connector connects', () => {
    expect(byKey('connectors:notion').action).toEqual({ type: 'connect', label: 'Connect' });
    expect(byKey('connectors:stripe').action).toEqual({ type: 'connect', label: 'Add API key' });
    expect(byKey('connectors:half').action).toEqual({ type: 'connect', label: 'Finish setup' });
  });

  it('shows what it cannot connect as text, not a button', () => {
    expect(byKey('connectors:airtable').action).toEqual({ type: 'status', label: 'Coming soon' });
    expect(byKey('connectors:files').action).toEqual({ type: 'status', label: 'Desktop and CLI' });
  });

  it('phrases the publisher once, and not for a skill', () => {
    expect(byKey('connectors:notion').publisher).toBe('by Notion Labs');
    expect(byKey('skills:pdf').publisher).toBe('Made by AGI');
    expect(byKey('connectors:linear').publisher).toBeNull();
  });
});

describe('skill rows', () => {
  it('shows a skill by the title and summary its entry carries, and still finds it by slug', () => {
    const titled = buildPluginsRows({
      skills: {
        entries: [
          entry({
            id: 'plan-things',
            name: 'Plan things',
            description: 'Helps you plan a project.',
          }),
        ],
      },
    })[0]!;
    expect(titled.name).toBe('Plan things');
    expect(titled.description).toBe('Helps you plan a project.');
    expect(filterPluginsRows([titled], 'all', 'plan-things')).toHaveLength(1);
  });

  it('keeps the slug as the name when the skill has no title', () => {
    expect(byKey('skills:pdf').name).toBe('pdf');
  });

  it('gives a built-in skill a switch that reflects whether it is installed', () => {
    expect(byKey('skills:pdf')).toMatchObject({
      group: 'active',
      action: { type: 'switch', checked: true },
    });
    expect(byKey('skills:xlsx')).toMatchObject({
      group: 'inactive',
      action: { type: 'switch', checked: false },
    });
  });

  it('gives a skill the account wrote no switch, because it has nothing to turn off', () => {
    expect(byKey('skills:mine')).toMatchObject({ group: 'active', action: { type: 'none' } });
  });

  it('shows an unreleased skill as status text and sorts it last', () => {
    expect(byKey('skills:draft')).toMatchObject({
      unavailable: true,
      action: { type: 'status', label: 'Coming later' },
    });
  });
});

describe('plugin rows', () => {
  it('lists a plugin under All only, never under a kind filter', () => {
    expect(filterPluginsRows(rows, 'all', '').map((row) => row.key)).toEqual(
      expect.arrayContaining(['plugins:sales', 'plugins:writer', 'plugins:ops']),
    );
    for (const filter of ['connectors', 'skills'] as const) {
      const kept = filterPluginsRows(rows, filter, '');
      expect(kept.length).toBeGreaterThan(0);
      expect(kept.every((row) => row.section === filter)).toBe(true);
    }
  });

  it('names what a plugin bundles for the disclosure', () => {
    expect(byKey('plugins:sales')).toMatchObject({
      bundledSkills: ['pipeline', 'forecast'],
      bundledConnectors: ['salesforce'],
    });
  });

  it('gives each connector a plugin bundles its own state instead of one for the whole plugin', () => {
    const bundle = entry({
      id: 'bundle',
      name: 'Bundle pack',
      installed: true,
      facets: {
        [PLUGIN_BUNDLED_CONNECTORS_FACET]: [
          'github',
          'slack',
          'notion',
          'airtable',
          'files',
          'salesforce',
        ],
      },
    });
    const [row] = buildPluginsRows({ connectors, plugins: { entries: [bundle] } }).filter(
      (candidate) => candidate.key === 'plugins:bundle',
    );
    expect(row?.bundledConnectorStates).toEqual([
      { id: 'github', name: 'GitHub', state: 'Connected' },
      { id: 'slack', name: 'Slack', state: 'Sign-in expired' },
      { id: 'notion', name: 'Notion', state: null },
      { id: 'airtable', name: 'Airtable', state: 'Coming soon' },
      { id: 'files', name: 'Files', state: 'Desktop and CLI' },
      { id: 'salesforce', name: 'salesforce', state: 'Coming soon' },
    ]);
  });

  it('says Not in your plan for a bundled connector while the plan closes connectors', () => {
    const bundle = entry({
      id: 'bundle',
      name: 'Bundle pack',
      installed: true,
      facets: { [PLUGIN_BUNDLED_CONNECTORS_FACET]: ['notion'] },
    });
    const rows = buildPluginsRows(
      { connectors, plugins: { entries: [bundle] } },
      { gated: { connectors: true } },
    );
    expect(rows.find((row) => row.key === 'plugins:bundle')?.bundledConnectorStates).toEqual([
      { id: 'notion', name: 'Notion', state: 'Not in your plan' },
    ]);
    expect(rows.some((row) => row.section === 'connectors')).toBe(false);
  });

  it('puts a turned-off plugin under Not active with its switch off', () => {
    expect(byKey('plugins:writer')).toMatchObject({
      group: 'inactive',
      action: { type: 'switch', checked: false },
    });
  });

  it('locks the switch of a plugin the workspace requires', () => {
    expect(byKey('plugins:must').action).toEqual({ type: 'switch', checked: true, locked: true });
  });

  it('offers Add for a plugin that is not installed and status text for one that cannot be', () => {
    expect(byKey('plugins:ops').action).toEqual({ type: 'add', label: 'Add' });
    expect(byKey('plugins:later').action).toMatchObject({ type: 'status', label: 'Coming later' });
  });

  it('marks the kind with the maturity label when one is given', () => {
    const labelled = buildPluginsRows({ plugins }, { pluginMaturityLabel: 'Beta' });
    expect(labelled[0]?.kindLabel).toBe('Plugin (Beta)');
    expect(byKey('plugins:ops').kindLabel).toBe('Plugin');
  });
});

describe('filtering and grouping', () => {
  it('keeps only connector rows under the Connectors filter', () => {
    const kept = filterPluginsRows(rows, 'connectors', '').filter(
      (row) => row.section !== 'plugins',
    );
    expect(kept.every((row) => row.section === 'connectors')).toBe(true);
  });

  it('matches the filter field against name, publisher and description', () => {
    expect(filterPluginsRows(rows, 'all', 'notion labs').map((row) => row.key)).toEqual([
      'connectors:notion',
    ]);
    expect(filterPluginsRows(rows, 'all', 'XLSX DESCRIPTION').map((row) => row.key)).toEqual([
      'skills:xlsx',
    ]);
  });

  it('sorts a connector that cannot be connected after every one that can', () => {
    const inactive = groupPluginsRows(rows).inactive.filter((row) => row.section === 'connectors');
    const names = inactive.map((row) => row.name);
    expect(names.indexOf('Airtable')).toBeGreaterThan(names.indexOf('Notion'));
    expect(names.indexOf('Airtable')).toBeGreaterThan(names.indexOf('Zoom'));
    expect(names.at(-1)).toBe('Airtable');
  });

  it('orders what can be connected by measured popularity, then by name', () => {
    const inactive = groupPluginsRows(rows).inactive.filter(
      (row) => row.section === 'connectors' && !row.unavailable,
    );
    expect(inactive.slice(0, 2).map((row) => row.name)).toEqual(['Stripe', 'Zoom']);
  });

  it('counts attention from account state', () => {
    expect(needsAttentionCount({ connectors })).toBe(2);
  });
});

describe('a kind the account may not use', () => {
  it('builds no rows for a gated kind, so its notice stands alone', () => {
    const gated = buildPluginsRows({ connectors, skills, plugins }, { gated: { skills: true } });
    expect(gated.some((row) => row.section === 'skills')).toBe(false);
    expect(gated.some((row) => row.section === 'connectors')).toBe(true);
  });
});

describe('connector rows the account cannot act on', () => {
  const locked: DirectorySection = {
    locked: { label: 'Connectors are not in your plan', message: 'Held ones stay here.' },
    entries: [
      entry({ id: 'notion', name: 'Notion', connectableMode: 'connect' }),
      entry({
        id: 'held',
        name: 'Held',
        installed: true,
        error: CONNECTOR_REAUTHORIZATION_COPY,
      }),
    ],
  };

  it('says a plan-locked connector is not in the plan, not that it is not available yet', () => {
    const [notion] = buildPluginsRows({ connectors: locked });
    expect(notion?.action).toEqual({ type: 'status', label: 'Not in your plan' });
  });

  it('offers no Reconnect for a held connection while the section is locked', () => {
    const held = buildPluginsRows({ connectors: locked }).find((row) => row.id === 'held');
    expect(held).toMatchObject({ group: 'attention', action: { type: 'none' } });
  });

  it('offers no Reconnect for an unreleased connector that is held with an error', () => {
    const [unreleased] = buildPluginsRows({
      connectors: {
        entries: [
          entry({
            id: 'later',
            name: 'Later',
            installed: true,
            error: CONNECTOR_NOT_RESPONDING_COPY,
            connectableMode: 'coming-soon',
          }),
        ],
      },
    });
    expect(unreleased).toMatchObject({ group: 'attention', action: { type: 'none' } });
  });
});

describe('searching skills', () => {
  const titled = buildPluginsRows({
    skills: {
      entries: [
        entry({
          id: 'ab-testing',
          name: 'A/B testing',
          description: 'Helps you plan an A/B test.',
          searchText: 'Plan an experiment with a split test and a clear hypothesis.',
        }),
      ],
    },
  });

  it('finds a skill by its command name when its title differs', () => {
    expect(filterPluginsRows(titled, 'all', 'ab-testing')).toHaveLength(1);
  });

  it('finds a skill by words beyond its one-line summary', () => {
    expect(filterPluginsRows(titled, 'all', 'hypothesis')).toHaveLength(1);
    expect(filterPluginsRows(titled, 'all', 'split test')).toHaveLength(1);
    expect(filterPluginsRows(titled, 'all', 'invoice')).toHaveLength(0);
  });
});
