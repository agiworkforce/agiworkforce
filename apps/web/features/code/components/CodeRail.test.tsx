import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LocalDeveloperSession } from '@agiworkforce/local-runtime-contract';
import type { CloudCodeSession } from '@agiworkforce/types';
import { Sidebar } from '@agiworkforce/ui';
import { SidebarWordmark } from '@shared/components/agi/SidebarWordmark';
import { AccountFooterProvider } from '@shared/components/layout/AccountFooter';
import {
  CODE_COPY,
  CODE_ROUTES,
  DEFAULT_CODE_FILTERS,
  filterAndSortSessions,
  type CodeSessionFilters,
} from '../code-surface';
import { CodeRail } from './CodeRail';
import { LocalSessionsSection } from './LocalSessionsSection';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => '/code',
}));

function session(id: string, title: string): CloudCodeSession {
  return {
    id,
    title,
    state: 'ready',
    networkAccess: 'none',
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
  } as CloudCodeSession;
}

const SESSIONS = [session('a', 'Refactor billing'), session('b', 'Fix login redirect')];

function Harness() {
  const [filters, setFilters] = useState<CodeSessionFilters>(DEFAULT_CODE_FILTERS);
  return (
    <CodeRail
      sessions={filterAndSortSessions(SESSIONS, filters)}
      hiddenSessionsExist={false}
      selectedId={null}
      loading={false}
      filters={filters}
      onFiltersChange={(patch) => setFilters((current) => ({ ...current, ...patch }))}
      onNewSession={vi.fn()}
      onSelectSession={vi.fn()}
      onCollapse={vi.fn()}
    />
  );
}

async function openSessionSearch(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: CODE_COPY.filterMenu }));
  await user.click(screen.getByRole('menuitem', { name: CODE_COPY.searchSessions }));
  return screen.findByRole('searchbox', { name: CODE_COPY.searchSessions });
}

describe('CodeRail beside the chat list', () => {
  const words = (root: HTMLElement) =>
    Array.from(
      root.querySelectorAll('button, a:not([data-sidebar-brand] a)'),
      (row) => row.textContent ?? '',
    ).filter(Boolean);

  it('has the first row, the rows and the words of the chat list', () => {
    const nothing = vi.fn();
    const chat = render(
      <Sidebar
        sessions={[]}
        onSelect={nothing}
        onNewChat={nothing}
        onRename={nothing}
        onDelete={nothing}
        onOpenCode={nothing}
        onOpenSearch={nothing}
        onToggleCollapse={nothing}
        headerSlot={<SidebarWordmark />}
      />,
    ).container;
    const code = render(<Harness />).container;
    const row = (root: HTMLElement) =>
      root
        .querySelector('[data-sidebar-region="header-first-row"]')
        ?.outerHTML.replace(/ aria-current="page"| data-state="[^"]*"/gu, '')
        .replace(
          /bg-\[var\(--chat-switch-chosen\)\] text-foreground|text-muted-foreground hover:text-foreground/gu,
          '',
        );
    expect(row(code)).toBe(row(chat));
    expect(words(code).slice(0, 2)).toEqual(words(chat).slice(0, 2));
    expect(
      ['New chat', 'Search', 'Scheduled'].map((name) =>
        words(code).findIndex((word) => word?.startsWith(name)),
      ),
    ).toEqual([0, 1, 2]);
    const keys = (root: HTMLElement) =>
      [...root.querySelectorAll('kbd')].map((key) => key.textContent);
    expect(keys(code)).toEqual(keys(chat));
    expect(within(code).queryByRole('heading', { name: 'Code' })).toBeNull();
    expect(within(code).getAllByRole('button', { name: /search/iu })).toHaveLength(1);
  });

  it('puts what stood as icons in the foot into the column, as words', () => {
    render(<Harness />);
    for (const [name, href] of [
      [CODE_COPY.routines, CODE_ROUTES.routines],
      [CODE_COPY.artifacts, CODE_ROUTES.artifacts],
    ] as const) {
      const row = screen.getByRole('link', { name });
      expect(row).toHaveTextContent(name);
      expect(row).toHaveAttribute('href', href);
    }
    expect(screen.getByRole('button', { name: CODE_COPY.more })).toHaveTextContent(CODE_COPY.more);
    expect(screen.queryByTestId('code-rail-footer')).toBeNull();
  });
});

describe('CodeRail search', () => {
  it('opens a search field from the menu of the list', async () => {
    render(<Harness />);
    expect(await openSessionSearch(userEvent.setup())).toHaveFocus();
  });

  it('narrows the session list to titles holding the query', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const list = screen.getByRole('navigation', { name: CODE_COPY.cloudSessions });

    await user.type(await openSessionSearch(user), 'LOGIN');

    expect(within(list).getByRole('button', { name: 'Fix login redirect' })).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: 'Refactor billing' })).toBeNull();
  });

  it('says when nothing matches rather than claiming there are no sessions', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(await openSessionSearch(user), 'zzz');

    expect(screen.getByText(CODE_COPY.noSearchMatches)).toBeInTheDocument();
    expect(screen.queryByText(CODE_COPY.noSessions)).toBeNull();
  });

  it('clears the query and returns focus to the button on Escape', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(await openSessionSearch(user), 'zzz');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('button', { name: CODE_COPY.filterMenu })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Refactor billing' })).toBeInTheDocument();
  });
});

describe('CodeRail account footer', () => {
  it('renders the shell account footer at the bottom of the rail', () => {
    render(
      <AccountFooterProvider footer={<button type="button">Account menu for Ada</button>}>
        <Harness />
      </AccountFooterProvider>,
    );

    const footer = screen.getByTestId('code-rail-account-footer');
    const scroll = screen.getByTestId('code-rail-session-scroll');
    expect(
      within(footer).getByRole('button', { name: 'Account menu for Ada' }),
    ).toBeInTheDocument();
    expect(scroll).toContainElement(screen.getByRole('button', { name: 'Refactor billing' }));
    expect(scroll.nextElementSibling).toBe(footer);
  });

  it('renders no footer outside the shell', () => {
    render(<Harness />);
    expect(screen.queryByTestId('code-rail-account-footer')).toBeNull();
  });
});

describe('CodeRail session groups', () => {
  function renderSessions(sessions: CloudCodeSession[]) {
    render(
      <CodeRail
        sessions={sessions}
        hiddenSessionsExist={false}
        selectedId={null}
        loading={false}
        filters={DEFAULT_CODE_FILTERS}
        onFiltersChange={vi.fn()}
        onNewSession={vi.fn()}
        onSelectSession={vi.fn()}
      />,
    );
  }

  const sessionIn = (
    id: string,
    title: string,
    state: CloudCodeSession['state'],
    repositoryUrl: string | null,
  ): CloudCodeSession =>
    ({ ...session(id, title), state, repositoryUrl, archivedAt: null }) as CloudCodeSession;

  it('groups sessions by repository and says the branch of each', () => {
    renderSessions([
      {
        ...sessionIn('a', 'Refactor billing', 'ready', 'https://github.com/acme/billing.git'),
        workingBranch: 'agi/refactor',
      },
      sessionIn('b', 'Old spike', 'closed', 'https://github.com/acme/spike'),
      sessionIn('c', 'Try an idea', 'ready', null),
    ]);

    const billing = screen.getByRole('group', { name: 'billing' });
    expect(within(billing).getByRole('button', { name: 'Refactor billing' })).toBeInTheDocument();
    expect(within(billing).getByText('acme/billing, agi/refactor')).toHaveClass('sr-only');
    expect(
      within(screen.getByRole('group', { name: 'spike' })).getByText('Old spike'),
    ).toBeVisible();
    expect(
      within(screen.getByRole('group', { name: CODE_COPY.noRepository })).getByText('Try an idea'),
    ).toBeVisible();
    expect(screen.queryByText(CODE_COPY.needsYou)).not.toBeVisible();
  });

  it('puts a session that waits for an approval first, with a count, and lists it once', () => {
    const waiting = sessionIn('a', 'Upgrade the linter', 'ready', 'https://github.com/acme/api');
    renderSessions([
      sessionIn('b', 'Build the page', 'running', 'https://github.com/acme/api'),
      { ...waiting, awaitingApproval: true },
      { ...sessionIn('d', 'Unknown', 'ready', 'https://github.com/acme/api') },
    ]);

    const needsYou = screen.getByRole('region', { name: `${CODE_COPY.needsYou}1` });
    const row = within(needsYou).getByRole('button', { name: 'Upgrade the linter' });
    expect(row).toHaveAccessibleDescription(/Needs approval.*acme\/api/);
    expect(screen.getAllByText('Upgrade the linter')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Build the page' })).toHaveAccessibleDescription(
      /Running/,
    );
  });

  it('puts the sessions on this device that wait in the same first group', () => {
    const local = (id: string, title: string): LocalDeveloperSession => ({
      id,
      rootId: 'root',
      title,
      cwd: '/work/storefront',
      model: null,
      provider: null,
      trustMode: 'local',
      status: 'idle',
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
      origin: 'desktop',
    });
    const nothing = vi.fn();
    render(
      <CodeRail
        sessions={[
          { ...sessionIn('a', 'Upgrade the linter', 'ready', null), awaitingApproval: true },
        ]}
        hiddenSessionsExist={false}
        selectedId={null}
        loading={false}
        filters={DEFAULT_CODE_FILTERS}
        onFiltersChange={nothing}
        onNewSession={nothing}
        onSelectSession={nothing}
        localSection={
          <LocalSessionsSection
            groups={[
              {
                rootId: 'root',
                name: 'storefront',
                path: '/work/storefront',
                branch: 'main',
                sessions: [local('asked', 'Rename the page'), local('other', 'Sort the filter')],
              },
            ]}
            loading={false}
            adding={false}
            error={null}
            unavailable={null}
            selectedId={null}
            activity={{ asked: 'needs-input' }}
            onSelect={nothing}
            onNewSession={nothing}
            onAddFolder={nothing}
            onAddRepository={nothing}
            allowing={null}
            allowRefusals={{}}
            onAllowSessions={nothing}
            onReviewCommandAccess={nothing}
            reviewingMcp={null}
            mcpRefusals={{}}
            onReviewMcpServer={nothing}
          />
        }
      />,
    );

    const needsYou = within(screen.getByTestId('code-rail-needs-you'));
    expect(needsYou.getByText('2')).toBeInTheDocument();
    expect(needsYou.getByRole('button', { name: 'Rename the page' })).toHaveAccessibleDescription(
      /Asked you.*storefront/,
    );
    const folder = within(screen.getByRole('group', { name: 'storefront' }));
    expect(folder.queryByText('Rename the page')).toBeNull();
    expect(folder.getByText('Sort the filter')).toBeInTheDocument();
  });
});

// Regression for desktop VQ-5: the way back to Home once lost its name. The marks are the ones the
// list on Home has, and each says what it is to a screen reader and in a tooltip.
describe('CodeRail surface switch', () => {
  it('names both surfaces and leads back to chat', async () => {
    render(<Harness />);

    const group = screen.getByRole('group', { name: 'Switch between Home and Code' });
    expect(within(group).getByRole('button', { name: 'Code' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const home = within(group).getByRole('button', { name: 'Home' });
    await userEvent.hover(home);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Home');
    await userEvent.click(home);
    expect(push).toHaveBeenCalledWith('/chat');
  });
});
