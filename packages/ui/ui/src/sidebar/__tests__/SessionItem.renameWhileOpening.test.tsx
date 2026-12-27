import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sidebar } from '../Sidebar';
import type { SidebarSession } from '../types';

let id = 0;
let session: SidebarSession;
const onRename = vi.fn();
const onSelect = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  id += 1;
  session = { id: `chat-${id}`, title: 'Trip to Rome', updatedAt: '2026-12-26T10:00:00.000Z' };
  onRename.mockReset();
  onSelect.mockReset();
});
afterEach(() => vi.useRealTimers());

function page(open: boolean) {
  return render(
    <Sidebar
      sessions={[session]}
      {...(open ? { activeSessionId: session.id } : {})}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={onSelect}
      onRename={onRename}
      onDelete={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
    />,
  );
}

const row = () => screen.getByRole('link', { name: /Trip to Rome/ });
const field = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Chat name' });

function doubleClick(element: HTMLElement) {
  fireEvent.click(element, { detail: 1 });
  fireEvent.click(element, { detail: 2 });
  fireEvent.doubleClick(element, { detail: 2 });
}

describe('a double-click on a chat that is not open', () => {
  it('keeps the name field when the chat opens as a page of its own', () => {
    const before = page(false);
    doubleClick(row());
    expect(onSelect).toHaveBeenCalledWith(session.id);
    before.unmount();

    page(true);
    expect(document.activeElement).toBe(field());
    expect(field()?.value).toBe('Trip to Rome');
    expect(field()?.selectionEnd).toBe('Trip to Rome'.length);
    expect(field()?.selectionStart).toBe(0);
  });

  it('goes on with the letters typed before the page changed', () => {
    const before = page(false);
    doubleClick(row());
    fireEvent.change(field()!, { target: { value: 'Rom' } });
    before.unmount();

    page(true);
    expect(field()?.value).toBe('Rom');
    expect(field()?.selectionStart).toBe(3);
    fireEvent.change(field()!, { target: { value: 'Rome' } });
    fireEvent.keyDown(field()!, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith(session.id, 'Rome');
    expect(field()).toBeNull();
  });

  it('does not come back once the name was given or given up', () => {
    const before = page(false);
    doubleClick(row());
    fireEvent.keyDown(field()!, { key: 'Escape' });
    before.unmount();
    page(true);
    expect(field()).toBeNull();
  });

  it('is forgotten when the list comes back much later', () => {
    const before = page(false);
    doubleClick(row());
    before.unmount();
    vi.advanceTimersByTime(60_000);
    page(true);
    expect(field()).toBeNull();
  });

  it('does not carry the name of a chat that was already open', () => {
    const before = page(true);
    doubleClick(row());
    expect(field()).not.toBeNull();
    before.unmount();
    page(true);
    expect(field()).toBeNull();
  });
});
