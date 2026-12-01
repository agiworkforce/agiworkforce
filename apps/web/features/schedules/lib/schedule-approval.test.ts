import { describe, expect, it } from 'vitest';
import { scheduleApprovalPayload } from './schedule-approval';

const HASH = 'b'.repeat(64);
const run = {
  pendingApproval: {
    requestedAt: '2026-07-15T12:00:05.000Z',
    expiresAt: '2026-07-16T12:00:05.000Z',
    toolCalls: [
      {
        id: 'call-1',
        name: 'send_email',
        summary: 'Send the briefing',
        input: null,
        actionHash: HASH,
      },
    ],
  },
};

describe('the answer to a scheduled run waiting for approval', () => {
  it('names the action it approves by the hash its card carried', () => {
    expect(scheduleApprovalPayload(run, 'approved')).toEqual({
      decision: 'approved',
      toolCallIds: ['call-1'],
      actionHashes: { 'call-1': HASH },
    });
  });

  it('sends no hash with a denial', () => {
    expect(scheduleApprovalPayload(run, 'rejected')).toEqual({
      decision: 'rejected',
      toolCallIds: ['call-1'],
    });
  });

  it('answers nothing for a run that is not waiting', () => {
    expect(scheduleApprovalPayload({ pendingApproval: null }, 'approved')).toBeNull();
  });
});
