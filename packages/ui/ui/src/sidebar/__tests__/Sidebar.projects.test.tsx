import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Sidebar, type SidebarProps } from '../Sidebar';
import type { SidebarProject, SidebarSession } from '../types';

const projects: SidebarProject[] = [
  { id: 'p1', name: 'Website Redesign' },
  { id: 'p2', name: 'Mobile App' },
];

const sessions: SidebarSession[] = [
  ...Array.from({ length: 7 }, (_, i) => ({
    id: `s${i}`,
    title: `Chat ${i}`,
    projectId: 'p1',
    updatedAt: new Date(2026, 5, 20 + (i % 5)).toISOString(),
  })),
  { id: 'loose', title: 'Loose chat', updatedAt: new Date().toISOString() },
];

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  return render(
    <Sidebar
      sessions={sessions}
      projects={projects}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePin={vi.fn()}
      onProjectOpen={vi.fn()}
      onProjectNewChat={vi.fn()}
      onProjectRename={vi.fn()}
      onProjectDelete={vi.fn()}
      onProjectCreate={vi.fn()}
      {...overrides}
    />,
  );
}

function revealContract(el: HTMLElement, group: string) {
  const cls = el.className;
  expect(cls).toContain('opacity-0');
  expect(cls).toContain(`group-hover/${group}:opacity-100`);
  expect(cls).toContain(`group-focus-within/${group}:opacity-100`);
}

describe('Sidebar projects section (hover pattern)', () => {
  it('offers New project in words at the end of the projects', () => {
    renderSidebar();

    const newProject = screen.getByRole('button', { name: 'New project' });
    expect(newProject.textContent).toBe('New project');
    expect(newProject.className).not.toContain('opacity-0');
    const last = screen.getByRole('button', { name: 'Expand project Mobile App' });
    expect(
      last.compareDocumentPosition(newProject) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps the Organize chats control on the Recents header, revealed on hover/focus-within', () => {
    renderSidebar();

    const organize = screen.getByRole('button', { name: 'Organize chats' });
    const container = organize.closest('.group\\/recentshdr') as HTMLElement;
    expect(container).not.toBeNull();
    expect(container.querySelector('h2')?.textContent).toBe('Recents');
    revealContract(organize.parentElement?.parentElement as HTMLElement, 'recentshdr');
  });

  it('hides project-row compose and "…" at rest, revealing on hover/focus-within', () => {
    renderSidebar();

    const compose = screen.getByRole('button', { name: 'New chat in Website Redesign' });
    const more = screen.getByRole('button', { name: 'More options for Website Redesign' });
    const container = compose.parentElement as HTMLElement;
    expect(container.contains(more.parentElement as HTMLElement)).toBe(true);
    revealContract(container, 'projrow');

    const row = container.closest('.group\\/projrow');
    expect(row).not.toBeNull();
  });

  it('creates a project from it', () => {
    const onProjectCreate = vi.fn();
    renderSidebar({ onProjectCreate });
    fireEvent.click(screen.getByRole('button', { name: 'New project' }));
    expect(onProjectCreate).toHaveBeenCalledTimes(1);
  });

  it('gives the project expand control a 44 px target on coarse pointers', () => {
    renderSidebar();

    const expand = screen.getByRole('button', { name: 'Expand project Website Redesign' });
    expect(expand.className).toContain('pointer-coarse:min-h-11');
  });

  it('expands a project inline on click: its chats + Show more, collapses on second click', () => {
    renderSidebar();

    const expand = screen.getByRole('button', { name: 'Expand project Website Redesign' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expand);

    const collapse = screen.getByRole('button', { name: 'Collapse project Website Redesign' });
    expect(collapse.getAttribute('aria-expanded')).toBe('true');

    expect(screen.getByText('Chat 4')).toBeTruthy();
    expect(screen.queryByText('Chat 0')).toBeNull();
    const showMore = screen.getByRole('button', { name: 'Show more' });
    expect(showMore).toBeTruthy();

    fireEvent.click(showMore);
    expect(screen.getByText('Chat 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse project Website Redesign' }));
    expect(
      screen
        .getByRole('button', { name: 'Expand project Website Redesign' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    expect(screen.queryByText('Chat 0')).toBeNull();
  });

  it('opens a chat from the expanded project list', () => {
    const onSelect = vi.fn();
    renderSidebar({ onSelect });
    fireEvent.click(screen.getByRole('button', { name: 'Expand project Website Redesign' }));
    fireEvent.click(screen.getByText('Chat 4'));
    expect(onSelect).toHaveBeenCalledWith('s4');
  });

  it('keeps navigation to the project page via the row menu', () => {
    const onProjectOpen = vi.fn();
    renderSidebar({ onProjectOpen });
    fireEvent.click(screen.getByRole('button', { name: 'More options for Website Redesign' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Project home' }));
    expect(onProjectOpen).toHaveBeenCalledWith('p1');
  });
});

describe('Sidebar project heading', () => {
  const working: SidebarSession = {
    id: 'w1',
    title: 'Round the prices',
    projectId: 'p1',
    updatedAt: new Date().toISOString(),
    needsYou: true,
  };
  const expand = () => screen.getByRole('button', { name: 'Expand project Website Redesign' });
  const row = () =>
    screen.getByRole('button', { name: /project Website Redesign$/ }).closest('.group\\/projrow')!;

  it('is a quiet word without an icon of its own, whatever the project carries', () => {
    renderSidebar({
      projects: [{ id: 'p1', name: 'Website Redesign', iconEmoji: 'terminal', accentColor: 'sky' }],
    });
    expect(expand().textContent).toBe('Website Redesign');
    expect(expand().querySelectorAll('svg')).toHaveLength(1);
    expect(expand().querySelector('[style]')).toBeNull();
    expect(expand().className).toContain('text-muted-foreground');
  });

  it('opens by itself for the chat on the screen, and stays folded once the person folds it', () => {
    renderSidebar({ activeSessionId: 's4' });
    expect(screen.getByText('Chat 4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse project Website Redesign' }));
    expect(screen.queryByText('Chat 4')).toBeNull();
    expect(expand().getAttribute('aria-expanded')).toBe('false');
  });

  it('says what a folded chat asks for, and leaves it to the chat once that is in view', () => {
    renderSidebar({ sessions: [working] });
    expect(row().textContent).toContain('Needs you');
    fireEvent.click(expand());
    expect(row().textContent).not.toContain('Needs you');
    expect(screen.getByTestId('session-needs-you-w1')).toBeTruthy();
  });

  it('says that a folded chat runs, and that one is unread', () => {
    const { rerender } = renderSidebar({
      sessions: [{ ...working, needsYou: false, runState: 'running' }],
    });
    expect(row().textContent).toContain('Running');
    rerender(
      <Sidebar
        sessions={[{ ...working, needsYou: false, unread: true }]}
        projects={projects}
        onNewChat={vi.fn()}
        onOpenSearch={vi.fn()}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onProjectOpen={vi.fn()}
      />,
    );
    expect(row().textContent).toContain('Unread');
  });
});

describe('Sidebar project row menu by role', () => {
  const menuFor = (access: SidebarProject['access']) => {
    renderSidebar({
      projects: [{ id: 'p1', name: 'Website Redesign', ...(access ? { access } : {}) }],
      onProjectSettings: vi.fn(),
      onProjectPin: vi.fn(),
    });
    fireEvent.click(screen.getByRole('button', { name: 'More options for Website Redesign' }));
    return screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());
  };

  it.each([
    [
      undefined,
      ['Rename project', 'Project settings', 'Project home', 'Pin project', 'Delete project'],
    ],
    ['editor', ['Rename project', 'Project settings', 'Project home']],
    ['viewer', ['Project home']],
  ] as const)('offers %s only what the server allows', (access, items) => {
    expect(menuFor(access)).toEqual(items);
  });
});
