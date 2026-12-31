// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectoryActionNotice } from '@agiworkforce/ui';
import type { DirectoryAdapter, DirectoryEntry } from '@agiworkforce/ui';

import {
  pluginsFilterFor,
  type PluginsFilter,
} from '@/features/settings/lib/web-settings-sections';

import { CONNECTOR_REAUTHORIZATION_COPY } from '../constants';
import { PluginsPane } from '../components/PluginsPane';
import { parseSettingsHash } from '../routing';
import {
  DEFAULT_DIRECTORY_QUERY,
  isDefaultConnectorRequest,
  toDirectoryRequest,
} from '../services/connectors-directory';

function entry(partial: Partial<DirectoryEntry> & Pick<DirectoryEntry, 'id'>): DirectoryEntry {
  return { name: partial.id, description: `About ${partial.id}`, ...partial };
}

function adapterWith(overrides: Partial<DirectoryAdapter> = {}): DirectoryAdapter {
  return {
    sections: ['skills', 'connectors', 'plugins'],
    connectors: {
      entries: [
        entry({
          id: 'slack',
          name: 'Slack',
          publisher: 'Slack',
          installed: true,
          error: CONNECTOR_REAUTHORIZATION_COPY,
        }),
        entry({ id: 'github', name: 'GitHub', publisher: 'GitHub', installed: true }),
        entry({
          id: 'notion',
          name: 'Notion',
          publisher: 'Notion Labs',
          connectableMode: 'connect',
          popularRank: 1,
        }),
        entry({ id: 'airtable', name: 'Airtable', connectableMode: 'coming-soon' }),
      ],
    },
    skills: {
      entries: [
        entry({ id: 'pdf', name: 'pdf', publisher: 'Made by AGI', installed: true }),
        entry({ id: 'xlsx', name: 'xlsx', publisher: 'Made by AGI', installed: false }),
      ],
      manage: {
        rows: [
          { id: 'pdf', name: 'pdf', groupId: 'agi', enabled: true },
          { id: 'xlsx', name: 'xlsx', groupId: 'agi', enabled: false },
        ],
      },
    },
    plugins: {
      entries: [
        entry({
          id: 'sales',
          name: 'Sales pack',
          publisher: 'AGI',
          installed: true,
          facets: {
            'bundled-skills': ['pipeline', 'forecast'],
            'bundled-connectors': ['salesforce'],
          },
        }),
      ],
      manage: { rows: [{ id: 'sales', name: 'Sales pack', enabled: true, skillCount: 2 }] },
    },
    loadSection: vi.fn(),
    queryEntries: vi.fn(),
    install: vi.fn().mockResolvedValue(undefined),
    setSkillEnabled: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function names(): string[] {
  return screen.getAllByTestId('plugins-row').map((row) => row.getAttribute('data-row-key') ?? '');
}

beforeEach(() => {
  window.history.replaceState(null, '', '/chat#settings/customize-plugins');
});
afterEach(() => cleanup());

describe('PluginsPane list', () => {
  it('lists connectors, skills and plugins in Needs attention, Active and Not active', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    const attention = screen.getByRole('region', { name: 'Needs attention' });
    expect(within(attention).getByText('Slack')).toBeTruthy();
    expect(within(attention).getByText('Sign-in expired')).toBeTruthy();
    expect(within(attention).getByRole('button', { name: 'Reconnect Slack' })).toBeTruthy();
    const active = screen.getByRole('region', { name: 'Active' });
    for (const name of ['GitHub', 'pdf', 'Sales pack']) {
      expect(within(active).getByText(name)).toBeTruthy();
    }
    const inactive = screen.getByRole('region', { name: 'Not active' });
    expect(within(inactive).getByRole('button', { name: 'Connect Notion' })).toBeTruthy();
    expect(within(inactive).getByText('Coming soon')).toBeTruthy();
    expect(within(inactive).getByRole('switch', { name: 'Use xlsx' })).toBeTruthy();
  });

  it('puts a connector that is not yet available last in Not active', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    const inactive = names().filter((key) =>
      ['connectors:notion', 'connectors:airtable'].includes(key),
    );
    expect(inactive).toEqual(['connectors:notion', 'connectors:airtable']);
  });

  it('loads every kind itself, because only a panel that mounts used to', () => {
    const adapter = adapterWith();
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    expect(adapter.loadSection).toHaveBeenCalledWith('skills');
    expect(adapter.loadSection).toHaveBeenCalledWith('plugins');
    expect(adapter.queryEntries).toHaveBeenCalledWith('connectors', DEFAULT_DIRECTORY_QUERY);
  });

  it('asks for connectors with the query that pins the account connections onto the first page', () => {
    expect(isDefaultConnectorRequest(toDirectoryRequest(DEFAULT_DIRECTORY_QUERY))).toBe(true);
  });

  it('sends a row that carries an install notice to its detail, where the notice is confirmed', () => {
    const adapter = adapterWith();
    adapter.connectors = {
      entries: [
        entry({
          id: 'notion',
          name: 'Notion',
          connectableMode: 'connect',
          installNotice: 'It can read what you send.',
        }),
      ],
    };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Connect Notion' }));
    expect(adapter.install).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#settings/customize-connectors/browse/notion');
  });

  it('shows what an action answered instead of doing, such as a refusal from the server', async () => {
    const install = vi.fn().mockResolvedValue('Slack could not be reached. Try again in a moment.');
    render(
      <PluginsPane directoryAdapter={adapterWith({ install })} initialFilter="all" gates={{}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect Slack' }));
    await waitFor(() => expect(install).toHaveBeenCalledWith('connectors', 'slack'));
    expect(
      await screen.findByText('Slack could not be reached. Try again in a moment.'),
    ).toBeTruthy();
  });

  it('shows only that kind under a kind filter, and plugins only under All', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    expect(names()).toContain('plugins:sales');
    fireEvent.click(screen.getByRole('button', { name: 'Skills' }));
    expect(names()).toEqual(expect.arrayContaining(['skills:pdf', 'skills:xlsx']));
    expect(names().every((key) => key.startsWith('skills:'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Connectors' }));
    expect(names().every((key) => key.startsWith('connectors:'))).toBe(true);
    expect(names()).toContain('connectors:github');
    expect(window.location.hash).toBe('#settings/customize-connectors');
  });

  it('opens on the kind the address names', () => {
    window.history.replaceState(null, '', '/chat#settings/customize-skills');
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    expect(screen.getByRole('button', { name: 'Skills' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(names().every((key) => key !== 'connectors:github')).toBe(true);
  });

  it('filters by what is typed', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter your plugins' }), {
      target: { value: 'notion labs' },
    });
    expect(names()).toEqual(['connectors:notion']);
  });

  it('turns a skill on with its switch', async () => {
    const adapter = adapterWith();
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Use xlsx' }));
    await waitFor(() => expect(adapter.setSkillEnabled).toHaveBeenCalledWith('xlsx', true));
  });

  it('connects from the row, and shows a failure on the row', async () => {
    const install = vi.fn().mockRejectedValue(new Error('Could not start this connection.'));
    render(
      <PluginsPane directoryAdapter={adapterWith({ install })} initialFilter="all" gates={{}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect Notion' }));
    await waitFor(() => expect(install).toHaveBeenCalledWith('connectors', 'notion'));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('discloses what a plugin bundles', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    const toggle = screen.getByRole('button', { name: 'Included' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('pipeline, forecast')).toBeTruthy();
    expect(screen.getByText('salesforce')).toBeTruthy();
    expect(screen.getByText('(Coming soon)')).toBeTruthy();
  });

  it('shows a gated kind as its notice and leaves the other kinds listed', () => {
    render(
      <PluginsPane
        directoryAdapter={adapterWith()}
        initialFilter="all"
        gates={{ skills: <p>Skills need an upgrade.</p> }}
      />,
    );
    expect(screen.getByText('Skills need an upgrade.')).toBeTruthy();
    expect(names().some((key) => key.startsWith('skills:'))).toBe(false);
    expect(names()).toContain('connectors:github');
  });

  it('shows a kind that failed to load without hiding the others', () => {
    const adapter = adapterWith();
    adapter.skills = { entries: [], error: 'Skills are unavailable right now.', retry: vi.fn() };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    expect(screen.getByText('Skills are unavailable right now.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(names()).toContain('connectors:github');
  });
});

describe('PluginsPane Add menu', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));

  it('offers only what the adapter can do today', () => {
    const adapter = adapterWith({
      uploadPluginArchive: vi.fn(),
      addMarketplace: vi.fn(),
    });
    render(
      <PluginsPane
        directoryAdapter={adapter}
        initialFilter="all"
        gates={{}}
        onAddCustomConnector={vi.fn()}
      />,
    );
    open();
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items).toEqual(['Upload a plugin', 'Add custom connector', 'Add a marketplace']);
  });

  it('has no Add menu when nothing can be added', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    expect(screen.queryByRole('button', { name: /^Add$/ })).toBeNull();
  });

  it('runs the custom connector entry', () => {
    const onAdd = vi.fn();
    render(
      <PluginsPane
        directoryAdapter={adapterWith()}
        initialFilter="all"
        gates={{}}
        onAddCustomConnector={onAdd}
      />,
    );
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add custom connector' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('drops the entries of a kind the account may not use', () => {
    render(
      <PluginsPane
        directoryAdapter={adapterWith({ uploadPluginArchive: vi.fn() })}
        initialFilter="all"
        gates={{ plugins: <p>no</p> }}
        onAddCustomConnector={vi.fn()}
      />,
    );
    open();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Add custom connector',
    ]);
  });
});

describe('PluginsPane directory', () => {
  it('opens from Browse plugins and shows Yours, Most used and each kind', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    expect(window.location.hash).toBe('#settings/customize-plugins/directory');
    expect(screen.getByRole('heading', { name: 'Browse plugins' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Yours' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Most used' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Connectors' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Skills' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'New' })).toBeNull();
  });

  it('shows Most used only from a measured rank and New only from a real flag', () => {
    const adapter = adapterWith();
    adapter.connectors = {
      entries: [entry({ id: 'fresh', name: 'Fresh', isNew: true, connectableMode: 'connect' })],
    };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    expect(screen.queryByRole('region', { name: 'Most used' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'New' })).getByText('Fresh')).toBeTruthy();
  });

  it('goes back to the list', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    fireEvent.click(screen.getByRole('button', { name: 'Plugins' }));
    expect(window.location.hash).toBe('#settings/customize-plugins');
    expect(screen.getByRole('region', { name: 'Active' })).toBeTruthy();
  });

  it('searches across kinds', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the directory' }), {
      target: { value: 'xlsx' },
    });
    const tiles = screen.getAllByTestId('plugins-directory-tile');
    expect(tiles).toHaveLength(1);
    expect(tiles[0]?.textContent).toContain('xlsx');
  });

  it('opens an entry from the overview on its detail address', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Connectors' })).getByText('Notion'));
    expect(window.location.hash).toBe('#settings/customize-connectors/browse/notion');
  });

  it('starts on the directory when the address says so', () => {
    window.history.replaceState(null, '', '/chat#settings/customize-plugins/directory');
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    expect(screen.getByRole('heading', { name: 'Browse plugins' })).toBeTruthy();
  });
});

describe('PluginsPane sections that carry a lock or a notice', () => {
  it('shows a closed connector section as its notice with its action, and no way to connect', () => {
    const adapter = adapterWith();
    adapter.connectors = {
      entries: [
        entry({ id: 'notion', name: 'Notion', connectableMode: 'connect', installable: false }),
      ],
      locked: {
        label: 'Connectors are not in your plan',
        message: 'Connectors you added stay here.',
      },
    };
    render(
      <PluginsPane
        directoryAdapter={adapter}
        initialFilter="connectors"
        gates={{}}
        lockActions={{ connectors: <button type="button">Upgrade</button> }}
      />,
    );
    const notice = screen.getByTestId('directory-locked-notice');
    expect(notice.textContent).toContain('Connectors are not in your plan');
    expect(within(notice).getByRole('button', { name: 'Upgrade' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Notion' })).toBeNull();
    expect(screen.getAllByText('Not in your plan').length).toBeGreaterThan(0);
    expect(screen.queryByText('Not available yet')).toBeNull();
  });

  it('shows a scoped notice with its retry beside the list', () => {
    const adapter = adapterWith();
    const noticeRetry = vi.fn();
    adapter.connectors = {
      ...adapter.connectors!,
      notice: "Some connectors couldn't be loaded. Retry to refresh.",
      noticeRetry,
    };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    expect(screen.getByText("Some connectors couldn't be loaded. Retry to refresh.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(noticeRetry).toHaveBeenCalledTimes(1);
    expect(names()).toContain('connectors:github');
  });
});

describe('PluginsPane header and scroll position', () => {
  function inScrollColumn(
    adapter: DirectoryAdapter,
    props: Partial<Parameters<typeof PluginsPane>[0]> = {},
  ) {
    return render(
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        <PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} {...props} />
      </div>,
    );
  }

  it('puts Browse plugins in the header beside Add, once, above the list', () => {
    inScrollColumn(adapterWith(), { onAddCustomConnector: vi.fn() });
    const browse = screen.getAllByRole('button', { name: 'Browse plugins' });
    expect(browse).toHaveLength(1);
    const add = screen.getByRole('button', { name: /^Add$/ });
    expect(browse[0]!.parentElement).toBe(add.parentElement!.parentElement);
    const firstRow = screen.getAllByTestId('plugins-row')[0]!;
    expect(
      browse[0]!.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('opens the directory at the top of the column, not where the list was scrolled', () => {
    inScrollColumn(adapterWith());
    const scroller = screen.getByTestId('scroller');
    scroller.scrollTop = 600;
    expect(scroller.scrollTop).toBe(600);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    expect(screen.getByRole('heading', { name: 'Browse plugins' })).toBeTruthy();
    expect(scroller.scrollTop).toBe(0);
  });

  it('returns to the list at the top', () => {
    inScrollColumn(adapterWith());
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    const scroller = screen.getByTestId('scroller');
    scroller.scrollTop = 400;
    fireEvent.click(screen.getByRole('button', { name: 'Plugins' }));
    expect(scroller.scrollTop).toBe(0);
  });

  it('opens Show all and a detail view at the top as well', () => {
    inScrollColumn(adapterWith());
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    const scroller = screen.getByTestId('scroller');
    scroller.scrollTop = 500;
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Connectors' })).getByRole('button', {
        name: 'Show all',
      }),
    );
    expect(scroller.scrollTop).toBe(0);

    window.history.replaceState(null, '', '/chat#settings/customize-plugins/directory');
    cleanup();
    inScrollColumn(adapterWith());
    const next = screen.getByTestId('scroller');
    next.scrollTop = 500;
    fireEvent.click(within(screen.getByRole('region', { name: 'Connectors' })).getByText('Notion'));
    expect(next.scrollTop).toBe(0);
  });
});

describe('PluginsPane creating a plugin', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));

  it('offers Create a plugin and Create a plugin with AGI in the Add menu', () => {
    const adapter = adapterWith({
      createPlugin: vi.fn().mockResolvedValue({ title: 'x', lines: [] }),
    });
    adapter.plugins = {
      ...adapter.plugins!,
      manage: {
        rows: adapter.plugins!.manage!.rows,
        actions: [{ id: 'composer-prompt', label: 'Create with AGI', onSelect: vi.fn() }],
      },
    };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    open();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Create a plugin',
      'Create a plugin with AGI',
    ]);
  });

  it('runs the plugin Create with AGI action, and opens the create dialog from Create a plugin', () => {
    const onSelect = vi.fn();
    const adapter = adapterWith({
      createPlugin: vi.fn().mockResolvedValue({ title: 'x', lines: [] }),
    });
    adapter.plugins = {
      ...adapter.plugins!,
      manage: {
        rows: adapter.plugins!.manage!.rows,
        actions: [{ id: 'composer-prompt', label: 'Create with AGI', onSelect }],
      },
    };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Create a plugin with AGI' }));
    expect(onSelect).toHaveBeenCalledTimes(1);

    open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Create a plugin' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('offers neither for an account that may not use plugins', () => {
    const adapter = adapterWith({ createPlugin: vi.fn() });
    render(
      <PluginsPane
        directoryAdapter={adapter}
        initialFilter="all"
        gates={{ plugins: <p>no</p> }}
        onAddCustomConnector={vi.fn()}
      />,
    );
    open();
    expect(screen.queryByRole('menuitem', { name: 'Create a plugin' })).toBeNull();
  });
});

describe('PluginsPane rows and states', () => {
  it('shows a blocked install as a notice, not an error', async () => {
    const install = vi
      .fn()
      .mockRejectedValue(new DirectoryActionNotice('Connectors are coming soon.'));
    render(
      <PluginsPane directoryAdapter={adapterWith({ install })} initialFilter="all" gates={{}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect Notion' }));
    expect(await screen.findByText('Connectors are coming soon.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not say there is nothing here while a kind is still loading', () => {
    const adapter = adapterWith();
    adapter.skills = { entries: [], loading: true };
    window.history.replaceState(null, '', '/chat#settings/customize-skills');
    render(<PluginsPane directoryAdapter={adapter} initialFilter="skills" gates={{}} />);
    expect(screen.queryByText(/Nothing here yet/)).toBeNull();
    expect(screen.getByLabelText('Loading your plugins')).toBeTruthy();
  });

  it('says so once the kind has loaded and holds nothing', () => {
    const adapter = adapterWith();
    adapter.skills = { entries: [], loading: false };
    window.history.replaceState(null, '', '/chat#settings/customize-skills');
    render(<PluginsPane directoryAdapter={adapter} initialFilter="skills" gates={{}} />);
    expect(screen.getByText(/Nothing here yet/)).toBeTruthy();
  });

  it('offers no Reconnect for a held connection while connectors are closed to the account', () => {
    const adapter = adapterWith();
    adapter.connectors = {
      ...adapter.connectors!,
      locked: { label: 'Connectors are not in your plan', message: 'Held ones stay here.' },
    };
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    expect(screen.queryByRole('button', { name: /^Reconnect/ })).toBeNull();
    expect(screen.getByText('Sign-in expired')).toBeTruthy();
  });

  it('returns to the list, not the catalogue, from an entry opened in the list', async () => {
    const adapter = adapterWith({
      loadDetail: vi.fn().mockResolvedValue({
        kind: 'connector',
        id: 'github',
        name: 'GitHub',
        summary: 'Repos.',
      }),
    });
    render(<PluginsPane directoryAdapter={adapter} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    expect(window.location.hash).toBe('#settings/customize-connectors/browse/github');
    fireEvent.click(await screen.findByRole('button', { name: /back/i }));
    expect(window.location.hash).toBe('#settings/customize-plugins');
    expect(screen.getByRole('region', { name: 'Active' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Browse plugins' })).toBeNull();
  });

  it('writes an address of its own for the plugins catalogue, and reads it back', () => {
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse plugins' }));
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Plugins' })).getByRole('button', {
        name: 'Show all',
      }),
    );
    expect(window.location.hash).toBe('#settings/customize-plugins/directory/plugins');
    cleanup();
    render(<PluginsPane directoryAdapter={adapterWith()} initialFilter="all" gates={{}} />);
    expect(screen.queryByRole('region', { name: 'Yours' })).toBeNull();
  });
});

describe('Browse plugins search', () => {
  const adapter = () => {
    const base = adapterWith();
    base.skills = {
      entries: [
        entry({
          id: 'review-contract',
          name: 'Contract Review',
          description: 'Reviews a contract against your playbook.',
          searchText: 'Use when the user wants a vendor agreement checked for indemnity.',
          publisher: 'Made by AGI',
        }),
      ],
    };
    return base;
  };

  it.each(['review-contract', 'indemnity', 'contract review'])(
    'finds a skill from the overview by %s',
    (query) => {
      window.history.replaceState(null, '', '/chat#settings/customize-plugins/directory');
      render(<PluginsPane directoryAdapter={adapter()} initialFilter="all" gates={{}} />);
      fireEvent.change(screen.getByRole('searchbox', { name: /search the directory/i }), {
        target: { value: query },
      });
      expect(screen.getByText('Contract Review')).toBeTruthy();
      expect(screen.queryByText('Nothing in your list matches that.')).toBeNull();
    },
  );
});

/**
 * Settings as the pane meets it: a hashchange listener registered before the
 * pane's own, which commits a new `initialFilter` while the event is still
 * being dispatched.
 */
function SettingsHost({ adapter }: { adapter: DirectoryAdapter }) {
  const [filter, setFilter] = useState<PluginsFilter>('connectors');
  useLayoutEffect(() => {
    const sync = () => {
      const section = parseSettingsHash(window.location.hash)?.section;
      flushSync(() => setFilter((section ? pluginsFilterFor(section) : null) ?? 'all'));
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return <PluginsPane directoryAdapter={adapter} initialFilter={filter} gates={{}} />;
}

describe('PluginsPane following the address', () => {
  function changeHash(hash: string) {
    window.history.replaceState(null, '', `/chat${hash}`);
    fireEvent(window, new HashChangeEvent('hashchange'));
  }

  it('leaves a detail for the list when the address moves to another kind', async () => {
    window.history.replaceState(null, '', '/chat#settings/customize-connectors/browse/github');
    const adapter = adapterWith({
      loadDetail: vi.fn().mockResolvedValue({
        kind: 'connector',
        id: 'github',
        name: 'GitHub',
        summary: 'Repos.',
      }),
    });
    render(<SettingsHost adapter={adapter} />);
    expect(await screen.findByRole('heading', { name: 'Browse plugins' })).toBeTruthy();

    changeHash('#settings/customize-skills');

    expect(screen.queryByRole('heading', { name: 'Browse plugins' })).toBeNull();
    expect(names()).toEqual(['skills:pdf', 'skills:xlsx']);

    changeHash('#settings/customize-connectors/browse/github');

    expect(screen.getByRole('heading', { name: 'Browse plugins' })).toBeTruthy();
  });
});
