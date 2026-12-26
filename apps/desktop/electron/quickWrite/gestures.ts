import {
  QUICK_WRITE_MODES,
  QUICK_WRITE_OFF,
  quickWriteChordKeys,
  type QuickWriteChord,
  type QuickWriteKey,
  type QuickWriteMode,
} from '@agiworkforce/local-runtime-contract';

/**
 * How long a key is held before it means Quick Write. Shorter than the pause
 * before a person starts to speak, longer than the tap or the Command-C that
 * the same key also does.
 */
export const HOLD_TO_TALK_MS = 180;
export const HOLD_TO_TYPE_MS = 300;

export interface GestureHandlers {
  /** Answers false when nothing was started, so the rest of the hold is ignored. */
  begin(mode: QuickWriteMode): boolean;
  /** A second key joined the hold and made it another mode. */
  change(mode: QuickWriteMode): void;
  /** The key was let go. */
  finish(): void;
  /** The hold turned out to be an ordinary shortcut. */
  abandon(): void;
}

type State =
  | { at: 'idle' }
  | { at: 'waiting'; timer: ReturnType<typeof setTimeout> | null }
  | { at: 'active'; mode: QuickWriteMode }
  /** Every key has to come up before the next hold counts. */
  | { at: 'draining' };

function sameKeys(left: readonly QuickWriteKey[], right: readonly QuickWriteKey[]): boolean {
  return left.length === right.length && left.every((key) => right.includes(key));
}

/**
 * Turns the held modifier keys into one press at a time. It sees only which
 * watched keys are down and that something else was pressed; which other key
 * it was never reaches this process.
 */
export function createGestures(handlers: GestureHandlers) {
  let chords: Record<QuickWriteMode, QuickWriteChord> = {
    dictate: QUICK_WRITE_OFF,
    speak: QUICK_WRITE_OFF,
    type: QUICK_WRITE_OFF,
  };
  let state: State = { at: 'idle' };

  const modeFor = (held: readonly QuickWriteKey[]): QuickWriteMode | null =>
    QUICK_WRITE_MODES.find((mode) => {
      const keys = quickWriteChordKeys(chords[mode]);
      return keys.length > 0 && sameKeys(keys, held);
    }) ?? null;

  const couldBecomeAChord = (held: readonly QuickWriteKey[]): boolean =>
    QUICK_WRITE_MODES.some((mode) => {
      const keys = quickWriteChordKeys(chords[mode]);
      return keys.length > 0 && held.every((key) => keys.includes(key));
    });

  const stopWaiting = () => {
    if (state.at === 'waiting' && state.timer) clearTimeout(state.timer);
  };

  const wait = (held: readonly QuickWriteKey[]) => {
    stopWaiting();
    const mode = modeFor(held);
    if (mode === null) {
      state = couldBecomeAChord(held) ? { at: 'waiting', timer: null } : { at: 'draining' };
      return;
    }
    const timer = setTimeout(
      () => {
        state = handlers.begin(mode) ? { at: 'active', mode } : { at: 'draining' };
      },
      mode === 'type' ? HOLD_TO_TYPE_MS : HOLD_TO_TALK_MS,
    );
    state = { at: 'waiting', timer };
  };

  const release = () => {
    const before = state;
    stopWaiting();
    state = { at: 'idle' };
    // The typing field stays open after its key comes up.
    if (before.at === 'active' && before.mode !== 'type') handlers.finish();
  };

  return {
    setChords(next: Record<QuickWriteMode, QuickWriteChord>): void {
      chords = next;
      stopWaiting();
      state = state.at === 'active' ? { at: 'draining' } : { at: 'idle' };
    },

    watchedKeys(): QuickWriteKey[] {
      return [...new Set(QUICK_WRITE_MODES.flatMap((mode) => quickWriteChordKeys(chords[mode])))];
    },

    keys(held: readonly QuickWriteKey[]): void {
      if (held.length === 0) {
        release();
        return;
      }
      if (state.at === 'draining') return;
      if (state.at !== 'active') {
        wait(held);
        return;
      }
      const { mode } = state;
      if (mode === 'type') return;
      const now = modeFor(held);
      if (now !== null && now !== 'type' && now !== mode) {
        const grew = quickWriteChordKeys(chords[mode]).every((key) => held.includes(key));
        if (grew) {
          state = { at: 'active', mode: now };
          handlers.change(now);
          return;
        }
      }
      if (!quickWriteChordKeys(chords[mode]).every((key) => held.includes(key))) {
        state = { at: 'draining' };
        handlers.finish();
      }
    },

    otherKey(): void {
      if (state.at === 'waiting') {
        stopWaiting();
        state = { at: 'draining' };
      } else if (state.at === 'active' && state.mode !== 'type') {
        state = { at: 'draining' };
        handlers.abandon();
      }
    },

    /** Forgets the hold without ending the press, for a listener that restarted. */
    reset(): void {
      stopWaiting();
      state = { at: 'idle' };
    },
  };
}

export type Gestures = ReturnType<typeof createGestures>;
