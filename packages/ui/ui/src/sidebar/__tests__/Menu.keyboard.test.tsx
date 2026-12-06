import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { Menu, MenuItem, MenuSubmenu } from '../Menu';

function renderMenu() {
  return render(
    <Menu trigger={({ toggle }) => <button onClick={toggle}>Open menu</button>}>
      {({ close }) => (
        <>
          <MenuItem onSelect={close} close={close}>
            First
          </MenuItem>
          <MenuItem onSelect={close} close={close}>
            Second
          </MenuItem>
          <MenuItem onSelect={close} close={close}>
            Third
          </MenuItem>
        </>
      )}
    </Menu>,
  );
}

/**
 * `role="menu"` promises the WAI-ARIA menu keyboard pattern. Without it a
 * keyboard user opens this menu and reaches nothing inside it.
 */
describe('Menu keyboard pattern', () => {
  it('moves focus into the menu on open', async () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    await waitFor(() => expect(document.activeElement?.textContent).toBe('First'));
  });

  it('cycles with ArrowDown and ArrowUp, and jumps with Home/End', async () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = await screen.findByRole('menu');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('First'));

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Second');

    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('First');

    // Wraps rather than dead-ending at the edge.
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('Third');

    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement?.textContent).toBe('First');

    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement?.textContent).toBe('Third');
  });

  it('returns focus to the trigger on Escape', async () => {
    renderMenu();
    const trigger = screen.getByRole('button', { name: 'Open menu' });
    fireEvent.click(trigger);
    await screen.findByRole('menu');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});

function renderMenuWithSubmenu() {
  return render(
    <Menu trigger={({ toggle }) => <button onClick={toggle}>Open menu</button>}>
      {({ close }) => (
        <>
          <MenuItem onSelect={close} close={close}>
            Share
          </MenuItem>
          <MenuSubmenu label="Move to project">
            <MenuItem onSelect={close} close={close}>
              Alpha
            </MenuItem>
            <MenuItem onSelect={close} close={close}>
              Beta
            </MenuItem>
            <MenuItem onSelect={close} close={close}>
              Gamma
            </MenuItem>
          </MenuSubmenu>
          <MenuItem onSelect={close} close={close}>
            Delete
          </MenuItem>
        </>
      )}
    </Menu>,
  );
}

async function openSubmenu() {
  fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
  await screen.findByRole('menu');
  const submenuTrigger = screen.getByRole('menuitem', { name: 'Move to project' });
  submenuTrigger.focus();
  fireEvent.keyDown(submenuTrigger, { key: 'ArrowRight' });
  const submenu = await screen.findByRole('menu', { name: 'Move to project' });
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Alpha'));
  return { submenuTrigger, submenu };
}

describe('MenuSubmenu keyboard pattern', () => {
  it('opens on ArrowRight from its trigger and focuses the first item', async () => {
    renderMenuWithSubmenu();
    const { submenuTrigger } = await openSubmenu();
    expect(submenuTrigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps arrows, Home and End inside the open submenu', async () => {
    renderMenuWithSubmenu();
    const { submenu } = await openSubmenu();

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Beta');

    fireEvent.keyDown(document.activeElement as Element, { key: 'End' });
    expect(document.activeElement?.textContent).toBe('Gamma');

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Alpha');

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('Gamma');

    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
    expect(document.activeElement?.textContent).toBe('Alpha');
    expect(submenu.contains(document.activeElement)).toBe(true);
  });

  it('closes on ArrowLeft and returns focus to its trigger, leaving the parent open', async () => {
    renderMenuWithSubmenu();
    const { submenuTrigger } = await openSubmenu();

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Move to project' })).toBeNull());
    expect(document.activeElement).toBe(submenuTrigger);
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('closes only the submenu on Escape, then the parent on the next Escape', async () => {
    renderMenuWithSubmenu();
    const { submenuTrigger } = await openSubmenu();

    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Move to project' })).toBeNull());
    expect(document.activeElement).toBe(submenuTrigger);
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open menu' }));
  });

  it('closes the whole menu on Tab', async () => {
    renderMenuWithSubmenu();
    await openSubmenu();

    fireEvent.keyDown(document.activeElement as Element, { key: 'Tab' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('still lets the parent menu navigate once the submenu is closed', async () => {
    renderMenuWithSubmenu();
    const { submenuTrigger } = await openSubmenu();
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    await waitFor(() => expect(document.activeElement).toBe(submenuTrigger));

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Delete');
  });
});
