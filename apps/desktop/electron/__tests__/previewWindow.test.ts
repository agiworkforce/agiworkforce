import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (...args: never[]) => void;

class FakeWebContents {
  listeners = new Map<string, Listener[]>();
  url = '';
  setWindowOpenHandler = vi.fn();
  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? [])
      (listener as Listener)(...(args as never[]));
  }
  getURL(): string {
    return this.url;
  }
}

class FakeWindow {
  static last: FakeWindow | null = null;
  webContents = new FakeWebContents();
  private handlers = new Map<string, Listener[]>();
  destroyed = false;
  constructor() {
    FakeWindow.last = this;
  }
  once(event: string, listener: Listener): this {
    return this.on(event, listener);
  }
  on(event: string, listener: Listener): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), listener]);
    return this;
  }
  emit(event: string): void {
    for (const listener of this.handlers.get(event) ?? []) (listener as Listener)();
  }
  isDestroyed(): boolean {
    return this.destroyed;
  }
  isVisible(): boolean {
    return true;
  }
  focus = vi.fn();
  show = vi.fn();
  destroy(): void {
    this.destroyed = true;
    this.emit('closed');
  }
  async loadURL(url: string): Promise<void> {
    this.webContents.url = url;
  }
}

let beforeRequest: (
  details: { url: string },
  callback: (answer: { cancel: boolean }) => void,
) => void;

vi.mock('electron', () => ({
  BrowserWindow: FakeWindow,
  session: {
    fromPartition: () => ({
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      webRequest: {
        onBeforeRequest: (handler: typeof beforeRequest) => (beforeRequest = handler),
      },
    }),
  },
  shell: { openExternal: vi.fn() },
}));

const { setPrivatePort } = await import('../agiCode/privatePort');
const { openLocalPreview, readPreviewConsoleErrors, closeLocalPreview } =
  await import('../previewWindow');
const { shell } = await import('electron');

const PAGE = 'http://localhost:5173/';

beforeEach(() => {
  closeLocalPreview();
  FakeWindow.last = null;
  vi.mocked(shell.openExternal).mockClear();
});

describe('reading the errors of the preview window', () => {
  it('reports nothing and no page while no preview is open', () => {
    expect(readPreviewConsoleErrors(false)).toEqual({ url: null, errors: [], dropped: 0 });
  });

  it('keeps console errors and a crashed page, and ignores other console levels', async () => {
    await openLocalPreview(PAGE);
    const contents = FakeWindow.last!.webContents;
    contents.emit('console-message', {
      level: 'error',
      message: 'Uncaught ReferenceError: foo is not defined',
      sourceId: `${PAGE}src/main.ts`,
      lineNumber: 4,
    });
    contents.emit('console-message', {
      level: 'warning',
      message: 'deprecated',
      sourceId: '',
      lineNumber: 1,
    });
    contents.emit('console-message', {
      level: 'info',
      message: 'hello',
      sourceId: '',
      lineNumber: 1,
    });
    contents.emit('render-process-gone', {}, { reason: 'crashed' });

    const report = readPreviewConsoleErrors(false);
    expect(report.url).toBe(PAGE);
    expect(report.errors.map((error) => error.message)).toEqual([
      'Uncaught ReferenceError: foo is not defined',
      'The preview page stopped (crashed).',
    ]);
    expect(report.errors[0]).toMatchObject({ source: `${PAGE}src/main.ts`, line: 4 });
  });

  it('forgets errors once they are read with clear, and when the page reloads', async () => {
    await openLocalPreview(PAGE);
    const contents = FakeWindow.last!.webContents;
    const fail = (message: string) =>
      contents.emit('console-message', { level: 'error', message, sourceId: '', lineNumber: 0 });

    fail('first');
    expect(readPreviewConsoleErrors(true).errors).toHaveLength(1);
    expect(readPreviewConsoleErrors(false).errors).toHaveLength(0);

    fail('second');
    contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true });
    expect(readPreviewConsoleErrors(false).errors).toHaveLength(1);
    contents.emit('did-start-navigation', { isMainFrame: false, isSameDocument: false });
    expect(readPreviewConsoleErrors(false).errors).toHaveLength(1);
    contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
    expect(readPreviewConsoleErrors(false).errors).toHaveLength(0);
  });

  it('reads and clears nothing for a server other than the one the preview shows', async () => {
    await openLocalPreview(PAGE);
    FakeWindow.last!.webContents.emit('console-message', {
      level: 'error',
      message: 'mine',
      sourceId: '',
      lineNumber: 0,
    });

    const other = readPreviewConsoleErrors(true, 'http://localhost:3000');
    expect(other).toEqual({ url: PAGE, errors: [], dropped: 0 });
    expect(readPreviewConsoleErrors(false).errors).toHaveLength(1);

    expect(readPreviewConsoleErrors(true, 'http://localhost:5173').errors).toHaveLength(1);
    expect(readPreviewConsoleErrors(false).errors).toHaveLength(0);
  });

  it('drops what it held when the preview window closes', async () => {
    await openLocalPreview(PAGE);
    FakeWindow.last!.webContents.emit('console-message', {
      level: 'error',
      message: 'late',
      sourceId: '',
      lineNumber: 0,
    });
    closeLocalPreview();

    expect(readPreviewConsoleErrors(false)).toEqual({ url: null, errors: [], dropped: 0 });
  });
});

describe('where the preview window may go', () => {
  function redirect(url: string, isMainFrame = true) {
    const event = { url, isMainFrame, preventDefault: vi.fn() };
    FakeWindow.last!.webContents.emit('will-redirect', event);
    return event;
  }

  it('hands a server redirect off this computer to the browser instead of showing it', async () => {
    await openLocalPreview(PAGE);

    const event = redirect('https://accounts.example.com/sign-in');

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(shell.openExternal).toHaveBeenCalledWith('https://accounts.example.com/sign-in');
  });

  it('follows a redirect that stays on this computer', async () => {
    await openLocalPreview(PAGE);

    const event = redirect('http://localhost:5173/dashboard');

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it('opens nothing for a redirect to an address that is not a web page', async () => {
    await openLocalPreview(PAGE);

    const event = redirect('file:///etc/hosts');

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it('stays off the port AGI Code listens on, by any name, and off no other', async () => {
    await openLocalPreview(PAGE);
    const cancelled = (url: string): boolean => {
      let answer = false;
      beforeRequest({ url }, ({ cancel }) => (answer = cancel));
      return answer;
    };

    setPrivatePort('http://127.0.0.1:52011');
    expect(cancelled('http://localhost:52011/')).toBe(true);
    expect(cancelled('http://a-name-that-resolves-here.example:52011/')).toBe(true);
    expect(cancelled(PAGE)).toBe(false);
    setPrivatePort(null);
    expect(cancelled('http://localhost:52011/')).toBe(false);
  });
});
