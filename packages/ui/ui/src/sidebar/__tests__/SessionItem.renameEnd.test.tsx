import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sidebar } from '../Sidebar';
import { FoldedListRow } from '../SidebarHead';
import { endAnsweredRename, endRename } from '../rename-draft';
import type { SidebarSession } from '../types';

const session: SidebarSession = {
  id: 's2',
  title: 'One ledger or two',
  updatedAt: new Date().toISOString(),
};

function List({ folded = false, onRename }: { folded?: boolean; onRename: () => void }) {
  if (folded) return <FoldedListRow onOpen={vi.fn()} />;
  return (
    <Sidebar
      sessions={[session]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onDelete={vi.fn()}
      onSelect={vi.fn()}
      onRename={onRename}
      getSessionHref={(s) => `/chat/${s.id}`}
    />
  );
}

const field = () => screen.queryByRole('textbox', { name: 'Chat name' }) as HTMLInputElement | null;

function writeName(onRename: () => void) {
  const view = render(<List onRename={onRename} />);
  fireEvent.click(screen.getByLabelText(`More options for ${session.title}`));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
  fireEvent.input(field()!, { target: { value: 'One ledger' } });
  return view;
}

describe('a name that ends without a key of its own', () => {
  afterEach(() => {
    endRename();
    document.body.replaceChildren();
  });

  it('is saved by a command of the menu, and the keyboard is where the folded list went', async () => {
    const onRename = vi.fn();
    const { rerender } = writeName(onRename);
    endRename();
    rerender(<List folded onRename={onRename} />);

    expect(onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open list' })),
    );
  });

  it('leaves the keyboard to the box that takes it while the app answers a shortcut', () => {
    const onRename = vi.fn();
    writeName(onRename);
    const box = document.body.appendChild(document.createElement('textarea'));
    window.addEventListener(
      'keydown',
      (event) => {
        event.preventDefault();
        endAnsweredRename();
        if (document.activeElement === document.body) box.focus();
      },
      { once: true },
    );
    fireEvent.keyDown(field()!, { key: 'o', metaKey: true, shiftKey: true });

    expect(document.activeElement).toBe(box);
    expect(onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
  });

  it('goes on at a key the app does not answer', () => {
    const onRename = vi.fn();
    writeName(onRename);
    fireEvent.keyDown(field()!, { key: 'a', metaKey: true });
    endAnsweredRename();

    expect(document.activeElement).toBe(field());
    expect(onRename).not.toHaveBeenCalled();
  });
});
