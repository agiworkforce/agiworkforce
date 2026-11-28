import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Sidebar } from '../Sidebar';
import type { SidebarSession } from '../types';

const now = new Date().toISOString();
const sessions: SidebarSession[] = [
  { id: 's1', title: 'First thread', updatedAt: now },
  { id: 's2', title: 'Second thread', updatedAt: now },
  { id: 's3', title: 'Third thread', updatedAt: now },
];

describe('Sidebar chat list tab stops', () => {
  it('keeps every control of an inactive row out of the tab order', () => {
    const { container } = render(
      <Sidebar
        sessions={sessions}
        projects={[]}
        navItems={[]}
        onNewChat={vi.fn()}
        onOpenSearch={vi.fn()}
        onToggleCollapse={vi.fn()}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const rows = [...container.querySelectorAll<HTMLElement>('[data-sidebar-session-index]')];
    expect(rows.length).toBe(3);
    const stops = rows.flatMap((row) =>
      [...row.querySelectorAll<HTMLElement>('a, button')].filter((el) => el.tabIndex === 0),
    );
    expect(stops.every((el) => rows[0]?.contains(el))).toBe(true);
    expect(screen.getByRole('button', { name: 'More options for Second thread' }).tabIndex).toBe(
      -1,
    );
  });
});
