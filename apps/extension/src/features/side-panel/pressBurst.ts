/** Send and Stop share one place in the composer, and the microphone moves into it when Send goes. */
export type ComposerPress = 'send' | 'stop' | 'stopping' | 'voice';

export const PRESS_BURST_MS = 500;

/**
 * Quick presses on one place belong to the control the first one hit. The web composer keeps the same
 * rule: a second press on Stop must not send the draft because Send has taken its place.
 */
export function createPressBurst(now: () => number = () => performance.now()): {
  /** Whether this press belongs to another control's burst; if so the burst goes on from here. */
  ignores: (press: ComposerPress) => boolean;
  /** A press that acts: Send and Stop start a burst, any other control ends it. */
  acts: (press: ComposerPress) => void;
} {
  let burst: { press: ComposerPress; at: number } | null = null;
  return {
    ignores(press) {
      const at = now();
      if (!burst || burst.press === press || at - burst.at >= PRESS_BURST_MS) return false;
      burst.at = at;
      return true;
    },
    acts(press) {
      burst = press === 'send' || press === 'stop' ? { press, at: now() } : null;
    },
  };
}
