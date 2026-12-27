import { PRODUCT_NAMES } from '@agiworkforce/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ELECTRON_IPC_CHANNELS } from '../../src/lib/tauri-electron/bridgeContract';

const notifications: { title: string; body: string }[] = [];

vi.mock('electron', () => ({
  Notification: Object.assign(
    function NotificationMock(options: { title: string; body: string }) {
      return {
        show: () => {
          notifications.push(options);
        },
      };
    },
    { isSupported: () => true },
  ),
}));

const focusPageComposer = vi.fn(async (_win: unknown) => true);
vi.mock('../composerFocus', () => ({
  focusPageComposer: (win: unknown) => focusPageComposer(win),
}));

const quickAsk = {
  visible: false,
  panel: null as FakeWindow | null,
  surfaced: null as FakeWindow | null,
};
const surfaceQuickAsk = vi.fn(() => quickAsk.surfaced);
vi.mock('../quickAsk', () => ({
  isQuickAskVisible: () => quickAsk.visible,
  quickAskPanel: () => quickAsk.panel,
  surfaceQuickAsk: () => surfaceQuickAsk(),
}));

const { dictateNewChat, dictationTarget, toggleGlobalDictation } =
  await import('../voiceDictation');

class FakeWindow {
  sent: string[] = [];
  focused = 0;
  destroyed = false;
  /** Whether the page has a composer listening for the press. */
  listens = true;
  dictating = false;
  private heard: (() => void) | null = null;
  webContents = {
    focus: vi.fn(),
    executeJavaScript: async () => this.dictating,
    ipc: {
      once: (_channel: string, listener: () => void) => {
        this.heard = listener;
      },
      removeListener: () => {
        this.heard = null;
      },
    },
    send: (channel: string) => {
      if (!this.listens) return;
      this.sent.push(channel);
      this.dictating = !this.dictating;
      this.heard?.();
    },
  };

  constructor(
    private readonly visible: boolean,
    private readonly minimized = false,
  ) {}

  isDestroyed(): boolean {
    return this.destroyed;
  }
  isVisible(): boolean {
    return this.visible;
  }
  isMinimized(): boolean {
    return this.minimized;
  }
  focus(): void {
    this.focused += 1;
  }
}

function asWindow(win: FakeWindow): never {
  return win as never;
}

describe('global dictation press', () => {
  const openMainWindow = vi.fn();

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    openMainWindow.mockClear();
    quickAsk.visible = false;
    quickAsk.panel = null;
    quickAsk.surfaced = null;
    surfaceQuickAsk.mockClear();
    focusPageComposer.mockReset();
    focusPageComposer.mockResolvedValue(true);
    notifications.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // Regression: a page without a message box, such as Library or Settings, took
  // the press and did nothing, and the log said it had worked.
  it('dictates in Quick Ask when the page in front has no message box', async () => {
    const main = new FakeWindow(true);
    const panel = new FakeWindow(true);
    quickAsk.surfaced = panel;
    focusPageComposer.mockImplementation(async (win) => win === panel);

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(main.sent).toEqual([]);
    expect(panel.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    expect(notifications).toEqual([]);
  });

  it('dictates in Quick Ask when what took the focus does not listen for dictation', async () => {
    vi.useFakeTimers();
    const main = new FakeWindow(true);
    main.listens = false;
    const panel = new FakeWindow(true);
    quickAsk.surfaced = panel;

    const press = toggleGlobalDictation(asWindow(main), openMainWindow);
    await vi.advanceTimersByTimeAsync(3_000);
    await press;

    expect(panel.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
  });

  it('waits for a Quick Ask page that is still loading', async () => {
    vi.useFakeTimers();
    const panel = new FakeWindow(true);
    quickAsk.surfaced = panel;
    focusPageComposer.mockResolvedValueOnce(false).mockResolvedValueOnce(false);

    const press = toggleGlobalDictation(asWindow(new FakeWindow(false)), openMainWindow);
    await vi.advanceTimersByTimeAsync(2_000);
    await press;

    expect(panel.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    expect(notifications).toEqual([]);
  });

  it('says so when Quick Ask cannot take it either', async () => {
    vi.useFakeTimers();
    quickAsk.surfaced = new FakeWindow(true);
    focusPageComposer.mockResolvedValue(false);

    const press = toggleGlobalDictation(asWindow(new FakeWindow(true)), openMainWindow);
    await vi.advanceTimersByTimeAsync(20_000);
    await press;

    expect(quickAsk.surfaced.sent).toEqual([]);
    expect(notifications.map((entry) => entry.title)).toEqual(['Dictation did not start']);
  });

  // The message box is hidden while a dictation runs, so it cannot take the focus then.
  it('ends a running dictation where it runs, though the message box is hidden', async () => {
    const main = new FakeWindow(true);
    await toggleGlobalDictation(asWindow(main), openMainWindow);
    focusPageComposer.mockResolvedValue(false);

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(main.sent).toHaveLength(2);
    expect(surfaceQuickAsk).not.toHaveBeenCalled();
  });

  describe('for a new chat', () => {
    it('opens one and starts dictating there once its message box is ready', async () => {
      vi.useFakeTimers();
      const main = new FakeWindow(true);
      const openNewChat = vi.fn(async () => asWindow(main));
      focusPageComposer.mockResolvedValueOnce(false);

      const press = dictateNewChat(asWindow(main), openNewChat);
      await vi.advanceTimersByTimeAsync(2_000);
      await press;

      expect(openNewChat).toHaveBeenCalledTimes(1);
      expect(main.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    });

    it('ends a running dictation instead of opening another chat over it', async () => {
      const main = new FakeWindow(true);
      main.dictating = true;
      const openNewChat = vi.fn(async () => asWindow(main));

      await dictateNewChat(asWindow(main), openNewChat);

      expect(openNewChat).not.toHaveBeenCalled();
      expect(main.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    });

    it('says so when the new chat never shows a message box', async () => {
      vi.useFakeTimers();
      const main = new FakeWindow(true);
      focusPageComposer.mockResolvedValue(false);

      const press = dictateNewChat(null, async () => asWindow(main));
      await vi.advanceTimersByTimeAsync(20_000);
      await press;

      expect(main.sent).toEqual([]);
      expect(notifications.map((entry) => entry.title)).toEqual(['Dictation did not start']);
    });
  });

  it('toggles capture in the visible main window without raising quick ask', async () => {
    const main = new FakeWindow(true);
    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(surfaceQuickAsk).not.toHaveBeenCalled();
    expect(main.focused).toBe(1);
    expect(focusPageComposer).toHaveBeenCalledWith(main);
    expect(main.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    expect(openMainWindow).not.toHaveBeenCalled();
  });

  it('raises the quick ask surface when the main window is hidden', async () => {
    const main = new FakeWindow(false);
    const raised = new FakeWindow(true);
    quickAsk.surfaced = raised;

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(surfaceQuickAsk).toHaveBeenCalledTimes(1);
    expect(raised.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    expect(main.sent).toEqual([]);
  });

  it('treats a minimized main window as hidden', async () => {
    const main = new FakeWindow(true, true);
    quickAsk.surfaced = main;

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(surfaceQuickAsk).toHaveBeenCalledTimes(1);
  });

  it('targets an open quick ask panel instead of closing or bypassing it', async () => {
    const main = new FakeWindow(true);
    const panel = new FakeWindow(true);
    quickAsk.visible = true;
    quickAsk.panel = panel;

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(surfaceQuickAsk).not.toHaveBeenCalled();
    expect(panel.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    expect(main.sent).toEqual([]);
  });

  it('opens the main window and says to press again when nothing can be raised', async () => {
    await toggleGlobalDictation(null, openMainWindow);

    expect(openMainWindow).toHaveBeenCalledTimes(1);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.title).toBe(`Opening ${PRODUCT_NAMES.desktop}`);
  });

  it('opens a new window rather than sending into a destroyed one', async () => {
    const main = new FakeWindow(true);
    main.destroyed = true;

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(openMainWindow).toHaveBeenCalledTimes(1);
    expect(main.sent).toEqual([]);
  });

  it('reaches the page the remote shell loads, which owns the capture', async () => {
    const main = new FakeWindow(true);

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(focusPageComposer).toHaveBeenCalledWith(main);
    expect(main.sent).toEqual([ELECTRON_IPC_CHANNELS.voiceHotkey]);
    expect(notifications).toHaveLength(0);
  });

  it('never sends into a window destroyed while the composer was focusing', async () => {
    const main = new FakeWindow(true);
    focusPageComposer.mockImplementationOnce(async () => {
      main.destroyed = true;
      return false;
    });

    await toggleGlobalDictation(asWindow(main), openMainWindow);

    expect(main.sent).toEqual([]);
  });

  it('reports no target at all when nothing can be surfaced', () => {
    expect(dictationTarget(null)).toBeNull();
  });
});
