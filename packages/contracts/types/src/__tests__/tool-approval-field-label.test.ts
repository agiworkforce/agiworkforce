import { describe, expect, it } from 'vitest';
import { toolApprovalFieldLabel } from '../tool-approval-stakes';

describe('toolApprovalFieldLabel', () => {
  it.each([
    ['to', 'To'],
    ['event_id', 'Event id'],
    ['sendUpdates', 'Send updates'],
    ['time-zone', 'Time zone'],
    ['__', '__'],
  ])('reads %s as %s', (key, label) => {
    expect(toolApprovalFieldLabel(key)).toBe(label);
  });
});
