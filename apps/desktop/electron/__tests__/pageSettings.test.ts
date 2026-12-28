import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import {
  HOST_OPEN_SETTINGS_EVENT,
  HOST_SETTINGS_HASH,
  HOST_SETTINGS_PANE_ID,
} from '@agiworkforce/local-runtime-contract';

vi.mock('electron', () => ({}));

const { openSettingsOverPage, settingsAddress, settingsAreOverPage } =
  await import('../pageSettings');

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

/** A page that cannot fetch the code of its Settings: it takes the address away again and shows no window. */
function givesUpOnItsAddress(afterMs: number): () => void {
  const follow = () => {
    if (!location.hash.startsWith('#settings/')) return;
    setTimeout(() => history.replaceState(null, '', location.pathname + location.search), afterMs);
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

  it('leaves the address to a page that opens Settings itself', async () => {
    const opens = vi.fn((event: Event) => event.preventDefault());
    addEventListener(HOST_OPEN_SETTINGS_EVENT, opens);
    stop = () => removeEventListener(HOST_OPEN_SETTINGS_EVENT, opens);
    const replaced = vi.spyOn(history, 'replaceState');

    expect(await openSettingsOverPage(page)).toBe(true);

    expect(opens).toHaveBeenCalledTimes(1);
    expect(replaced).not.toHaveBeenCalled();
    replaced.mockRestore();
  });

  it('leaves Settings that is open on the section it shows', async () => {
    document.body.innerHTML = `<div role="dialog"><section id="${HOST_SETTINGS_PANE_ID}"></section></div>`;
    history.replaceState(null, '', `${CHAT}#settings/billing`);
    expect(await openSettingsOverPage(page)).toBe(true);
    expect(address()).toBe(`${CHAT}#settings/billing`);
  });

  it.each([0, 150])(
    'leaves the page to say why its Settings did not open, %i ms after it was asked',
    async (afterMs) => {
      stop = givesUpOnItsAddress(afterMs);
      const opened = openSettingsOverPage(page);
      await vi.advanceTimersByTimeAsync(3_100);
      expect(await opened).toBe(true);
      expect(address()).toBe(CHAT);
    },
  );

  it('says so when the page has no Settings, and gives it its address back', async () => {
    const opened = openSettingsOverPage(page);
    await vi.advanceTimersByTimeAsync(3_100);
    expect(await opened).toBe(false);
    expect(address()).toBe(CHAT);
  });

  it('knows whether Settings lies over the page, on any section', async () => {
    expect(await settingsAreOverPage(page)).toBe(false);
    document.body.innerHTML = `<div role="dialog"><section id="${HOST_SETTINGS_PANE_ID}"></section></div>`;
    expect(await settingsAreOverPage(page)).toBe(true);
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

describe('where Settings opens in a window without a page of the product', () => {
  const origin = 'https://agiworkforce.com';

  it.each([
    [null, `${origin}/settings`],
    ['https://accounts.google.com/signin', `${origin}/settings`],
    [`${origin}/chat/one?view=files`, `${origin}/chat/one?view=files#settings/general`],
    [`${origin}/chat/one#message-3`, `${origin}/chat/one#settings/general`],
    [`${origin}/chat/one#settings/billing`, `${origin}/chat/one#settings/billing`],
  ])('for %s it is %s', (retryUrl, address) => {
    expect(settingsAddress(retryUrl, origin)).toBe(address);
  });
});
