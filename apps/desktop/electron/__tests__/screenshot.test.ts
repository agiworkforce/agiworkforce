import type { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('../composerFocus');
type ScanModule1 = typeof import('../quickAsk');

import type { PickedArea } from '../areaPicker';

const DISPLAY = Buffer.from('the whole display');
const AREA = Buffer.from('the dragged area');

const clipboardWrites: string[] = [];
const notifications: { title: string; body: string }[] = [];
const captured = vi.fn();
let screenAvailable = true;
let permission = 'granted';
const composerFocused = vi.fn(async () => true);
let quickAsk: BrowserWindow | null = null;
let quickAskVisible = false;
const surfaceQuickAsk = vi.fn(() => {
  quickAskVisible = true;
  return quickAsk;
});

let focusedWindow: unknown = null;

vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => focusedWindow },
  clipboard: {
    clear: () => clipboardWrites.push('cleared'),
    writeText: async () => clipboardWrites.push('text'),
    write: async (items: { parts: Record<string, Blob> }[]) => {
      clipboardWrites.push((await items[0]?.parts['image/png']?.text()) ?? '');
    },
  },
  ClipboardItem: class {
    constructor(readonly parts: Record<string, Blob>) {}
  },
  desktopCapturer: {
    getSources: async ({ types }: { types: string[] }) => {
      captured(types[0]);
      const thumbnail = { isEmpty: () => false, toPNG: () => DISPLAY };
      return screenAvailable ? [{ id: 'window:7:0', display_id: '1', thumbnail }] : [];
    },
  },
  dialog: { showMessageBox: vi.fn(async () => ({ response: 0 })) },
  Notification: Object.assign(
    class {
      constructor(readonly options: { title: string; body: string }) {}
      show() {
        notifications.push({ title: this.options.title, body: this.options.body });
      }
    },
    { isSupported: () => true },
  ),
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getDisplayNearestPoint: () => ({ id: 1, size: { width: 100, height: 100 }, scaleFactor: 1 }),
  },
  systemPreferences: { getMediaAccessStatus: () => permission },
}));

vi.mock('../composerFocus', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  focusPageComposer: composerFocused,
}));
vi.mock('../quickAsk', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  hideQuickAsk: () => {
    quickAskVisible = false;
  },
  isQuickAskVisible: () => quickAskVisible,
  quickAskPanel: () => quickAsk,
  surfaceQuickAsk,
}));

const { captureToChat, captureWindowToChat } = await import('../screenshot');

const CHAT_URL = 'https://agiworkforce.com/chat/conversation-a';

/** A window whose page takes the pictures it is handed, unless told not to. */
function chatWindow(page: { url: string; id?: number; takes?: boolean } = { url: CHAT_URL }) {
  let visible = true;
  const pictures: string[] = [];
  const win = {
    isDestroyed: () => false,
    isVisible: () => visible,
    isMinimized: () => false,
    restore: vi.fn(),
    show: vi.fn(() => {
      visible = true;
    }),
    showInactive: vi.fn(() => {
      visible = true;
    }),
    blur: vi.fn(),
    focus: vi.fn(),
    hide: vi.fn(() => {
      visible = false;
      if (focusedWindow === win) focusedWindow = null;
    }),
    webContents: {
      id: page.id ?? 1,
      focus: vi.fn(),
      isDestroyed: () => false,
      isLoading: () => false,
      getURL: () => page.url,
      executeJavaScript: async (script: string) => {
        if (page.takes === false) return false;
        const encoded = /atob\('([^']*)'\)/.exec(script)?.[1] ?? '';
        pictures.push(Buffer.from(encoded, 'base64').toString());
        return true;
      },
    },
  };
  const { hide, show, showInactive, blur } = win;
  return { win: win as unknown as BrowserWindow, pictures, hide, show, showInactive, blur };
}

const pick = (picked: PickedArea) => async () => picked;
const area = pick({ kind: 'picture', png: AREA });

beforeEach(() => {
  clipboardWrites.length = 0;
  notifications.length = 0;
  captured.mockClear();
  surfaceQuickAsk.mockClear();
  screenAvailable = true;
  permission = 'granted';
  focusedWindow = null;
  quickAsk = null;
  quickAskVisible = false;
  composerFocused.mockReset().mockResolvedValue(true);
});

describe('what is captured', () => {
  it('attaches the area the person dragged, and nothing more of the screen', async () => {
    const { win, pictures } = chatWindow();
    await captureToChat(win, area);
    expect(pictures).toEqual([AREA.toString()]);
    expect(captured).not.toHaveBeenCalled();
  });

  it('attaches the whole display when they ask for it', async () => {
    const { win, pictures } = chatWindow();
    await captureToChat(win, pick({ kind: 'whole-display' }));
    expect(pictures).toEqual([DISPLAY.toString()]);
  });

  it('attaches nothing and says nothing after Escape, and brings the window back', async () => {
    const { win, pictures, hide, show } = chatWindow();
    focusedWindow = win;
    await captureToChat(win, pick({ kind: 'cancelled' }));
    expect(pictures).toEqual([]);
    expect(notifications).toEqual([]);
    expect(clipboardWrites).toEqual([]);
    expect(hide).toHaveBeenCalled();
    expect(show).toHaveBeenCalled();
  });

  it('gives the window back behind the app the person was in after Escape', async () => {
    const { win, show, showInactive, blur } = chatWindow();
    await captureToChat(win, pick({ kind: 'cancelled' }));
    expect(win.isVisible()).toBe(true);
    expect(show).not.toHaveBeenCalled();
    expect(showInactive).toHaveBeenCalledTimes(1);
    expect(blur).toHaveBeenCalledTimes(process.platform === 'darwin' ? 1 : 0);
  });

  it.runIf(process.platform === 'darwin')(
    'shows no area picker while macOS does not allow a picture of the screen',
    async () => {
      permission = 'denied';
      const picker = vi.fn(area);
      await captureToChat(chatWindow().win, picker);
      expect(picker).not.toHaveBeenCalled();
      expect(captured).toHaveBeenCalledWith('screen');
    },
  );
});

describe('where the picture goes', () => {
  it('goes to Quick Ask when that is where the capture began', async () => {
    const main = chatWindow();
    const panel = chatWindow({ url: 'https://agiworkforce.com/quick-ask', id: 2 });
    quickAsk = panel.win;
    quickAskVisible = true;

    await captureToChat(main.win, area);

    expect(panel.pictures).toEqual([AREA.toString()]);
    expect(main.pictures).toEqual([]);
    expect(main.hide).not.toHaveBeenCalled();
    expect(main.show).not.toHaveBeenCalled();
    expect(quickAskVisible).toBe(true);
  });

  it('brings Quick Ask back after Escape', async () => {
    quickAsk = chatWindow({ url: 'https://agiworkforce.com/quick-ask', id: 2 }).win;
    quickAskVisible = true;
    await captureToChat(chatWindow().win, pick({ kind: 'cancelled' }));
    expect(quickAskVisible).toBe(true);
    expect(surfaceQuickAsk).toHaveBeenCalledTimes(1);
  });

  it('sends a captured window to Quick Ask too', async () => {
    const panel = chatWindow({ url: 'https://agiworkforce.com/quick-ask', id: 2 });
    quickAsk = panel.win;
    quickAskVisible = true;
    await captureWindowToChat(chatWindow().win, async () => 7);
    expect(panel.pictures).toEqual([DISPLAY.toString()]);
  });

  it('does not reach another conversation the window moved to while capturing', async () => {
    const page = { url: CHAT_URL };
    const { win, pictures } = chatWindow(page);
    composerFocused.mockImplementation(async () => {
      page.url = 'https://agiworkforce.com/chat/conversation-b';
      return true;
    });
    await captureToChat(win, area);
    expect(pictures).toEqual([]);
    expect(clipboardWrites).toEqual([AREA.toString()]);
    expect(notifications.at(-1)?.title).toMatch(/copied to clipboard/i);
  });

  it('does not reach a page that is not the product', async () => {
    const { win, pictures } = chatWindow({ url: 'https://accounts.example.com/sign-in' });
    await captureToChat(win, area);
    expect(pictures).toEqual([]);
    expect(clipboardWrites).toEqual([AREA.toString()]);
  });
});

describe('what the person had copied', () => {
  it.each([
    ['a capture', () => captureToChat(chatWindow().win, area)],
    ['a window capture', () => captureWindowToChat(chatWindow().win, async () => 7)],
  ])('is never touched by %s that was attached', async (_name, capture) => {
    await capture();
    expect(clipboardWrites).toEqual([]);
  });

  it('is replaced only when the picture has nowhere else to go, and they are told', async () => {
    await captureToChat(chatWindow({ url: CHAT_URL, takes: false }).win, area);
    expect(clipboardWrites).toEqual([AREA.toString()]);
    expect(notifications.at(-1)?.title).toMatch(/copied to clipboard/i);
  });

  it('is said to be replaced when a picture arrived there instead of here', async () => {
    const { win, pictures } = chatWindow();
    await captureToChat(win, pick({ kind: 'clipboard-changed' }));
    expect(pictures).toEqual([]);
    expect(clipboardWrites).toEqual([]);
    expect(win.isVisible()).toBe(true);
    expect(notifications).toEqual([
      {
        title: 'Nothing was attached',
        body: expect.stringMatching(/new picture on your clipboard.*Control.*paste/),
      },
    ]);
  });

  it('is left alone when there was no screen to capture or the capture failed', async () => {
    screenAvailable = false;
    await captureToChat(chatWindow().win, pick({ kind: 'whole-display' }));
    composerFocused.mockRejectedValue(new Error('the renderer went away'));
    await captureToChat(chatWindow().win, area);
    expect(notifications.map(({ title }) => title)).toEqual([
      'Screenshot failed',
      'Screenshot failed',
    ]);
    expect(clipboardWrites).toEqual([]);
  });
});
