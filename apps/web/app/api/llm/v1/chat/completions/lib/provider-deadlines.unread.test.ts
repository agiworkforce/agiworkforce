import { describe, expect, it } from 'vitest';
import { getDefaultModelFor } from '@agiworkforce/types';
import {
  CHAT_TOOL_LOOP_BUDGET_MS,
  TOOL_CALL_DEADLINE_MS,
  TURN_FIRST_TOKEN_BUDGET_MS,
} from '@/lib/deadline-policy';
import { unreadSilenceMs } from './provider-deadlines';

const model = getDefaultModelFor('free', 'chat');

describe('how long an unread answer may be silent', () => {
  it('is what a turn may take to its first word, and well inside the time of the run', () => {
    const silenceMs = unreadSilenceMs({ model, effort: null, usesTools: false });
    expect(silenceMs).toBe(TURN_FIRST_TOKEN_BUDGET_MS);
    expect(silenceMs).toBeLessThan(CHAT_TOOL_LOOP_BUDGET_MS / 2);
  });

  it('never cuts a tool call that is still within its own time', () => {
    expect(unreadSilenceMs({ model, effort: null, usesTools: true })).toBeGreaterThan(
      TOOL_CALL_DEADLINE_MS,
    );
  });
});
