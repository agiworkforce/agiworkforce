import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DirectoryActionConfirmation } from '../action-notice';
import { DIRECTORY_HUB_PREVIEW_LIMIT, type DirectoryHubFilter } from '../constants';
import { DirectoryHub } from '../DirectoryHub';
import type { DirectoryAdapter, DirectoryDetail } from '../types';

afterEach(cleanup);

const SEARCH = 'Search plugins, connectors and skills';

function makeAdapter(patch: Partial<DirectoryAdapter> = {}): DirectoryAdapter {
  return {
    sections: ['connectors', 'skills', 'plugins'],
    connectors: {
      installable: true,
      entries: [
        {
          id: 'notion',
          name: 'Notion',
          description: 'Pages',
          publisher: 'Notion Labs',
          installed: true,
        },
        { id: 'linear', name: 'Linear', description: 'Issues', publisher: 'Linear' },
        {
          id: 'custom-1',
          name: 'Team wiki',
          description: 'https://wiki.example.test/mcp',
          badges: ['custom'],
        },
      ],
      sortOptions: ['name'],
    },
    skills: {
      installable: true,
      entries: [],
      manage: {
        rows: [
          { id: 'pdf', name: 'pdf', slashName: true, author: 'AGI', enabled: true },
          { id: 'xlsx', name: 'xlsx', slashName: true, author: 'AGI', enabled: false },
          { id: 'notes', name: 'notes', slashName: true, author: 'You' },
        ],
      },
    },
    plugins: {
      installable: true,
      entries: [
        {
          id: 'reviewer',
          name: 'Reviewer',
          description: 'Reviews code',
          publisher: 'AGI',
          installed: true,
        },
        { id: 'designer', name: 'Designer', description: 'Draws things', publisher: 'AGI' },
      ],
      manage: { rows: [{ id: 'reviewer', name: 'Reviewer', author: 'AGI', enabled: true }] },
      sortOptions: ['name'],
    },
    loadSection: vi.fn(),
    loadDetail: (section, id): Promise<DirectoryDetail> =>
      Promise.resolve(
        section === 'connectors'
          ? { kind: 'connector', id, name: `Detail ${id}`, summary: 'Connector detail' }
          : section === 'skills'
            ? { kind: 'skill', id, name: `Detail ${id}`, description: 'Skill detail', files: [] }
            : {
                kind: 'plugin',
                id,
                name: `Detail ${id}`,
                description: 'Plugin detail',
                examplePrompts: [],
              },
      ),
    ...patch,
  };
}

function renderHub(
  options: {
    filter?: DirectoryHubFilter;
    adapter?: DirectoryAdapter;
    onFilterChange?: (filter: DirectoryHubFilter) => void;
  } & Partial<Parameters<typeof DirectoryHub>[0]> = {},
) {
  const { filter = 'all', adapter = makeAdapter(), onFilterChange = vi.fn(), ...rest } = options;
  const view = render(
    <DirectoryHub adapter={adapter} filter={filter} onFilterChange={onFilterChange} {...rest} />,
  );
  return { adapter, onFilterChange, view };
}

function yours() {
  return screen.getByRole('region', { name: 'Your plugins' });
}

describe('the Plugins hub', () => {
  it('draws one heading, one search field and the All, Connectors and Skills filter', () => {
    const { onFilterChange } = renderHub();
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
      'Plugins',
    ]);
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    const filter = screen.getByRole('group', { name: 'Show' });
    expect(within(filter).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(within(filter).getByRole('button', { name: 'Skills' }));
    expect(onFilterChange).toHaveBeenCalledWith('skills');
  });

  it('lists connected and custom connectors, active skills and installed plugins, each with its kind and publisher', () => {
    renderHub();
    const list = within(yours());
    expect(list.getByRole('button', { name: 'Manage Notion' }).textContent).toContain(
      'Connector · Notion Labs',
    );
    expect(list.getByRole('button', { name: 'Manage Team wiki' }).textContent).toContain(
      'Custom connector',
    );
    expect(list.getByRole('button', { name: 'Manage /pdf' }).textContent).toContain('Skill · AGI');
    expect(list.getByRole('button', { name: 'Manage /notes' }).textContent).toContain(
      'Skill · You',
    );
    expect(list.getByRole('button', { name: 'Manage Reviewer' }).textContent).toContain(
      'Plugin · AGI',
    );
    expect(list.queryByRole('button', { name: 'Manage Linear' })).toBeNull();
    expect(list.queryByRole('button', { name: 'Manage /xlsx' })).toBeNull();
  });

  it('loads the connector and skill lists it summarises when it opens on All', () => {
    const queryEntries = vi.fn();
    const adapter = makeAdapter({ queryEntries });
    adapter.connectors = { ...adapter.connectors!, remote: true };
    renderHub({ adapter });
    expect(adapter.loadSection).toHaveBeenCalledWith('skills');
    expect(queryEntries).toHaveBeenCalledWith(
      'connectors',
      expect.objectContaining({ search: '', sourceId: null, selection: {} }),
    );
  });

  it('keeps a skill listed after it is switched off here, with its switch', async () => {
    const setSkillEnabled = vi.fn().mockResolvedValue(undefined);
    const adapter = makeAdapter({ setSkillEnabled });
    const { view } = renderHub({ adapter });
    fireEvent.click(within(yours()).getByRole('switch', { name: 'Use /pdf' }));
    await waitFor(() => expect(setSkillEnabled).toHaveBeenCalledWith('pdf', false));
    const off = {
      ...adapter,
      skills: {
        ...adapter.skills!,
        manage: {
          rows: adapter.skills!.manage!.rows.map((row) =>
            row.id === 'pdf' ? { ...row, enabled: false } : row,
          ),
        },
      },
    };
    view.rerender(<DirectoryHub adapter={off} filter="all" onFilterChange={vi.fn()} />);
    expect(
      within(yours()).getByRole('switch', { name: 'Use /pdf' }).getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('asks before a plugin switch the adapter wants confirmed, then runs it', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const setPluginEnabled = vi
      .fn()
      .mockRejectedValueOnce(
        new DirectoryActionConfirmation('Turn off Reviewer?', 'It stops.', 'Turn off', run),
      );
    renderHub({ adapter: makeAdapter({ setPluginEnabled }) });
    fireEvent.click(within(yours()).getByRole('switch', { name: 'Use Reviewer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(run).toHaveBeenCalled());
  });

  it('filters its rows by the search text', () => {
    renderHub();
    fireEvent.change(screen.getByRole('searchbox', { name: SEARCH }), {
      target: { value: 'notion' },
    });
    const list = within(yours());
    expect(list.getByRole('button', { name: 'Manage Notion' })).toBeTruthy();
    expect(list.queryByRole('button', { name: 'Manage Reviewer' })).toBeNull();
  });

  it('shows a preview of a long list with Show all', () => {
    const adapter = makeAdapter();
    adapter.skills = {
      ...adapter.skills!,
      manage: {
        rows: Array.from({ length: DIRECTORY_HUB_PREVIEW_LIMIT + 4 }, (_, index) => ({
          id: `skill-${index}`,
          name: `skill-${index}`,
          author: 'You',
        })),
      },
    };
    renderHub({ adapter });
    const total = DIRECTORY_HUB_PREVIEW_LIMIT + 4 + 3;
    expect(within(yours()).getAllByRole('listitem')).toHaveLength(DIRECTORY_HUB_PREVIEW_LIMIT);
    fireEvent.click(screen.getByRole('button', { name: `Show all (${total})` }));
    expect(within(yours()).getAllByRole('listitem')).toHaveLength(total);
  });

  it('opens a row as its detail without the hub chrome, and Back returns to the list', async () => {
    renderHub();
    fireEvent.click(within(yours()).getByRole('button', { name: 'Manage Notion' }));
    expect(await screen.findByText('Detail notion')).toBeTruthy();
    expect(screen.queryByRole('searchbox', { name: SEARCH })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(await screen.findByRole('region', { name: 'Your plugins' })).toBeTruthy();
  });

  it('shows the plugin catalog under All without a second heading or search field', () => {
    renderHub({ packsMaturityLabel: 'Beta' });
    const packs = screen.getByRole('region', { name: 'Browse plugins' });
    expect(within(packs).getByText('Beta')).toBeTruthy();
    expect(within(packs).getByRole('button', { name: /Designer/ })).toBeTruthy();
    expect(within(packs).queryByRole('heading', { level: 2 })).toBeNull();
    expect(within(packs).queryByRole('searchbox')).toBeNull();
  });

  it('hands the Connectors filter to the connector directory, searched by the hub field', () => {
    renderHub({ filter: 'connectors' });
    expect(screen.queryByRole('region', { name: 'Your plugins' })).toBeNull();
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Linear/ })).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: SEARCH }), {
      target: { value: 'linear' },
    });
    expect(screen.queryByRole('button', { name: /^Notion/ })).toBeNull();
  });

  it('opens the entry an address names on the Skills filter', async () => {
    renderHub({
      filter: 'skills',
      adapter: makeAdapter({ openEntry: { section: 'skills', entryId: 'pdf' } }),
    });
    expect(await screen.findByText('Detail pdf')).toBeTruthy();
    expect(screen.queryByRole('searchbox', { name: SEARCH })).toBeNull();
  });

  it('replaces only the overridden kind, and leaves it out of Your plugins', () => {
    renderHub({ sectionOverrides: { connectors: <p>Connectors need an upgrade</p> } });
    expect(within(yours()).queryByRole('button', { name: 'Manage Notion' })).toBeNull();
    expect(within(yours()).getByRole('button', { name: 'Manage Reviewer' })).toBeTruthy();
    cleanup();
    renderHub({
      filter: 'connectors',
      sectionOverrides: { connectors: <p>Connectors need an upgrade</p> },
    });
    expect(screen.getByText('Connectors need an upgrade')).toBeTruthy();
  });

  it('labels each kind in the Add menu on All, and offers one kind on its own filter', () => {
    const onSelect = vi.fn();
    const adapter = makeAdapter({
      uploadSkillFile: vi.fn(),
      uploadPluginArchive: vi.fn(),
    });
    renderHub({
      adapter,
      connectorAddActions: [{ id: 'custom', label: 'Add custom connector', onSelect }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('group', { name: 'Connectors' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: 'Skills' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: 'Plugins' })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Add custom connector' }));
    expect(onSelect).toHaveBeenCalled();
    cleanup();
    renderHub({
      filter: 'skills',
      adapter,
      connectorAddActions: [{ id: 'custom', label: 'Add custom connector', onSelect }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.queryByRole('menuitem', { name: 'Add custom connector' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /Upload a skill/ })).toBeTruthy();
  });

  it('reports a failed list in Your plugins with a retry', () => {
    const retry = vi.fn();
    const adapter = makeAdapter();
    adapter.skills = {
      ...adapter.skills!,
      manage: { rows: [], error: 'Skills are unavailable right now.', retry },
    };
    renderHub({ adapter });
    expect(within(yours()).getByRole('alert').textContent).toContain(
      'Skills are unavailable right now.',
    );
    fireEvent.click(within(yours()).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});
