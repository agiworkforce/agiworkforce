import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Sidebar } from '../Sidebar';
import { SHORT_VIEWPORT_QUERY } from '../useShortViewport';
import type { SidebarProject, SidebarSession } from '../types';

const projects: SidebarProject[] = Array.from({ length: 6 }, (_, i) => ({
  id: `p${i}`,
  name: `Project ${i}`,
}));

const sessions: SidebarSession[] = [
  { id: 's1', title: 'Loose chat', updatedAt: new Date().toISOString() },
];

function stubViewport(short: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === SHORT_VIEWPORT_QUERY ? short : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function renderSidebar() {
  return render(
    <Sidebar
      sessions={sessions}
      projects={projects}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onProjectOpen={vi.fn()}
      onProjectNewChat={vi.fn()}
      onProjectCreate={vi.fn()}
    />,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('Sidebar on a short viewport (desktop/VQ-2)', () => {
  it('lists three Projects inline on a tall viewport and keeps Recents reachable', () => {
    stubViewport(false);
    renderSidebar();

    expect(screen.getAllByRole('button', { name: /^Expand project / })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Recents' })).toBeTruthy();
  });

  it('opens with Projects collapsed so Recents sits above the fold', () => {
    stubViewport(true);
    renderSidebar();

    expect(screen.queryAllByRole('button', { name: /^Expand project / })).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Expand projects' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Recents' })).toBeTruthy();
    expect(screen.getByText('Loose chat')).toBeTruthy();
  });

  it('lets the person open Projects on a short viewport, and keeps their choice', () => {
    stubViewport(true);
    renderSidebar();

    fireEvent.click(screen.getByRole('button', { name: 'Expand projects' }));
    expect(screen.getAllByRole('button', { name: /^Expand project / })).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Organize chats' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Collapse projects' }));
    expect(screen.queryAllByRole('button', { name: /^Expand project / })).toHaveLength(0);
  });
});
