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
/** Two taps this close together keep listening after the key came up. */
export const DOUBLE_TAP_MS = 400;
/**
 * Another key or a click this soon after the start means that the hold was an
 * ordinary shortcut. Later it is someone who has been talking, and what they
 * said is kept.
 */
export const SHORTCUT_WINDOW_MS = 1_000;

export interface GestureHandlers {
  /** Answers false when nothing was started, so the rest of the hold is ignored. */
  begin(mode: QuickWriteMode, handsFree: boolean): boolean;
  /** A second key joined the hold and made it another mode. */
  change(mode: QuickWriteMode): void;
  /** The key was let go, or tapped again to end a hands-free dictation. */
  finish(): void;
  /** The hold turned out to be an ordinary shortcut. */
  abandon(): void;
}

type State =
  | { at: 'idle' }
  | { at: 'waiting'; timer: ReturnType<typeof setTimeout> | null; mode: QuickWriteMode | null }
  | { at: 'active'; mode: QuickWriteMode; since: number }
  /** `tap` is where the key that ends it is: still down from the start, down again, or up. */
  | { at: 'hands-free'; since: number; tap: 'first' | 'again' | null }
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
export function createGestures(handlers: GestureHandlers, now: () => number = Date.now) {
  let chords: Record<QuickWriteMode, QuickWriteChord> = {
    dictate: QUICK_WRITE_OFF,
    speak: QUICK_WRITE_OFF,
    type: QUICK_WRITE_OFF,
  };
  let handsFree = false;
  let lastTap = Number.NEGATIVE_INFINITY;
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
      state = couldBecomeAChord(held)
        ? { at: 'waiting', timer: null, mode: null }
        : { at: 'draining' };
      return;
    }
    if (mode === 'dictate' && handsFree && now() - lastTap <= DOUBLE_TAP_MS) {
      lastTap = Number.NEGATIVE_INFINITY;
      state = handlers.begin(mode, true)
        ? { at: 'hands-free', since: now(), tap: 'first' }
        : { at: 'draining' };
      return;
    }
    const timer = setTimeout(
      () => {
        state = handlers.begin(mode, false)
          ? { at: 'active', mode, since: now() }
          : { at: 'draining' };
      },
      mode === 'type' ? HOLD_TO_TYPE_MS : HOLD_TO_TALK_MS,
    );
    state = { at: 'waiting', timer, mode };
  };

  const release = () => {
    const before = state;
    if (before.at === 'hands-free') {
      // A tap and then a hold is a hold: it ends when the key comes up.
      const held = before.tap === 'first' && now() - before.since >= DOUBLE_TAP_MS;
      const ends = before.tap === 'again' || held;
      state = ends ? { at: 'idle' } : { ...before, tap: null };
      if (ends) handlers.finish();
      return;
    }
    stopWaiting();
    state = { at: 'idle' };
    if (before.at === 'waiting' && before.mode === 'dictate') lastTap = now();
    // The typing field stays open after its key comes up.
    if (before.at === 'active' && before.mode !== 'type') handlers.finish();
  };

  return {
    setChords(next: Record<QuickWriteMode, QuickWriteChord>, twoTaps = false): void {
      chords = next;
      handsFree = twoTaps;
      stopWaiting();
      const speaking =
        state.at === 'hands-free' || (state.at === 'active' && state.mode !== 'type');
      state = state.at === 'active' ? { at: 'draining' } : { at: 'idle' };
      // The key that would have ended it may not be one of the keys any more.
      if (speaking) handlers.finish();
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
      if (state.at === 'hands-free') {
        if (state.tap !== 'first') {
          state = { ...state, tap: modeFor(held) === 'dictate' ? 'again' : null };
        }
        return;
      }
      if (state.at !== 'active') {
        wait(held);
        return;
      }
      const { mode, since } = state;
      if (mode === 'type') return;
      const next = modeFor(held);
      if (next !== null && next !== 'type' && next !== mode) {
        const grew = quickWriteChordKeys(chords[mode]).every((key) => held.includes(key));
        if (grew) {
          state = { at: 'active', mode: next, since };
          handlers.change(next);
          return;
        }
      }
      if (!quickWriteChordKeys(chords[mode]).every((key) => held.includes(key))) {
        state = { at: 'draining' };
        handlers.finish();
      }
    },

    otherKey(): void {
      lastTap = Number.NEGATIVE_INFINITY;
      if (state.at === 'waiting') {
        stopWaiting();
        state = { at: 'draining' };
        return;
      }
      if (state.at === 'hands-free') {
        // Typing and clicking are what hands-free leaves the hands for.
        if (state.tap !== 'first') {
          state = { ...state, tap: null };
          return;
        }
        // The key is still down from the start, so this is a hold like any other.
        const early = now() - state.since < SHORTCUT_WINDOW_MS;
        state = { at: 'draining' };
        if (early) handlers.abandon();
        else handlers.finish();
        return;
      }
      if (state.at === 'active' && state.mode !== 'type') {
        const early = now() - state.since < SHORTCUT_WINDOW_MS;
        state = { at: 'draining' };
        if (early) handlers.abandon();
        else handlers.finish();
      }
    },

    /** The press is over, whoever ended it. */
    ended(): void {
      if (state.at === 'hands-free') state = state.tap ? { at: 'draining' } : { at: 'idle' };
      else if (state.at === 'active') state = { at: 'draining' };
    },

    /** Forgets the hold without ending the press, for a listener that restarted. */
    reset(): void {
      stopWaiting();
      lastTap = Number.NEGATIVE_INFINITY;
      state = { at: 'idle' };
    },
  };
}

export type Gestures = ReturnType<typeof createGestures>;
