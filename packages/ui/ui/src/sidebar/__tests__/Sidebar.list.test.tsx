import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageSquare } from '@agiworkforce/icons';
import { Sidebar, type SidebarProps } from '../Sidebar';
import { SIDEBAR_EXPANDED_WIDTH, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '../width';
import { compactAgo } from '../temporal';
import type { SidebarSession } from '../types';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const sessions: SidebarSession[] = [
  { id: 'old', title: 'Half a year old', updatedAt: daysAgo(180) },
  { id: 'new', title: 'Of today', updatedAt: daysAgo(0) },
  { id: 'week', title: 'Nine days old', updatedAt: daysAgo(9) },
  { id: 'pin', title: 'Kept on top', updatedAt: daysAgo(40), pinned: true },
];

function sidebar(overrides: Partial<SidebarProps> = {}) {
  return (
    <Sidebar
      sessions={sessions}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      {...overrides}
    />
  );
}

const rows = () =>
  [...document.querySelectorAll('[data-sidebar-session-index] [title]')].map((row) =>
    row.getAttribute('title'),
  );

describe('the chats of the list', () => {
  it('stand under Pinned and Recents, newest first, whatever their age', () => {
    render(sidebar());
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Pinned',
      'Recents',
    ]);
    expect(rows()).toEqual([
      'Kept on top',
      'More options',
      'Of today',
      'More options',
      'Nine days old',
      'More options',
      'Half a year old',
      'More options',
    ]);
  });

  it('fold under their heading, and the arrow keys pass over what is folded', () => {
    const onSelect = vi.fn();
    render(sidebar({ onSelect }));
    fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
    expect(screen.queryByText('Kept on top')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Of today');
  });

  it('say how long ago in a few letters', () => {
    const now = Date.UTC(2026, 11, 26, 12);
    const ago = (minutes: number) => compactAgo(new Date(now - minutes * 60_000), now, 'en');
    expect(ago(5)).toBe('5m ago');
    expect(ago(180)).toBe('3h ago');
    expect(ago(3 * 1_440)).toBe('3d ago');
    expect(ago(15 * 1_440)).toBe('2w ago');
    expect(compactAgo(new Date(now - 3 * 86_400_000), now, 'de')).toBe('vor 3 Tagen');
  });
});

describe('the archive', () => {
  const archived = [
    ...sessions,
    { ...sessions[0]!, id: 'gone', title: 'Put away', archived: true },
  ];
  const navItems = [
    { id: 'library', label: 'Library', icon: MessageSquare, onClick: vi.fn() },
    { id: 'sites', label: 'Sites', icon: MessageSquare, onClick: vi.fn(), group: 'more' as const },
  ];

  it('is a row of More, and stands beside it while it is on show', () => {
    render(sidebar({ sessions: archived, navItems }));
    expect(screen.queryByRole('button', { name: 'Archived (1)' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(screen.getByText('Put away')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show active' }));
    expect(screen.queryByText('Put away')).toBeNull();
  });
});

describe('the width of the list', () => {
  beforeEach(() => vi.stubGlobal('innerWidth', 1440));
  afterEach(() => vi.unstubAllGlobals());

  const handle = () => screen.getByRole('separator', { name: 'Width of the list' });
  const list = () => screen.getByRole('navigation') as HTMLElement;

  it('is the host\u2019s alone when it takes no drag', () => {
    render(sidebar());
    expect(screen.queryByRole('separator')).toBeNull();
  });

  it('follows the pointer and tells the host once, when the drag ends', () => {
    const onWidthChange = vi.fn();
    render(sidebar({ onWidthChange, width: 272 }));
    fireEvent.pointerDown(handle(), { button: 0, clientX: 272 });
    fireEvent.pointerMove(window, { clientX: 300 });
    fireEvent.pointerMove(window, { clientX: 322 });
    expect(list().style.width).toBe('322px');
    expect(onWidthChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(window);
    expect(onWidthChange.mock.calls).toEqual([[322]]);
    fireEvent.pointerMove(window, { clientX: 390 });
    expect(list().style.width).toBe('322px');
  });

  it('stops at its two ends and puts a broken drag back', () => {
    const onWidthChange = vi.fn();
    render(sidebar({ onWidthChange, width: 272 }));
    fireEvent.pointerDown(handle(), { button: 0, clientX: 272 });
    fireEvent.pointerMove(window, { clientX: 900 });
    expect(list().style.width).toBe(`${SIDEBAR_MAX_WIDTH}px`);
    fireEvent.pointerMove(window, { clientX: 10 });
    expect(list().style.width).toBe(`${SIDEBAR_MIN_WIDTH}px`);
    fireEvent.pointerCancel(window);
    expect(list().style.width).toBe('272px');
    expect(onWidthChange).not.toHaveBeenCalled();
  });

  it('goes by the keyboard too, and a double click puts it back', () => {
    const onWidthChange = vi.fn();
    render(sidebar({ onWidthChange, width: 300 }));
    expect(handle().tabIndex).toBe(0);
    expect(handle().getAttribute('aria-valuenow')).toBe('300');
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End'])
      fireEvent.keyDown(handle(), { key });
    fireEvent.doubleClick(handle());
    expect(onWidthChange.mock.calls.map(([width]) => width)).toEqual([
      316,
      284,
      SIDEBAR_MIN_WIDTH,
      SIDEBAR_MAX_WIDTH,
      SIDEBAR_EXPANDED_WIDTH,
    ]);
    expect([SIDEBAR_MIN_WIDTH, SIDEBAR_EXPANDED_WIDTH, SIDEBAR_MAX_WIDTH]).toEqual([208, 272, 400]);
  });
});

describe('the foot of the list', () => {
  const foot = () => document.querySelector('[data-sidebar-region="footer"]') as HTMLElement;

  it('is one row of one height with the ring at its end, with and without the usage', () => {
    const { rerender } = render(sidebar({ footerSlot: <button type="button">Maya</button> }));
    expect(foot().className).toContain('h-13.25');
    const height = foot().className;
    rerender(
      sidebar({
        footerSlot: <button type="button">Maya</button>,
        showUsageWidget: true,
        budgetPercent: 25,
      }),
    );
    expect(foot().className).toBe(height);
    expect(foot().lastElementChild?.getAttribute('aria-label')).toBe(
      '25% of your usage limit used',
    );
  });

  it('draws the used part and opens the usage', () => {
    const arc = () => screen.getByTestId('sidebar-usage-ring').querySelectorAll('circle');
    const onOpenUsage = vi.fn();
    render(sidebar({ showUsageWidget: true, budgetPercent: 50, onOpenUsage }));
    const [drawn, rest] = arc()[1]!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(drawn! / rest!).toBeCloseTo(0.5);
    fireEvent.click(screen.getByRole('button', { name: /50% of your usage limit/ }));
    expect(onOpenUsage).toHaveBeenCalledTimes(1);
    cleanup();
    render(sidebar({ showUsageWidget: true, budgetPercent: 0 }));
    expect(arc()).toHaveLength(1);
  });
});
