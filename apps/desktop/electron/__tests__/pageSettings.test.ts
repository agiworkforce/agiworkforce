import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import { HOST_SETTINGS_HASH, HOST_SETTINGS_PANE_ID } from '@agiworkforce/local-runtime-contract';

vi.mock('electron', () => ({}));

const { openSettingsOverPage } = await import('../pageSettings');

/** A window whose page is the document of this test, where the script really runs. */
const page = {
  isDestroyed: () => false,
  webContents: { executeJavaScript: async (script: string) => (0, eval)(script) as unknown },
} as unknown as BrowserWindow;

const CHAT = '/chat/one?view=files';
const address = () => location.pathname + location.search + location.hash;

/** The page's own answer to its address, after the time its code needs to arrive. */
function followsItsAddress(afterMs: number): () => void {
  const follow = () => {
    if (!location.hash.startsWith('#settings/')) return;
    setTimeout(() => {
      const settings = document.createElement('div');
      settings.setAttribute('role', 'dialog');
      settings.innerHTML = `<section id="${HOST_SETTINGS_PANE_ID}"></section>`;
      document.body.append(settings);
    }, afterMs);
  };
  addEventListener('hashchange', follow);
  return () => removeEventListener('hashchange', follow);
}

describe('opening Settings over the page in a window', () => {
  let stop: () => void = () => undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    history.replaceState({ kept: true }, '', CHAT);
  });
  afterEach(() => {
    stop();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('leaves the page where it is and adds nothing to its history', async () => {
    stop = followsItsAddress(400);
    const entries = history.length;
    const opened = openSettingsOverPage(page);
    await vi.advanceTimersByTimeAsync(500);
    expect(await opened).toBe(true);
    expect(address()).toBe(CHAT + HOST_SETTINGS_HASH);
    expect(history.length).toBe(entries);
  });

  it('leaves Settings that is open on the section it shows', async () => {
    document.body.innerHTML = `<div role="dialog"><section id="${HOST_SETTINGS_PANE_ID}"></section></div>`;
    history.replaceState(null, '', `${CHAT}#settings/billing`);
    expect(await openSettingsOverPage(page)).toBe(true);
    expect(address()).toBe(`${CHAT}#settings/billing`);
  });

  it('says so when the page has no Settings, and gives it its address back', async () => {
    const opened = openSettingsOverPage(page);
    await vi.advanceTimersByTimeAsync(3_100);
    expect(await opened).toBe(false);
    expect(address()).toBe(CHAT);
  });

  it('says so when the page does not run it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const broken = {
      isDestroyed: () => false,
      webContents: { executeJavaScript: () => Promise.reject(new Error('gone')) },
    } as unknown as BrowserWindow;
    expect(await openSettingsOverPage(broken)).toBe(false);
    warn.mockRestore();
  });
});
