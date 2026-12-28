import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { emitAppCommand } from '@shared/lib/app-commands';
type ScanModule0 = typeof import('@features/projects');

const push = vi.fn();
const replace = vi.fn();

const searchParams = new URLSearchParams();

const router = { push, replace };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  // The page opens its create dialog for ?new=1, which is how "New project"
  // keeps its meaning when the sidebar is rendered by WebAppShell.
  useSearchParams: () => searchParams,
}));

vi.mock('@shared/components/layout/WebAppShell', () => ({
  WebAppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const listState = vi.hoisted(() => ({
  projects: [] as Array<Record<string, unknown>>,
  fromStore: false,
  hasMore: false,
  isLoadingMore: false,
  loadMore: vi.fn(),
}));

vi.mock('@features/projects', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useManagedCloudProjects: () => {
      const stored = actual.useProjectStore((state) => state.projects);
      return {
        projects: listState.fromStore ? stored : listState.projects,
        status: 'ready' as const,
        error: null,
        hasMore: listState.hasMore,
        isLoadingMore: listState.isLoadingMore,
        loadMore: listState.loadMore,
        retry: vi.fn(),
      };
    },
  };
});

vi.mock('@/features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: {
    createProject: vi.fn(),
    updateProject: vi.fn(),
    deleteProject: vi.fn(),
  },
}));

vi.mock('@/features/projects/components/KnowledgeFilesPanel', () => ({
  KnowledgeFilesPanel: () => null,
}));
vi.mock('@/features/projects/components/ProjectMemoryPanel', () => ({
  ProjectMemoryPanel: () => null,
}));
vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

import { useProjectStore } from '@features/projects';
import { webManagedCloudProjects } from '@/features/projects/services/managed-cloud-projects';
import ProjectsPage from './page';

describe('Projects page create path', () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    searchParams.delete('new');
    listState.projects = [];
  });

  const opensTheWindow = async () => {
    expect(await screen.findByRole('dialog', { name: 'New project' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Start from' })).toBeInTheDocument();
  };

  it('opens the same window from its own button, with projects and without', async () => {
    const user = userEvent.setup();
    const empty = render(<ProjectsPage />);
    await user.click(screen.getByRole('button', { name: 'New project' }));
    await opensTheWindow();
    empty.unmount();

    listState.projects = [
      { id: 'p-1', name: 'Roadmap', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    ];
    render(<ProjectsPage />);
    await user.click(screen.getByRole('button', { name: 'New project' }));
    await opensTheWindow();
  });

  it('opens the window when the list asks for it while the page is already open', async () => {
    const user = userEvent.setup();
    const view = render(<ProjectsPage />);
    expect(screen.queryByRole('dialog')).toBeNull();

    searchParams.set('new', '1');
    view.rerender(<ProjectsPage />);
    await opensTheWindow();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(replace).toHaveBeenCalledWith('/chat/projects', { scroll: false });
  });

  it('opens the create dialog when File > New Project is chosen', async () => {
    render(<ProjectsPage />);
    expect(screen.queryByRole('button', { name: 'Create project' })).toBeNull();

    await act(async () => {
      emitAppCommand('new-project');
    });

    expect(await screen.findByRole('button', { name: 'Create project' })).toBeInTheDocument();
  });

  it('keeps a create control in every order', async () => {
    listState.projects = [
      { id: 'p-1', name: 'Roadmap', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    ];
    const user = userEvent.setup();
    render(<ProjectsPage />);

    await user.click(screen.getByTestId('projects-sort-btn'));
    await user.click(screen.getByTestId('projects-sort-name'));

    expect(screen.queryByText(/Switch to/i)).toBeNull();

    await user.click(screen.getByTestId('projects-new-btn'));
    expect(await screen.findByRole('button', { name: 'Create project' })).toBeInTheDocument();
  });

  it('offers a create button in the empty state instead of sort instructions', async () => {
    const user = userEvent.setup();
    render(<ProjectsPage />);

    await user.click(screen.getByTestId('projects-sort-btn'));
    await user.click(screen.getByTestId('projects-sort-created'));

    await user.click(screen.getByRole('button', { name: 'New project' }));
    expect(await screen.findByRole('button', { name: 'Create project' })).toBeInTheDocument();
  });
});

describe('Projects page paging', () => {
  const someProject = {
    id: 'p-1',
    name: 'Roadmap',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    listState.projects = [];
    listState.hasMore = false;
    listState.isLoadingMore = false;
    listState.loadMore.mockReset();
  });

  it('offers no control when the server has nothing beyond the loaded page', () => {
    listState.projects = [someProject];
    render(<ProjectsPage />);

    expect(screen.queryByTestId('projects-load-more')).toBeNull();
  });

  it('reaches the projects past the first page', async () => {
    listState.projects = [someProject];
    listState.hasMore = true;
    const user = userEvent.setup();
    render(<ProjectsPage />);

    await user.click(screen.getByTestId('projects-load-more'));

    expect(listState.loadMore).toHaveBeenCalledTimes(1);
  });

  it('never offers the control over an empty list, where it would page nothing', () => {
    listState.hasMore = true;
    render(<ProjectsPage />);

    expect(screen.queryByTestId('projects-load-more')).toBeNull();
  });

  it('refuses a second request while one is in flight and says it is working', () => {
    listState.projects = [someProject];
    listState.hasMore = true;
    listState.isLoadingMore = true;
    render(<ProjectsPage />);

    const control = screen.getByTestId('projects-load-more');
    expect(control).toBeDisabled();
    expect(control).toHaveTextContent('Loading projects');
  });
});

describe('Projects page order', () => {
  it('puts starred projects first until another order is chosen, and says so', async () => {
    const at = (day: string) => `2026-01-${day}T00:00:00.000Z`;
    listState.projects = [
      { id: 'new', name: 'Newest', createdAt: at('01'), updatedAt: at('09') },
      { id: 'star', name: 'Kept', createdAt: at('01'), updatedAt: at('02'), starred: true },
    ];
    const user = userEvent.setup();
    render(<ProjectsPage />);
    const order = () =>
      screen.getAllByRole('link', { name: /^Open project / }).map((card) => card.ariaLabel);

    expect(screen.getByTestId('projects-sort-btn')).toHaveTextContent('Sort: Starred first');
    expect(order()).toEqual(['Open project Kept', 'Open project Newest']);

    await user.click(screen.getByTestId('projects-sort-btn'));
    await user.click(screen.getByTestId('projects-sort-updated'));
    expect(order()).toEqual(['Open project Newest', 'Open project Kept']);
    expect(screen.getByRole('searchbox', { name: 'Search projects' })).toBeInTheDocument();
  });
});

describe('Projects page archive', () => {
  const archived = {
    id: 'p-1',
    name: 'Roadmap',
    isArchived: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    listState.projects = [archived];
    listState.hasMore = false;
    listState.isLoadingMore = false;
  });

  it('leaves a way back once the last archived project is gone', async () => {
    const user = userEvent.setup();
    const view = render(<ProjectsPage />);
    await user.click(screen.getByTestId('projects-show-archived-btn'));

    listState.projects = [{ ...archived, isArchived: false }];
    view.rerender(<ProjectsPage />);
    expect(screen.getByText('No archived projects')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Active projects' }));

    expect(screen.queryByText('No archived projects')).toBeNull();
    expect(screen.queryByTestId('projects-show-archived-btn')).toBeNull();
  });
});

describe('Projects page change that could not be saved', () => {
  const changed = '2026-01-01T00:00:00.000Z';
  const project = { id: 'p-1', name: 'Roadmap', createdAt: changed, updatedAt: changed };

  beforeEach(() => {
    listState.projects = [project];
    listState.hasMore = false;
    listState.isLoadingMore = false;
    useProjectStore.setState({ projects: [project] });
    vi.mocked(webManagedCloudProjects.updateProject).mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
  });

  const stored = () => useProjectStore.getState().projects[0];

  it('puts an unsaved star back without a new time on the card', async () => {
    const user = userEvent.setup();
    render(<ProjectsPage />);
    await user.click(screen.getByRole('button', { name: 'Star project' }));

    await waitFor(() => expect(stored()?.starred).toBe(false));
    expect(stored()?.updatedAt).toBe(changed);
  });

  it('puts an unsaved archive back without a new time on the card', async () => {
    const user = userEvent.setup();
    render(<ProjectsPage />);
    await user.click(screen.getByRole('button', { name: 'Project options' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));

    await waitFor(() => expect(stored()?.isArchived).toBe(false));
    expect(stored()?.updatedAt).toBe(changed);
  });

  it.each([
    ['keeps the project chosen for the next chat when the archive was not saved', false],
    ['stops using a project for the next chat once it is archived', true],
  ])('%s', async (_label, saved) => {
    if (saved) {
      vi.mocked(webManagedCloudProjects.updateProject).mockReset().mockResolvedValue(project);
    }
    useProjectStore.setState({ activeProjectId: project.id });
    const user = userEvent.setup();
    render(<ProjectsPage />);
    await user.click(screen.getByRole('button', { name: 'Project options' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));

    await waitFor(() => expect(stored()?.isArchived).toBe(saved));
    await waitFor(() =>
      expect(useProjectStore.getState().activeProjectId).toBe(saved ? null : project.id),
    );
    useProjectStore.setState({ activeProjectId: null });
  });

  it('puts an unsaved return from the archive back without a new time on the card', async () => {
    const archived = { ...project, isArchived: true };
    listState.projects = [archived];
    useProjectStore.setState({ projects: [archived] });
    const user = userEvent.setup();
    render(<ProjectsPage />);
    await user.click(screen.getByTestId('projects-show-archived-btn'));
    await user.click(screen.getByRole('button', { name: 'Project options' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Unarchive' }));

    await waitFor(() => expect(webManagedCloudProjects.updateProject).toHaveBeenCalled());
    await waitFor(() => expect(stored()?.isArchived).toBe(true));
    expect(stored()?.updatedAt).toBe(changed);
  });
});

describe('Projects page keyboard place', () => {
  const day = (n: number) => `2026-01-0${n}T00:00:00.000Z`;
  const projects = [
    { id: 'p-1', name: 'Alpha', createdAt: day(3), updatedAt: day(3) },
    { id: 'p-2', name: 'Beta', createdAt: day(2), updatedAt: day(2) },
  ];

  it('goes to the next card, then to the search box, when cards leave a sorted list', async () => {
    listState.projects = projects;
    vi.mocked(webManagedCloudProjects.updateProject).mockReset().mockResolvedValue(projects[0]!);
    const user = userEvent.setup();
    const view = render(<ProjectsPage />);
    await user.click(screen.getByTestId('projects-sort-btn'));
    await user.click(screen.getByTestId('projects-sort-name'));

    const archiveFirst = async () => {
      screen.getAllByRole('button', { name: 'Project options' })[0]!.focus();
      await user.keyboard('{Enter}');
      (await screen.findByRole('menuitem', { name: 'Archive' })).focus();
      await user.keyboard('{Enter}');
    };
    await archiveFirst();
    listState.projects = [{ ...projects[0]!, isArchived: true }, projects[1]!];
    view.rerender(<ProjectsPage />);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Project options' })),
    );

    await archiveFirst();
    listState.projects = projects.map((project) => ({ ...project, isArchived: true }));
    view.rerender(<ProjectsPage />);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('searchbox', { name: 'Search projects' }),
      ),
    );
  });

  it('goes to the next card when the settings window of a card deletes its project', async () => {
    listState.fromStore = true;
    onTestFinished(() => {
      listState.fromStore = false;
    });
    useProjectStore.setState({ projects });
    vi.mocked(webManagedCloudProjects.deleteProject).mockReset().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ProjectsPage />);
    screen.getAllByRole('button', { name: 'Project options' })[0]!.focus();
    await user.keyboard('{Enter}');
    (await screen.findByRole('menuitem', { name: 'Edit details' })).focus();
    await user.keyboard('{Enter}');
    (await screen.findByRole('button', { name: 'Delete project' })).focus();
    await user.keyboard('{Enter}');
    (await screen.findByRole('button', { name: 'Delete' })).focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Project options' })),
    );
  });
});
