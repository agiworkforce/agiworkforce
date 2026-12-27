import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sidebar, type SidebarProps } from '../Sidebar';
import type { SidebarSession } from '../types';

const chat = (id: string, extra: Partial<SidebarSession> = {}): SidebarSession => ({
  id,
  title: `Chat ${id}`,
  updatedAt: new Date(Date.UTC(2026, 11, 26, 12, 0, 60 - Number(id))).toISOString(),
  ...extra,
});

function sidebar(props: Partial<SidebarProps> = {}) {
  return (
    <Sidebar
      sessions={[chat('1'), chat('2')]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePin={vi.fn()}
      {...props}
    />
  );
}

const row = (id: string) => screen.getByRole('button', { name: `Chat ${id}` });

afterEach(() => vi.unstubAllGlobals());

describe('the arrow keys and the list', () => {
  it('leaves them to whatever holds the keyboard outside the list', () => {
    const onSelect = vi.fn();
    render(
      <>
        <div tabIndex={-1} data-testid="question">
          <button type="button">Allow</button>
        </div>
        {sidebar({ onSelect })}
      </>,
    );
    for (const place of [screen.getByTestId('question'), screen.getByText('Allow')]) {
      place.focus();
      expect(fireEvent.keyDown(place, { key: 'ArrowDown' })).toBe(true);
      expect(document.activeElement).toBe(place);
      fireEvent.keyDown(place, { key: 'Enter' });
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('walks the chats from the page itself and from a chat', () => {
    render(sidebar());
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(row('1'));
    fireEvent.keyDown(row('1'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(row('2'));
  });

  it('marks the chat it reached with one ring, on the chat itself', () => {
    render(sidebar());
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    const ringed = [row('1'), ...ancestors(row('1'))].filter((element) =>
      /(^|\s)(focus-visible:)?ring-2(\s|$)/.test(element.className),
    );
    expect(ringed).toEqual([row('1')]);
  });
});

function ancestors(element: HTMLElement): HTMLElement[] {
  return element.parentElement ? [element.parentElement, ...ancestors(element.parentElement)] : [];
}

describe('the keyboard stays where it was', () => {
  function Folding() {
    const [collapsed, setCollapsed] = useState(false);
    return sidebar({ collapsed, onToggleCollapse: () => setCollapsed((value) => !value) });
  }

  it('is on the button of the other state after folding and unfolding', async () => {
    render(<Folding />);
    for (let press = 0; press < 2; press += 1) {
      const [from, to] = press === 0 ? ['Close list', 'Open list'] : ['Open list', 'Close list'];
      const before = screen.getByRole('button', { name: from });
      before.focus();
      await userEvent.keyboard('{Enter}');
      const after = screen.getByRole('button', { name: to });
      expect(after).not.toBe(before);
      expect(document.activeElement).toBe(after);
    }
  });

  it('is on the button of the other state when its keys fold the list, and never on it after a press', () => {
    const { rerender } = render(sidebar({ collapsed: true, onToggleCollapse: vi.fn() }));
    screen.getByRole('button', { name: 'Open list' }).focus();
    rerender(sidebar({ collapsed: false, onToggleCollapse: vi.fn() }));
    const close = screen.getByRole('button', { name: 'Close list' });
    expect(document.activeElement).toBe(close);

    fireEvent.click(close, { detail: 1 });
    rerender(sidebar({ collapsed: true, onToggleCollapse: vi.fn() }));
    expect(document.activeElement).toBe(document.body);
  });

  it('moves on to the first new chat once Show more has loaded', async () => {
    const onLoadMoreSessions = vi.fn();
    const { rerender } = render(sidebar({ hasMoreSessions: true, onLoadMoreSessions }));
    screen.getByRole('button', { name: 'Show more' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onLoadMoreSessions).toHaveBeenCalledTimes(1);

    rerender(sidebar({ hasMoreSessions: true, isLoadingMoreSessions: true, onLoadMoreSessions }));
    const loading = screen.getByRole('button', { name: /Loading chats/ });
    expect(document.activeElement).toBe(loading);
    await userEvent.keyboard('{Enter}');
    expect(onLoadMoreSessions).toHaveBeenCalledTimes(1);

    rerender(sidebar({ sessions: ['1', '2', '3', '4'].map((id) => chat(id)) }));
    expect(document.activeElement).toBe(row('3'));
  });
});

describe('the keyboard stays with its chat when the list is ordered anew', () => {
  const ids = ['1', '2', '3', '4', '5'];
  const inOrder = (order: string[]) =>
    order.map((id, place) =>
      chat(id, { updatedAt: new Date(Date.UTC(2026, 11, 26, 12, 0, 60 - place)).toISOString() }),
    );
  const options = (id: string) =>
    screen.getByRole('button', { name: new RegExp(`^More options .*Chat ${id}$`) });

  it('goes on from where the chat is now', () => {
    const { rerender } = render(sidebar({ sessions: inOrder(ids) }));
    row('4').focus();
    rerender(sidebar({ sessions: inOrder(['4', '1', '2', '3', '5']) }));
    row('4').focus();

    expect([row('4').tabIndex, options('4').tabIndex]).toEqual([0, 0]);
    expect([row('3').tabIndex, options('3').tabIndex]).toEqual([-1, -1]);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(row('1'));
  });

  it('goes on from the old place once the chat has left the list', () => {
    const { rerender } = render(sidebar({ sessions: inOrder(ids) }));
    row('2').focus();
    rerender(sidebar({ sessions: inOrder(['1', '3', '4', '5']) }));
    expect(row('3').tabIndex).toBe(0);
  });
});

describe('the archived chats', () => {
  it('include the chats of a project, and put the projects themselves away', () => {
    render(
      sidebar({
        sessions: [chat('1'), chat('2', { projectId: 'shop', archived: true })],
        projects: [{ id: 'shop', name: 'Shop' }],
        onProjectOpen: vi.fn(),
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(row('2')).toBeTruthy();
    expect(screen.queryByText('No archived chats')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Shop' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show active' }));
    expect(screen.getByRole('button', { name: 'Shop', expanded: false })).toBeTruthy();
  });
});

describe('the edge of the list in a narrow window', () => {
  it('reports the width the list has, and its first step back moves it', () => {
    vi.stubGlobal('innerWidth', 1024);
    const onWidthChange = vi.fn();
    render(sidebar({ onWidthChange, width: 400 }));
    const edge = screen.getByRole('separator');
    expect(edge.getAttribute('aria-valuenow')).toBe('384');
    expect(edge.getAttribute('aria-valuemax')).toBe('384');
    fireEvent.keyDown(edge, { key: 'ArrowLeft' });
    fireEvent.keyDown(edge, { key: 'End' });
    expect(onWidthChange.mock.calls).toEqual([[368], [384]]);
  });
});
