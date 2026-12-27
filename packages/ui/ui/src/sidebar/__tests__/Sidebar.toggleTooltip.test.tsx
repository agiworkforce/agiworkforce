import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { toggleSidebarAriaKeyShortcuts, toggleSidebarShortcutLabel } from '../SidebarHead';
import { Sidebar } from '../Sidebar';
import { TOGGLE_SIDEBAR_SHORTCUT } from '../searchShortcut';

afterEach(() => {
  cleanup();
});

function renderSidebar(collapsed: boolean) {
  return render(
    <Sidebar
      sessions={[]}
      mode="cloud"
      collapsed={collapsed}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleCollapse={vi.fn()}
    />,
  );
}

async function hoverToggle(name: string) {
  const toggle = screen.getByRole('button', { name });
  fireEvent.pointerEnter(toggle);
  fireEvent.pointerMove(toggle);
  return { toggle, tooltip: await screen.findByRole('tooltip') };
}

describe('sidebar toggle names its shortcut', () => {
  it.each([
    ['Close list', false],
    ['Open list', true],
  ])('shows the chord beside %s', async (label, collapsed) => {
    renderSidebar(collapsed);

    const { toggle, tooltip } = await hoverToggle(label);

    expect(tooltip.textContent).toContain(label);
    expect(tooltip.textContent).toContain(toggleSidebarShortcutLabel());
    expect(toggle.getAttribute('aria-keyshortcuts')).toBe(toggleSidebarAriaKeyShortcuts());
  });

  it('opens it on keyboard focus too', async () => {
    renderSidebar(false);

    act(() => screen.getByRole('button', { name: 'Close list' }).focus());

    const tooltip = await screen.findByRole('tooltip');
    expect(within(tooltip).getByText(toggleSidebarShortcutLabel())).toBeTruthy();
  });

  it('formats the chord for each platform', () => {
    expect(TOGGLE_SIDEBAR_SHORTCUT).toEqual({ key: 'B', ctrl: true, meta: true });
    expect(toggleSidebarShortcutLabel(true)).toBe('⌘B');
    expect(toggleSidebarShortcutLabel(false)).toBe('Ctrl+B');
    expect(toggleSidebarAriaKeyShortcuts(true)).toBe('Meta+B');
    expect(toggleSidebarAriaKeyShortcuts(false)).toBe('Control+B');
    expect(toggleSidebarAriaKeyShortcuts(null)).toBe('Meta+B Control+B');
  });

  it('gives New chat of the folded list no shortcut badge', async () => {
    renderSidebar(true);

    const newChat = screen.getByRole('button', { name: 'New chat' });
    fireEvent.pointerEnter(newChat);
    fireEvent.pointerMove(newChat);

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.querySelector('kbd')).toBeNull();
    expect(newChat.hasAttribute('aria-keyshortcuts')).toBe(false);
  });
});
