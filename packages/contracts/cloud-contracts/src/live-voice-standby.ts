/**
 * GPT-Live standby, as every live voice client handles it. A session created
 * to wake on speech pauses inference after its quiet window (`session.paused`,
 * billed at the standby rate) and resumes when the user speaks
 * (`session.resumed`). A call that stays in standby past the idle limit the
 * server returned is ended by the client with a one-line notice.
 */
export const LIVE_VOICE_STANDBY_EVENT = {
  paused: 'session.paused',
  resumed: 'session.resumed',
} as const;

export const LIVE_VOICE_STANDBY_COPY = {
  hint: 'Standing by. Speak to pick up where you left off.',
  idleEnded: 'The call ended after a long quiet spell. Start it again to keep talking.',
} as const;

/** The client-side close reason of a call ended at its idle limit. */
export const LIVE_VOICE_IDLE_CLOSE_REASON = 'idle_timeout';

export interface LiveVoiceIdleWatchOptions {
  /** Seconds in standby before the call ends, from the session create response; none means never. */
  idleEndSeconds: number | null | undefined;
  onStandby: (standby: boolean) => void;
  onIdleEnded: () => void;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Follows a session's standby events: reports each change and ends the call
 * once standby has lasted the idle limit. Speech resuming the call clears it.
 */
export class LiveVoiceIdleWatch {
  private readonly idleEndMs: number | null;
  private timer: unknown = null;
  private standby = false;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  constructor(private readonly options: LiveVoiceIdleWatchOptions) {
    const seconds = options.idleEndSeconds;
    this.idleEndMs = typeof seconds === 'number' && seconds > 0 ? seconds * 1_000 : null;
    this.setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer =
      options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  /** Feeds one server event; true when it was a standby event this watch consumed. */
  observe(type: string): boolean {
    if (type === LIVE_VOICE_STANDBY_EVENT.paused) {
      if (!this.standby) {
        this.standby = true;
        this.options.onStandby(true);
      }
      if (this.idleEndMs !== null && this.timer === null) {
        this.timer = this.setTimer(() => {
          this.timer = null;
          this.options.onIdleEnded();
        }, this.idleEndMs);
      }
      return true;
    }
    if (type === LIVE_VOICE_STANDBY_EVENT.resumed) {
      this.clear();
      if (this.standby) {
        this.standby = false;
        this.options.onStandby(false);
      }
      return true;
    }
    return false;
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }
}
