import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import {
  HOST_PAGE_LEAVING_EVENT,
  type HostPageLeaving,
} from '@agiworkforce/local-runtime-contract';
import { loadNewChatOver } from '../pageLeaving';

vi.mock('electron', () => ({ app: { isPackaged: true } }));

const NEW_CHAT = 'https://agiworkforce.com/chat';
const loadURL = vi.fn(async (_address: string) => undefined);

function pageWith(overrides: Record<string, unknown> = {}): BrowserWindow {
  return {
    isDestroyed: () => false,
    loadURL,
    webContents: {
      isDestroyed: () => false,
      getURL: () => 'https://agiworkforce.com/chat/one',
      isLoadingMainFrame: () => false,
      // The window's page is the document of this test, where the script really runs.
      executeJavaScript: async (script: string) => (0, eval)(script) as unknown,
      ...overrides,
    },
  } as unknown as BrowserWindow;
}

function answers(work: Promise<unknown>): () => void {
  const listen = (event: Event) => (event as CustomEvent<HostPageLeaving>).detail.waitUntil(work);
  addEventListener(HOST_PAGE_LEAVING_EVENT, listen);
  return () => removeEventListener(HOST_PAGE_LEAVING_EVENT, listen);
}

const newChat = (win: BrowserWindow) => loadNewChatOver(win, () => NEW_CHAT);

describe('a new chat loaded over a page', () => {
  let stop: () => void = () => undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    loadURL.mockClear();
  });
  afterEach(() => {
    stop();
    stop = () => undefined;
    vi.useRealTimers();
  });

  it('waits until the page has saved the name being written', async () => {
    let save!: () => void;
    stop = answers(new Promise<void>((resolve) => (save = resolve)));
    const leaving = newChat(pageWith());
    await vi.advanceTimersByTimeAsync(500);
    expect(loadURL).not.toHaveBeenCalled();
    save();
    await leaving;
    expect(loadURL).toHaveBeenCalledExactlyOnceWith(NEW_CHAT);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves although the name could not be saved', async () => {
    stop = answers(Promise.reject(new Error('offline')));
    await newChat(pageWith());
    expect(loadURL).toHaveBeenCalledOnce();
  });

  it('leaves a page that is older than the shell at once', async () => {
    await newChat(pageWith());
    expect(loadURL).toHaveBeenCalledOnce();
  });

  it('waits no longer than three seconds', async () => {
    stop = answers(new Promise(() => undefined));
    void newChat(pageWith());
    await vi.advanceTimersByTimeAsync(2_900);
    expect(loadURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(loadURL).toHaveBeenCalledOnce();
  });

  it('asks nothing of a page that is still on its way', async () => {
    const executeJavaScript = vi.fn();
    await newChat(pageWith({ isLoadingMainFrame: () => true, executeJavaScript }));
    expect(executeJavaScript).not.toHaveBeenCalled();
    expect(loadURL).toHaveBeenCalledOnce();
  });

  it('leaves a page that does not run it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const executeJavaScript = () => Promise.reject(new Error('gone'));
    await newChat(pageWith({ executeJavaScript }));
    expect(loadURL).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
