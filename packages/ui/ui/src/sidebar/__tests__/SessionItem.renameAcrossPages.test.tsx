import { Activity, Suspense, startTransition, use, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sidebar, type SidebarProps } from '../Sidebar';
import type { SidebarSession } from '../types';

let id = 0;
let session: SidebarSession;
const onRename = vi.fn();

beforeEach(() => {
  id += 1;
  session = { id: `across-${id}`, title: 'Trip to Rome', updatedAt: '2026-12-26T10:00:00.000Z' };
  onRename.mockReset();
});

const field = () => document.querySelector<HTMLInputElement>('nav input[aria-label="Chat name"]');
const link = () => document.querySelector<HTMLElement>(`nav a[href="/chat/${session.id}"]`);
const messageBox = () => document.querySelector('textarea');

function List(props: Partial<SidebarProps>) {
  return (
    <Sidebar
      sessions={[session]}
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onSelect={vi.fn()}
      onRename={onRename}
      onDelete={vi.fn()}
      getSessionHref={(s) => `/chat/${s.id}`}
      {...props}
    />
  );
}

/** As the message box does, it takes the keyboard when nobody is writing. */
function MessageBox() {
  useEffect(() => {
    if (document.activeElement === document.body) messageBox()?.focus();
  }, []);
  return <textarea aria-label="Message" />;
}

const send = (target: Element, type: string, detail: number) =>
  target.dispatchEvent(new MouseEvent(type, { detail, bubbles: true, cancelable: true }));

function press(target: Element, count: number) {
  for (const type of ['mousedown', 'mouseup', 'click']) send(target, type, count);
  if (count === 2) send(target, 'dblclick', 2);
}

/** Letters go where the keyboard is, as the browser sends them. */
function type(letters: string) {
  const setValue = (element: HTMLInputElement | HTMLTextAreaElement, value: string) =>
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(
      element,
      value,
    );
  for (const letter of letters) {
    const target = document.activeElement;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) continue;
    const { value, selectionStart, selectionEnd } = target;
    setValue(target, value.slice(0, selectionStart!) + letter + value.slice(selectionEnd!));
    target.setSelectionRange(selectionStart! + 1, selectionStart! + 1);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * React shows a page that follows its loading page no sooner than 300 ms after that one, so the
 * page's list is built well before it is shown. `act` skips that wait, so these tests do without.
 */
describe('while React holds back a page it has built already', () => {
  let root: Root;
  let host: HTMLElement;
  let built: number[];
  let openPage: () => void;
  let answer: () => void;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    built = [];
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    root.unmount();
    await wait(0);
    host.remove();
    vi.unstubAllGlobals();
  });

  function ChatPage({ ready }: { ready: Promise<void> }) {
    use(ready);
    built.push(performance.now());
    return (
      <>
        <List activeSessionId={session.id} />
        <MessageBox />
      </>
    );
  }

  async function open(loadingList: boolean) {
    const ready = new Promise<void>((done) => {
      answer = done;
    });
    function App() {
      const [chat, setChat] = useState(false);
      openPage = () => startTransition(() => setChat(true));
      return chat ? (
        <Suspense key="chat" fallback={loadingList ? <List /> : <p>Loading</p>}>
          <ChatPage ready={ready} />
        </Suspense>
      ) : (
        <List onSelect={openPage} />
      );
    }
    root.render(<App />);
    await vi.waitFor(() => expect(link()).not.toBeNull());
    const first = link()!;
    press(first, 1);
    await vi.waitFor(() => expect(first.isConnected).toBe(false));
    answer();
    await vi.waitFor(() => expect(built.length).toBeGreaterThan(0));
    expect(messageBox()).toBeNull();
  }

  it.each([
    ['a loading page without a list', false],
    ['a loading page that shows the list', true],
  ])(
    'goes on in the row that was built before the second press, after %s',
    async (_after, list) => {
      await open(list);
      press(link() ?? document.body, 2);
      type('Rome in ');
      expect(messageBox()).toBeNull();
      await vi.waitFor(() => expect(messageBox()).not.toBeNull());
      type('May');
      expect(onRename).not.toHaveBeenCalled();
      expect(messageBox()?.value).toBe('');
      await vi.waitFor(() => expect(field()?.value).toBe('Rome in May'));
      expect(document.activeElement).toBe(field());
      await wait(50);
      type('!');
      expect(onRename).not.toHaveBeenCalled();
      expect(field()?.value).toBe('Rome in May!');
      expect(document.querySelectorAll('input')).toHaveLength(1);
    },
  );
});

const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name });

function endWithEscape() {
  cleanup();
  key('Escape');
  vi.unstubAllGlobals();
}

type Step =
  'first press' | 'second press' | 'letters' | 'old list goes' | 'built' | 'shown' | 'chats';

const COMES_BEFORE: ReadonlyArray<readonly [Step, Step]> = [
  ['first press', 'second press'],
  ['second press', 'letters'],
  ['first press', 'old list goes'],
  ['built', 'shown'],
];

function everyOrder(left: Step[], done: Step[] = []): Step[][] {
  if (left.length === 0) return [done];
  return left
    .filter((step) => COMES_BEFORE.every(([a, b]) => b !== step || done.includes(a)))
    .flatMap((step) =>
      everyOrder(
        left.filter((other) => other !== step),
        [...done, step],
      ),
    );
}

const ORDERS = everyOrder([
  'first press',
  'second press',
  'letters',
  'old list goes',
  'built',
  'shown',
  'chats',
]).map((order) => [order.join(', '), order] as const);

describe.each([
  ['', false],
  [', each list mounted twice', true],
])('in every order%s', (_strict, reactStrictMode) => {
  afterEach(endWithEscape);

  it('is tried', () => expect(ORDERS).toHaveLength(315));

  it.each(ORDERS)('%s', (_name, order) => {
    const page = { old: true, next: null as 'hidden' | 'visible' | null, loaded: false };
    const Pages = () => (
      <>
        {page.old && <List key="old" />}
        {page.next && (
          <Activity key="next" mode={page.next}>
            <List
              activeSessionId={session.id}
              {...(page.loaded ? {} : { sessions: [], isLoading: true })}
            />
            <MessageBox />
          </Activity>
        )}
      </>
    );
    const { rerender } = render(<Pages />, { reactStrictMode });
    const show = (next: Partial<typeof page>) => {
      Object.assign(page, next);
      rerender(<Pages />);
    };
    const steps: Record<Step, () => void> = {
      'first press': () => act(() => press(link()!, 1)),
      'second press': () => act(() => press(link() ?? document.body, 2)),
      letters: () => act(() => type('Rome in ')),
      'old list goes': () => show({ old: false }),
      built: () => show({ next: 'hidden' }),
      shown: () => show({ next: 'visible' }),
      chats: () => show({ loaded: true }),
    };
    for (const step of order) {
      steps[step]();
      expect(onRename, `saved by "${step}"`).not.toHaveBeenCalled();
    }
    act(() => type('May'));
    expect(messageBox()?.value).toBe('');
    expect(document.querySelectorAll('input')).toHaveLength(1);
    expect(field()?.value).toBe('Rome in May');
    expect(document.activeElement).toBe(field());
    key('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome in May');
    expect(document.querySelector('input')).toBeNull();
  });
});

describe('a row that is on the page again', () => {
  afterEach(endWithEscape);

  function hiddenWhileWriting() {
    const pageThat = (mode: 'hidden' | 'visible') => (
      <Activity mode={mode}>
        <List />
      </Activity>
    );
    const { rerender } = render(pageThat('visible'));
    act(() => press(link()!, 1));
    act(() => press(link()!, 2));
    act(() => type('Rome'));
    rerender(pageThat('hidden'));
    act(() => type(' in May'));
    return () => rerender(pageThat('visible'));
  }

  it('goes on with the letters written while it was away', () => {
    const showAgain = hiddenWhileWriting();
    showAgain();
    expect(document.activeElement).toBe(field());
    expect(field()?.value).toBe('Rome in May');
  });

  it('shows no field for a name that was saved while it was away', () => {
    const showAgain = hiddenWhileWriting();
    key('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome in May');
    showAgain();
    expect(field()).toBeNull();
    expect(link()).not.toBeNull();
  });
});

describe('a second press under which the page changes', () => {
  afterEach(endWithEscape);

  it('counts when it is let go, though no click follows it', () => {
    const { rerender } = render(<List key="old" />);
    act(() => press(link()!, 1));
    act(() => void send(link()!, 'mousedown', 2));
    rerender(<List key="new" activeSessionId={session.id} />);
    act(() => void send(link()!, 'mouseup', 2));
    act(() => type('Rome'));
    expect(field()?.value).toBe('Rome');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('goes on when the page of the open chat is replaced once more', () => {
    const { rerender } = render(<List key="old" />);
    act(() => press(link()!, 1));
    rerender(<List key="loading" activeSessionId={session.id} />);
    act(() => press(link()!, 2));
    act(() => type('Rome'));
    rerender(<List key="page" activeSessionId={session.id} />);
    act(() => type(' in May'));
    expect(field()?.value).toBe('Rome in May');
    expect(onRename).not.toHaveBeenCalled();
  });
});

describe('something that takes the keyboard while the name is written', () => {
  afterEach(endWithEscape);

  function writing(rowIsThere: boolean, other: React.ReactNode = <MessageBox />) {
    const { rerender } = render(
      <>
        <List />
        {other}
      </>,
    );
    act(() => press(link()!, 1));
    act(() => press(link()!, 2));
    act(() => type('Rome'));
    if (!rowIsThere) rerender(<>{other}</>);
  }

  it.each([
    ['its row is there', true],
    ['no row is there', false],
  ])('gives it back when the page did it and %s', async (_when, rowIsThere) => {
    writing(rowIsThere);
    act(() => messageBox()!.focus());
    await act(async () => {});
    act(() => type(' in May'));
    expect(messageBox()?.value).toBe('');
    expect(onRename).not.toHaveBeenCalled();
    key('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome in May');
  });

  it.each([
    ['its row is there', true],
    ['no row is there', false],
  ])('ends the name when the person did it and %s', async (_when, rowIsThere) => {
    writing(rowIsThere);
    fireEvent.pointerDown(messageBox()!);
    act(() => messageBox()!.focus());
    await act(async () => {});
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome');
    expect(document.activeElement).toBe(messageBox());
    expect(document.querySelector('input')).toBeNull();
  });

  it('lets the person leave the field with Tab', async () => {
    writing(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    act(() => messageBox()!.focus());
    await act(async () => {});
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome');
    expect(document.activeElement).toBe(messageBox());
  });

  it('leaves it to a dialog and saves the name with the next press', async () => {
    writing(
      true,
      <div role="dialog">
        <button type="button">Close</button>
      </div>,
    );
    const close = screen.getByRole('button', { name: 'Close' });
    act(() => close.focus());
    await act(async () => {});
    expect(document.activeElement).toBe(close);
    expect(onRename).not.toHaveBeenCalled();
    fireEvent.pointerDown(close);
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Rome');
    expect(field()).toBeNull();
  });
});

describe('where the list opens over the page', () => {
  afterEach(endWithEscape);

  function Narrow({ startsOpen = false }: { startsOpen?: boolean }) {
    const [open, setOpen] = useState(startsOpen);
    return (
      <>
        <List collapsed sheet={{ open, id: 'sheet' }} onToggleCollapse={() => setOpen(!open)} />
        {open && (
          <div role="dialog">
            <List />
          </div>
        )}
        <MessageBox />
      </>
    );
  }

  function openedFromTheDrawer() {
    const { rerender } = render(<Narrow key="old" startsOpen />);
    act(() => press(link()!, 1));
    act(() => press(link()!, 2));
    act(() => type('Rome'));
    rerender(<Narrow key="new" />);
  }

  it('opens it again for the name of a double-click', () => {
    openedFromTheDrawer();
    act(() => type(' in May'));
    expect(field()?.closest('[role="dialog"]')).not.toBeNull();
    expect(field()?.value).toBe('Rome in May');
    expect(messageBox()?.value).toBe('');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('only opens the chat under a finger', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(hover: none)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    openedFromTheDrawer();
    expect(document.querySelector('input')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onRename).not.toHaveBeenCalled();
  });

  describe('for the chat that is open already', () => {
    /** The first press closes the drawer, which is still on the page for a moment. */
    function OpenChat() {
      const [drawer, setDrawer] = useState<'open' | 'closing' | 'gone'>('open');
      closed = () => setDrawer('gone');
      return (
        <>
          <List
            collapsed
            sheet={{ open: drawer === 'open', id: 'sheet' }}
            onToggleCollapse={() => setDrawer('open')}
          />
          {drawer !== 'gone' && (
            <div role="dialog">
              <List activeSessionId={session.id} onSelect={() => setDrawer('closing')} />
            </div>
          )}
          <MessageBox />
        </>
      );
    }
    let closed: () => void;

    it.each([
      ['still meets the row', false],
      ['comes when the row has gone', true],
    ])('opens it again when the second press %s', (_when, gone) => {
      render(<OpenChat />);
      act(() => press(link()!, 1));
      if (gone) act(() => closed());
      act(() => press(link() ?? messageBox()!, 2));
      act(() => type('Rome'));
      if (!gone) act(() => closed());
      act(() => type(' in May'));
      expect(field()?.closest('[role="dialog"]')).not.toBeNull();
      expect(field()?.value).toBe('Rome in May');
      expect(messageBox()?.value).toBe('');
      expect(onRename).not.toHaveBeenCalled();
    });

    it('only opens it under a finger', () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(hover: none)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      render(<OpenChat />);
      act(() => press(link()!, 1));
      act(() => press(link()!, 2));
      expect(document.querySelector('input')).toBeNull();
    });
  });

  it('goes on in the list beside the page when the drawer goes and that list is there', () => {
    const lists = (drawer: boolean) => (
      <>
        <List />
        {drawer && (
          <div role="dialog">
            <List />
          </div>
        )}
      </>
    );
    const { rerender } = render(lists(true));
    act(() => press(screen.getByRole('dialog').querySelector('a')!, 1));
    act(() => press(screen.getByRole('dialog').querySelector('a')!, 2));
    act(() => type('Rome'));
    rerender(lists(false));
    act(() => type(' in May'));
    expect(field()?.value).toBe('Rome in May');
    expect(onRename).not.toHaveBeenCalled();
  });
});

describe('when what the list needs comes late', () => {
  afterEach(endWithEscape);

  it('goes on when the project of the chat comes after the chat', () => {
    session = { ...session, projectId: 'p1' };
    const projects = [{ id: 'p1', name: 'Italy' }];
    const list = (key: string, known: boolean) => (
      <List key={key} projects={known ? projects : []} onProjectOpen={vi.fn()} />
    );
    const { rerender } = render(list('old', true));
    fireEvent.click(screen.getByRole('button', { name: 'Italy' }));
    act(() => press(link()!, 1));
    act(() => press(link()!, 2));
    rerender(list('new', false));
    act(() => type('Rome'));
    expect(field()).toBeNull();
    rerender(list('new', true));
    act(() => type(' in May'));
    expect(field()?.value).toBe('Rome in May');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('goes on when a refresh drops the chat for a moment', () => {
    const { rerender } = render(<List />);
    act(() => press(link()!, 1));
    act(() => press(link()!, 2));
    act(() => type('Rome'));
    rerender(<List sessions={[]} />);
    act(() => type(' in'));
    rerender(<List />);
    act(() => type(' May'));
    expect(field()?.value).toBe('Rome in May');
    expect(onRename).not.toHaveBeenCalled();
  });
});

describe('a chat that moves to another group while its name is written', () => {
  afterEach(endWithEscape);

  it.each(['the menu', 'a double press on the open chat'])('goes on after %s', async (way) => {
    const open = way !== 'the menu';
    const list = (pinned: boolean) => (
      <List sessions={[{ ...session, pinned }]} activeSessionId={open ? session.id : undefined} />
    );
    const { rerender } = render(list(false));
    if (open) {
      act(() => press(link()!, 1));
      act(() => press(link()!, 2));
    } else {
      fireEvent.click(screen.getByRole('button', { name: /options/i }));
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    }
    act(() => type('Quar'));
    const before = field();
    expect(before?.value).toBe('Quar');
    rerender(list(true));
    await act(async () => {});
    expect(field()).not.toBe(before);
    expect(field()?.value).toBe('Quar');
    expect(document.activeElement).toBe(field());
    expect(onRename).not.toHaveBeenCalled();
    act(() => type('terly'));
    fireEvent.keyDown(field()!, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledExactlyOnceWith(session.id, 'Quarterly');
  });
});
