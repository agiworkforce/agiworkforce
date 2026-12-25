import { defaultHostShortcut, type HostShortcutKey } from '@agiworkforce/local-runtime-contract';

const GLYPHS: Readonly<Record<string, string>> = {
  Alt: '⌥',
  Shift: '⇧',
  CommandOrControl: '⌘',
};

/** The keys the app starts out with, in the marks a Mac prints on them. */
export function chordOf(key: HostShortcutKey): readonly string[] {
  return defaultHostShortcut(key)
    .split('+')
    .map((part) => GLYPHS[part] ?? part);
}
