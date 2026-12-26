import type { HostCommand } from './host-bridge';

/**
 * Everything the shell and the AGI Code view say to each other. The view gets
 * how its window looks and may ask for two places outside it. It has no other
 * way to the shell, so a new power has to be added here, in the open.
 */
export const AGI_CODE_FRAME_CHANNELS = {
  read: 'agi-code:frame-read',
  changed: 'agi-code:frame-changed',
  ask: 'agi-code:frame-ask',
} as const;

/** The name the view finds the channel under. A browser has none. */
export const AGI_CODE_FRAME_KEY = 'agiDesktopFrame';

export const AGI_CODE_FRAME_PLATFORMS = ['darwin', 'win32', 'linux'] as const;

export type AgiCodeFramePlatform = (typeof AGI_CODE_FRAME_PLATFORMS)[number];

export interface AgiCodeFrame {
  platform: AgiCodeFramePlatform;
  fullScreen: boolean;
  /**
   * The corner at the top left that the window buttons cover, in the view's own
   * CSS pixels with its zoom already taken into account. Both are 0 where there
   * are no buttons over the view.
   */
  windowButtons: { width: number; height: number };
  theme: 'light' | 'dark';
  /** The zoom the shell gave the view. 1 is 100%. */
  zoom: number;
}

/** What the view may ask the app for: its own home, and the settings of the app. */
export const AGI_CODE_ASKS = ['home', 'settings'] as const;

export type AgiCodeAsk = (typeof AGI_CODE_ASKS)[number];

export function isAgiCodeAsk(value: unknown): value is AgiCodeAsk {
  return AGI_CODE_ASKS.some((ask) => ask === value);
}

const isSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function isAgiCodeFrame(value: unknown): value is AgiCodeFrame {
  if (!value || typeof value !== 'object') return false;
  const { platform, fullScreen, windowButtons, theme, zoom } = value as Record<string, unknown>;
  const buttons = windowButtons as Record<string, unknown> | null | undefined;
  return (
    AGI_CODE_FRAME_PLATFORMS.some((known) => known === platform) &&
    typeof fullScreen === 'boolean' &&
    typeof buttons === 'object' &&
    buttons !== null &&
    isSize(buttons['width']) &&
    isSize(buttons['height']) &&
    (theme === 'light' || theme === 'dark') &&
    isSize(zoom) &&
    zoom > 0
  );
}

/** What the preload of the view puts on its page, and all of it. */
export interface AgiCodeDesktopFrame {
  /** Null when the shell did not answer with a frame. */
  read(): Promise<AgiCodeFrame | null>;
  onChange(callback: (frame: AgiCodeFrame) => void): () => void;
  ask(place: AgiCodeAsk): void;
}

/**
 * Who a chord of the window menu belongs to while AGI Code is in front.
 *
 * `code`: AGI Code alone, and the menu item does the same there. `code-first`:
 * AGI Code while it has something to close, else the app. `app`: the app, and
 * AGI Code never sees the press.
 */
export type AgiCodeShortcutOwner = 'code' | 'code-first' | 'app';

export const AGI_CODE_SHORTCUT_OWNERS: Readonly<Record<string, AgiCodeShortcutOwner>> = {
  'host-new-chat': 'code',
  'host-new-window': 'app',
  'host-settings': 'app',
  'host-close-window': 'code-first',
  'host-back': 'code',
  'host-forward': 'code',
  'host-actual-size': 'app',
  'host-zoom-in': 'app',
  'host-zoom-out': 'app',
  'host-find': 'code',
  'host-find-next': 'code',
  'host-find-previous': 'code',
  'host-open-folder': 'code',
  'host-previous-chat': 'code',
  'host-next-chat': 'code',
  'host-previous-tab': 'code',
  'host-next-tab': 'code',
  'host-new-tab': 'code',
};

/**
 * The menu items that mean something in AGI Code too, and the chord that does
 * it there. The rest of the commands belong to the page alone.
 */
export const AGI_CODE_COMMAND_CHORDS: Readonly<Partial<Record<HostCommand, string>>> = {
  'toggle-sidebar': 'CommandOrControl+B',
  'open-search': 'CommandOrControl+Shift+F',
  find: 'CommandOrControl+F',
  'previous-chat': 'CommandOrControl+Shift+[',
  'next-chat': 'CommandOrControl+Shift+]',
  'previous-tab': 'Ctrl+Shift+Tab',
  'next-tab': 'Ctrl+Tab',
  'new-tab': 'CommandOrControl+T',
};
