import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  LIVE_VOICE_STANDBY_ENV,
  liveVoiceStandbyPolicy,
  liveVoiceStandbySessionFields,
} from '../live-voice-standby';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('liveVoiceStandbyPolicy', () => {
  it('stands by after 10 quiet seconds and ends the call after 5 minutes by default', () => {
    expect(liveVoiceStandbyPolicy()).toEqual({ standbyAfterSeconds: 10, idleEndSeconds: 300 });
  });

  it('reads both from configuration, held to what the provider accepts', () => {
    vi.stubEnv(LIVE_VOICE_STANDBY_ENV.standbyAfterSeconds, '2');
    vi.stubEnv(LIVE_VOICE_STANDBY_ENV.idleEndSeconds, '120');
    expect(liveVoiceStandbyPolicy()).toEqual({ standbyAfterSeconds: 5, idleEndSeconds: 120 });
    vi.stubEnv(LIVE_VOICE_STANDBY_ENV.standbyAfterSeconds, '90');
    expect(liveVoiceStandbyPolicy().standbyAfterSeconds).toBe(60);
    vi.stubEnv(LIVE_VOICE_STANDBY_ENV.standbyAfterSeconds, 'soon');
    expect(liveVoiceStandbyPolicy().standbyAfterSeconds).toBe(10);
  });

  it('asks GPT-Live to wake on speech and stand by after the quiet window', () => {
    expect(liveVoiceStandbySessionFields({ standbyAfterSeconds: 10, idleEndSeconds: 300 })).toEqual(
      { wake_policy: { type: 'speech' }, idle_timeout_s: 10 },
    );
  });
});
