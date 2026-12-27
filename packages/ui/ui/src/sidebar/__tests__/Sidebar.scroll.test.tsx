import { expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { Sidebar } from '../Sidebar';

const openList = (collapsed = false) => {
  const page = render(
    <Sidebar
      sessions={[{ id: 's1', title: 'Loose chat', updatedAt: new Date().toISOString() }]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleCollapse={vi.fn()}
      collapsed={collapsed}
    />,
  );
  return {
    ...page,
    list: page.container.querySelector('[data-sidebar-region="list"]') as HTMLElement,
  };
};

it('stays where the person scrolled it when the next page builds it anew', () => {
  const first = openList();
  first.list.scrollTop = 180;
  fireEvent.scroll(first.list);
  first.unmount();

  openList(true).unmount();

  expect(openList().list.scrollTop).toBe(180);
});
