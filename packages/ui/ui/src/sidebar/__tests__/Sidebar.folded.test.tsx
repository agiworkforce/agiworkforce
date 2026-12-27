import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sidebar, type SidebarProps } from '../Sidebar';
import type { SidebarSession } from '../types';

const now = new Date().toISOString();
const chat = (id: string, more: Partial<SidebarSession> = {}): SidebarSession => ({
  id,
  title: `Chat ${id}`,
  updatedAt: now,
  ...more,
});

function sidebar(overrides: Partial<SidebarProps> = {}) {
  return (
    <Sidebar
      sessions={[]}
      collapsed
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleCollapse={vi.fn()}
      {...overrides}
    />
  );
}

afterEach(cleanup);

describe('the folded list', () => {
  it('takes no width and keeps fold where it was, with New chat behind back and forward', () => {
    const { container } = render(sidebar());
    const list = container.querySelector('nav')!;
    expect(list.className).toBe('w-0 shrink-0');
    const row = list.querySelector('[data-folded-list]')!;
    expect(row.className).toContain('start-[var(--agi-window-fold-left,10px)]');
    expect(row.className).toContain('gap-[var(--agi-window-history-width,0px)]');
    cleanup();
    const open = render(sidebar({ collapsed: false }));
    expect(
      open.container.querySelector('[data-sidebar-region="header-first-row"]')!.className,
    ).toContain('ps-[var(--agi-window-fold-left,10px)]');
  });

  it('shows a dot and says how many of its chats need the person', async () => {
    render(
      sidebar({
        sessions: [chat('1', { needsYou: true }), chat('2'), chat('3', { unread: true })],
      }),
    );
    const open = screen.getByRole('button', { name: 'Open list, 1 chat needs you' });
    expect(open.querySelector('[data-testid="list-waiting-dot"]')).not.toBeNull();
    open.focus();
    expect((await screen.findByRole('tooltip')).textContent).toContain(
      'Open list, 1 chat needs you',
    );
  });

  it('counts neither the open chat, whose question is on the page, nor an archived one', () => {
    render(
      sidebar({
        activeSessionId: '1',
        sessions: [
          chat('1', { needsYou: true }),
          chat('2', { needsYou: true, archived: true }),
          chat('3', { unread: true }),
        ],
      }),
    );
    expect(screen.getByRole('button', { name: 'Open list' })).toBeTruthy();
    expect(screen.queryByTestId('list-waiting-dot')).toBeNull();
  });

  it('opens the list and starts a chat', async () => {
    const onToggleCollapse = vi.fn();
    const onNewChat = vi.fn();
    render(sidebar({ onToggleCollapse, onNewChat, sheet: { open: false, id: 'the-sheet' } }));
    const open = screen.getByRole('button', { name: 'Open list' });
    expect(open.getAttribute('aria-expanded')).toBe('false');
    expect(open.getAttribute('aria-controls')).toBe('the-sheet');
    await userEvent.click(open);
    await userEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });
});
