import { describe, expect, it, vi } from 'vitest';

import { LIVE_VOICE_STANDBY_EVENT, LiveVoiceIdleWatch } from '../live-voice-standby';

function watch(idleEndSeconds: number | null) {
  const onStandby = vi.fn();
  const onIdleEnded = vi.fn();
  const timers: Array<{ callback: () => void; ms: number; cleared: boolean }> = [];
  const idle = new LiveVoiceIdleWatch({
    idleEndSeconds,
    onStandby,
    onIdleEnded,
    setTimer: (callback, ms) => {
      const timer = { callback, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (handle) => {
      (handle as { cleared: boolean }).cleared = true;
    },
  });
  return { idle, onStandby, onIdleEnded, timers };
}

describe('LiveVoiceIdleWatch', () => {
  it('reports standby and ends the call once standby lasts the idle limit', () => {
    const { idle, onStandby, onIdleEnded, timers } = watch(300);
    expect(idle.observe(LIVE_VOICE_STANDBY_EVENT.paused)).toBe(true);
    expect(onStandby).toHaveBeenLastCalledWith(true);
    expect(timers).toHaveLength(1);
    expect(timers[0]!.ms).toBe(300_000);
    timers[0]!.callback();
    expect(onIdleEnded).toHaveBeenCalledTimes(1);
  });

  it('clears the idle end when speech resumes the call', () => {
    const { idle, onStandby, onIdleEnded, timers } = watch(300);
    idle.observe(LIVE_VOICE_STANDBY_EVENT.paused);
    expect(idle.observe(LIVE_VOICE_STANDBY_EVENT.resumed)).toBe(true);
    expect(onStandby).toHaveBeenLastCalledWith(false);
    expect(timers[0]!.cleared).toBe(true);
    expect(onIdleEnded).not.toHaveBeenCalled();
  });

  it('reports standby without ending the call when the server set no idle limit', () => {
    const { idle, onStandby, timers } = watch(null);
    idle.observe(LIVE_VOICE_STANDBY_EVENT.paused);
    expect(onStandby).toHaveBeenCalledWith(true);
    expect(timers).toHaveLength(0);
  });

  it('ignores every other event', () => {
    const { idle, onStandby } = watch(300);
    expect(idle.observe('session.usage.updated')).toBe(false);
    expect(onStandby).not.toHaveBeenCalled();
  });
});
