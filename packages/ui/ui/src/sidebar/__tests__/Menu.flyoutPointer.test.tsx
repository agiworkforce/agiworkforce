import type React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent, within } from '@testing-library/react';

import { Menu, MenuItem, MenuSubmenu } from '../Menu';
import { Sidebar, type SidebarProps } from '../Sidebar';
import type { SidebarProject, SidebarSession } from '../types';

/**
 * A browser delivers pointerdown, mousedown, pointerup, mouseup and only then
 * click. The flyout is portalled outside the parent panel, so a bare
 * `fireEvent.click` skipped the one event the parent's outside-press handler
 * listens for and could not see the menu close under the press.
 */
function press(element: Element) {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

function renderMenuWithFlyout(onPick: (name: string) => void) {
  return render(
    <>
      <Menu trigger={({ toggle }) => <button onClick={toggle}>Open menu</button>}>
        {({ close }) => (
          <>
            <MenuItem onSelect={() => onPick('Rename')} close={close}>
              Rename
            </MenuItem>
            <MenuSubmenu label="Move to project">
              <MenuItem onSelect={() => onPick('Alpha')} close={close}>
                Alpha
              </MenuItem>
              <MenuItem onSelect={() => onPick('Remove from project')} close={close}>
                Remove from project
              </MenuItem>
            </MenuSubmenu>
          </>
        )}
      </Menu>
      <Menu trigger={({ toggle }) => <button onClick={toggle}>Other menu</button>}>
        {({ close }) => (
          <MenuItem onSelect={() => onPick('Other item')} close={close}>
            Other item
          </MenuItem>
        )}
      </Menu>
      <button type="button">Outside</button>
    </>,
  );
}

function openFlyout() {
  press(screen.getByRole('button', { name: 'Open menu' }));
  const parent = screen.getByRole('menu');
  press(within(parent).getByRole('menuitem', { name: 'Move to project' }));
  return { parent, flyout: screen.getByRole('menu', { name: 'Move to project' }) };
}

describe('MenuSubmenu under a real pointer sequence', () => {
  it('runs a flyout item when it is pressed and released', () => {
    const onPick = vi.fn();
    renderMenuWithFlyout(onPick);
    const { flyout } = openFlyout();

    press(within(flyout).getByRole('menuitem', { name: 'Remove from project' }));

    expect(onPick).toHaveBeenCalledWith('Remove from project');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('keeps both panels open while the press is still down on a flyout item', () => {
    renderMenuWithFlyout(vi.fn());
    const { flyout } = openFlyout();

    fireEvent.pointerDown(within(flyout).getByRole('menuitem', { name: 'Alpha' }));

    expect(screen.getByRole('menu', { name: 'Move to project' })).toBeTruthy();
    expect(screen.getAllByRole('menu')).toHaveLength(2);
  });

  it('still closes the menu and its flyout on a press outside both', () => {
    const onPick = vi.fn();
    renderMenuWithFlyout(onPick);
    openFlyout();

    press(screen.getByRole('button', { name: 'Outside' }));

    expect(screen.queryByRole('menu')).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('closes when the press lands in an unrelated menu, not one of its own flyouts', () => {
    renderMenuWithFlyout(vi.fn());
    openFlyout();
    // Enter on a focused trigger activates it with a click and no pointerdown,
    // which is how two menus end up open together.
    fireEvent.click(screen.getByRole('button', { name: 'Other menu' }));
    const other = screen.getByRole('menuitem', { name: 'Other item' }).closest('[role="menu"]');
    expect(other).not.toBeNull();
    expect(screen.getByRole('menu', { name: 'Move to project' })).toBeTruthy();

    fireEvent.pointerDown(other as Element);

    expect(screen.queryByRole('menu', { name: 'Move to project' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBeNull();
  });

  it('opens on a tap and stays open through the emulated mouse events that follow it', () => {
    vi.useFakeTimers();
    try {
      renderMenuWithFlyout(vi.fn());
      press(screen.getByRole('button', { name: 'Open menu' }));
      const trigger = screen.getByRole('menuitem', { name: 'Move to project' });

      // The order Chrome produced for a tap in the live run: touch pointer
      // events, then the emulated mouse events, then a mouse leave once the
      // finger is gone.
      fireEvent.pointerOver(trigger, { pointerType: 'touch' });
      fireEvent.pointerDown(trigger, { pointerType: 'touch' });
      fireEvent.pointerUp(trigger, { pointerType: 'touch' });
      fireEvent.pointerOut(trigger, { pointerType: 'touch', relatedTarget: document.body });
      fireEvent.mouseOver(trigger);
      fireEvent.mouseDown(trigger);
      fireEvent.mouseUp(trigger);
      fireEvent.click(trigger);
      fireEvent.mouseOut(trigger, { relatedTarget: document.body });
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(screen.getByRole('menu', { name: 'Move to project' })).toBeTruthy();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens on mouse hover, survives the press that follows, and closes when the mouse leaves', () => {
    vi.useFakeTimers();
    try {
      renderMenuWithFlyout(vi.fn());
      press(screen.getByRole('button', { name: 'Open menu' }));
      const trigger = screen.getByRole('menuitem', { name: 'Move to project' });

      fireEvent.pointerOver(trigger, { pointerType: 'mouse' });
      expect(screen.getByRole('menu', { name: 'Move to project' })).toBeTruthy();
      press(trigger);
      expect(screen.getByRole('menu', { name: 'Move to project' })).toBeTruthy();

      fireEvent.pointerOut(trigger, { pointerType: 'mouse', relatedTarget: document.body });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.queryByRole('menu', { name: 'Move to project' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes pointer events back from a modal layer that turned them off on the body', () => {
    renderMenuWithFlyout(vi.fn());
    const { flyout } = openFlyout();

    expect(flyout.className).toContain('pointer-events-auto');
  });
});

function renderInModalLayer(layerStyle?: React.CSSProperties) {
  return render(
    <div role="dialog" aria-modal="true" data-testid="layer" style={layerStyle}>
      <Menu trigger={({ toggle }) => <button onClick={toggle}>Open menu</button>}>
        {({ close }) => (
          <MenuSubmenu label="Move to project">
            <MenuItem onSelect={close} close={close}>
              Alpha
            </MenuItem>
          </MenuSubmenu>
        )}
      </Menu>
    </div>,
  );
}

describe('Menu inside a modal layer', () => {
  it('portals the panel and its flyout into the layer, where its focus trap lets focus in', () => {
    renderInModalLayer();
    const { parent, flyout } = openFlyout();
    const layer = screen.getByTestId('layer');

    expect(layer.contains(parent)).toBe(true);
    expect(layer.contains(flyout)).toBe(true);
  });

  it.each([
    ['a transform', { transform: 'translate(-50%, -50%)' }],
    ['the standalone translate property Tailwind 4 centres with', { translate: '-50% -50%' }],
  ])('falls back to the body when %s would re-anchor a fixed panel', (_, layerStyle) => {
    renderInModalLayer(layerStyle as React.CSSProperties);
    const { parent, flyout } = openFlyout();
    const layer = screen.getByTestId('layer');

    expect(layer.contains(parent)).toBe(false);
    expect(parent.parentElement).toBe(document.body);
    expect(flyout.parentElement).toBe(document.body);
  });
});

const projects: SidebarProject[] = [
  { id: 'p1', name: 'Website Redesign' },
  { id: 'p2', name: 'Mobile App' },
];

const sessions: SidebarSession[] = [
  {
    id: 'filed',
    title: 'Filed chat',
    projectId: 'p1',
    updatedAt: new Date().toISOString(),
  },
  { id: 'loose', title: 'Loose chat', updatedAt: new Date().toISOString() },
];

function renderSidebar(overrides: Partial<SidebarProps> = {}) {
  return render(
    <Sidebar
      sessions={sessions}
      projects={projects}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePin={vi.fn()}
      onArchive={vi.fn()}
      onMoveToProject={vi.fn()}
      onProjectOpen={vi.fn()}
      onProjectNewChat={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
      {...overrides}
    />,
  );
}

describe('chat rows nested under a project (By project layout)', () => {
  it('carry the same row menu as Recents rows', () => {
    renderSidebar();
    press(screen.getByRole('button', { name: 'Website Redesign', expanded: false }));

    const link = screen.getByRole('link', { name: 'Filed chat' });
    expect(link.getAttribute('href')).toBe('/chat/filed');
    press(screen.getByRole('button', { name: 'More options for Filed chat' }));
    const menu = screen.getByRole('menu');
    const labels = within(menu)
      .getAllByRole('menuitem')
      .map((el) => el.textContent?.trim());
    expect(labels).toEqual(['Rename', 'Pin', 'Move to project', 'Archive', 'Delete']);
  });

  it('remove a nested chat from its project with a pointer press in the flyout', () => {
    const onMoveToProject = vi.fn();
    renderSidebar({ onMoveToProject });
    press(screen.getByRole('button', { name: 'Website Redesign', expanded: false }));
    press(screen.getByRole('button', { name: 'More options for Filed chat' }));
    press(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Move to project' }));
    const flyout = screen.getByRole('menu', { name: 'Move to project' });

    press(within(flyout).getByRole('menuitem', { name: 'Remove from project' }));

    expect(onMoveToProject).toHaveBeenCalledWith('filed', null);
  });

  it('open the chat when the nested row itself is clicked', () => {
    const onSelect = vi.fn();
    renderSidebar({ onSelect });
    press(screen.getByRole('button', { name: 'Website Redesign', expanded: false }));

    press(screen.getByRole('link', { name: 'Filed chat' }));

    expect(onSelect).toHaveBeenCalledWith('filed');
  });
});

describe('Enter on a row menu button', () => {
  it('leaves the keystroke to the button instead of opening the chat', () => {
    const onSelect = vi.fn();
    renderSidebar({ onSelect });
    const more = screen.getByRole('button', { name: 'More options for Loose chat' });
    more.focus();
    fireEvent.focus(more);

    const notCancelled = fireEvent.keyDown(more, { key: 'Enter' });

    expect(onSelect).not.toHaveBeenCalled();
    expect(notCancelled).toBe(true);
  });
});
