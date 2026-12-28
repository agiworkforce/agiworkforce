import { describe, expect, it } from 'vitest';
import { planLimitOfResponse, planLimitSentence, readPlanLimitRefusal } from '../index';

const NOW = Date.parse('2026-12-27T18:00:00.000Z');
const MESSAGE = 'Today’s conversations are used up. Start more after midnight UTC.';

describe('a 429 that an allowance of the plan caused', () => {
  it('is told from one that waiting a moment clears', () => {
    expect(
      readPlanLimitRefusal({
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests.', reset_at: MESSAGE },
        rateLimit: { limit: 30 },
      }),
    ).toBeNull();
    expect(
      readPlanLimitRefusal({ error: { code: 'rate_limit_exceeded', message: 'Too many.' } }),
    ).toBeNull();
    for (const body of [null, 'busy', { error: 'busy' }, { error: { details: { code: 'x' } } }]) {
      expect(readPlanLimitRefusal(body)).toBeNull();
    }
  });

  it.each([
    [{ code: 'free_daily_conversation_limit_reached', resetsAt: '2026-12-28T00:00:00.000Z' }],
    [{ code: 'daily_upload_limit_reached', resets_at: '2026-12-28T00:00:00.000Z' }],
  ])('keeps the server’s sentence and says when it opens again', (details) => {
    const limit = readPlanLimitRefusal({
      error: { code: 'RATE_LIMIT_EXCEEDED', message: MESSAGE, details },
    });
    expect(limit).toMatchObject({ code: details.code, resetsAt: '2026-12-28T00:00:00.000Z' });
    expect(planLimitSentence(limit!, NOW)).toBe(`${MESSAGE} Resets in 6 hours.`);
  });

  it('reads a managed quota that names itself in the error', () => {
    const limit = readPlanLimitRefusal({
      error: { code: 'rolling_weekly_limit_reached', message: 'The week is used up.' },
    });
    expect(limit).toEqual({
      code: 'rolling_weekly_limit_reached',
      message: 'The week is used up.',
      resetsAt: null,
    });
    expect(planLimitSentence(limit!, NOW)).toBe('The week is used up.');
  });

  it('is only read from a 429 whose body can be read', async () => {
    const error = { code: 'RATE_LIMIT_EXCEEDED', message: MESSAGE, details: { code: 'a' } };
    expect(await planLimitOfResponse(Response.json({ error }, { status: 429 }))).toMatchObject({
      message: MESSAGE,
    });
    expect(await planLimitOfResponse(Response.json({ error }, { status: 503 }))).toBeNull();
    expect(await planLimitOfResponse(new Response('<html>', { status: 429 }))).toBeNull();
  });
});
