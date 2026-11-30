import 'server-only';

import { getOptionalEnv } from '@shared/utils/env';

/**
 * GPT-Live bills a WebRTC session at its standby rate, well under the active
 * one, once it has heard no speech for `idle_timeout_s` and is set to wake on
 * speech; a muted microphone hears none, so muting reaches standby the same
 * way. The provider accepts 5 to 60 seconds. A call that stays in standby is
 * ended by the tab after the idle limit, with a one-line notice.
 * https://developers.openai.com/api/docs/guides/voice-latency-cost?api=live
 */
export const LIVE_VOICE_STANDBY_ENV = {
  standbyAfterSeconds: 'AGI_VOICE_STANDBY_AFTER_SECONDS',
  idleEndSeconds: 'AGI_VOICE_IDLE_END_SECONDS',
} as const;

const STANDBY_AFTER_DEFAULT_SECONDS = 10;
const STANDBY_AFTER_MIN_SECONDS = 5;
const STANDBY_AFTER_MAX_SECONDS = 60;
const IDLE_END_DEFAULT_SECONDS = 300;
const IDLE_END_MIN_SECONDS = 60;
const IDLE_END_MAX_SECONDS = 3_600;

function secondsFrom(name: string, fallback: number, min: number, max: number): number {
  const raw = getOptionalEnv(name)?.trim();
  const parsed = raw ? Number(raw) : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export interface LiveVoiceStandbyPolicy {
  /** Seconds without speech before the provider moves the call to standby. */
  standbyAfterSeconds: number;
  /** Seconds in standby before the tab ends the call. */
  idleEndSeconds: number;
}

export function liveVoiceStandbyPolicy(): LiveVoiceStandbyPolicy {
  return {
    standbyAfterSeconds: secondsFrom(
      LIVE_VOICE_STANDBY_ENV.standbyAfterSeconds,
      STANDBY_AFTER_DEFAULT_SECONDS,
      STANDBY_AFTER_MIN_SECONDS,
      STANDBY_AFTER_MAX_SECONDS,
    ),
    idleEndSeconds: secondsFrom(
      LIVE_VOICE_STANDBY_ENV.idleEndSeconds,
      IDLE_END_DEFAULT_SECONDS,
      IDLE_END_MIN_SECONDS,
      IDLE_END_MAX_SECONDS,
    ),
  };
}

/** The session fields that turn standby on, as GPT-Live's session create takes them. */
export function liveVoiceStandbySessionFields(policy: LiveVoiceStandbyPolicy) {
  return {
    wake_policy: { type: 'speech' as const },
    idle_timeout_s: policy.standbyAfterSeconds,
  };
}
