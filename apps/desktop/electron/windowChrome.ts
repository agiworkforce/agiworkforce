import type { BrowserWindowConstructorOptions, TitleBarOverlay } from 'electron';

/**
 * Window chrome for the cloud shell.
 *
 * The values below are injected by `build-main.mjs`, which reads them out
 * of `packages/ui/design-tokens/src` at build time. They are not defaults: a
 * literal here would let the window and the page it loads disagree about the
 * page background and about where the title strip ends, which is exactly the
 * drift that put the brand mark under the traffic lights the first time the
 * native title bar was hidden.
 */
declare const AGI_PAGE_BACKGROUND_LIGHT: string;
declare const AGI_PAGE_BACKGROUND_DARK: string;
declare const AGI_TITLE_STRIP_HEIGHT: number;
declare const AGI_PAGE_INK_LIGHT: string;
declare const AGI_PAGE_INK_DARK: string;
declare const AGI_PAGE_SECONDARY_INK_LIGHT: string;
declare const AGI_PAGE_SECONDARY_INK_DARK: string;

/**
 * AppKit's own metrics for the window buttons, not ours to choose: the group is
 * 16px tall including its focus ring, and a standard title bar leaves 13px of
 * leading space before the close button.
 */
const MACOS_WINDOW_BUTTON_HEIGHT = 16;
const MACOS_WINDOW_BUTTON_LEADING_INSET = 13;
const MACOS_WINDOW_BUTTON_DIAMETER = 12;
const MACOS_WINDOW_BUTTON_PITCH = 23;

/** Chromium draws minimise, maximise and close 46px wide each on Windows. */
const WINDOWS_WINDOW_BUTTONS_WIDTH = 46 * 3;

/**
 * Where the window buttons stop, so a page can be told where it may start.
 *
 * Measured off a real window rather than taken from the AppKit documentation:
 * `hiddenInset` spaces the group wider than a plain title bar does, and the
 * documented 20px pitch put the trailing edge 7px left of where it actually is,
 * which is how a brand mark ended up flush against the zoom button.
 */
export function windowButtonsTrailingEdge(): number {
  return (
    MACOS_WINDOW_BUTTON_LEADING_INSET + MACOS_WINDOW_BUTTON_PITCH * 2 + MACOS_WINDOW_BUTTON_DIAMETER
  );
}

/**
 * The gap the page must leave after the window buttons. A trailing gutter equal
 * to the platform's own leading inset; Claude's desktop app measures 13.5px in
 * the same place.
 */
export function windowButtonsTrailingGutter(): number {
  return MACOS_WINDOW_BUTTON_LEADING_INSET;
}

export function windowsWindowButtonsWidth(): number {
  return WINDOWS_WINDOW_BUTTONS_WIDTH;
}

export function titleStripHeight(): number {
  return AGI_TITLE_STRIP_HEIGHT;
}

export function pageBackgroundColor(prefersDark: boolean): string {
  return prefersDark ? AGI_PAGE_BACKGROUND_DARK : AGI_PAGE_BACKGROUND_LIGHT;
}

export interface PagePalette {
  readonly background: string;
  readonly ink: string;
  readonly secondaryInk: string;
}

/** The colours a screen the shell draws itself writes with, in one appearance. */
export function pagePalette(prefersDark: boolean): PagePalette {
  return prefersDark
    ? {
        background: AGI_PAGE_BACKGROUND_DARK,
        ink: AGI_PAGE_INK_DARK,
        secondaryInk: AGI_PAGE_SECONDARY_INK_DARK,
      }
    : {
        background: AGI_PAGE_BACKGROUND_LIGHT,
        ink: AGI_PAGE_INK_LIGHT,
        secondaryInk: AGI_PAGE_SECONDARY_INK_LIGHT,
      };
}

export interface PaintableWindow {
  isDestroyed(): boolean;
  setBackgroundColor(color: string): void;
}

/**
 * Repaints every open window for the current appearance.
 *
 * `nativeTheme.themeSource` already reaches each renderer's
 * `prefers-color-scheme` live, but the window's own background is a main-process
 * property: without this the Quick Ask panel and any second window keep the
 * ground colour they were created with until they are closed and reopened.
 * Returns how many were repainted.
 */
export function paintWindows(windows: Iterable<PaintableWindow>, prefersDark: boolean): number {
  const background = pageBackgroundColor(prefersDark);
  let painted = 0;
  for (const win of windows) {
    if (win.isDestroyed()) continue;
    win.setBackgroundColor(background);
    painted += 1;
  }
  return painted;
}

export function trafficLightPosition(stripHeight: number): { x: number; y: number } {
  return {
    x: MACOS_WINDOW_BUTTON_LEADING_INSET,
    y: Math.round((stripHeight - MACOS_WINDOW_BUTTON_HEIGHT) / 2),
  };
}

/** The window buttons of Windows, drawn over the page. One pixel less than the row, whose line runs on below them. */
export function windowButtonsOverlay(prefersDark: boolean): TitleBarOverlay {
  return {
    color: '#00000000',
    symbolColor: pagePalette(prefersDark).ink,
    height: titleStripHeight() - 1,
  };
}

/**
 * macOS and Windows hand the title strip back to the page and draw their window
 * buttons over its left and its right end. Linux keeps its native frame, where
 * the page owns nothing above the content area.
 */
export function titleBarChrome(
  platform: NodeJS.Platform,
  prefersDark: boolean,
): BrowserWindowConstructorOptions {
  if (platform === 'win32') {
    return { titleBarStyle: 'hidden', titleBarOverlay: windowButtonsOverlay(prefersDark) };
  }
  if (platform !== 'darwin') return {};
  return {
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: trafficLightPosition(titleStripHeight()),
  };
}

export interface OverlaidWindow {
  isDestroyed(): boolean;
  setTitleBarOverlay(overlay: TitleBarOverlay): void;
}

/** Follows the appearance with the window buttons of Windows, which the page cannot colour. */
export function paintWindowButtons(windows: Iterable<OverlaidWindow>, prefersDark: boolean): void {
  for (const win of windows) {
    if (!win.isDestroyed()) win.setTitleBarOverlay(windowButtonsOverlay(prefersDark));
  }
}

export interface PressedKey {
  type: string;
  key: string;
  control: boolean;
  shift: boolean;
  meta: boolean;
}

/**
 * Alt pressed and let go with nothing in between, the way Windows opens the
 * menu of a window. Without a native title bar there is no menu bar to answer it.
 */
export function altKeyWatcher(openMenu: () => void): (input: PressedKey) => void {
  let alone = false;
  return ({ type, key, control, shift, meta }) => {
    if (key !== 'Alt') {
      alone = false;
      return;
    }
    if (type === 'keyDown') {
      alone = !control && !shift && !meta;
      return;
    }
    if (type !== 'keyUp') return;
    if (alone) openMenu();
    alone = false;
  };
}
