import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { freeUsageRefusalError } from '@/lib/early-access/free-usage-program';
import { FREE_LANE_RECOVERY } from '@/lib/services/free-lane/stage';

import { freeBudgetReply, turnRefusalResponse } from './turn-refusal-reply';

const NOW = new Date('2026-12-20T10:00:00.000Z');

describe('freeBudgetReply', () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it('answers a busy Free line with a wait of seconds and the ways out, never a reset at midnight', async () => {
    const reply = freeBudgetReply(
      freeUsageRefusalError('capacity_busy', null),
      { action: 'upgrade', href: '/pricing' },
      'capacity_busy',
    );
    const response = turnRefusalResponse(reply);

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('10');
    const { error } = await response.json();
    expect(error).toMatchObject({
      code: 'free_capacity_unavailable',
      type: 'rate_limit_error',
      reason: 'capacity_busy',
      retry_at: '2026-12-20T10:00:10.000Z',
      recovery: FREE_LANE_RECOVERY,
    });
    expect(error).not.toHaveProperty('resets_at');
  });

  it('keeps the quota answer for a stop that lasts until its reset', () => {
    const reply = freeBudgetReply(
      freeUsageRefusalError('public_budget_exhausted', '2026-12-21T00:00:00.000Z'),
      null,
      'public_budget_exhausted',
    );
    expect(reply.error).toMatchObject({
      code: 'free_trial_token_budget_reached',
      type: 'insufficient_quota',
    });
    expect(reply.error).not.toHaveProperty('retry_at');
  });
});
