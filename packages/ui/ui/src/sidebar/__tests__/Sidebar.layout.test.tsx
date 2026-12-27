import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import { Sidebar, openSearchAriaKeyShortcuts, openSearchShortcutLabel } from '../Sidebar';

const ROOT_SELECTOR = 'nav[style*="width"]';

function renderSidebar() {
  return render(
    <Sidebar
      sessions={[]}
      mode="cloud"
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
}

describe('Sidebar root layout', () => {
  it('declares its own inset so a narrow container cannot push it off-canvas', () => {
    const { container } = renderSidebar();
    const root = container.querySelector(ROOT_SELECTOR);

    // The root is positioned only so its descendants can anchor to it. Without
    // an explicit inset a narrow container resolved its inline end to 100% and
    // moved the whole sidebar exactly one container-width to the left, which is
    // what left the mobile navigation drawer rendering as an empty panel.
    expect(root?.className).toContain('relative');
    expect(root?.className).toContain('inset-auto');
  });

  it('offers Search in words under New chat', () => {
    const onOpenSearch = vi.fn();
    const { container } = render(
      <Sidebar
        sessions={[]}
        mode="cloud"
        onNewChat={vi.fn()}
        onOpenSearch={onOpenSearch}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const header = container.querySelector('[data-sidebar-region="header"]') as HTMLElement;
    const search = within(header).getByRole('button', { name: 'Search' });
    const newChat = within(header).getByRole('button', { name: 'New chat' });

    expect(search.textContent).toBe('Search');
    expect(newChat.textContent).toBe('New chat');
    expect(search.getAttribute('aria-keyshortcuts')).toBe(openSearchAriaKeyShortcuts());
    expect(newChat.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.className).toBe(newChat.className);
    expect(newChat.className).not.toMatch(/(?<![\w:-])(?:bg|border)-/);
    expect(screen.queryByText(openSearchShortcutLabel())).toBeNull();

    fireEvent.click(search);
    expect(onOpenSearch).toHaveBeenCalledTimes(1);
  });

  it('names the binding that opens Search in its label helpers', () => {
    expect(openSearchShortcutLabel(true)).toBe('⇧⌘F');
    expect(openSearchShortcutLabel(false)).toBe('Shift+Ctrl+F');
    expect(openSearchAriaKeyShortcuts(true)).toBe('Meta+Shift+F');
    expect(openSearchAriaKeyShortcuts(false)).toBe('Control+Shift+F');
    expect(openSearchAriaKeyShortcuts(null)).toBe('Meta+Shift+F Control+Shift+F');
  });

  it('transitions only its width, not every animatable property', () => {
    const { container } = renderSidebar();
    const root = container.querySelector(ROOT_SELECTOR);

    expect(root?.className).toContain('transition-[width]');
    expect(root?.className).not.toContain('transition-all');
  });
});
