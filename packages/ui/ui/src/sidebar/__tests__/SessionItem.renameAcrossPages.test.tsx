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
  active?: boolean;
  sessions?: SidebarSession[];
}

/** Every page brings a list of its own, so another chat is another key here. */
function Page({ page, list = true, active = false, sessions = [session], ...props }: PageProps) {
  if (!list) return <p>A page without the list</p>;
  return (
    <Sidebar
      key={page}
      sessions={sessions}
      {...(active ? { activeSessionId: session.id } : {})}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onDelete={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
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

function doublePress(handlers: Handlers) {
  const view = render(<Page page="start" {...handlers} />);
  fireEvent.click(row(), { detail: 1 });
  expect(handlers.onSelect).toHaveBeenCalledWith('s2');
  fireEvent.click(row(), { detail: 2 });
  fireEvent.doubleClick(row());
  return view;
}

afterEach(async () => {
  cleanup();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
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

    fireEvent.change(field()!, { target: { value: 'One ledger' } });
    fireEvent.keyDown(field()!, { key: 'Enter' });
    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
    expect(field()).toBeNull();
  });

  it('keeps the words that were typed before the page came, with the caret behind them', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.change(field()!, { target: { value: 'Ledg' } });

    await act(async () => rerender(<Page page="chat" {...handlers} />));

    expect(field()!.value).toBe('Ledg');
    expect([field()!.selectionStart, field()!.selectionEnd]).toEqual([4, 4]);
    expect(handlers.onRename).not.toHaveBeenCalled();
  });

  it('saves the words on a page without the list, and opens no field when the list comes back', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.change(field()!, { target: { value: 'One ledger' } });

    await act(async () => rerender(<Page page="chat" list={false} {...handlers} />));
    expect(handlers.onRename).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');

    await act(async () => rerender(<Page page="chat" {...handlers} />));
    expect(field()).toBeNull();
  });

  it('saves the words of the chat that is open already when its list goes away', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = render(<Page page="chat" active {...handlers} />);
    fireEvent.doubleClick(row());
    fireEvent.change(field()!, { target: { value: 'One ledger' } });

    await act(async () => rerender(<FoldedListRow onOpen={vi.fn()} />));

    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open list' }));
  });

  it.each(['the menu', 'a double press on the open chat'])(
    'goes on in the row that takes its place when the chat is pinned, after %s',
    async (way) => {
      const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
      const active = way !== 'the menu';
      const { rerender } = render(<Page page="chat" active={active} {...handlers} />);
      if (active) fireEvent.doubleClick(row());
      else {
        fireEvent.click(screen.getByRole('button', { name: /options/i }));
        fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
      }
      fireEvent.change(field()!, { target: { value: 'Quar' } });
      const before = field();

      const pinned = [{ ...session, pinned: true }];
      await act(async () =>
        rerender(<Page page="chat" active={active} sessions={pinned} {...handlers} />),
      );

      expect(field()).not.toBe(before);
      expect(field()!.value).toBe('Quar');
      expect(document.activeElement).toBe(field());
      expect(handlers.onRename).not.toHaveBeenCalled();
      fireEvent.change(field()!, { target: { value: 'Quarterly' } });
      fireEvent.keyDown(field()!, { key: 'Enter' });
      expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'Quarterly');
    },
  );

  it('leaves the keyboard at the button of the list when the list is folded', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.change(field()!, { target: { value: 'One ledger' } });

    await act(async () => rerender(<FoldedListRow onOpen={vi.fn()} />));

    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open list' }));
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
        fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
      }

      expect(field()).toBeNull();
      expect(handlers.onRename).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('keeps the typed words when the title changes elsewhere', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.change(field()!, { target: { value: 'Mine' } });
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
    fireEvent.click(under(), { detail: 2 });
    fireEvent.doubleClick(under(), { detail: 2 });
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
