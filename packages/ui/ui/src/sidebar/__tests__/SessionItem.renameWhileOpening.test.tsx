import { fireEvent, render, screen, type RenderOptions } from '@testing-library/react';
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

function page(open: boolean, options: RenderOptions = {}) {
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
    options,
  );
}

const row = () => screen.getByRole('link', { name: /Trip to Rome/ });
const field = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Chat name' });

/** Letters go where the keyboard is; on a page without a field they are lost. */
function type(letters: string) {
  for (const letter of letters) {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) continue;
    const { value, selectionStart, selectionEnd } = field;
    fireEvent.input(field, {
      target: { value: value.slice(0, selectionStart!) + letter + value.slice(selectionEnd!) },
    });
    field.setSelectionRange(selectionStart! + 1, selectionStart! + 1);
  }
}

const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

function secondPress(element: Element) {
  fireEvent.click(element, { detail: 2 });
  fireEvent.doubleClick(element, { detail: 2 });
}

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

describe('while neither page shows its list', () => {
  function betweenPages() {
    const before = page(false);
    doubleClick(row());
    before.unmount();
  }

  it('loses no letter of the name', () => {
    betweenPages();
    type('Rome in');
    page(true);
    expect(field()?.value).toBe('Rome in');
    expect(document.activeElement).toBe(field());
    type(' May');
    press('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome in May');
    expect(document.querySelectorAll('input')).toHaveLength(0);
  });

  it('goes on writing when React mounts the new list twice', () => {
    betweenPages();
    type('Rome');
    page(true, { reactStrictMode: true });
    expect(onRename).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
    type(' in May');
    expect(field()?.value).toBe('Rome in May');
  });

  it('keeps the place in the name where the next letter goes', () => {
    const before = page(false);
    doubleClick(row());
    field()!.setSelectionRange(0, 0);
    before.unmount();
    type('My ');
    page(true);
    type('big ');
    expect(field()?.value).toBe('My big Trip to Rome');
  });

  it('saves the name at once when Return comes before the page', () => {
    betweenPages();
    type('Rome');
    press('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome');
    page(true);
    expect(field()).toBeNull();
  });

  it('keeps the old name when Escape comes before the page', () => {
    betweenPages();
    type('Rome');
    press('Escape');
    page(true);
    expect(field()).toBeNull();
    expect(onRename).not.toHaveBeenCalled();
  });

  it('leaves the message box of the new page alone', () => {
    betweenPages();
    const box = document.createElement('textarea');
    document.body.append(box);
    type('Rome');
    expect(box.value).toBe('');
    page(true);
    type('!');
    expect(box.value).toBe('');
    expect(field()?.value).toBe('Rome!');
    box.remove();
  });

  it('does not keep the keyboard from the chat that a drawer closes over', () => {
    const drawer = document.createElement('div');
    drawer.setAttribute('role', 'dialog');
    document.body.append(drawer);
    const before = page(false, { container: drawer });
    doubleClick(row());
    before.unmount();
    expect(document.activeElement).toBe(document.body);
    drawer.remove();
  });
});

describe('when the page is gone before the second press', () => {
  it('names the chat of the first press', () => {
    const before = page(false);
    fireEvent.click(row(), { detail: 1 });
    before.unmount();
    secondPress(document.body);
    type('Rome');
    page(true);
    expect(field()?.value).toBe('Rome');
    expect(document.activeElement).toBe(field());
  });

  it('names it in the new list too when another control stands under the press', () => {
    const before = page(false);
    fireEvent.click(row(), { detail: 1 });
    before.unmount();
    page(true);
    const other = screen.getByRole('button', { name: /New chat/ });
    const pressed = vi.fn();
    other.addEventListener('click', pressed);
    secondPress(other);
    expect(pressed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
  });

  it('takes a later double-click elsewhere for what it is', () => {
    const before = page(false);
    fireEvent.click(row(), { detail: 1 });
    before.unmount();
    fireEvent.click(document.body, { detail: 1 });
    secondPress(document.body);
    expect(document.activeElement).toBe(document.body);
    page(true);
    expect(field()).toBeNull();
  });
});
