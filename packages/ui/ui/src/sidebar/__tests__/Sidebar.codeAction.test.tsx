import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Sidebar } from '../Sidebar';

// The Code surface owns its own left column, so it left the app rail. The one
// control that reaches it from every other surface is the Home/Code switch
// at the top right of the list, and it has to survive both sidebar widths. A caller with no Code
// destination (desktop, the extension) passes no handler and gets no button,
// rather than a control that navigates nowhere.
afterEach(() => {
  cleanup();
});

function renderSidebar(props: { collapsed?: boolean; onOpenCode?: () => void }) {
  return render(
    <Sidebar
      sessions={[]}
      mode="cloud"
      collapsed={props.collapsed ?? false}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleCollapse={vi.fn()}
      {...(props.onOpenCode ? { onOpenCode: props.onOpenCode } : {})}
    />,
  );
}

describe('sidebar Code control', () => {
  it('has Home and Code as two marks at the end of the first row, Home selected', () => {
    const onOpenCode = vi.fn();
    renderSidebar({ onOpenCode });

    const group = screen.getByRole('group', { name: 'Switch between Home and Code' });
    const home = screen.getByRole('button', { name: 'Home' });
    const code = screen.getByRole('button', { name: 'Code' });
    const newChat = screen.getByRole('button', { name: 'New chat' });

    expect(home.parentElement).toBe(group);
    expect(code.parentElement).toBe(group);
    expect(home.getAttribute('aria-current')).toBe('page');
    expect(code.getAttribute('aria-current')).toBeNull();
    expect(group.compareDocumentPosition(newChat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const row = group.closest('[data-sidebar-region="header-first-row"]');
    expect(row?.lastElementChild).toBe(group);
    expect(document.querySelectorAll('[data-sidebar-region="header-first-row"]')).toHaveLength(1);

    code.click();
    expect(onOpenCode).toHaveBeenCalledTimes(1);
  });

  // AGI Code draws the same switch on its side: 32 by 24 each, 2 between, 10 from the edge.
  it('has the measures AGI Code uses and no box around it', () => {
    renderSidebar({ onOpenCode: vi.fn() });
    const group = screen.getByRole('group', { name: 'Switch between Home and Code' });
    expect(group.className).toContain('gap-0.5');
    expect(group.closest('[data-sidebar-region="header-first-row"]')?.className).toContain(
      'px-2.5',
    );
    expect(group.className).not.toMatch(/border|bg-|rounded|shadow/);
    for (const segment of screen.getAllByRole('button', { name: /^(Home|Code)$/ }))
      expect(segment.className.split(' ')).toEqual(
        expect.arrayContaining(['h-6', 'w-8', 'rounded-md']),
      );
  });

  it('stands after what the app puts in the first row', () => {
    render(
      <Sidebar
        sessions={[]}
        headerSlot={<a href="/chat">Brand</a>}
        onNewChat={vi.fn()}
        onOpenSearch={vi.fn()}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onOpenCode={vi.fn()}
      />,
    );
    const group = screen.getByRole('group', { name: 'Switch between Home and Code' });
    const row = screen.getByText('Brand').closest('[data-sidebar-region="header-first-row"]');
    expect(row?.lastElementChild).toBe(group);
  });

  it('takes Home to the composer home through the host new-chat handler', () => {
    const onNewChat = vi.fn();
    render(
      <Sidebar
        sessions={[]}
        onNewChat={onNewChat}
        onOpenSearch={vi.fn()}
        onSelect={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onOpenCode={vi.fn()}
      />,
    );

    screen.getByRole('button', { name: 'Home' }).click();
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });

  it('renders in the collapsed icon rail, immediately after New chat', () => {
    const onOpenCode = vi.fn();
    renderSidebar({ collapsed: true, onOpenCode });

    const code = screen.getByRole('button', { name: 'Code' });
    const newChat = screen.getByRole('button', { name: 'New chat' });
    const search = screen.getByRole('button', { name: 'Search' });

    expect(newChat.compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(code.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    code.click();
    expect(onOpenCode).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when the surface has no Code destination', () => {
    renderSidebar({});
    expect(screen.queryByRole('button', { name: 'Code' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Switch between Home and Code' })).toBeNull();

    cleanup();

    renderSidebar({ collapsed: true });
    expect(screen.queryByRole('button', { name: 'Code' })).toBeNull();
  });
});
