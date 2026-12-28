import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sidebar } from '../Sidebar';
import { FoldedListRow } from '../SidebarHead';
import type { SidebarSession } from '../types';

const session: SidebarSession = {
  id: 's2',
  title: 'One ledger or two',
  updatedAt: new Date().toISOString(),
};

interface PageProps extends Handlers {
  page: string;
  list?: boolean;
  sessions?: SidebarSession[];
  active?: string;
}

/** Every page brings a list of its own, so another chat is another key here. */
function Page({ page, list = true, sessions = [session], active, ...props }: PageProps) {
  if (!list) return <p>A page without the list</p>;
  return (
    <Sidebar
      key={page}
      sessions={sessions}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onDelete={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
      {...(active ? { activeSessionId: active } : {})}
      {...props}
    />
  );
}

interface Handlers {
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
}

const row = () => screen.getByRole('link', { name: /One ledger or two/ });
const field = () => screen.queryByRole('textbox', { name: 'Chat name' }) as HTMLInputElement | null;

/** The field can take the place of the row as soon as the press is let go. */
function pressAgain(target: HTMLElement) {
  fireEvent.click(target, { detail: 2 });
  if (target.isConnected) fireEvent.doubleClick(target, { detail: 2 });
}

function doublePress(handlers: Handlers) {
  const view = render(<Page page="start" {...handlers} />);
  fireEvent.click(row(), { detail: 1 });
  expect(handlers.onSelect).toHaveBeenCalledWith('s2');
  pressAgain(row());
  return view;
}

afterEach(async () => {
  if (document.activeElement) fireEvent.keyDown(document.activeElement, { key: 'Escape' });
  cleanup();
  await act(async () => {});
});

describe('a double press on a chat that is not open', () => {
  it('keeps the field for the name while the page of the chat takes the place of the first', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);

    await act(async () => rerender(<Page page="loading" {...handlers} />));
    await act(async () => rerender(<Page page="chat" {...handlers} />));

    expect(document.activeElement).toBe(field());
    expect(field()!.value).toBe('One ledger or two');
    expect([field()!.selectionStart, field()!.selectionEnd]).toEqual([0, session.title.length]);
    expect(handlers.onRename).not.toHaveBeenCalled();

    fireEvent.input(field()!, { target: { value: 'One ledger' } });
    fireEvent.keyDown(field()!, { key: 'Enter' });
    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
    expect(field()).toBeNull();
  });

  it('keeps the words that were typed before the page came, with the caret behind them', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.input(field()!, { target: { value: 'Ledg' } });

    await act(async () => rerender(<Page page="chat" {...handlers} />));

    expect(field()!.value).toBe('Ledg');
    expect([field()!.selectionStart, field()!.selectionEnd]).toEqual([4, 4]);
    expect(handlers.onRename).not.toHaveBeenCalled();
  });

  it('keeps the words while a page without the list is there, and goes on when it comes back', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.input(field()!, { target: { value: 'One ledger' } });

    await act(async () => rerender(<Page page="chat" list={false} {...handlers} />));
    expect(handlers.onRename).not.toHaveBeenCalled();

    await act(async () => rerender(<Page page="chat" {...handlers} />));
    expect(field()!.value).toBe('One ledger');
    expect(document.activeElement).toBe(field());
  });

  it.each([
    ['saves the words', 'One ledger', [['s2', 'One ledger']]],
    ['saves nothing when nothing was typed', null, []],
  ])(
    'leaves the list folded by its key, the keyboard at its button, and %s',
    async (_, words, saved) => {
      const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
      const { rerender } = doublePress(handlers);
      if (words) fireEvent.input(field()!, { target: { value: words } });
      const foldKey = (event: KeyboardEvent) => {
        if (event.key !== 'b' || !event.metaKey) return;
        event.preventDefault();
        rerender(<FoldedListRow onOpen={vi.fn()} />);
      };
      window.addEventListener('keydown', foldKey);

      fireEvent.keyDown(field()!, { key: 'b', metaKey: true });
      window.removeEventListener('keydown', foldKey);

      expect(field()).toBeNull();
      expect(handlers.onRename.mock.calls).toEqual(saved);
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open list' })),
      );
    },
  );

  it('goes on after a shortcut that only works on the words', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.input(field()!, { target: { value: 'One' } });
    fireEvent.keyDown(field()!, { key: 'a', metaKey: true });
    await act(async () => rerender(<Page page="chat" {...handlers} />));

    expect(field()!.value).toBe('One');
    expect(document.activeElement).toBe(field());
    expect(handlers.onRename).not.toHaveBeenCalled();
  });

  it('gives up the name on Escape for good', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    await act(async () => rerender(<Page page="chat" {...handlers} />));
    fireEvent.keyDown(field()!, { key: 'Escape' });
    await act(async () => rerender(<Page page="next" {...handlers} />));
    expect(field()).toBeNull();
    expect(handlers.onRename).not.toHaveBeenCalled();
  });

  it('follows a title that changes elsewhere while nothing is typed, and never writes over it', async () => {
    const newer = { ...session, title: 'One ledger, named on the phone' };
    for (const leave of ['the message box', 'Enter', 'a page without the list'] as const) {
      const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
      const { rerender, unmount } = doublePress(handlers);
      await act(async () => rerender(<Page page="chat" sessions={[newer]} {...handlers} />));

      expect(field()!.value).toBe(newer.title);
      expect([field()!.selectionStart, field()!.selectionEnd]).toEqual([0, newer.title.length]);
      if (leave === 'the message box') fireEvent.blur(field()!);
      else if (leave === 'Enter') fireEvent.keyDown(field()!, { key: 'Enter' });
      else {
        await act(async () => rerender(<Page page="chat" list={false} {...handlers} />));
        fireEvent.keyDown(field()!, { key: 'Enter' });
      }

      expect(field()).toBeNull();
      expect(handlers.onRename).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('keeps the typed words when the title changes elsewhere', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.input(field()!, { target: { value: 'Mine' } });
    const newer = { ...session, title: 'Named on the phone' };
    await act(async () => rerender(<Page page="chat" sessions={[newer]} {...handlers} />));

    expect(field()!.value).toBe('Mine');
    fireEvent.blur(field()!);
    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'Mine');
  });
});

describe('a double press while the page it opens moves the rows', () => {
  const below: SidebarSession = { ...session, id: 's3', title: 'Three train routes' };
  const other = () => screen.getByRole('link', { name: /Three train routes/ });
  const region = () => document.querySelector<HTMLElement>('[data-sidebar-region="list"]')!;

  async function pressThenMove(under: () => HTMLElement) {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const sessions = [session, below];
    const { rerender } = render(<Page page="agents" sessions={sessions} {...handlers} />);
    fireEvent.click(row(), { detail: 1 });
    await act(async () => rerender(<Page page="chat" sessions={sessions} {...handlers} />));
    pressAgain(under());
    return handlers;
  }

  it.each([
    ['the room below the rows', region],
    ['another chat', other],
  ])('names the chat of the first press when the second one meets %s', async (_, under) => {
    const handlers = await pressThenMove(under);

    expect(field()!.value).toBe(session.title);
    expect(document.activeElement).toBe(field());
    expect(screen.queryByRole('link', { name: /One ledger or two/ })).toBeNull();
    expect(other()).toBeTruthy();
    expect(handlers.onSelect).toHaveBeenCalledExactlyOnceWith('s2');
  });

  it('opens each chat that is pressed once', () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    render(<Page page="agents" sessions={[session, below]} {...handlers} />);
    fireEvent.click(row(), { detail: 1 });
    fireEvent.click(other(), { detail: 1 });
    expect(handlers.onSelect.mock.calls).toEqual([['s2'], ['s3']]);
    expect(field()).toBeNull();
  });
});

describe('a name begun without another page on its way', () => {
  const ways = [
    [
      'from the menu of a row',
      undefined,
      () => {
        fireEvent.click(screen.getByLabelText(`More options for ${session.title}`));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
      },
    ],
    [
      'by a double press on the open chat',
      session.id,
      () => {
        fireEvent.click(row(), { detail: 1 });
        pressAgain(row());
      },
    ],
  ] as const;

  function begin(open: string | undefined, start: () => void) {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const view = render(<Page page="chat" {...(open ? { active: open } : {})} {...handlers} />);
    start();
    fireEvent.input(field()!, { target: { value: 'One ledger' } });
    return { ...view, handlers };
  }

  it.each(ways)('goes on when the list is built anew, %s', async (_, open, start) => {
    const { rerender, handlers } = begin(open, start);
    await act(async () => rerender(<Page page="again" {...handlers} />));

    expect(field()!.value).toBe('One ledger');
    expect(document.activeElement).toBe(field());
    expect(handlers.onRename).not.toHaveBeenCalled();
  });

  it.each(ways)('is saved when its list is folded by the key, %s', async (_, open, start) => {
    const { rerender, handlers } = begin(open, start);
    const foldKey = (event: KeyboardEvent) => {
      event.preventDefault();
      rerender(<FoldedListRow onOpen={vi.fn()} />);
    };
    window.addEventListener('keydown', foldKey, { once: true });
    fireEvent.keyDown(field()!, { key: 'b', metaKey: true });

    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open list' })),
    );
  });

  it.each(ways)(
    'is saved by a shortcut that opens another page later, %s',
    async (_, open, start) => {
      const { rerender, handlers } = begin(open, start);
      window.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
      fireEvent.keyDown(field()!, { key: 'o', metaKey: true, shiftKey: true });

      await vi.waitFor(() =>
        expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger'),
      );
      await act(async () => rerender(<Page page="new" {...handlers} />));
      expect(field()).toBeNull();
    },
  );
});
