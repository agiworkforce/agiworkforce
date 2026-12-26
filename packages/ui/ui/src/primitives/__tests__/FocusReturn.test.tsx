import * as React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AlertDialog, AlertDialogContent, AlertDialogTitle } from '../AlertDialog';
import { useConfirmAction } from '../ConfirmAction';
import { Dialog, DialogContent, DialogTitle } from '../Dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../DropdownMenu';
import { Sheet, SheetContent, SheetTitle } from '../Sheet';
import { useMenuKeyboard } from '../useMenuKeyboard';

afterEach(cleanup);

const WINDOWS = {
  dialog: ({ open, onClose }: { open: boolean; onClose: () => void }) => (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogTitle>Details</DialogTitle>
        <input aria-label="Name" />
      </DialogContent>
    </Dialog>
  ),
  sheet: ({ open, onClose }: { open: boolean; onClose: () => void }) => (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent>
        <SheetTitle>Details</SheetTitle>
        <input aria-label="Name" />
      </SheetContent>
    </Sheet>
  ),
  'alert dialog': ({ open, onClose }: { open: boolean; onClose: () => void }) => (
    <AlertDialog open={open} onOpenChange={onClose}>
      <AlertDialogContent>
        <AlertDialogTitle>Details</AlertDialogTitle>
        <input aria-label="Name" />
      </AlertDialogContent>
    </AlertDialog>
  ),
};

function DropdownHarness({ kind }: { kind: keyof typeof WINDOWS }) {
  const [open, setOpen] = React.useState(false);
  const Window = WINDOWS[kind];
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>Options</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}>Edit details</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onSelect={() => setOpen(true)}>Edit more</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
      <Window open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function PanelHarness({ children }: { children: (open: () => void) => React.ReactNode }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement>(null);
  useMenuKeyboard({ open: menuOpen, onClose: () => setMenuOpen(false), panelRef });
  return (
    <>
      <button type="button" onClick={() => setMenuOpen(true)}>
        Options
      </button>
      {menuOpen && (
        <div ref={panelRef} role="menu" aria-label="Options menu">
          {children(() => {
            setMenuOpen(false);
            setOpen(true);
          })}
        </div>
      )}
      <WINDOWS.dialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

async function closeWindow() {
  fireEvent.keyDown(await screen.findByRole('textbox', { name: 'Name' }), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByText('Details')).toBeNull());
}

async function expectFocusOn(name: string) {
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name })));
}

describe('focus after a window opened from a menu line closes', () => {
  it.each(Object.keys(WINDOWS) as (keyof typeof WINDOWS)[])(
    'returns to the button of the menu after a %s',
    async (kind) => {
      render(<DropdownHarness kind={kind} />);
      const button = screen.getByRole('button', { name: 'Options' });
      button.focus();
      fireEvent.keyDown(button, { key: 'Enter' });
      const line = await screen.findByRole('menuitem', { name: 'Edit details' });
      line.focus();
      fireEvent.click(line);
      await closeWindow();
      await expectFocusOn('Options');
    },
  );

  it('returns to the button of the menu from a line of its submenu', async () => {
    render(<DropdownHarness kind="dialog" />);
    const button = screen.getByRole('button', { name: 'Options' });
    fireEvent.keyDown(button, { key: 'Enter' });
    const more = await screen.findByRole('menuitem', { name: 'More' });
    more.focus();
    fireEvent.keyDown(more, { key: 'ArrowRight' });
    const line = await screen.findByRole('menuitem', { name: 'Edit more' });
    line.focus();
    fireEvent.click(line);
    await closeWindow();
    await expectFocusOn('Options');
  });

  it('returns to what held focus before a panel that names no button', async () => {
    render(
      <PanelHarness>
        {(openWindow) => (
          <>
            <button type="button" role="menuitem">
              First
            </button>
            <button type="button" role="menuitem" onClick={openWindow}>
              Edit details
            </button>
          </>
        )}
      </PanelHarness>,
    );
    const button = screen.getByRole('button', { name: 'Options' });
    button.focus();
    fireEvent.click(button);
    const line = await screen.findByRole('menuitem', { name: 'Edit details' });
    line.focus();
    fireEvent.click(line);
    await closeWindow();
    await expectFocusOn('Options');
  });

  it('returns a confirmation to the button of the menu it was asked from', async () => {
    function Harness() {
      const { confirm, dialog } = useConfirmAction();
      return (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger>Options</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onSelect={() =>
                  confirm({ title: 'Delete it?', description: 'It is gone.', onConfirm: () => {} })
                }
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {dialog}
        </>
      );
    }
    render(<Harness />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Options' }), { key: 'Enter' });
    const line = await screen.findByRole('menuitem', { name: 'Delete' });
    line.focus();
    fireEvent.click(line);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await expectFocusOn('Options');
  });

  it('does not reach for an earlier menu when nothing held focus', async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <DropdownHarness kind="sheet" />
          <button type="button" onClick={() => setOpen(true)}>
            Settings
          </button>
          <WINDOWS.dialog open={open} onClose={() => setOpen(false)} />
        </>
      );
    }
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Options' });
    fireEvent.keyDown(button, { key: 'Enter' });
    const line = await screen.findByRole('menuitem', { name: 'Edit details' });
    line.focus();
    fireEvent.keyDown(line, { key: 'Escape' });
    await expectFocusOn('Options');
    button.blur();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await closeWindow();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(document.body);
  });
});
