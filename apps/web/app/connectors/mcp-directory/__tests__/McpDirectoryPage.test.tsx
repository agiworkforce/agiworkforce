import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONNECTOR_RELEASE_STATE,
  CONNECTORS_COMING_SOON_MESSAGE,
  connectorsAvailabilityNote,
  connectorsReleased,
  hasReleasedConnectors,
  type ConnectorReleaseState,
} from '@agiworkforce/types';

import { CLI_AVAILABILITY_NOTE } from '@/lib/surface-status';
import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import {
  COMMUNITY_VIEW_NOTICE,
  DEFAULT_VIEW_LINK_LABEL,
  SHORT_LIST_COMMUNITY_LINK_LABEL,
  SHORT_LIST_NOTICE,
  directoryRecordPath,
} from '../directory-public';

const getSnapshotViewMock = vi.hoisted(() => vi.fn());
const signedInMock = vi.hoisted(() => vi.fn());

type MemoryCacheModule = typeof import('@/lib/connectors/directory/memory-cache');

type ReactModule = typeof import('react');

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<ReactModule>()),
  ViewTransition: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/connectors/directory/memory-cache', async (importOriginal) => ({
  ...(await importOriginal<MemoryCacheModule>()),
  getPublicSnapshotView: getSnapshotViewMock,
}));
vi.mock('../directory-visitor', () => ({ isDirectoryVisitorSignedIn: signedInMock }));
vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/site/components/SiteFooter', () => ({ SiteFooter: () => null }));

import McpDirectoryPage, { metadata } from '../page';

const SIGN_IN_LABEL_BY_RELEASE_STATE = {
  released: 'Sign in to connect',
  coming_soon: 'Sign in to see connectors',
} as const satisfies Record<ConnectorReleaseState, string>;

const PAGE_SIZE = 60;
const LONG_NAME = 'A'.repeat(60);
const BASE_PATH = '/connectors/mcp-directory';

function record(overrides: Partial<DirectoryRecord> = {}): DirectoryRecord {
  const id = overrides.id ?? 'linear';
  return {
    id,
    name: 'Linear',
    publisher: 'Linear',
    description: 'Issues, projects and cycles.',
    categories: ['Productivity'],
    remotes: [{ url: `https://${id}.example/mcp`, transport: 'streamable-http' }],
    authMode: 'oauth',
    connectable: 'connect',
    toolNames: ['list_issues', 'create_issue'],
    repositoryUrl: null,
    version: null,
    sourceRegistry: 'internal',
    badge: 'first-party',
    iconUrl: `https://${id}.example/icon.png`,
    monogram: 'LI',
    documentationUrl: null,
    iconSource: 'registry',
    brandSlug: null,
    authorName: null,
    authorUrl: null,
    websiteUrl: null,
    supportUrl: null,
    privacyPolicyUrl: null,
    ...overrides,
  };
}

function snapshot(records: readonly DirectoryRecord[], bootstrapComplete = true) {
  return {
    records,
    counts: {
      totalRecords: records.length,
      remoteRecords: records.length,
      byConnectable: {},
      byBadge: {},
    },
    bootstrapComplete,
    lastSyncAt: null,
  };
}

async function renderPage(params: Record<string, string> = {}) {
  const page = await McpDirectoryPage({ searchParams: Promise.resolve(params) });
  return render(page);
}

function manyRecords(count: number): DirectoryRecord[] {
  return Array.from({ length: count }, (_, index) =>
    record({ id: `connector-${index}`, name: `Connector ${index}`, categories: ['Code'] }),
  );
}

beforeEach(() => {
  getSnapshotViewMock.mockReset();
  signedInMock.mockReset();
  signedInMock.mockResolvedValue(false);
});

afterEach(() => {
  cleanup();
});

describe('McpDirectoryPage', () => {
  it('narrows by search and keeps the category in every link', async () => {
    getSnapshotViewMock.mockResolvedValue(
      snapshot([
        record({ id: 'linear', name: 'Linear', categories: ['Productivity'] }),
        record({ id: 'github', name: 'GitHub', categories: ['Code'] }),
        record({ id: 'gitlab', name: 'GitLab', categories: ['Code'] }),
      ]),
    );

    await renderPage({ q: 'git', category: 'Code' });

    expect(screen.getByRole('heading', { level: 3, name: 'GitHub' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'GitLab' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'Linear' })).not.toBeInTheDocument();
    expect(screen.getByText('2 connectors')).toBeInTheDocument();

    const input = screen.getByLabelText('Search connectors', { selector: 'input' });
    expect(input).toHaveValue('git');
    const select = screen.getByLabelText('Category', { selector: 'select' });
    expect(select).toHaveValue('Code');

    const pills = within(screen.getByRole('navigation', { name: 'Categories' })).getAllByRole(
      'link',
    );
    expect(pills.every((pill) => pill.getAttribute('href')?.includes('q=git'))).toBe(true);
    const selectedPill = pills.find((pill) => pill.getAttribute('aria-current') === 'page');
    expect(selectedPill).toHaveTextContent('Code');
    const css = readFileSync(
      join(process.cwd(), 'features/site/organisations/directory.module.css'),
      'utf8',
    );
    expect(css).toMatch(
      /\.category:global\(\.s-chip\)\[aria-current='page'\] \{[^}]*background: var\(--s-solid\);[^}]*font-weight: 560;/u,
    );
  });

  it('shows the active filters and a clear link only when filtered', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    const { unmount } = await renderPage({ q: 'linear', category: 'Productivity' });
    expect(screen.getByText('Matching "linear" in Productivity.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', BASE_PATH);
    unmount();

    await renderPage();
    expect(screen.queryByRole('link', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('says how many it shows when more than the page size match', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot(manyRecords(PAGE_SIZE + 5)));

    await renderPage();

    expect(
      screen.getByText(`${PAGE_SIZE + 5} connectors, showing the first ${PAGE_SIZE}`),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(PAGE_SIZE);
    const note = screen.getByText(/Showing the first 60 of 65\./);
    expect(note).toHaveTextContent('Search or choose a category to narrow the list.');
    // The list lives in the registry index, which signing in does not open up.
    expect(within(note).queryByRole('link')).toBeNull();
    expect(note.textContent).not.toMatch(/browse all of them/);
    expect(document.body.textContent).not.toMatch(/sign in to search/i);
  });

  it('omits the limit note when everything fits on the page', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot(manyRecords(PAGE_SIZE)));

    await renderPage();

    expect(screen.getByText(`${PAGE_SIZE} connectors`)).toBeInTheDocument();
    expect(screen.queryByText(/Showing the first/)).not.toBeInTheDocument();
  });

  it('shows the empty message with a clear link when nothing matches', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage({ q: 'zzzz-nonsense' });

    expect(screen.getByText('No indexed connector matches that search yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('says the index is incomplete while bootstrap is running', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()], false));

    await renderPage({ q: 'zzzz-nonsense' });

    expect(
      screen.getByText(
        'The directory is still being indexed, so this search may be incomplete. Try again shortly.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('0 connectors indexed so far')).toBeInTheDocument();
  });

  it('keeps a long name readable with a title and a two-line clamp', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record({ name: LONG_NAME })]));

    await renderPage();

    const name = screen.getByRole('heading', { level: 3, name: LONG_NAME });
    expect(name).toHaveAttribute('title', LONG_NAME);
    expect(name.className).toContain('line-clamp-2');
    expect(name.className).not.toContain('truncate');
  });

  it('shows the monogram when a record has no icon', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record({ iconUrl: null, monogram: 'LN' })]));

    await renderPage();

    const card = screen.getByRole('listitem');
    expect(card.querySelector('img')).toBeNull();
    expect(card).toHaveTextContent('LN');
  });

  it('links every card name to its details and names the publisher', async () => {
    getSnapshotViewMock.mockResolvedValue(
      snapshot([
        record({ id: 'linear', name: 'Linear', badge: 'registry' }),
        record({ id: 'org/github', name: 'GitHub', publisher: 'GitHub, Inc.', badge: 'community' }),
      ]),
    );

    await renderPage({ view: 'community' });

    const cards = screen.getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      const heading = within(card).getByRole('heading', { level: 3 });
      const action = within(heading).getByRole('link', { name: heading.textContent ?? '' });
      const id = heading.textContent === 'Linear' ? 'linear' : 'org/github';
      expect(action).toHaveAttribute('href', directoryRecordPath(id));
      expect(within(card).getAllByRole('link')).toHaveLength(1);
    }
    expect(cards[1]).toHaveTextContent('Community');
    expect(cards[1]).toHaveTextContent('GitHub, Inc.');
    expect(cards[1]).toHaveTextContent('2 tools');
  });

  it('marks the selected category in both the select and the pills', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record({ categories: ['Code'] })]));

    await renderPage({ category: 'Code' });

    expect(screen.getByLabelText('Category', { selector: 'select' })).toHaveValue('Code');
    const nav = screen.getByRole('navigation', { name: 'Categories' });
    const current = within(nav)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Code');
  });

  it('prints the CLI availability from the registry and never a released CLI', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    expect(document.body.textContent).toContain(CLI_AVAILABILITY_NOTE);
    expect(document.body.textContent).not.toMatch(/released CLI/i);
    expect(document.body.textContent).not.toMatch(/public Desktop/i);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('MCP server directory');
  });

  it('has the name in the tab that stands on the page', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    const heading = screen.getByRole('heading', { level: 1 }).textContent ?? '';
    expect(metadata.title).toEqual({ absolute: expect.stringContaining(heading) });
  });

  it('says once that connectors are on their way', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    const note = connectorsAvailabilityNote();
    const said = (document.body.textContent ?? '').split(note).length - 1;
    expect(said).toBe(connectorsReleased() ? 0 : 1);
  });

  it('offers to connect only once connectors are released, and says so until then', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    const signIn = screen.getAllByRole('link', {
      name: SIGN_IN_LABEL_BY_RELEASE_STATE[CONNECTOR_RELEASE_STATE],
    });
    expect(signIn).toHaveLength(2);
    for (const link of signIn) {
      expect(link).toHaveAttribute('href', '/login?redirectTo=%2Fconnectors');
    }

    const text = document.body.textContent ?? '';
    const note = connectorsAvailabilityNote();
    if (note) {
      expect(text).toContain(note);
      expect(String(metadata.description)).toContain(note);
    }
    expect(text).not.toMatch(/When they open/u);
    if (hasReleasedConnectors()) {
      expect(text).not.toContain(CONNECTORS_COMING_SOON_MESSAGE);
      expect(String(metadata.description)).not.toContain(CONNECTORS_COMING_SOON_MESSAGE);
    }
    if (!connectorsReleased()) {
      expect(text).not.toMatch(/sign in to connect|before you connect|Signed in, the custom/iu);
      expect(String(metadata.description)).not.toMatch(/sign in to connect/iu);
    }
  });

  it('lists featured connectors first under their own label and the rest under All connectors', async () => {
    getSnapshotViewMock.mockResolvedValue(
      snapshot([
        record({ id: 'linear', name: 'Linear' }),
        record({ id: 'vercel', name: 'Vercel', featured: true }),
        record({ id: 'canva', name: 'Canva', featured: true }),
      ]),
    );

    await renderPage();

    const featured = screen.getByRole('list', { name: 'Featured' });
    expect(
      within(featured)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Vercel', 'Canva']);
    const rest = screen.getByRole('list', { name: 'All connectors' });
    expect(within(rest).getByRole('heading', { level: 3, name: 'Linear' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('drops the Featured label once a search narrows the list', async () => {
    getSnapshotViewMock.mockResolvedValue(
      snapshot([
        record({ id: 'vercel', name: 'Vercel', featured: true }),
        record({ id: 'linear', name: 'Linear' }),
      ]),
    );

    await renderPage({ q: 'e' });

    expect(screen.queryByRole('list', { name: 'Featured' })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('offers no custom connector row while connectors are not released', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    expect(screen.queryByTestId('mcp-directory-custom-row') !== null).toBe(connectorsReleased());
  });

  describe('listing policy', () => {
    const community = (overrides: Partial<DirectoryRecord>) =>
      record({ badge: 'registry', sourceRegistry: 'mcp-registry', ...overrides });

    it('hides unchecked community entries by default and says why the list is short', async () => {
      getSnapshotViewMock.mockResolvedValue(
        snapshot([record(), community({ id: 'unchecked', name: 'Unchecked Server' })]),
      );

      await renderPage();

      expect(screen.queryByRole('heading', { level: 3, name: 'Unchecked Server' })).toBeNull();
      expect(screen.getByText(SHORT_LIST_NOTICE, { exact: false })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: SHORT_LIST_COMMUNITY_LINK_LABEL })).toHaveAttribute(
        'href',
        `${BASE_PATH}?view=community`,
      );
    });

    it('shows eligible community entries in the community view and keeps the view in links', async () => {
      getSnapshotViewMock.mockResolvedValue(
        snapshot([record(), community({ id: 'unchecked', name: 'Unchecked Server' })]),
      );

      await renderPage({ view: 'community' });

      expect(
        screen.getByRole('heading', { level: 3, name: 'Unchecked Server' }),
      ).toBeInTheDocument();
      expect(screen.getByText(COMMUNITY_VIEW_NOTICE, { exact: false })).toBeInTheDocument();
      expect(screen.queryByText(SHORT_LIST_NOTICE, { exact: false })).toBeNull();
      expect(screen.getByRole('link', { name: DEFAULT_VIEW_LINK_LABEL })).toHaveAttribute(
        'href',
        BASE_PATH,
      );
      const pills = within(screen.getByRole('navigation', { name: 'Categories' })).getAllByRole(
        'link',
      );
      expect(pills.every((pill) => pill.getAttribute('href')?.includes('view=community'))).toBe(
        true,
      );
    });

    it('never shows an API-key server or an unchecked money-moving one, even in the community view', async () => {
      getSnapshotViewMock.mockResolvedValue(
        snapshot([
          community({
            id: 'keyed',
            name: 'Keyed Server',
            authMode: 'api-key',
            connectable: 'api-key-form',
          }),
          community({ id: 'broker', name: 'Broker Server', description: 'Place trades.' }),
        ]),
      );

      await renderPage({ view: 'community' });

      expect(screen.queryByRole('heading', { level: 3, name: 'Keyed Server' })).toBeNull();
      expect(screen.queryByRole('heading', { level: 3, name: 'Broker Server' })).toBeNull();
    });

    it('drops the short-list notice once the default list is long enough', async () => {
      getSnapshotViewMock.mockResolvedValue(snapshot(manyRecords(PAGE_SIZE)));
      await renderPage();
      expect(screen.queryByText(SHORT_LIST_NOTICE, { exact: false })).toBeNull();
    });
  });
});

describe('McpDirectoryPage for a signed-in visitor', () => {
  it('sends them to their connectors instead of asking them to sign in', async () => {
    signedInMock.mockResolvedValue(true);
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /create an account/i })).toBeNull();
    const open = screen.getAllByRole('link', { name: 'Open your connectors' });
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((link) => link.getAttribute('href') === '/connectors')).toBe(true);
    expect(document.body.textContent).not.toMatch(/Sign in to (see|connect)/);
  });

  it('sends the custom connector card to the form itself, not to the list', async () => {
    signedInMock.mockResolvedValue(true);
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    if (!connectorsReleased()) {
      expect(screen.queryByTestId('mcp-directory-custom-row')).toBeNull();
      return;
    }
    const card = screen.getByTestId('mcp-directory-custom-row');
    expect(card).toHaveAttribute('href', '/chat#settings/customize-connectors/new');
    expect(card).toHaveTextContent('Opens in Plugins.');
  });

  it('keeps the sign-in call to action for a visitor who is not signed in', async () => {
    getSnapshotViewMock.mockResolvedValue(snapshot([record()]));

    await renderPage();

    expect(
      screen.getAllByRole('link', { name: SIGN_IN_LABEL_BY_RELEASE_STATE[CONNECTOR_RELEASE_STATE] })
        .length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Open your connectors' })).not.toBeInTheDocument();
  });

  it('does not report an index that has not been built as zero connectors', async () => {
    signedInMock.mockResolvedValue(true);
    getSnapshotViewMock.mockResolvedValue(snapshot([], false));

    await renderPage();

    expect(screen.getByText('The directory index is still being built.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/0 connectors indexed so far/);
  });
});
