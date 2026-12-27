import { describe, expect, it, beforeEach, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectGallery, type ProjectGalleryProps } from '../ProjectGallery';
import { useProjectStore } from '../../stores/projectStore';
import type { Project } from '../../lib/types';

const project = (id: string, name: string, extra: Partial<Project> = {}): Project => ({
  id,
  name,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
});
const TWO = [project('a', 'Alpha'), project('b', 'Beta', { description: 'Second draft' })];

function show(props: Partial<ProjectGalleryProps> = {}) {
  const onNewProject = vi.fn();
  const view = render(<ProjectGallery projects={TWO} onNewProject={onNewProject} {...props} />);
  return { ...view, onNewProject };
}

const cards = () =>
  screen.getAllByRole('button', { name: /^Open project / }).map((card) => card.ariaLabel);

beforeEach(() => {
  useProjectStore.setState({ projects: [], activeProjectId: null });
});

describe('ProjectGallery, search', () => {
  it('gives the shared project search a stable accessible name', () => {
    show();
    expect(screen.getByRole('searchbox', { name: 'Search projects' })).toBeDefined();
  });

  it('shows the search placeholder', () => {
    show();
    expect(screen.getByPlaceholderText('Search projects')).toBeDefined();
  });

  it('finds a project by its name or its description', async () => {
    show();
    const search = screen.getByRole('searchbox', { name: 'Search projects' });
    await userEvent.type(search, 'alp');
    expect(cards()).toEqual(['Open project Alpha']);
    await userEvent.clear(search);
    await userEvent.type(search, 'second');
    expect(cards()).toEqual(['Open project Beta']);
  });

  it('focuses the search box on mount when the pointer is fine', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(pointer: fine)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      show();
      expect(document.activeElement).toBe(
        screen.getByRole('searchbox', { name: 'Search projects' }),
      );
    } finally {
      window.matchMedia = original;
    }
  });

  it('leaves focus alone on a coarse pointer or when autofocus is off', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      const { unmount } = show();
      expect(document.activeElement).not.toBe(
        screen.getByRole('searchbox', { name: 'Search projects' }),
      );
      unmount();
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
      })) as unknown as typeof window.matchMedia;
      show({ autoFocusSearch: false });
      expect(document.activeElement).not.toBe(
        screen.getByRole('searchbox', { name: 'Search projects' }),
      );
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('ProjectGallery, the list', () => {
  it('keeps the order it is given', () => {
    show({ projects: [TWO[1]!, TWO[0]!] });
    expect(cards()).toEqual(['Open project Beta', 'Open project Alpha']);
  });

  it('makes no project itself: the one way to make one belongs to the host', async () => {
    const { onNewProject } = show({ projects: [] });
    await userEvent.click(screen.getByRole('button', { name: 'New project' }));

    expect(onNewProject).toHaveBeenCalledTimes(1);
    expect(screen.queryByPlaceholderText('Project name')).toBeNull();
    expect(useProjectStore.getState().projects).toEqual([]);
  });

  it('gives an archived project its way back', async () => {
    const onUnarchiveProject = vi.fn();
    const old = project('x', 'Old', { isArchived: true });
    show({ projects: [old], archived: true, onArchiveProject: vi.fn(), onUnarchiveProject });
    await userEvent.click(screen.getByRole('button', { name: 'Project options' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Unarchive' }));

    expect(onUnarchiveProject).toHaveBeenCalledWith(old);
  });
});

describe('ProjectGallery, empty states', () => {
  it('offers search recovery, not creation, when a query matches nothing', async () => {
    show();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search projects' }), 'zzz');
    expect(screen.getByText('No projects match "zzz"')).toBeDefined();
    expect(screen.getByTestId('projects-clear-search')).toBeDefined();
    expect(screen.queryByText('No projects yet')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull();
  });

  it('says only loaded projects were searched when more are available', async () => {
    show({ moreAvailable: true });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search projects' }), 'zzz');
    expect(screen.getByText('No match in the projects loaded so far')).toBeDefined();
    expect(screen.queryByText(/No projects match/)).toBeNull();
  });

  it('clears the query, restores every project and refocuses the search box', async () => {
    show();
    const input = screen.getByRole('searchbox', { name: 'Search projects' }) as HTMLInputElement;
    await userEvent.type(input, 'zzz');
    await userEvent.click(screen.getByTestId('projects-clear-search'));
    expect(input.value).toBe('');
    expect(screen.getByText('Alpha')).toBeDefined();
    expect(screen.getByText('Beta')).toBeDefined();
    expect(document.activeElement).toBe(input);
  });

  it('keeps the creation state for an empty collection, even with a query', async () => {
    show({ projects: [] });
    expect(screen.getByText('No projects yet')).toBeDefined();
    expect(screen.getByText(/keeps related chats, files and instructions together/)).toBeDefined();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search projects' }), 'old');
    expect(screen.getByText('No projects yet')).toBeDefined();
    expect(screen.queryByText(/No projects match/)).toBeNull();
    expect(screen.queryByTestId('projects-clear-search')).toBeNull();
  });

  it('says that the archive is empty and offers no new project there', () => {
    show({ projects: [], archived: true });
    expect(screen.getByText('No archived projects')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull();
  });
});

describe('ProjectGallery keyboard place', () => {
  const optionsOf = (id: string) =>
    document.querySelector<HTMLElement>(`[data-project-card="${id}"] [aria-haspopup="menu"]`);

  function Host({ start }: { start: Project[] }) {
    const [projects, setProjects] = useState(start);
    const leaves = (gone: Project) => setProjects((all) => all.filter(({ id }) => id !== gone.id));
    return (
      <ProjectGallery
        projects={projects}
        onNewProject={vi.fn()}
        onArchiveProject={leaves}
        onDeleteProject={leaves}
        onEditProject={leaves}
        autoFocusSearch={false}
      />
    );
  }

  async function choose(user: ReturnType<typeof userEvent.setup>, id: string, action: string) {
    optionsOf(id)!.focus();
    await user.keyboard('{Enter}');
    (await screen.findByRole('menuitem', { name: action })).focus();
    await user.keyboard('{Enter}');
  }

  it('goes to the card after an archived one, and before it when it was the last', async () => {
    const user = userEvent.setup();
    render(<Host start={[project('a', 'a'), project('b', 'b'), project('c', 'c')]} />);

    await choose(user, 'b', 'Archive');
    expect(optionsOf('b')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(optionsOf('c')));

    await choose(user, 'c', 'Archive');
    await waitFor(() => expect(document.activeElement).toBe(optionsOf('a')));
  });

  it('goes to the next card after a delete, and to the search box when none is left', async () => {
    const user = userEvent.setup();
    render(<Host start={[project('a', 'a'), project('b', 'b')]} />);
    const remove = async (id: string) => {
      await choose(user, id, 'Delete');
      (await screen.findByRole('button', { name: 'Delete' })).focus();
      await user.keyboard('{Enter}');
    };

    await remove('a');
    await waitFor(() => expect(document.activeElement).toBe(optionsOf('b')));

    await remove('b');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('searchbox', { name: 'Search projects' }),
      ),
    );
  });

  it('goes to the next card when the settings of a card delete its project', async () => {
    const user = userEvent.setup();
    render(<Host start={[project('a', 'a'), project('b', 'b')]} />);
    await choose(user, 'a', 'Edit details');
    await waitFor(() => expect(document.activeElement).toBe(optionsOf('b')));
  });

  it('leaves the focus alone when a card went away by a press', async () => {
    const user = userEvent.setup();
    render(<Host start={[project('a', 'a'), project('b', 'b')]} />);
    await user.click(optionsOf('b')!);
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));
    await waitFor(() => expect(optionsOf('b')).toBeNull());
    expect(document.activeElement).toBe(document.body);
  });
});
