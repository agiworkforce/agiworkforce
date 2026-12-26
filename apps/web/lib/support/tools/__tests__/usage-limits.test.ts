import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FREE_USAGE_REFUSAL_REASONS,
  freeUsageRefusalMessage,
} from '@/lib/early-access/free-usage-program';
import type { AccountUsageSummary } from '@/lib/services/managed-usage-summary-service';

vi.mock('server-only', () => ({}));

const usage = vi.hoisted(() => ({ summary: null as unknown }));
vi.mock('@/lib/services/managed-usage-summary-service', () => ({
  getManagedUsageSummary: vi.fn(async () => usage.summary),
}));

const { usageLimitsTool } = await import('../read/account');
const { redactFindings, redactSummary } = await import('../redaction');
const { getManagedUsageSummary } = await import('@/lib/services/managed-usage-summary-service');

const ACCOUNT = 'user_usage_tool_0001';
const db = {} as DatabaseAdapter;

function summaryOf(overrides: Partial<AccountUsageSummary>): AccountUsageSummary {
  return {
    usage_percentage: 3,
    usage_reset_at: '2026-12-21T00:00:00.000Z',
    session_usage_percentage: 3,
    session_reset_at: '2026-12-20T20:00:00.000Z',
    weekly_usage_percentage: 1,
    weekly_reset_at: '2026-12-27T00:00:00.000Z',
    flagship_weekly_usage_percentage: 0,
    flagship_weekly_reset_at: null,
    has_usage_remaining: true,
    ...overrides,
  } as AccountUsageSummary;
}

function run() {
  return usageLimitsTool.run(
    {
      db,
      viewer: { kind: 'customer', userId: ACCOUNT, sessionKey: ACCOUNT },
      subject: {
        conversationId: '11111111-1111-4111-8111-111111111111',
        ticketId: null,
        accountUserId: ACCOUNT,
      },
      now: new Date('2026-12-20T15:00:00.000Z'),
    },
    {},
  );
}

describe('usage.limits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the account of the conversation on the connection it was given', async () => {
    usage.summary = summaryOf({});
    await run();
    expect(getManagedUsageSummary).toHaveBeenCalledWith(db, ACCOUNT);
  });

  it('says usage remains, with the meters, and names no stop', async () => {
    usage.summary = summaryOf({});
    const outcome = await run();
    expect(outcome.summary).toBe(
      'Read the usage meters: usage remains, on the plan or in credits.',
    );
    expect(outcome.findings).toMatchObject({ has_usage_remaining: true });
    expect(outcome.findings).not.toHaveProperty('stop_reason');
    expect(outcome.findings['meters']).toContainEqual({
      meter: 'period',
      used_percentage: 3,
      resets_at: '2026-12-21T00:00:00.000Z',
    });
  });

  it('says a plan limit is reached when the customer has used their own allowance', async () => {
    usage.summary = summaryOf({ has_usage_remaining: false, usage_percentage: 100 });
    const outcome = await run();
    expect(outcome.summary).toBe('Read the usage meters: a plan limit is reached.');
    expect(outcome.findings).toMatchObject({ has_usage_remaining: false });
    expect(outcome.findings).not.toHaveProperty('stop_reason');
  });

  it('reports a Free program stop as a stop, with its reason, its message and when it lifts, and never as a plan limit', async () => {
    const message = freeUsageRefusalMessage('public_budget_exhausted', '2026-12-21T00:00:00.000Z');
    usage.summary = summaryOf({
      has_usage_remaining: false,
      program_stop: {
        reason: 'public_budget_exhausted',
        message,
        resets_at: '2026-12-21T00:00:00.000Z',
      },
    });
    const outcome = await run();
    expect(outcome.status).toBe('succeeded');
    expect(outcome.summary).not.toMatch(/plan limit/i);
    expect(outcome.summary).toMatch(/Free program has stopped turns for now/);
    expect(outcome.findings).toMatchObject({
      has_usage_remaining: false,
      stop_reason: 'public_budget_exhausted',
      stop_message: message,
      stop_lifts_at: '2026-12-21T00:00:00.000Z',
    });
    // The customer's own meters still go with it: they are what shows it is not their limit.
    expect(outcome.findings['meters']).toContainEqual({
      meter: 'period',
      used_percentage: 3,
      resets_at: '2026-12-21T00:00:00.000Z',
    });
  });

  it('carries a stop that does not lift by itself with no lift time', async () => {
    usage.summary = summaryOf({
      has_usage_remaining: false,
      program_stop: {
        reason: 'feature_paused',
        message: freeUsageRefusalMessage('feature_paused', null),
        resets_at: null,
      },
    });
    const outcome = await run();
    expect(outcome.findings).toMatchObject({ stop_reason: 'feature_paused', stop_lifts_at: null });
  });

  it('passes every stop reason and message through the record’s redaction unchanged', async () => {
    for (const reason of FREE_USAGE_REFUSAL_REASONS) {
      const message = freeUsageRefusalMessage(reason, '2026-12-21T00:00:00.000Z');
      usage.summary = summaryOf({
        has_usage_remaining: false,
        program_stop: { reason, message, resets_at: null },
      });
      const outcome = await run();
      expect(redactFindings(outcome.findings)).toMatchObject({
        stop_reason: reason,
        stop_message: message,
      });
      expect(redactSummary(outcome.summary)).toBe(outcome.summary);
    }
  });
});
