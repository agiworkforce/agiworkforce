import { createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { Globe, LibraryBig } from '@agiworkforce/icons';
import { describe, expect, it, vi } from 'vitest';
import { Sidebar, SidebarPageRow } from '../Sidebar';
import type { SidebarNavItem } from '../types';

function list(overrides: Partial<SidebarNavItem> = {}) {
  const library = vi.fn();
  render(
    <Sidebar
      sessions={[]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onToggleNavPin={vi.fn()}
      navMoreOpen
      navItems={[
        {
          id: 'library',
          label: 'Library',
          icon: LibraryBig,
          href: '/chat/library',
          onClick: library,
          ...overrides,
        },
        {
          id: 'sites',
          label: 'Sites',
          icon: Globe,
          href: '/chat/sites',
          onClick: vi.fn(),
          group: 'more',
          badge: 2,
        },
      ]}
    />,
  );
  return library;
}

const press = (row: HTMLElement, init: MouseEventInit = {}) => {
  const event = createEvent.click(row, { button: 0, ...init });
  fireEvent(row, event);
  return event;
};

describe('a row of the list that leads to a page', () => {
  it('is a link to that page, and a plain press goes there the way the host goes', () => {
    const library = list();
    const row = screen.getByRole('link', { name: 'Library' });
    expect(row.getAttribute('href')).toBe('/chat/library');
    expect(press(row).defaultPrevented).toBe(true);
    expect(library).toHaveBeenCalledTimes(1);
  });

  it.each([{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }])(
    'leaves a press with %o to the browser, which opens a tab or a window of its own',
    (init) => {
      const library = list();
      expect(press(screen.getByRole('link', { name: 'Library' }), init).defaultPrevented).toBe(
        false,
      );
      expect(library).not.toHaveBeenCalled();
    },
  );

  it('keeps its number, its place among the rows of More and its pin after it', () => {
    list();
    const more = document.getElementById(
      screen.getByRole('button', { name: 'More' }).getAttribute('aria-controls')!,
    )!;
    const row = within(more).getByRole('link', { name: /Sites/ });
    const stops = Array.from(more.querySelectorAll<HTMLElement>('a[href], button'));
    expect(stops.map((stop) => stop.getAttribute('aria-label') ?? stop.textContent)).toEqual([
      'Sites2',
      'Pin Sites',
    ]);
    expect(row.className).toBe(screen.getByRole('link', { name: 'Library' }).className);
  });

  it('says which page is open', () => {
    list({ isActive: true });
    expect(screen.getByRole('link', { name: 'Library' }).getAttribute('aria-current')).toBe('page');
  });

  it('is a link in a list a page draws itself, such as the one of Code', () => {
    const onOpen = vi.fn();
    render(
      <SidebarPageRow icon={LibraryBig} label="Artifacts" href="/chat/library" onOpen={onOpen} />,
    );
    const row = screen.getByRole('link', { name: 'Artifacts' });
    press(row, { ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
    press(row);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
