import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { parseShellTokens, readShellTokens } from '../shellTokens.mjs';
import {
  altKeyWatcher,
  pageBackgroundColor,
  pagePalette,
  paintWindowButtons,
  paintWindows,
  titleBarChrome,
  titleStripHeight,
  trafficLightPosition,
  windowButtonsTrailingEdge,
  windowButtonsTrailingGutter,
} from '../windowChrome';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

describe('shell tokens', () => {
  it('reads the page background and the title strip out of the design tokens', () => {
    const tokens = readShellTokens(repoRoot);

    expect(tokens.pageBackgroundLight).toMatch(/^#[0-9a-f]{6}$/u);
    expect(tokens.pageBackgroundDark).toMatch(/^#[0-9a-f]{6}$/u);
    expect(tokens.pageBackgroundLight).not.toBe(tokens.pageBackgroundDark);
    expect(tokens.titleStripHeight).toBeGreaterThan(0);
    for (const ink of [
      tokens.pageInkLight,
      tokens.pageInkDark,
      tokens.pageSecondaryInkLight,
      tokens.pageSecondaryInkDark,
    ]) {
      expect(ink).toMatch(/^#[0-9a-f]{6}$/u);
    }
    expect(tokens.pageInkLight).not.toBe(tokens.pageInkDark);
  });

  it('resolves a dark background held as hsl channels on a foundation token', () => {
    const chat = `@layer base {
      :root {
        --chat-bg: #FAF9F7;
        --chat-fg: #0d0d0d;
        --chat-text-secondary: #5d5d5d;
        --chat-window-title-strip: 48px;
        --chat-window-title-strip-inset: 84px;
      }
      .dark {
        --chat-bg: hsl(var(--neutral-0));
        --chat-fg: hsl(var(--neutral-fg-1));
        --chat-text-secondary: #afafaf;
      }
    }`;
    const foundation = `@layer base {
      :root { --neutral-0: 210 50% 40%; --neutral-fg-1: 0 0% 100%; }
    }`;

    expect(parseShellTokens(chat, foundation)).toEqual({
      pageBackgroundLight: '#faf9f7',
      pageBackgroundDark: '#336699',
      pageInkLight: '#0d0d0d',
      pageInkDark: '#ffffff',
      pageSecondaryInkLight: '#5d5d5d',
      pageSecondaryInkDark: '#afafaf',
      titleStripHeight: 48,
      titleStripInset: 84,
    });
  });

  it('refuses to build when the page background token is gone', () => {
    const chat = '@layer base { :root { --chat-window-title-strip: 48px; } }';

    expect(() => parseShellTokens(chat, ':root { --neutral-0: 0 0% 0%; }')).toThrow(/--chat-bg/u);
  });

  it('refuses to build when the ink token is gone', () => {
    const chat = '@layer base { :root { --chat-bg: #ffffff; } .dark { --chat-bg: #000000; } }';

    expect(() => parseShellTokens(chat, ':root {}')).toThrow(/--chat-fg/u);
  });

  it('refuses to build when the title strip token is gone', () => {
    const chat = `@layer base {
      :root { --chat-bg: #ffffff; --chat-fg: #0d0d0d; --chat-text-secondary: #5d5d5d; }
      .dark { --chat-bg: #000000; --chat-fg: #ffffff; --chat-text-secondary: #afafaf; }
    }`;

    expect(() => parseShellTokens(chat, ':root {}')).toThrow(/--chat-window-title-strip/u);
  });

  it('reserves an inset that clears the window buttons instead of reaching them', () => {
    const tokens = readShellTokens(repoRoot);

    expect(tokens.titleStripInset).toBeGreaterThanOrEqual(
      windowButtonsTrailingEdge() + windowButtonsTrailingGutter(),
    );
  });
});

describe('traffic light position', () => {
  it('centres the window buttons in the strip the page reserves', () => {
    expect(trafficLightPosition(48)).toEqual({ x: 13, y: 16 });
    expect(trafficLightPosition(52)).toEqual({ x: 13, y: 18 });
  });

  it('follows the token rather than a fixed offset', () => {
    const short = trafficLightPosition(40);
    const tall = trafficLightPosition(64);

    expect(tall.y - short.y).toBe(12);
    expect(tall.x).toBe(short.x);
  });
});

describe('the native frame each platform keeps', () => {
  it('hands macOS the inset title bar and places the buttons in the strip', () => {
    const chrome = titleBarChrome('darwin', false);

    expect(chrome.titleBarStyle).toBe('hiddenInset');
    expect(chrome.trafficLightPosition).toEqual(trafficLightPosition(titleStripHeight()));
  });

  it('draws the window buttons of Windows over the row, a pixel short of its line', () => {
    expect(titleBarChrome('win32', true)).toEqual({
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#00000000',
        symbolColor: pagePalette(true).ink,
        height: titleStripHeight() - 1,
      },
    });
  });

  it('leaves Linux its own frame rather than drawing one', () => {
    expect(titleBarChrome('linux', false)).toEqual({});
  });

  it('paints a ground colour for each appearance, and not the same one twice', () => {
    expect(pageBackgroundColor(true)).toMatch(/^#[0-9a-f]{6}$/u);
    expect(pageBackgroundColor(false)).toMatch(/^#[0-9a-f]{6}$/u);
    expect(pageBackgroundColor(true)).not.toBe(pageBackgroundColor(false));
  });
});

describe('the appearance every open window follows', () => {
  function fakeWindow(destroyed = false) {
    const painted: string[] = [];
    return {
      painted,
      isDestroyed: () => destroyed,
      setBackgroundColor: (color: string) => painted.push(color),
    };
  }

  it('repaints every window, not only the one in front', () => {
    const windows = [fakeWindow(), fakeWindow(), fakeWindow()];

    expect(paintWindows(windows, true)).toBe(3);
    for (const win of windows) {
      expect(win.painted).toEqual([pageBackgroundColor(true)]);
    }
  });

  it('follows the appearance it is given rather than a fixed colour', () => {
    const win = fakeWindow();

    paintWindows([win], true);
    paintWindows([win], false);

    expect(win.painted).toEqual([pageBackgroundColor(true), pageBackgroundColor(false)]);
  });

  it('steps over a window that has been torn down', () => {
    const open = fakeWindow();
    const gone = fakeWindow(true);

    expect(paintWindows([gone, open], false)).toBe(1);
    expect(gone.painted).toEqual([]);
    expect(open.painted).toEqual([pageBackgroundColor(false)]);
  });
});

describe('the window buttons of Windows', () => {
  it('follow the appearance in every window that is still there', () => {
    const live = { isDestroyed: () => false, setTitleBarOverlay: vi.fn() };
    const gone = { isDestroyed: () => true, setTitleBarOverlay: vi.fn() };
    paintWindowButtons([live, gone], false);
    expect(live.setTitleBarOverlay).toHaveBeenCalledWith(
      expect.objectContaining({ symbolColor: pagePalette(false).ink }),
    );
    expect(gone.setTitleBarOverlay).not.toHaveBeenCalled();
  });
});

describe('Alt in a window without a menu bar', () => {
  const plain = { control: false, shift: false, meta: false };
  const down = (key: string, more = {}) => ({ type: 'keyDown', key, ...plain, ...more });
  const up = (key: string) => ({ type: 'keyUp', key, ...plain });
  const presses = (...keys: { type: string; key: string }[]) => {
    const openMenu = vi.fn();
    const watch = altKeyWatcher(openMenu);
    for (const key of keys) watch({ ...plain, ...key });
    return openMenu.mock.calls.length;
  };

  it('opens the menu when it is pressed and let go alone', () => {
    expect(presses(down('Alt'), up('Alt'))).toBe(1);
    expect(presses(down('Alt'), down('Alt'), up('Alt'), up('Alt'))).toBe(1);
  });

  it('does nothing as part of another combination', () => {
    expect(presses(down('Alt'), down('ArrowLeft'), up('ArrowLeft'), up('Alt'))).toBe(0);
    expect(presses(down('Alt', { control: true }), up('Alt'))).toBe(0);
    expect(presses(up('Alt'))).toBe(0);
  });
});
