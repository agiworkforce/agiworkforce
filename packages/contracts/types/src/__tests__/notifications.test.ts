import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TARGET_KINDS, isNotificationTargetKind } from '../notifications';

describe('notification target kinds', () => {
  it('can point at an agent, beside every kind that existed before', () => {
    expect(isNotificationTargetKind('agent')).toBe(true);
    for (const kind of [
      'chat',
      'settings',
      'file',
      'artifact',
      'work',
      'research',
      'schedule',
      'browser-task',
      'code-session',
    ]) {
      expect(NOTIFICATION_TARGET_KINDS).toContain(kind);
    }
  });

  it('refuses a kind the feed table would reject', () => {
    expect(isNotificationTargetKind('agents')).toBe(false);
  });
});
