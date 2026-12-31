import { PRODUCT_NAMES } from '@agiworkforce/types';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { desktopUpdatePrompt } from '../desktopCloudUpdate';
import { physicalCaptureSize } from '../runtime/computerUseProtocol';
import {
  EMPTY_WINDOW_STATE,
  adoptAccount,
  frameWorthRemembering,
  rememberRoute,
  resolveWindowRestore,
  type RememberedFrame,
  type WindowFrameReading,
} from '../windowState';
import {
  titleBarChrome,
  titleStripHeight,
  windowButtonsTrailingEdge,
  windowButtonsTrailingGutter,
} from '../windowChrome';

const REPO = resolve(process.cwd(), '../..');
const TOKENS = readFileSync(resolve(REPO, 'packages/ui/design-tokens/src/chat.css'), 'utf8');
const HOSTED_PAGE_CSS = readFileSync(resolve(REPO, 'apps/web/app/globals.css'), 'utf8');

function token(name: string): number {
  const match = TOKENS.match(new RegExp(`--${name}:\\s*(\\d+)px`));
  if (!match) throw new Error(`the design tokens no longer define --${name}`);
  return Number(match[1]);
}

const CHOSEN: RememberedFrame = {
  bounds: { x: 100, y: 120, width: 1000, height: 700 },
  maximized: false,
};

const WORK_AREA = { x: 0, y: 0, width: 1920, height: 1080 };

function reading(overrides: Partial<WindowFrameReading> = {}): WindowFrameReading {
  return {
    destroyed: false,
    minimized: false,
    fullScreen: false,
    maximized: false,
    bounds: { x: 300, y: 300, width: 800, height: 600 },
    workArea: WORK_AREA,
    ...overrides,
  };
}

const fills = (bounds: { width: number; height: number }, workArea: typeof WORK_AREA): boolean =>
  bounds.width >= workArea.width && bounds.height >= workArea.height;

describe('the strip the shell hands back to the page', () => {
  it('reserves exactly the room the window buttons need, and no more', () => {
    expect(token('chat-window-title-strip-inset')).toBe(
      windowButtonsTrailingEdge() + windowButtonsTrailingGutter(),
    );
  });

  it('gives the page the same strip height the window was built around', () => {
    expect(titleStripHeight()).toBe(token('chat-window-title-strip'));
  });

  it('hands the strip back on macOS and Windows, where the buttons float over it', () => {
    expect(titleBarChrome('darwin', false)).toMatchObject({ titleBarStyle: 'hiddenInset' });
    expect(titleBarChrome('win32', false)).toMatchObject({ titleBarStyle: 'hidden' });
    expect(titleBarChrome('linux', false)).toEqual({});
  });

  it('is draggable in the page, because the native title bar is gone', () => {
    expect(HOSTED_PAGE_CSS).toMatch(/-webkit-app-region:\s*drag/);
  });

  it('leaves the controls inside it clickable rather than draggable', () => {
    expect(HOSTED_PAGE_CSS).toMatch(/-webkit-app-region:\s*no-drag/);
  });

  it('starts the page after the buttons rather than underneath them', () => {
    expect(HOSTED_PAGE_CSS).toContain('--agi-window-title-strip-inset');
    expect(HOSTED_PAGE_CSS).toContain('var(--chat-window-title-strip-inset)');
  });

  it('starts the page at the edge in full screen, where the buttons are gone', () => {
    const fullScreen = HOSTED_PAGE_CSS.match(
      /html\[data-desktop-host\^='electron-darwin'\]\[data-host-full-screen\] \{([^}]*)\}/,
    );
    expect(fullScreen?.[1]).toContain(
      '--agi-window-traffic-inset: calc(16px / var(--agi-window-zoom))',
    );
  });

  it('drags the window from nowhere in full screen, or under AGI Code', () => {
    const rules = [...HOSTED_PAGE_CSS.matchAll(/([^{}]+)\{[^{}]*-webkit-app-region:\s*drag;/g)];
    expect(rules).toHaveLength(1);
    expect(rules[0]?.[1]?.replace(/\s+/g, ' ')).toContain(
      ":not( [data-host-full-screen], [data-desktop-host^='electron-darwin'][data-agi-code-shown] )",
    );
  });

  it('keeps the right end of the row free for the window buttons of Windows, and only there', () => {
    expect(HOSTED_PAGE_CSS.replace(/\s+/g, ' ')).toContain(
      '--agi-window-buttons-end: calc( 100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw) )',
    );
  });

  it('puts fold, back, forward and New chat at 96, 128, 160 and 192, the title at 216', () => {
    const inset = token('chat-window-title-strip-inset');
    const value = (name: string) => HOSTED_PAGE_CSS.match(new RegExp(`${name}: ([^;]+);`, 'g'));
    expect(value('--agi-window-fold-left')).toEqual([
      '--agi-window-fold-left: 10px;',
      '--agi-window-fold-left: 4px;',
      '--agi-window-fold-left: calc(var(--agi-window-traffic-inset) - 4px);',
      '--agi-window-fold-left: 10px;',
    ]);
    const fold = inset - 4;
    const history = Number(HOSTED_PAGE_CSS.match(/--agi-window-history-width: (6\d)px/)?.[1]);
    const centre = (left: number) => left + 16;
    expect([
      centre(fold),
      centre(fold + 32),
      centre(fold + 64),
      centre(fold + 32 + history),
      fold + 32 + history + 40,
    ]).toEqual([96, 128, 160, 192, 216]);
  });

  it('leaves the icon of fold where it is when its button grows to the size of a finger', () => {
    const mouse = HOSTED_PAGE_CSS.match(/--agi-window-fold-left: (\d+)px;/)?.[1];
    const finger = HOSTED_PAGE_CSS.match(
      /@media \(pointer: coarse\) \{\s*:root \{\s*--agi-window-fold-left: (\d+)px;/,
    )?.[1];
    expect(Number(finger) + 44 / 2).toBe(Number(mouse) + 32 / 2);
  });

  it('is as wide as that row needs at its narrowest, with Home and Code behind forward', () => {
    const narrowest = Number(
      readFileSync(resolve(REPO, 'packages/ui/ui/src/sidebar/width.ts'), 'utf8').match(
        /SIDEBAR_WINDOW_MIN_WIDTH = (\d+)/,
      )?.[1],
    );
    const forwardEnds = token('chat-window-title-strip-inset') - 4 + 3 * 32;
    const switchStarts = narrowest - 8 - 68;
    expect(switchStarts).toBeGreaterThanOrEqual(forwardEnds);
  });
});

describe('the size and state a window is put back at', () => {
  it('remembers the size the user dragged it to', () => {
    const settled = frameWorthRemembering(CHOSEN, reading(), fills);
    expect(settled).toEqual({
      bounds: { x: 300, y: 300, width: 800, height: 600 },
      maximized: false,
    });
  });

  it('remembers a zoomed window as zoomed rather than as the size it fills', () => {
    const settled = frameWorthRemembering(
      CHOSEN,
      reading({ maximized: true, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }),
      fills,
    );
    expect(settled).toEqual({ bounds: CHOSEN.bounds, maximized: true });
  });

  it('treats a window filling the work area as zoomed even when the platform says otherwise', () => {
    expect(
      frameWorthRemembering(
        CHOSEN,
        reading({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }),
        fills,
      ).maximized,
    ).toBe(true);
  });

  it('never learns its size from a minimized window', () => {
    expect(
      frameWorthRemembering(
        CHOSEN,
        reading({ minimized: true, bounds: { x: 0, y: 0, width: 1, height: 1 } }),
        fills,
      ),
    ).toEqual(CHOSEN);
  });

  it('never learns its size from a full-screen window', () => {
    expect(
      frameWorthRemembering(
        CHOSEN,
        reading({ fullScreen: true, bounds: { x: 0, y: 0, width: 1920, height: 1080 } }),
        fills,
      ),
    ).toEqual(CHOSEN);
  });

  it('never learns its size from a window that is being torn down', () => {
    expect(frameWorthRemembering(CHOSEN, reading({ destroyed: true }), fills)).toEqual(CHOSEN);
  });

  it('leaves a zoomed window zoomed when it is minimized from there', () => {
    const zoomed: RememberedFrame = { bounds: CHOSEN.bounds, maximized: true };
    expect(frameWorthRemembering(zoomed, reading({ minimized: true }), fills)).toEqual(zoomed);
  });
});

describe('moving between the modes the app offers', () => {
  const ACCOUNT = 'a'.repeat(32);

  it('keeps the signed-in account and the route it left', () => {
    const inCode = rememberRoute(
      adoptAccount({ ...EMPTY_WINDOW_STATE }, ACCOUNT),
      '/code',
      ACCOUNT,
    );
    const inLibrary = rememberRoute(inCode, '/chat/library', ACCOUNT);
    expect(adoptAccount(inLibrary, ACCOUNT)).toMatchObject({
      lastAccount: ACCOUNT,
      lastRoute: '/chat/library',
    });
  });

  it('drops the route only when a different account signs in', () => {
    const inCode = rememberRoute(
      adoptAccount({ ...EMPTY_WINDOW_STATE }, ACCOUNT),
      '/code',
      ACCOUNT,
    );
    expect(adoptAccount(inCode, 'b'.repeat(32)).lastRoute).toBeNull();
  });

  it('reopens on whichever mode the window was left in', () => {
    for (const route of ['/code', '/chat/library', '/projects', '/settings']) {
      const state = rememberRoute(adoptAccount({ ...EMPTY_WINDOW_STATE }, ACCOUNT), route, ACCOUNT);
      expect(resolveWindowRestore(state, [{ workArea: WORK_AREA }]).route).toBe(route);
    }
  });
});

describe('what the reader is told about an update', () => {
  it('says the app is current, and which versions it compared', () => {
    const prompt = desktopUpdatePrompt({
      available: false,
      currentVersion: '1.2.3',
      version: '1.2.3',
      latestVersion: '1.2.3',
      downloadUrl: 'https://agiworkforce.com/api/download',
    });
    expect(prompt).toMatchObject({ type: 'info', title: `${PRODUCT_NAMES.desktop} is up to date` });
    expect(prompt.detail).toContain('Installed: 1.2.3');
    expect(prompt.downloadButton).toBeNull();
  });

  it('offers the download only when there is one, and says it does not install itself', () => {
    const prompt = desktopUpdatePrompt({
      available: true,
      currentVersion: '1.2.3',
      version: '1.3.0',
      downloadUrl: 'https://agiworkforce.com/api/download',
    });
    expect(prompt.message).toContain('1.3.0');
    expect(prompt.detail).toContain('. Download the installer in your browser, then replace');
    expect(prompt.buttons[prompt.downloadButton ?? -1]).toBe('Download Installer');
  });

  it('says the check failed rather than saying the app is up to date', () => {
    const prompt = desktopUpdatePrompt({
      failure: 'AGI Desktop could not reach the update service.',
    });
    expect(prompt.type).toBe('error');
    expect(prompt.title).not.toContain('up to date');
    expect(prompt.downloadButton).toBeNull();
  });

  it('never tells the reader to download something on a failed check', () => {
    for (const prompt of [
      desktopUpdatePrompt({ failure: 'x' }),
      desktopUpdatePrompt({
        available: false,
        currentVersion: '1.0.0',
        version: '1.0.0',
        downloadUrl: '',
      }),
    ]) {
      expect(prompt.buttons).toEqual(['OK']);
    }
  });
});

describe('a screen the shell captures', () => {
  it('asks for the pixels the display actually has, not the points it reports', () => {
    expect(
      physicalCaptureSize({
        id: 1,
        label: 'built in',
        size: { width: 1512, height: 982 },
        scaleFactor: 2,
      }),
    ).toEqual({ width: 3024, height: 1964 });
  });

  it('captures a one-to-one display at its own size', () => {
    expect(
      physicalCaptureSize({
        id: 2,
        label: 'external',
        size: { width: 1920, height: 1080 },
        scaleFactor: 1,
      }),
    ).toEqual({ width: 1920, height: 1080 });
  });

  it('falls back to one rather than capturing nothing when a display reports no scale', () => {
    expect(
      physicalCaptureSize({
        id: 3,
        label: 'odd',
        size: { width: 800, height: 600 },
        scaleFactor: 0,
      }),
    ).toEqual({ width: 800, height: 600 });
  });
});
