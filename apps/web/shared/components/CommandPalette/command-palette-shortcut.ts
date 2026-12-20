import type { ShortcutChord } from '@agiworkforce/unified-chat';

/**
 * The chord CommandPaletteProvider listens for on the document. It sits
 * outside the shortcut registry because the provider claims it before the chat
 * page's handlers see it and it has no off switch or recorded replacement; the
 * Keyboard pane lists it from here so the list matches what the key does.
 */
export const COMMAND_PALETTE_SHORTCUT: ShortcutChord = { key: 'K', ctrl: true, meta: true };

export const COMMAND_PALETTE_SHORTCUT_DESCRIPTION = 'Open command palette';

/**
 * Whether a key press is the chord above. The provider asks this and the
 * Keyboard pane lists the same constant, so the two cannot name different keys:
 * every modifier the constant names is required here too. Command and Control
 * are interchangeable for the chord's `ctrl` and `meta`, as the pane's
 * "Cmd/Ctrl" shows; `control` is the Control key itself.
 *
 * Some browser keydown events carry no `key` (an autofill choice, for one), so
 * the modifiers and the key are read defensively and such an event is no match.
 */
export function matchesCommandPaletteShortcut(
  event: Partial<Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>>,
  chord: ShortcutChord = COMMAND_PALETTE_SHORTCUT,
): boolean {
  if (typeof event.key !== 'string' || event.key.toLowerCase() !== chord.key.toLowerCase()) {
    return false;
  }
  const control = Boolean(event.ctrlKey);
  const command = Boolean(event.metaKey);
  if (chord.control) {
    if (!control) return false;
  } else if ((chord.ctrl || chord.meta) && !control && !command) {
    return false;
  } else if (!chord.ctrl && !chord.meta && (control || command)) {
    return false;
  }
  return (
    Boolean(event.shiftKey) === Boolean(chord.shift) && Boolean(event.altKey) === Boolean(chord.alt)
  );
}
