import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '../../primitives/Dialog';
import { Sidebar } from '../Sidebar';
import type { SidebarSession } from '../types';

const now = new Date().toISOString();
const sessions: SidebarSession[] = [
  { id: 's1', title: 'First thread', updatedAt: now },
  { id: 's2', title: 'Second thread', updatedAt: now },
];

const onSelect = vi.fn();
afterEach(() => onSelect.mockReset());

function sidebar() {
  return (
    <Sidebar
      sessions={sessions}
      projects={[]}
      navItems={[]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onToggleCollapse={vi.fn()}
      onSelect={onSelect}
      onRename={vi.fn()}
      onDelete={vi.fn()}
    />
  );
}

const styleList = (
  <select aria-label="Response style">
    <option>Default</option>
    <option>Short</option>
  </select>
);

function dialog(children: ReactNode) {
  return (
    <Dialog open>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Settings</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function focusedRow(): string | null {
  return (
    document.activeElement
      ?.closest('[data-sidebar-session-index]')
      ?.getAttribute('data-sidebar-session-index') ?? null
  );
}

describe('the keys of the chat list', () => {
  it('walk the chats and open one while nothing else wants them', () => {
    render(sidebar());

    expect(fireEvent.keyDown(document.body, { key: 'ArrowDown' })).toBe(false);
    expect(focusedRow()).toBe('0');
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('s1');
  });

  it('leave a list box on the page its own arrow keys', () => {
    render(
      <>
        {sidebar()}
        {styleList}
      </>,
    );
    const list = screen.getByRole('combobox', { name: 'Response style' });
    list.focus();

    expect(fireEvent.keyDown(list, { key: 'ArrowDown' })).toBe(true);
    expect(document.activeElement).toBe(list);
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('do nothing behind an open dialog, whatever has the focus in it', () => {
    render(
      <>
        {sidebar()}
        {dialog(<button type="button">Save</button>)}
      </>,
    );
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();

    for (const key of ['ArrowDown', 'ArrowUp', 'Enter']) {
      expect(fireEvent.keyDown(save, { key })).toBe(true);
    }
    expect(document.activeElement).toBe(save);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('leave a key alone that another control has already used', () => {
    render(
      <>
        {sidebar()}
        <div role="tablist" tabIndex={0} onKeyDown={(event) => event.preventDefault()} />
      </>,
    );
    const tabs = screen.getByRole('tablist');
    tabs.focus();

    fireEvent.keyDown(tabs, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tabs);
  });

  it('still work when the list itself is inside the open dialog, as in a phone drawer', () => {
    render(dialog(sidebar()));

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowDown' });
    expect(focusedRow()).toBe('0');
  });
});
