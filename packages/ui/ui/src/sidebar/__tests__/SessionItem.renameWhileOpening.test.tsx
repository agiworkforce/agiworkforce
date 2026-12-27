import { useState } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  type RenderOptions,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sidebar, type SidebarProps } from '../Sidebar';
import { SHORT_VIEWPORT_QUERY } from '../useShortViewport';
import type { SidebarProject, SidebarSession } from '../types';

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
afterEach(() => {
  cleanup();
  press('Escape');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function List(props: Partial<SidebarProps>) {
  return (
    <Sidebar
      sessions={[session]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={onSelect}
      onRename={onRename}
      onDelete={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
      {...props}
    />
  );
}

function page(open: boolean, options: RenderOptions = {}, list: Partial<SidebarProps> = {}) {
  return render(<List {...(open ? { activeSessionId: session.id } : {})} {...list} />, options);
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
    fireEvent.input(field()!, { target: { value: 'Rom' } });
    before.unmount();

    page(true);
    expect(field()?.value).toBe('Rom');
    expect(field()?.selectionStart).toBe(3);
    fireEvent.input(field()!, { target: { value: 'Rome' } });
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

  it('carries the name of the open chat too, whose list can be built anew', () => {
    const before = page(true);
    doubleClick(row());
    act(() => type('Rome'));
    before.unmount();
    page(true);
    expect(field()?.value).toBe('Rome');
    expect(document.activeElement).toBe(field());
    expect(onRename).not.toHaveBeenCalled();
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

  describe('and an input method is still at a word', () => {
    const compose = (letters: string) => {
      fireEvent.compositionStart(document.activeElement!);
      type(letters);
    };
    const choose = (word: string) => {
      const target = document.activeElement as HTMLInputElement;
      fireEvent.input(target, { target: { value: word } });
      fireEvent.compositionEnd(target);
    };
    const list = () => screen.getByRole('navigation', { name: 'Chat history' });

    it.each([
      ['once', false],
      ['twice', true],
    ])('leaves it the keyboard until the word is chosen, the list mounted %s', (_n, strict) => {
      betweenPages();
      compose('beijing');
      const composing = document.activeElement;
      page(true, { reactStrictMode: strict });
      expect(document.activeElement).toBe(composing);
      expect(list().querySelector('input')).toBeNull();

      choose('\u5317\u4eac');
      fireEvent.keyDown(composing!, { key: 'Enter', keyCode: 229 });
      act(() => void vi.advanceTimersByTime(0));

      expect(onRename).not.toHaveBeenCalled();
      expect(list().querySelector('input')).toBe(document.activeElement);
      type('!');
      expect(field()?.value).toBe('\u5317\u4eac!');
      expect(document.querySelectorAll('input')).toHaveLength(1);
    });

    it('opens a list over the page only after the word, for that takes the keyboard', () => {
      betweenPages();
      compose('beijing');
      const open = vi.fn();
      page(
        true,
        {},
        { collapsed: true, sheet: { open: false, id: 'drawer' }, onToggleCollapse: open },
      );
      expect(open).not.toHaveBeenCalled();
      choose('\u5317\u4eac');
      act(() => void vi.advanceTimersByTime(0));
      expect(open).toHaveBeenCalledOnce();
      expect((document.activeElement as HTMLInputElement).value).toBe('\u5317\u4eac');
    });

    it('waits on when the next word starts at once', () => {
      betweenPages();
      compose('han');
      const composing = document.activeElement;
      page(true);
      choose('\ud55c');
      fireEvent.compositionStart(composing!);
      act(() => void vi.advanceTimersByTime(0));
      expect(document.activeElement).toBe(composing);

      choose('\ud55c\uad6d');
      act(() => void vi.advanceTimersByTime(0));
      expect(list().contains(document.activeElement)).toBe(true);
      expect(field()?.value).toBe('\ud55c\uad6d');
    });

    it('never saves the letters of an unfinished word by itself, however long it is left', () => {
      betweenPages();
      compose('beijing');
      const composing = document.activeElement;
      page(true);

      act(() => void vi.advanceTimersByTime(31_000));
      act(() => void vi.advanceTimersByTime(31_000));
      expect(onRename).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(composing);

      choose('\u5317\u4eac');
      act(() => void vi.advanceTimersByTime(0));
      expect(list().querySelector('input')).toBe(document.activeElement);
      expect(field()?.value).toBe('\u5317\u4eac');
      expect(onRename).not.toHaveBeenCalled();
    });

    it('still saves the name by itself once the word is chosen and no row comes', () => {
      betweenPages();
      compose('beijing');
      act(() => void vi.advanceTimersByTime(31_000));
      choose('\u5317\u4eac');
      act(() => void vi.advanceTimersByTime(31_000));

      expect(onRename).toHaveBeenCalledWith(session.id, '\u5317\u4eac');
    });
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

describe("when the new page's list starts without the chat", () => {
  const open = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  /** Double-clicks the chat where `reach` brings it into view, then opens the page the same way. */
  function openedFrom(list: Partial<SidebarProps>, reach: () => void) {
    const before = page(false, {}, list);
    reach();
    doubleClick(row());
    before.unmount();
    page(true, {}, list);
  }

  function goesOnInTheList() {
    const list = screen.getByRole('navigation', { name: 'Chat history' });
    expect(document.activeElement).toBe(within(list).getByRole('textbox', { name: 'Chat name' }));
    type('Rome');
    fireEvent.keyDown(field()!, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome');
  }

  function projectList(count: number, inProject: string): Partial<SidebarProps> {
    const projects: SidebarProject[] = Array.from({ length: count }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Project ${i + 1}`,
    }));
    session = { ...session, projectId: inProject };
    return { projects, onProjectOpen: vi.fn() };
  }

  it('shows the archived chats when the chat is one of them', () => {
    session = { ...session, archived: true };
    openedFrom({}, () => open('Archived (1)'));
    goesOnInTheList();
    expect(screen.getByRole('button', { name: 'Show active' })).toBeTruthy();
  });

  it('shows them too when the second press comes after the page', () => {
    session = { ...session, archived: true };
    const before = page(false);
    open('Archived (1)');
    fireEvent.click(row(), { detail: 1 });
    before.unmount();
    page(true);
    secondPress(document.body);
    goesOnInTheList();
  });

  it('shows them when React mounts the new list twice', () => {
    session = { ...session, archived: true };
    const before = page(false);
    open('Archived (1)');
    doubleClick(row());
    before.unmount();
    page(true, { reactStrictMode: true });
    goesOnInTheList();
  });

  it('keeps the name until the person ends it when the project of the chat is not listed', () => {
    openedFrom(projectList(1, 'gone'), () => {
      open('Organize chats');
      fireEvent.click(screen.getByRole('menuitem', { name: 'In one list' }));
    });
    type('Rome');
    expect(onRename).not.toHaveBeenCalled();
    press('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome');
    expect(document.querySelectorAll('input')).toHaveLength(0);
  });

  it('shows all projects when the chat is in the fourth one', () => {
    openedFrom(projectList(5, 'p4'), () => {
      open('Show more');
      open('Project 4');
    });
    goesOnInTheList();
  });

  it('shows all chats of the project when the chat is the sixth one', () => {
    const list = projectList(1, 'p1');
    const newer = Array.from({ length: 5 }, (_, i) => ({
      id: `newer-${id}-${i}`,
      title: `Newer ${i}`,
      projectId: 'p1',
      updatedAt: `2026-12-27T10:0${i}:00.000Z`,
    }));
    openedFrom({ ...list, sessions: [...newer, session] }, () => {
      open('Project 1');
      open('Show more');
    });
    goesOnInTheList();
  });

  it('opens the projects that a low window folds away', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === SHORT_VIEWPORT_QUERY,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    openedFrom(projectList(1, 'p1'), () => {
      open('Projects');
      open('Project 1');
    });
    goesOnInTheList();
  });

  it('keeps the letters while the list is still loading', () => {
    const before = page(false);
    doubleClick(row());
    before.unmount();
    type('Rome');
    const after = page(true, {}, { sessions: [], isLoading: true });
    type(' in May');
    expect(onRename).not.toHaveBeenCalled();
    after.unmount();
    page(true);
    expect(field()?.value).toBe('Rome in May');
  });

  it('opens a list that is folded beside the page, so the name is in view', () => {
    const before = page(false);
    doubleClick(row());
    before.unmount();
    type('Rome');
    function Folded() {
      const [collapsed, setCollapsed] = useState(true);
      return <List collapsed={collapsed} onToggleCollapse={() => setCollapsed(!collapsed)} />;
    }
    render(<Folded />, { reactStrictMode: true });
    expect(screen.getByRole('navigation', { name: 'Chat history' }).contains(field())).toBe(true);
    type(' in May');
    expect(field()?.value).toBe('Rome in May');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('opens it again when the page folds it over the name', () => {
    let fold!: () => void;
    function Beside() {
      const [collapsed, setCollapsed] = useState(false);
      fold = () => setCollapsed(true);
      return <List collapsed={collapsed} onToggleCollapse={() => setCollapsed(!collapsed)} />;
    }
    render(<Beside />);
    doubleClick(row());
    type('Rome');
    act(() => fold());
    type(' in May');
    expect(screen.getByRole('navigation', { name: 'Chat history' }).contains(field())).toBe(true);
    expect(field()?.value).toBe('Rome in May');
  });

  it('never cuts the name off when a loaded list does not hold the chat', () => {
    const before = page(false);
    doubleClick(row());
    before.unmount();
    type('Rome');
    page(true, {}, { sessions: [] });
    type(' in May');
    expect(onRename).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome in May');
    expect(document.activeElement).toBe(document.body);
    expect(document.querySelectorAll('input')).toHaveLength(0);
  });
});
