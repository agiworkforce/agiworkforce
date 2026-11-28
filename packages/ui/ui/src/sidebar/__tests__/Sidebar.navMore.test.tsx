import { useState } from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Sidebar } from '../Sidebar';
import type { SidebarNavItem } from '../types';

const Dot = () => <svg />;

function items(overrides: Record<string, Partial<SidebarNavItem>> = {}): SidebarNavItem[] {
  return [
    { id: 'chat', label: 'Chat', icon: Dot, onClick: vi.fn() },
    { id: 'projects', label: 'Projects', icon: Dot, onClick: vi.fn() },
    { id: 'library', label: 'Library', icon: Dot, onClick: vi.fn() },
    { id: 'sites', label: 'Sites', icon: Dot, onClick: vi.fn(), group: 'more' },
    { id: 'study', label: 'Study', icon: Dot, onClick: vi.fn(), group: 'more' },
    { id: 'schedules', label: 'Scheduled', icon: Dot, onClick: vi.fn(), group: 'more' },
    { id: 'live', label: 'Live artifacts', icon: Dot, onClick: vi.fn(), group: 'more' },
    { id: 'agents', label: 'Agents', icon: Dot, onClick: vi.fn(), group: 'more' },
  ].map((item) => ({ ...item, ...overrides[item.id] })) as SidebarNavItem[];
}

const baseProps = {
  sessions: [],
  projects: [],
  onNewChat: vi.fn(),
  onOpenSearch: vi.fn(),
  onSelect: vi.fn(),
  onRename: vi.fn(),
  onDelete: vi.fn(),
};

const DIRECT = ['Chat', 'Projects', 'Library'];
const HIDDEN = ['Sites', 'Study', 'Scheduled', 'Live artifacts', 'Agents'];

function navButtonNames(): string[] {
  return screen
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label') ?? button.textContent ?? '');
}

afterEach(cleanup);

describe('sidebar More row', () => {
  it('shows the first three directly and the rest only behind More', () => {
    render(<Sidebar {...baseProps} navItems={items()} />);
    for (const label of DIRECT) expect(screen.getByRole('button', { name: label })).toBeTruthy();
    for (const label of HIDDEN) expect(screen.queryByRole('button', { name: label })).toBeNull();

    const more = screen.getByRole('button', { name: 'More' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    for (const label of HIDDEN) expect(screen.getByRole('button', { name: label })).toBeTruthy();
    const listId = more.getAttribute('aria-controls');
    expect(listId).toBeTruthy();
    const list = document.getElementById(listId!)!;
    expect(
      within(list).getAllByRole('button', {
        name: /^(Sites|Study|Scheduled|Live artifacts|Agents)$/,
      }),
    ).toHaveLength(5);
  });

  it('keeps the page the person is on in the main list while More is closed', () => {
    render(<Sidebar {...baseProps} navItems={items({ study: { isActive: true } })} />);
    const study = screen.getByRole('button', { name: 'Study' });
    expect(study.getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: 'Sites' })).toBeNull();
    const order = navButtonNames();
    expect(order.indexOf('Library')).toBeLessThan(order.indexOf('Study'));
    expect(order.indexOf('Study')).toBeLessThan(order.indexOf('More'));
  });

  it('lists the page the person is on once, even with More open', () => {
    render(<Sidebar {...baseProps} navItems={items({ agents: { isActive: true } })} />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));

    expect(screen.getAllByRole('button', { name: 'Agents' })).toHaveLength(1);
  });

  it('keeps a pinned destination in the main list', () => {
    render(<Sidebar {...baseProps} navItems={items()} pinnedNavIds={['agents']} />);
    expect(screen.getByRole('button', { name: 'Agents' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sites' })).toBeNull();
  });

  it('shows a badge from a hidden destination on the More row', () => {
    render(<Sidebar {...baseProps} navItems={items({ schedules: { badge: 2 } })} />);
    const more = screen.getByRole('button', { name: /More/ });
    expect(within(more).getByTestId('nav-more-badge')).toBeTruthy();
    expect(more.textContent).toContain('Updates');
  });

  it('shows no badge on More when nothing hidden carries one', () => {
    render(<Sidebar {...baseProps} navItems={items()} />);
    expect(screen.queryByTestId('nav-more-badge')).toBeNull();
  });

  it('reports open state and pin toggles to the host', () => {
    const onNavMoreOpenChange = vi.fn();
    const onToggleNavPin = vi.fn();
    render(
      <Sidebar
        {...baseProps}
        navItems={items()}
        navMoreOpen
        onNavMoreOpenChange={onNavMoreOpenChange}
        pinnedNavIds={['study']}
        onToggleNavPin={onToggleNavPin}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(onNavMoreOpenChange).toHaveBeenCalledWith(false);

    const pin = screen.getByRole('button', { name: 'Pin Sites' });
    expect(pin.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pin);
    expect(onToggleNavPin).toHaveBeenCalledWith('sites', true);

    const unpin = screen.getByRole('button', { name: 'Unpin Study' });
    expect(unpin.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(unpin);
    expect(onToggleNavPin).toHaveBeenCalledWith('study', false);
  });

  it('moves a destination between More and the main list as it is pinned', () => {
    function Host() {
      const [pinned, setPinned] = useState<string[]>([]);
      return (
        <Sidebar
          {...baseProps}
          navItems={items()}
          pinnedNavIds={pinned}
          onToggleNavPin={(id, next) =>
            setPinned((current) => (next ? [...current, id] : current.filter((i) => i !== id)))
          }
        />
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pin Sites' }));
    expect(screen.getByRole('button', { name: 'Unpin Sites' })).toBeTruthy();
    const order = navButtonNames();
    expect(order.indexOf('Sites')).toBeLessThan(order.indexOf('More'));
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Sites' }));
    expect(navButtonNames().indexOf('Sites')).toBeGreaterThan(navButtonNames().indexOf('More'));
  });

  it('is reachable and operable from the keyboard', () => {
    const onToggleNavPin = vi.fn();
    render(<Sidebar {...baseProps} navItems={items()} onToggleNavPin={onToggleNavPin} />);
    const more = screen.getByRole('button', { name: 'More' });
    more.focus();
    expect(document.activeElement).toBe(more);
    fireEvent.keyDown(more, { key: 'Enter' });
    fireEvent.click(more);
    const focusable = Array.from(document.querySelectorAll<HTMLElement>('button')).filter(
      (el) => !el.hasAttribute('disabled'),
    );
    const moreIndex = focusable.indexOf(more);
    expect(focusable[moreIndex + 1]?.textContent).toContain('Sites');
    expect(focusable[moreIndex + 2]?.getAttribute('aria-label')).toBe('Pin Sites');
    expect(focusable[moreIndex + 2]?.className).toContain('pointer-coarse:h-11');
    expect(more.className).toContain('pointer-coarse:min-h-11');
  });

  it('renders every item directly when the host marks none as More', () => {
    const flat = items().map(({ group: _group, ...item }) => item);
    render(<Sidebar {...baseProps} navItems={flat} />);
    for (const label of [...DIRECT, ...HIDDEN]) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
  });

  it('keeps the collapsed rail short, with More opening the rest in place', () => {
    render(
      <Sidebar
        {...baseProps}
        collapsed
        onToggleCollapse={vi.fn()}
        navItems={items({ study: { isActive: true } })}
      />,
    );
    for (const label of [...DIRECT, 'Study']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'Sites' })).toBeNull();
    const more = screen.getByRole('button', { name: 'More' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Sites' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Agents' })).toBeTruthy();
  });
});
