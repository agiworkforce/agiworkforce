import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Sidebar, type SidebarProps } from '../Sidebar';
import type { SidebarProject, SidebarSession } from '../types';

/**
 * What one row in Recents has to be able to say about its conversation:
 * which one it is, which project it belongs to, whether it is the one on
 * screen, whether it is pinned, starred, unread or still running, and how to
 * reach its actions. `Sidebar.runState` and `Sidebar.agiWorkBadge` own the two
 * markers they are named for; this file covers the rest of the row's states.
 */

const now = new Date().toISOString();

const projects: SidebarProject[] = [{ id: 'p1', name: 'Atlas' }];

const base: SidebarSession = { id: 's1', title: 'Quarterly revenue model', updatedAt: now };

function renderRow(session: Partial<SidebarSession> = {}, overrides: Partial<SidebarProps> = {}) {
  const merged = { ...base, ...session };
  const utils = render(
    <Sidebar
      sessions={[merged]}
      projects={projects}
      activeSessionId={overrides.activeSessionId}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePin={vi.fn()}
      onArchive={vi.fn()}
      onShare={vi.fn()}
      onMarkUnread={vi.fn()}
      onMoveToProject={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
      {...overrides}
    />,
  );
  return { ...utils, session: merged };
}

const rowLink = () => screen.getByRole('link', { name: /Quarterly revenue model|Atlas/ });

function openRowMenu(name = 'More options for Quarterly revenue model'): HTMLElement {
  fireEvent.click(screen.getByLabelText(name));
  return screen.getByRole('menu');
}

const itemLabels = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole('menuitem')
    .map((item) => item.textContent?.trim() ?? '');

describe('a Recents row says which conversation it is', () => {
  it('shows the title, and a named placeholder rather than an empty row', () => {
    const { unmount } = renderRow();
    expect(screen.getByText('Quarterly revenue model')).toBeTruthy();
    unmount();

    renderRow({ title: '' });
    expect(screen.getByText('Untitled')).toBeTruthy();
  });

  it('shows the full name with the project and the time on hover', async () => {
    renderRow(
      { projectId: 'p1', updatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString() },
      { onProjectOpen: undefined },
    );
    fireEvent.pointerMove(rowLink(), { pointerType: 'mouse' });
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toBe('Quarterly revenue modelin Atlas, 3 hours ago');
  });

  it('marks the conversation on screen as the current page, not by colour alone', () => {
    const { container } = renderRow({}, { activeSessionId: 's1' });
    const row = rowLink();

    expect(row.getAttribute('aria-current')).toBe('page');
    const shell = container.querySelector('[data-sidebar-session-index]')
      ?.firstElementChild as HTMLElement;
    expect(shell.getAttribute('class')).toContain('bg-[var(--chat-surface-selected)]');
  });

  it('leaves a conversation that is not on screen unmarked', () => {
    renderRow({}, { activeSessionId: 'another' });
    expect(rowLink().getAttribute('aria-current')).toBeNull();
  });

  it('opens a past chat from the recents row', () => {
    const onSelect = vi.fn();
    renderRow({}, { onSelect });
    const row = rowLink();
    expect(row.getAttribute('href')).toBe('/chat/s1');
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('s1');
  });
});

describe('a Recents row says what has been done to the conversation', () => {
  it('draws a starred conversation with its mark and an unstarred one without', () => {
    const { container, unmount } = renderRow({ starred: true });
    const star = container.querySelector('svg.fill-warning-fill');
    expect(star).toBeTruthy();
    expect(star?.getAttribute('class')).toContain('text-warning-text');
    unmount();

    const plain = renderRow();
    expect(plain.container.querySelector('svg.fill-warning-fill')).toBeNull();
  });

  it('offers Unpin on a pinned conversation and Pin on one that is not', () => {
    const { unmount } = renderRow({ pinned: true });
    expect(itemLabels(openRowMenu())).toContain('Unpin');
    unmount();

    renderRow();
    expect(itemLabels(openRowMenu())).toContain('Pin');
  });

  it('weights an unread title more heavily and offers to mark it read again', () => {
    const { unmount } = renderRow({ unread: true });
    expect(screen.getByText('Quarterly revenue model').getAttribute('class')).toContain(
      'font-semibold',
    );
    expect(itemLabels(openRowMenu())).toContain('Mark as read');
    unmount();

    renderRow();
    expect(screen.getByText('Quarterly revenue model').getAttribute('class')).toContain(
      'font-normal',
    );
    expect(itemLabels(openRowMenu())).toContain('Mark as unread');
  });

  it('says unread by weight and in its name, with no mark beside the title', () => {
    renderRow({ unread: true });
    expect(rowLink().getAttribute('aria-label')).toBe('Quarterly revenue model, Unread');
    expect(rowLink().querySelector('[class*="rounded-full"]')).toBeNull();
    expect(rowLink().textContent).toBe('Quarterly revenue model');
  });

  it('reads the project and the time out with the row', () => {
    renderRow({ updatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), projectId: 'p1' });
    const note = document.getElementById(rowLink().getAttribute('aria-describedby')!)!;
    expect(note.textContent).toBe('in Atlas 3 hours ago');
    expect(note.className).toBe('sr-only');
    expect(rowLink().textContent).toBe('Quarterly revenue model');
  });

  it('gives the end of the row to the three dots on hover and on focus', () => {
    renderRow();
    const strip = screen.getByLabelText(/^More options for/).closest('.w-0') as HTMLElement;
    expect(strip.className).toContain('group-hover:w-auto');
    expect(strip.className).toContain('group-focus-within:w-auto');
  });

  it('says that the last answer failed, in words at the end of the row', () => {
    renderRow({ runState: 'failed' });
    expect(within(rowLink()).getByText('Failed')).toBeTruthy();
    expect(rowLink().getAttribute('aria-label')).toBe('Quarterly revenue model, Failed');
  });

  it('says a turn is still running in words, not only with a turning ring', () => {
    renderRow({ runState: 'running' });
    const marker = screen.getByTestId('session-running-s1');
    expect(within(marker).getByText('Running').getAttribute('class')).toContain('sr-only');
  });

  it('says that a chat waits for an answer in words at the end of its row, before that it runs', () => {
    renderRow({ needsYou: true, runState: 'running' });
    const state = screen.getByTestId('session-needs-you-s1');
    expect(state.textContent).toBe('Needs you');
    expect(state.className).toContain('ms-auto');
    expect(state.className).toContain('group-hover:hidden');
    expect(screen.queryByTestId('session-running-s1')).toBeNull();
    expect(rowLink().getAttribute('aria-label')).toBe(
      'Quarterly revenue model, Needs you, Running',
    );
  });

  it('keeps the button of an open menu in its place when the pointer leaves the row', () => {
    renderRow();
    const strip = screen.getByLabelText(/^More options for/).closest('.w-0') as HTMLElement;
    expect(strip).toBeTruthy();
    openRowMenu();
    expect(strip.className).toMatch(/(?:^| )w-auto(?: |$)/);
    expect(strip.className).not.toMatch(/(?:^| )(?:w-0|overflow-hidden|opacity-0)(?: |$)/);
  });

  it('gives every row its own actions trigger, named for that conversation', () => {
    renderRow();
    const trigger = screen.getByLabelText('More options for Quarterly revenue model');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
  });
});

describe('a Recents row can be renamed in place', () => {
  it('replaces the row with a focused, pre-selected field and keeps the old title until it is submitted', () => {
    const onRename = vi.fn();
    renderRow({}, { onRename });

    fireEvent.click(within(openRowMenu()).getByRole('menuitem', { name: 'Rename' }));

    const field = screen.getByDisplayValue('Quarterly revenue model') as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    expect(screen.queryByRole('link')).toBeNull();
    expect(onRename).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'Revenue model v2' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onRename).toHaveBeenCalledWith('s1', 'Revenue model v2');
  });

  it('does not ask the host to rename a conversation to what it is already called', () => {
    const onRename = vi.fn();
    renderRow({}, { onRename });

    fireEvent.click(within(openRowMenu()).getByRole('menuitem', { name: 'Rename' }));
    fireEvent.keyDown(screen.getByDisplayValue('Quarterly revenue model'), { key: 'Enter' });

    expect(onRename).not.toHaveBeenCalled();
    expect(rowLink()).toBeTruthy();
  });
});

describe('renaming a row', () => {
  it('stops at the name limit and says what it is', () => {
    renderRow({ titleMaxLength: 25 });
    fireEvent.doubleClick(screen.getByRole('link', { name: /Quarterly revenue model/ }));
    const field = screen.getByRole('textbox', { name: 'Chat name' });

    expect(field.getAttribute('maxlength')).toBe('25');
    expect(screen.queryByText('A name can hold 25 characters.')).toBeNull();

    fireEvent.change(field, { target: { value: 'n'.repeat(25) } });

    expect(screen.getByText('A name can hold 25 characters.')).toBeDefined();
  });
});
