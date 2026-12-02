import { describe, expect, it } from 'vitest';

import {
  REMOTE_CONTROL_COMING_SOON_CODE,
  REMOTE_CONTROL_COMING_SOON_DETAIL,
  REMOTE_CONTROL_COMING_SOON_MESSAGE,
  REMOTE_CONTROL_RELEASE_STATE,
  REMOTE_CONTROL_RELEASE_STATES,
  remoteControlReleased,
} from '../remote-control-release';

describe('remote control release state', () => {
  it('ships as coming soon until the founder turns it on', () => {
    expect(REMOTE_CONTROL_RELEASE_STATE).toBe('coming_soon');
    expect(remoteControlReleased()).toBe(false);
  });

  it('reads released only for the released state', () => {
    expect(REMOTE_CONTROL_RELEASE_STATES).toEqual(['released', 'coming_soon']);
    expect(remoteControlReleased('released')).toBe(true);
    expect(remoteControlReleased('coming_soon')).toBe(false);
  });

  it('words the refusal in one line with no em dash', () => {
    expect(REMOTE_CONTROL_COMING_SOON_CODE).toBe('remote_control_coming_soon');
    for (const line of [REMOTE_CONTROL_COMING_SOON_MESSAGE, REMOTE_CONTROL_COMING_SOON_DETAIL]) {
      expect(line.includes(String.fromCharCode(0x2014))).toBe(false);
      expect(line).not.toContain('\n');
    }
  });
});
