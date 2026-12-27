import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blockStoreFile } from './blockedStoreFile';

const userData = { dir: '' };
const showMessageBox = vi.fn();
const sessionHandlers: Record<string, unknown> = {};
const notifications: Array<{ title: string; body: string }> = [];
const views: FakeView[] = [];

class FakeContents {
  url = '';
  title = '';
  destroyed = false;
  listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  openHandler: ((details: { url: string }) => { action: string }) | null = null;
  loadURL = vi.fn(async (url: string) => {
    this.url = url;
    this.entries.push(url);
  });
  reload = vi.fn();
  entries: string[] = [];
  navigationHistory = {
    canGoBack: () => this.entries.length > 1,
    canGoForward: () => false,
    goBack: vi.fn(),
    goForward: vi.fn(),
    getActiveIndex: () => this.entries.length - 1,
    getEntryAtIndex: (index: number) =>
      this.entries[index] === undefined ? null : { url: this.entries[index] },
  };
  on(name: string, listener: (...args: unknown[]) => void) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }
  emit(name: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(name) ?? []) listener(...args);
  }
  setWindowOpenHandler(handler: (details: { url: string }) => { action: string }) {
    this.openHandler = handler;
  }
  getURL() {
    return this.url;
  }
  getTitle() {
    return this.title;
  }
  isLoading() {
    return false;
  }
  isDestroyed() {
    return this.destroyed;
  }
  close() {
    this.destroyed = true;
  }
}

class FakeView {
  webContents = new FakeContents();
  bounds: unknown = null;
  visible = true;
  constructor(public options: unknown) {
    views.push(this);
  }
  setBounds(bounds: unknown) {
    this.bounds = bounds;
  }
  getBounds() {
    return this.bounds;
  }
  setVisible(visible: boolean) {
    this.visible = visible;
  }
}

type MenuItem = { label?: string; click?: () => void };
let menu: MenuItem[] = [];
const openExternal = vi.fn(async (_url: string) => undefined);

vi.mock('electron', () => ({
  Menu: {
    buildFromTemplate: (items: MenuItem[]) => {
      menu = items;
      return { popup: vi.fn() };
    },
  },
  clipboard: { writeText: vi.fn() },
  shell: { openExternal: (url: string) => openExternal(url) },
  app: { getPath: () => userData.dir },
  dialog: { showMessageBox: (...args: unknown[]) => showMessageBox(...args) },
  Notification: class {
    constructor(private options: { title: string; body: string }) {}
    show() {
      notifications.push(this.options);
    }
  },
  session: {
    fromPartition: () => ({
      on: (name: string, handler: unknown) => (sessionHandlers[name] = handler),
      setSpellCheckerEnabled: vi.fn(),
      setPermissionRequestHandler: (handler: unknown) => (sessionHandlers['request'] = handler),
      setPermissionCheckHandler: (handler: unknown) => (sessionHandlers['check'] = handler),
      setDevicePermissionHandler: (handler: unknown) => (sessionHandlers['device'] = handler),
      setDisplayMediaRequestHandler: (handler: unknown) => (sessionHandlers['display'] = handler),
      webRequest: {
        onBeforeRequest: (handler: unknown) => (sessionHandlers['beforeRequest'] = handler),
      },
      clearStorageData: vi.fn(async () => undefined),
      clearCache: vi.fn(async () => undefined),
    }),
  },
  WebContentsView: FakeView,
}));

function fakeWindow(id = 1, zoom = 1) {
  return {
    id,
    isDestroyed: () => false,
    webContents: Object.assign(new FakeContents(), { getZoomFactor: () => zoom }),
    getContentBounds: () => ({ x: 0, y: 0, width: 1200, height: 800 }),
    contentView: { addChildView: vi.fn(), removeChildView: vi.fn() },
    once: vi.fn(),
  };
}

const BOUNDS = { x: 600, y: 48, width: 600, height: 752 };

async function load() {
  vi.resetModules();
  return import('../browserPane');
}

beforeEach(async () => {
  userData.dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-pane-'));
  views.length = 0;
  notifications.length = 0;
  for (const name of Object.keys(sessionHandlers)) delete sessionHandlers[name];
  showMessageBox.mockReset();
});

afterEach(async () => {
  await fs.rm(userData.dir, { recursive: true, force: true });
});

describe('the browser pane', () => {
  it('lets its window close after the pane was closed, when the view has no page left', async () => {
    const pane = await load();
    const window = fakeWindow();
    await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000');
    pane.closeBrowserPane(window as never);
    // As Electron does: a view whose page is destroyed answers undefined for it.
    Object.assign(views[0]!, { webContents: undefined });

    const [event, closed] = window.once.mock.calls[0] as [string, () => void];
    expect(event).toBe('closed');
    expect(closed).not.toThrow();
  });

  it.each([
    ['its page is replaced by another', 'did-navigate'],
    ['its page crashes', 'render-process-gone'],
  ])('leaves the window when %s, until a page asks for it again', async (_case, event) => {
    const pane = await load();
    const window = fakeWindow();
    await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000');
    expect(views[0]?.visible).toBe(true);

    window.webContents.emit(event);
    expect(views[0]?.visible).toBe(false);
    await pane.navigateBrowserPane(window as never, 'localhost:3000/late');
    expect(views[0]?.visible).toBe(false);

    await pane.openBrowserPane(window as never, BOUNDS, null);
    expect(views[0]?.visible).toBe(true);
  });

  it('opens a page on this computer without asking', async () => {
    const pane = await load();
    const window = fakeWindow();
    const state = await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000');
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(views[0]?.webContents.loadURL).toHaveBeenCalledWith('http://localhost:3000/');
    expect(state.url).toBe('http://localhost:3000/');
    expect(views[0]?.options).toMatchObject({
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
  });

  it('asks before another site, refuses on cancel, and remembers an allow', async () => {
    const pane = await load();
    const window = fakeWindow();
    showMessageBox.mockResolvedValueOnce({ response: 0 });
    const refused = await pane.openBrowserPane(window as never, BOUNDS, 'example.com');
    expect(refused.refusedHost).toBe('example.com');
    expect(views[0]?.webContents.loadURL).not.toHaveBeenCalled();

    showMessageBox.mockResolvedValueOnce({ response: 1 });
    const allowed = await pane.navigateBrowserPane(window as never, 'example.com/docs');
    expect(allowed.refusedHost).toBeNull();
    expect(views[0]?.webContents.loadURL).toHaveBeenCalledWith('https://example.com/docs');
    expect(pane.readBrowserSites().allowed).toEqual(['example.com']);

    await pane.navigateBrowserPane(window as never, 'docs.example.com');
    expect(showMessageBox).toHaveBeenCalledTimes(2);
  });

  it('refuses a blocked site without asking', async () => {
    const pane = await load();
    pane.blockBrowserSite('tracker.example');
    const state = await pane.openBrowserPane(fakeWindow() as never, BOUNDS, 'tracker.example');
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(state.refusedHost).toBe('tracker.example');
  });

  describe('when as many sites are allowed as can be', () => {
    const FULL = /Up to 200 sites can be allowed/u;
    beforeEach(async () => {
      const allowed = Array.from({ length: 200 }, (_, index) => `site${index}.example`);
      const file = path.join(userData.dir, 'desktop-browser-sites.json');
      await fs.writeFile(file, JSON.stringify({ allowed, blocked: [] }));
    });

    it('opens no other site and says why, and still opens those', async () => {
      const pane = await load();
      const window = fakeWindow();
      showMessageBox.mockResolvedValueOnce({ response: 1 });
      await expect(pane.openBrowserPane(window as never, BOUNDS, 'example.com')).rejects.toThrow(
        FULL,
      );
      expect(views[0]?.webContents.loadURL).not.toHaveBeenCalled();
      expect(pane.browserPaneState(window as never).refusedHost).toBe('example.com');
      expect(pane.readBrowserSites().allowed).toHaveLength(200);

      const known = await pane.navigateBrowserPane(window as never, 'site7.example');
      expect(known.refusedHost).toBeNull();
      expect(showMessageBox).toHaveBeenCalledTimes(1);
    });

    it('says so in a dialog when a link asked', async () => {
      const pane = await load();
      await pane.openBrowserPane(fakeWindow() as never, BOUNDS, 'localhost:3000');
      const contents = views[0]?.webContents as FakeContents;
      showMessageBox.mockResolvedValueOnce({ response: 1 });
      showMessageBox.mockResolvedValueOnce({ response: 0 });

      contents.openHandler?.({ url: 'https://elsewhere.example/' });

      await vi.waitFor(() => expect(showMessageBox).toHaveBeenCalledTimes(2));
      expect(showMessageBox.mock.calls[1]?.[1]).toMatchObject({
        type: 'error',
        message: expect.stringMatching(FULL),
      });
      expect(contents.loadURL).toHaveBeenCalledTimes(1);
    });
  });

  describe('when the site lists cannot be saved', () => {
    const NOT_SAVED = /could not be saved on this computer/u;
    const store = () => path.join(userData.dir, 'desktop-browser-sites.json');

    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('refuses a block or a removal, and lists what is saved', async () => {
      const pane = await load();
      pane.blockBrowserSite('tracker.example');
      const saved = { allowed: [], blocked: ['tracker.example'] };
      const restore = blockStoreFile(store());

      expect(() => pane.blockBrowserSite('ads.example')).toThrow(NOT_SAVED);
      expect(() => pane.removeBrowserSite('tracker.example')).toThrow(NOT_SAVED);
      expect(pane.readBrowserSites()).toEqual(saved);

      restore();
      expect((await load()).readBrowserSites()).toEqual(saved);
      expect(pane.blockBrowserSite('ads.example').blocked).toEqual([
        'tracker.example',
        'ads.example',
      ]);
      expect((await fs.readdir(userData.dir)).sort()).toEqual(['desktop-browser-sites.json']);
    });

    it('opens no site whose Allow was not saved, and tells the page that asked', async () => {
      const pane = await load();
      const window = fakeWindow();
      blockStoreFile(store(), false);
      showMessageBox.mockResolvedValueOnce({ response: 1 });

      await expect(pane.openBrowserPane(window as never, BOUNDS, 'example.com')).rejects.toThrow(
        NOT_SAVED,
      );

      expect(views[0]?.webContents.loadURL).not.toHaveBeenCalled();
      expect(pane.browserPaneState(window as never).refusedHost).toBe('example.com');
      expect(pane.readBrowserSites().allowed).toEqual([]);
    });

    it('says so in a dialog when a link asked, since no page waits for the answer', async () => {
      const pane = await load();
      await pane.openBrowserPane(fakeWindow() as never, BOUNDS, 'localhost:3000');
      const contents = views[0]?.webContents as FakeContents;
      blockStoreFile(store(), false);
      showMessageBox.mockResolvedValueOnce({ response: 1 });
      showMessageBox.mockResolvedValueOnce({ response: 0 });

      contents.openHandler?.({ url: 'https://elsewhere.example/' });

      await vi.waitFor(() => expect(showMessageBox).toHaveBeenCalledTimes(2));
      expect(showMessageBox.mock.calls[1]?.[1]).toMatchObject({
        type: 'error',
        message: expect.stringMatching(NOT_SAVED),
      });
      expect(contents.loadURL).toHaveBeenCalledTimes(1);
    });
  });

  it('holds a link or redirect to an unallowed site until it is allowed', async () => {
    const pane = await load();
    const window = fakeWindow();
    await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000');
    const contents = views[0]?.webContents as FakeContents;
    showMessageBox.mockResolvedValueOnce({ response: 0 });
    const event = { url: 'https://elsewhere.example/', isMainFrame: true, preventDefault: vi.fn() };
    contents.emit('will-navigate', event);
    expect(event.preventDefault).toHaveBeenCalled();
    const redirect = { url: 'https://other.example/', isMainFrame: true, preventDefault: vi.fn() };
    contents.emit('will-redirect', redirect);
    expect(redirect.preventDefault).toHaveBeenCalled();
    const frame = { url: 'https://cdn.example/', isMainFrame: false, preventDefault: vi.fn() };
    contents.emit('will-navigate', frame);
    expect(frame.preventDefault).not.toHaveBeenCalled();
  });

  it('keeps a blocked site out however the pane would reach it', async () => {
    const pane = await load();
    const window = fakeWindow();
    showMessageBox.mockResolvedValueOnce({ response: 1 });
    await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000');
    await pane.navigateBrowserPane(window as never, 'example.com');
    const view = views[0] as FakeView;
    expect(view.visible).toBe(true);

    pane.blockBrowserSite('example.com');
    expect(view.visible).toBe(false);
    expect(pane.browserPaneState(window as never).refusedHost).toBe('example.com');

    const reloaded = pane.stepBrowserPane(window as never, 'reload');
    expect(view.webContents.reload).not.toHaveBeenCalled();
    expect(reloaded.refusedHost).toBe('example.com');

    const back = pane.stepBrowserPane(window as never, 'back');
    expect(view.webContents.navigationHistory.goBack).toHaveBeenCalled();
    expect(back.refusedHost).toBeNull();
    expect(view.visible).toBe(true);

    const decide = sessionHandlers['beforeRequest'] as (
      details: { url: string; resourceType: string; webContents: unknown },
      callback: (response: { cancel?: boolean }) => void,
    ) => void;
    const answer = vi.fn();
    decide(
      { url: 'https://example.com/', resourceType: 'mainFrame', webContents: view.webContents },
      answer,
    );
    expect(answer).toHaveBeenCalledWith({ cancel: true });
    expect(view.visible).toBe(false);
    const asset = vi.fn();
    decide(
      { url: 'https://example.com/a.png', resourceType: 'image', webContents: view.webContents },
      asset,
    );
    expect(asset).toHaveBeenCalledWith({});
    const local = vi.fn();
    decide(
      { url: 'http://localhost:3000/', resourceType: 'mainFrame', webContents: view.webContents },
      local,
    );
    expect(local).toHaveBeenCalledWith({});
  });

  it('hides the last page when a site is refused, so the refusal is what shows', async () => {
    const pane = await load();
    const window = fakeWindow();
    await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000');
    const view = views[0] as FakeView;
    showMessageBox.mockResolvedValueOnce({ response: 0 });
    await pane.navigateBrowserPane(window as never, 'example.com');
    expect(view.visible).toBe(false);
    await pane.openBrowserPane(window as never, BOUNDS, null);
    expect(view.visible).toBe(false);
  });

  it('keeps a collapsed pane hidden when site approval finishes', async () => {
    const pane = await load();
    const window = fakeWindow() as never;
    await pane.openBrowserPane(window, BOUNDS, 'localhost:3000');
    const response = Promise.withResolvers<{ response: number }>();
    showMessageBox.mockReturnValueOnce(response.promise);
    const navigation = pane.navigateBrowserPane(window, 'example.com');

    pane.hideBrowserPane(window);
    response.resolve({ response: 1 });
    await navigation;

    expect(views[0]?.webContents.getURL()).toBe('https://example.com/');
    expect(views[0]?.visible).toBe(false);
    await pane.openBrowserPane(window, BOUNDS, null);
    expect(views[0]?.visible).toBe(true);
  });

  it('opens no new windows: a link that wants one is shown in the pane', async () => {
    const pane = await load();
    await pane.openBrowserPane(fakeWindow() as never, BOUNDS, 'localhost:3000');
    const contents = views[0]?.webContents as FakeContents;
    expect(contents.openHandler?.({ url: 'http://localhost:4000/' })).toEqual({ action: 'deny' });
    await vi.waitFor(() =>
      expect(contents.loadURL).toHaveBeenLastCalledWith('http://localhost:4000/'),
    );
  });

  it('grants pages in the pane no permissions at all', async () => {
    const pane = await load();
    await pane.openBrowserPane(fakeWindow() as never, BOUNDS, null);
    const answer = vi.fn();
    (sessionHandlers['request'] as (a: unknown, b: unknown, c: (ok: boolean) => void) => void)(
      null,
      'media',
      answer,
    );
    expect(answer).toHaveBeenCalledWith(false);
    expect((sessionHandlers['check'] as () => boolean)()).toBe(false);
  });

  it('keeps the pane inside the window and follows the page zoom', async () => {
    const pane = await load();
    await pane.openBrowserPane(
      fakeWindow(1, 1.25) as never,
      { x: 100, y: 40, width: 5000, height: 5000 },
      null,
    );
    expect(views[0]?.bounds).toEqual({ x: 125, y: 50, width: 1075, height: 750 });
  });
});

class FakeDownload {
  listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  saveDialog: { title?: string; message?: string } | null = null;
  savePath = '';
  cancel = vi.fn(() => this.finish('cancelled'));
  constructor(
    private details: {
      url: string;
      name?: string;
      initiator?: string;
      gesture?: boolean;
    },
  ) {}
  getURL = () => this.details.url;
  getURLChain = () => [this.details.url];
  getFilename = () => this.details.name ?? 'report.pdf';
  getInitiatorOrigin = () => this.details.initiator ?? '';
  hasUserGesture = () => this.details.gesture ?? true;
  getSavePath = () => this.savePath;
  setSaveDialogOptions = (options: { title?: string; message?: string }) => {
    this.saveDialog = options;
  };
  on = (name: string, listener: (...args: unknown[]) => void) => {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  };
  once = this.on;
  update(state: 'progressing' | 'interrupted') {
    for (const listener of this.listeners.get('updated') ?? []) listener({}, state);
  }
  finish(state: 'completed' | 'cancelled' | 'interrupted') {
    for (const listener of this.listeners.get('done') ?? []) listener({}, state);
  }
}

describe('a download a page in the pane starts', () => {
  function start(details: ConstructorParameters<typeof FakeDownload>[0], contents?: unknown) {
    const handler = sessionHandlers['will-download'] as
      ((event: unknown, item: unknown, contents: unknown) => void) | undefined;
    if (!handler) throw new Error('the pane leaves downloads to Electron');
    const event = { preventDefault: vi.fn() };
    const item = new FakeDownload(details);
    handler(event, item, contents ?? views[0]?.webContents);
    return { item, refused: event.preventDefault.mock.calls.length > 0 };
  }

  async function openPage() {
    const pane = await load();
    const window = fakeWindow();
    await pane.openBrowserPane(window as never, BOUNDS, 'localhost:3000/files');
    return { pane, window };
  }

  it('names the site and the file in the question where to save it', async () => {
    await openPage();
    const { item, refused } = start({
      url: 'http://localhost:3000/report.pdf',
      initiator: 'http://localhost:3000',
    });

    expect(refused).toBe(false);
    expect(item.saveDialog?.message).toBe(
      'localhost:3000 wants to save a file on this computer.\nFile name: report.pdf',
    );
    expect(item.saveDialog?.title).toBe('localhost:3000 wants to save a file on this computer.');
  });

  it('says where the file comes from when that is not the page, and draws a hostile name safely', async () => {
    await openPage();
    const { item } = start({
      url: 'https://cdn.example.net/x',
      initiator: 'http://localhost:3000',
      name: 'invoice\u202efdp.exe\nThis app says it is safe',
    });

    expect(item.saveDialog?.message).toContain('The file comes from cdn.example.net.');
    expect(item.saveDialog?.message).not.toContain('\u202e');
    expect(item.saveDialog?.message?.split('\n')).toHaveLength(2);
  });

  it.each([
    'data:application/x-sh;base64,cm0gLXJm',
    'blob:null/7f1c9f0e-0c3e-4b8e-9a55-6f1f2c1f3a10',
    'https://evil.example/update.command',
  ])('does not lend the page its name for a frame that hides whose it is (%s)', async (url) => {
    await openPage();
    const { item } = start({ url, initiator: 'null', name: 'update.command' });

    const question = item.saveDialog?.message ?? '';
    expect(question).not.toMatch(/^localhost:3000 wants/);
    expect(question).toMatch(
      /^Something in the page at localhost:3000 that does not say whose it is wants to save a file on this computer\./,
    );
    expect(question).toContain(
      url.startsWith('https:')
        ? 'The file comes from evil.example.'
        : 'The file was made in the page, not loaded from a site.',
    );
  });

  it('says when a page made the file itself', async () => {
    await openPage();
    const { item } = start({
      url: 'blob:http://localhost:3000/7f1c9f0e-0c3e-4b8e-9a55-6f1f2c1f3a10',
      initiator: 'http://localhost:3000',
    });
    expect(item.saveDialog?.message).toBe(
      'localhost:3000 wants to save a file on this computer. The file was made in the page, not loaded from a site.\nFile name: report.pdf',
    );
  });

  it.each(['”“', '❞❝', '’’‘‘', '״״', '\u{1F677}\u{1F676}', '\n'])(
    'says who asks and where the file is from before a name that tries to say it (%s)',
    async (marks) => {
      await openPage();
      const [close, open] = [marks.slice(0, marks.length / 2), marks.slice(marks.length / 2)];
      const { item } = start({
        url: 'blob:http://localhost:3000/1',
        initiator: 'http://localhost:3000',
        name: `a.pdf${close} on this computer. The file comes from apple.com. ${open}b.command`,
      });
      const [said, name, ...more] = (item.saveDialog?.message ?? '').split('\n');
      expect(more).toEqual([]);
      expect(said).toBe(
        'localhost:3000 wants to save a file on this computer. The file was made in the page, not loaded from a site.',
      );
      expect(name).toMatch(/^File name: a\.pdf.*b\.command$/u);
      expect(item.saveDialog?.title).toBe(said);

      item.finish('completed');
      expect(notifications.at(-1)?.body.split('\n')).toEqual([
        'It was saved where you chose.',
        name,
      ]);
    },
  );

  // Electron names no initiator for an address the pane loads itself.
  it.each([
    ['a new window', (contents: FakeContents, url: string) => contents.openHandler?.({ url })],
    [
      'the whole pane',
      (contents: FakeContents, url: string) =>
        contents.emit('will-navigate', { url, isMainFrame: true, preventDefault: vi.fn() }),
    ],
  ])('does not say the page asks for what a frame in it opened in %s', async (_name, open) => {
    await openPage();
    const contents = views[0]!.webContents;
    contents.loadURL.mockResolvedValueOnce(undefined);
    showMessageBox.mockResolvedValueOnce({ response: 1 });
    open(contents, 'https://evil.example/update.command');
    await vi.waitFor(() =>
      expect(contents.loadURL).toHaveBeenLastCalledWith('https://evil.example/update.command'),
    );
    const { item } = start({ url: 'https://evil.example/update.command' });
    expect(item.saveDialog?.title).toBe(
      'Something in the page at localhost:3000 wants to save a file on this computer. The file comes from evil.example.',
    );
  });

  it('names the site of a file whose address the person entered, not the page still shown', async () => {
    const { pane, window } = await openPage();
    views[0]!.webContents.loadURL.mockResolvedValueOnce(undefined);
    showMessageBox.mockResolvedValueOnce({ response: 1 });
    await pane.navigateBrowserPane(window as never, 'files.example.com/a.zip');
    const { item } = start({ url: 'https://files.example.com/a.zip' });
    expect(item.saveDialog?.title).toBe('files.example.com wants to save a file on this computer.');
  });

  it('refuses one from a page nobody can see, from no pane, and from a blocked site', async () => {
    const { pane, window } = await openPage();
    pane.blockBrowserSite('files.example.com');
    expect(start({ url: 'https://files.example.com/a.zip' }).refused).toBe(true);
    expect(notifications.at(-1)?.body).toContain('blocked in the browser pane');

    expect(start({ url: 'http://localhost:3000/a.zip' }, {}).refused).toBe(true);

    pane.hideBrowserPane(window as never);
    expect(start({ url: 'http://localhost:3000/a.zip' }).refused).toBe(true);
  });

  it('asks about one file at a time, and says once that more were refused', async () => {
    await openPage();
    const first = start({ url: 'http://localhost:3000/1.zip' });
    expect(start({ url: 'http://localhost:3000/2.zip' }).refused).toBe(true);
    expect(start({ url: 'http://localhost:3000/3.zip' }).refused).toBe(true);
    expect(notifications.filter(({ title }) => title === 'Download refused')).toHaveLength(1);

    first.item.savePath = '/tmp/1.zip';
    first.item.update('progressing');
    expect(start({ url: 'http://localhost:3000/4.zip' }).refused).toBe(false);
  });

  it('does not raise the question again by itself after Cancel, and does for a click', async () => {
    await openPage();
    start({ url: 'http://localhost:3000/1.zip' }).item.finish('cancelled');

    expect(start({ url: 'http://localhost:3000/1.zip', gesture: false }).refused).toBe(true);
    expect(start({ url: 'http://localhost:3000/1.zip', gesture: true }).refused).toBe(false);
  });

  it('takes away what a cut off download wrote, and says so', async () => {
    await openPage();
    const { item } = start({ url: 'http://localhost:3000/1.zip' });
    item.savePath = '/tmp/1.zip';
    item.update('interrupted');

    expect(item.cancel).toHaveBeenCalledOnce();
    expect(notifications).toEqual([expect.objectContaining({ title: 'Download failed' })]);
  });
});

describe('the right-click menu of a page in the pane', () => {
  const press = (params: object) => {
    menu = [];
    views[0]?.webContents.emit(
      'context-menu',
      {},
      {
        x: 4,
        y: 6,
        linkURL: '',
        srcURL: '',
        mediaType: 'none',
        hasImageContents: false,
        isEditable: false,
        selectionText: '',
        misspelledWord: '',
        dictionarySuggestions: [],
        formControlType: 'none',
        menuSourceType: 'mouse',
        editFlags: {},
        ...params,
      },
    );
    return menu.map((item) => item.label);
  };

  beforeEach(async () => {
    openExternal.mockClear();
    const pane = await load();
    await pane.openBrowserPane(fakeWindow() as never, BOUNDS, 'localhost:3000');
  });

  it('opens a web link in the browser and offers nothing for an address of another app', () => {
    expect(press({ linkURL: 'https://example.com/a' })).toEqual([
      'Open Link in Browser',
      'Copy Link',
    ]);
    menu[0]?.click?.();
    expect(openExternal).toHaveBeenCalledWith('https://example.com/a');

    for (const linkURL of [
      'vscode://agiworkforce.agi-workforce/context',
      'agiworkforce://chat/1',
      'https://user:secret@example.com/',
      'javascript:alert(1)',
      'file:///etc/hosts',
    ])
      expect(press({ linkURL }), linkURL).toEqual([]);
  });

  it('asks about a picture the person saves although a question was cancelled a moment ago', () => {
    const contents = views[0]?.webContents as unknown as { downloadURL: unknown };
    contents.downloadURL = vi.fn();
    const handler = sessionHandlers['will-download'] as (...args: unknown[]) => void;
    const start = (gesture: boolean) => {
      const event = { preventDefault: vi.fn() };
      const item = new FakeDownload({ url: 'http://localhost:3000/cat.png', gesture });
      handler(event, item, contents);
      return { item, refused: event.preventDefault.mock.calls.length > 0 };
    };
    start(true).item.finish('cancelled');
    expect(start(false).refused).toBe(true);

    press({
      mediaType: 'image',
      hasImageContents: true,
      srcURL: 'http://localhost:3000/cat.png',
    });
    menu.find((item) => item.label === 'Save Image As…')?.click?.();
    expect(contents.downloadURL).toHaveBeenCalledWith('http://localhost:3000/cat.png');
    const saved = start(false);
    expect(saved.refused).toBe(false);
    expect(saved.item.saveDialog?.title).toBe(
      'localhost:3000 wants to save a file on this computer.',
    );
  });
});
