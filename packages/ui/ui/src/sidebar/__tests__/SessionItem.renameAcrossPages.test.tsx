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

/** Every page brings a list of its own, so another chat is another key here. */
function Page({ page, list = true, ...props }: { page: string; list?: boolean } & Handlers) {
  if (!list) return <p>A page without the list</p>;
  return (
    <Sidebar
      key={page}
      sessions={[session]}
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

  it('saves the words when the list goes away, and opens no field when it comes back', async () => {
    const handlers = { onSelect: vi.fn(), onRename: vi.fn() };
    const { rerender } = doublePress(handlers);
    fireEvent.change(field()!, { target: { value: 'One ledger' } });

    await act(async () => rerender(<Page page="chat" list={false} {...handlers} />));
    expect(handlers.onRename).toHaveBeenCalledExactlyOnceWith('s2', 'One ledger');

    await act(async () => rerender(<Page page="chat" {...handlers} />));
    expect(field()).toBeNull();
  });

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
});
