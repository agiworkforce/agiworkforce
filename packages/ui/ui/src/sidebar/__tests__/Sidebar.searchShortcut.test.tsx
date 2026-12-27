import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Sidebar, newChatShortcutLabel, openSearchShortcutLabel } from '../Sidebar';
import { OPEN_SEARCH_SHORTCUT } from '../searchShortcut';

afterEach(() => {
  cleanup();
});

function renderSidebar() {
  return render(
    <Sidebar
      sessions={[]}
      mode="cloud"
      collapsed={false}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleCollapse={vi.fn()}
    />,
  );
}

// The row used to carry no badge because the binding it would have advertised,
// Cmd/Ctrl+K, is taken by the command palette in the capture phase.
describe('sidebar search row advertises the binding that opens it', () => {
  it('shows the keys at the end of the row, on hover and on focus only', () => {
    renderSidebar();
    for (const [name, keys] of [
      ['Search', openSearchShortcutLabel()],
      ['New chat', newChatShortcutLabel()],
    ] as const) {
      const shown = screen.getByRole('button', { name }).querySelector('kbd');
      expect(shown?.textContent).toBe(keys);
      expect(shown?.className.split(' ')).toEqual(
        expect.arrayContaining([
          'hidden',
          'group-hover/row:inline',
          'group-focus-visible/row:inline',
        ]),
      );
    }
  });

  it('never advertises a bare Cmd/Ctrl+K', () => {
    expect(openSearchShortcutLabel(true)).toBe('⇧⌘F');
    expect(openSearchShortcutLabel(false)).toBe('Shift+Ctrl+F');
    expect(OPEN_SEARCH_SHORTCUT.key).not.toBe('K');
    expect(OPEN_SEARCH_SHORTCUT.shift).toBe(true);
  });
});
