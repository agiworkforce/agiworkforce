import {
  AGI_CODE_FRAME_PLATFORMS,
  AGI_CODE_SHORTCUT_OWNERS,
  HOST_MENU_SHORTCUTS,
  type AgiCodeFrame,
  type AgiCodeShortcutOwner,
} from '@agiworkforce/local-runtime-contract';
import {
  titleStripHeight,
  windowButtonsTrailingEdge,
  windowButtonsTrailingGutter,
  windowsWindowButtonsWidth,
} from '../windowChrome';

/** Chromium's own step: one level is a fifth larger or smaller. */
const ZOOM_FACTOR_PER_LEVEL = 1.2;

export interface CodeFrameReading {
  platform: NodeJS.Platform;
  fullScreen: boolean;
  dark: boolean;
  zoomLevel: number;
  /** Where the view is in its window, in the window's points. */
  place: { x: number; y: number };
}

/** Over the left end of the view on a Mac, over its right end on Windows, nowhere on Linux. */
function roomForWindowButtons({ platform, place }: CodeFrameReading) {
  if (platform === 'darwin')
    return {
      width: windowButtonsTrailingEdge() + windowButtonsTrailingGutter() - place.x,
      height: titleStripHeight() - place.y,
    };
  if (platform === 'win32')
    return { width: windowsWindowButtonsWidth(), height: titleStripHeight() - place.y };
  return { width: 0, height: 0 };
}

export function codeFrame(reading: CodeFrameReading): AgiCodeFrame {
  const zoom = Math.round(ZOOM_FACTOR_PER_LEVEL ** reading.zoomLevel * 10_000) / 10_000;
  const room = roomForWindowButtons(reading);
  const covered = !reading.fullScreen && room.width > 0 && room.height > 0;
  return {
    platform: AGI_CODE_FRAME_PLATFORMS.find((known) => known === reading.platform) ?? 'linux',
    fullScreen: reading.fullScreen,
    windowButtons: covered
      ? { width: Math.ceil(room.width / zoom), height: Math.ceil(room.height / zoom) }
      : { width: 0, height: 0 },
    theme: reading.dark ? 'dark' : 'light',
    zoom,
  };
}

type Modifier = 'control' | 'meta' | 'alt' | 'shift';

interface Chord {
  key: string;
  modifiers: Modifier[];
}

function chordOf(accelerator: string, platform: NodeJS.Platform): Chord {
  const parts = accelerator.split('+');
  const key = parts.pop() ?? '';
  const named: Record<string, Modifier> = {
    CommandOrControl: platform === 'darwin' ? 'meta' : 'control',
    Ctrl: 'control',
    Alt: 'alt',
    Shift: 'shift',
  };
  return { key, modifiers: parts.flatMap((part) => named[part] ?? []) };
}

/** What a key says when it is pressed with or without Shift, and where it is on the keyboard. */
const KEYS: Record<string, { says: readonly string[]; code: string }> = {
  '[': { says: ['[', '{'], code: 'BracketLeft' },
  ']': { says: [']', '}'], code: 'BracketRight' },
  '-': { says: ['-', '_'], code: 'Minus' },
  ',': { says: [',', '<'], code: 'Comma' },
  '0': { says: ['0', ')'], code: 'Digit0' },
  Plus: { says: ['+', '='], code: 'Equal' },
  Tab: { says: ['Tab'], code: 'Tab' },
};

export type PressedKey = Pick<
  Electron.Input,
  'key' | 'code' | 'control' | 'meta' | 'alt' | 'shift'
>;

/** A key of a layout without Latin letters says something else, so its place decides. */
const isLatin = (key: string): boolean => key.length > 1 || key <= '\x7f';

function isPressed(chord: Chord, input: PressedKey): boolean {
  const { says, code } = KEYS[chord.key] ?? {
    says: [chord.key.toLowerCase(), chord.key.toUpperCase()],
    code: `Key${chord.key}`,
  };
  if (isLatin(input.key) ? !says.includes(input.key) : input.code !== code) return false;
  return (['control', 'meta', 'alt', 'shift'] as const).every(
    (modifier) =>
      input[modifier] === chord.modifiers.includes(modifier) ||
      (chord.key === 'Plus' && modifier === 'shift'),
  );
}

/** Which chord of the window menu this is, and who has it while AGI Code is in front. */
export function menuShortcutPressed(
  input: PressedKey,
  platform: NodeJS.Platform,
): { id: string; owner: AgiCodeShortcutOwner } | null {
  const found = HOST_MENU_SHORTCUTS.find(({ accelerator }) =>
    isPressed(chordOf(accelerator, platform), input),
  );
  const owner = found && AGI_CODE_SHORTCUT_OWNERS[found.id];
  return found && owner ? { id: found.id, owner } : null;
}

/** The press of a chord as the view would get it from the keyboard. */
export function keyPress(
  accelerator: string,
  platform: NodeJS.Platform,
): Electron.KeyboardInputEvent[] {
  const { key, modifiers } = chordOf(accelerator, platform);
  return (['keyDown', 'keyUp'] as const).map((type) => ({ type, keyCode: key, modifiers }));
}
