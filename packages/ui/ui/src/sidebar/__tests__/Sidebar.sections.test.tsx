import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sidebar, type SidebarProps } from '../Sidebar';
import { moveSection, sectionOrderFrom } from '../section-order';
import type { SidebarSession } from '../types';

const chat = (index: number, more: Partial<SidebarSession> = {}): SidebarSession => ({
  id: `c${index}`,
  title: `Chat ${index}`,
  updatedAt: new Date(Date.UTC(2026, 11, 26) - index * 3_600_000).toISOString(),
  ...more,
});

const base: SidebarProps = {
  sessions: [chat(1, { pinned: true }), chat(2), chat(3, { projectId: 'shop' })],
  projects: [{ id: 'shop', name: 'Shop' }],
  onNewChat: vi.fn(),
  onOpenSearch: vi.fn(),
  onSelect: vi.fn(),
  onRename: vi.fn(),
  onDelete: vi.fn(),
  onProjectOpen: vi.fn(),
};

const sections = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
const heading = (name: string) =>
  screen.getByRole('button', { name }).closest<HTMLElement>('[draggable]')!;

function dragOver(target: Element, clientY: number) {
  const event = createEvent.dragOver(target);
  Object.defineProperty(event, 'clientY', { value: clientY });
  fireEvent(target, event);
}

const transfer = () => ({ setData: vi.fn(), effectAllowed: '' });

afterEach(cleanup);

describe('the order of the sections', () => {
  it('is Pinned, Projects, Recents until the person changes it', () => {
    render(<Sidebar {...base} />);
    expect(sections()).toEqual(['Pinned', 'Projects', 'Recents']);
  });

  it('changes by dragging a heading above or below another section', () => {
    const onSectionOrderChange = vi.fn();
    render(<Sidebar {...base} onSectionOrderChange={onSectionOrderChange} />);
    const pinned = screen.getByRole('region', { name: 'Pinned' });
    vi.spyOn(pinned, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 256, 60));

    fireEvent.dragStart(heading('Recents'), { dataTransfer: transfer() });
    dragOver(pinned, 110);
    expect(pinned.className).toContain('after:-top-2.5');
    dragOver(pinned, 150);
    expect(pinned.className).toContain('after:-bottom-2.5');
    dragOver(pinned, 110);
    fireEvent.drop(pinned);
    expect(onSectionOrderChange.mock.calls).toEqual([[['recents', 'pinned', 'projects']]]);
    expect(pinned.className).not.toContain('after:');
  });

  it('changes with Alt and an arrow key on the heading, and says where the section went', () => {
    function Host() {
      const [order, setOrder] = useState<readonly string[]>([]);
      return <Sidebar {...base} sectionOrder={order} onSectionOrderChange={setOrder} />;
    }
    render(<Host />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Recents' }), {
      key: 'ArrowUp',
      altKey: true,
    });
    expect(sections()).toEqual(['Pinned', 'Recents', 'Projects']);
    expect(screen.getByText('Recents, section 2 of 3')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Pinned' }), {
      key: 'ArrowUp',
      altKey: true,
    });
    expect(sections()).toEqual(['Pinned', 'Recents', 'Projects']);
  });

  it('walks the chats with the arrow keys in the order they stand', () => {
    render(<Sidebar {...base} sectionOrder={['recents', 'pinned']} />);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Chat 2');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Chat 1');
  });

  it('keeps a section the saved order does not know, and drops a name that is none', () => {
    expect(sectionOrderFrom(['recents', 'nonsense'])).toEqual(['recents', 'pinned', 'projects']);
    expect(moveSection(['pinned', 'projects', 'recents'], 'pinned', 'recents', 'after')).toEqual([
      'projects',
      'recents',
      'pinned',
    ]);
  });
});

describe('what stands under a section', () => {
  const many = Array.from({ length: 30 }, (_, index) => chat(index + 10));
  const listed = () =>
    within(screen.getByRole('region', { name: 'Recents' }))
      .getAllByText(/^Chat \d+$/)
      .map((row) => row.textContent);

  it('lists the newest twenty chats and ends with View all', () => {
    render(
      <Sidebar
        {...base}
        sessions={many}
        onOpenAllChats={vi.fn()}
        hasMoreSessions
        onLoadMoreSessions={vi.fn()}
      />,
    );
    expect(listed()).toHaveLength(20);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    const rows = within(screen.getByRole('region', { name: 'Recents' })).getAllByRole('button');
    expect(rows.pop()?.textContent).toBe('View all');
  });

  it('keeps an older chat that is open, at work, failed or in need of the person', () => {
    const sessions = many.map((session, index) =>
      index === 25
        ? { ...session, needsYou: true }
        : index === 26
          ? { ...session, runState: 'running' as const }
          : index === 27
            ? { ...session, runState: 'failed' as const }
            : session,
    );
    render(
      <Sidebar
        {...base}
        sessions={sessions}
        activeSessionId={many[28]!.id}
        onOpenAllChats={vi.fn()}
      />,
    );
    expect(listed().slice(20)).toEqual(['Chat 35', 'Chat 36', 'Chat 37', 'Chat 38']);
  });

  it('puts the chats of a project under its name, without an icon', () => {
    render(<Sidebar {...base} />);
    const project = screen.getByRole('button', { name: 'Shop' });
    expect(project.querySelectorAll('svg')).toHaveLength(1);
    fireEvent.click(project);
    const row = screen.getByText('Chat 3').closest('button')!;
    expect(row.className).toContain('ps-9');
    expect(row.querySelector('svg')).toBeNull();
    expect(screen.getByText('Chat 2').closest('button')!.className).not.toContain('ps-9');
  });
});

describe('the list in a desktop window', () => {
  it('stays wide enough for the buttons of its first row', () => {
    render(<Sidebar {...base} width={208} narrowest={256} onWidthChange={vi.fn()} />);
    expect(screen.getByRole('navigation').style.width).toBe('256px');
    expect(screen.getByRole('separator').getAttribute('aria-valuemin')).toBe('256');
  });
});
