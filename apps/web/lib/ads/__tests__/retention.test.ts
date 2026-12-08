import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const cohorts = vi.hoisted(() => ({ rollUpAdCohorts: vi.fn() }));
vi.mock('../cohorts', () => cohorts);

import { AD_CLASSIFIER_CALL_REASONS, AD_DECISION_REASONS } from '../constants';
import { rollUpAdMetrics, runAdsRetention } from '../retention';
import { fakeDb } from './fakes';

const purgeCount = (counts: number[]) => {
  const queue = [...counts];
  return () => [{ count: queue.shift() ?? 0 }];
};

beforeEach(() => {
  vi.clearAllMocks();
  cohorts.rollUpAdCohorts.mockResolvedValue(0);
});

describe('runAdsRetention', () => {
  it('rolls up first, then deletes the events, decisions and facts past 30 days, in that order', async () => {
    const db = fakeDb([
      [/insert into public\.ad_metrics_daily/, [{ inserted: 12 }]],
      [/from public\.ad_events\s+where created_at/, purgeCount([3])],
      [/from public\.ad_decisions\s+where created_at/, purgeCount([2])],
      [/from public\.ad_turn_facts\s+where created_at/, purgeCount([5])],
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result).toEqual({
      rolledUpRows: 12,
      cohortRows: 0,
      purged: { ad_events: 3, ad_decisions: 2, ad_turn_facts: 5 },
      remaining: false,
    });
    expect(db.served).toHaveLength(4);
    expect(db.calls[0]?.sql).toContain('insert into public.ad_metrics_daily');
    expect(db.calls.slice(1).every((call) => call.params[0] === 30)).toBe(true);
  });

  it('reads no switch: the sweep is not gated, so data ages out after a kill', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const source = readFileSync(join(__dirname, '..', 'retention.ts'), 'utf8');

    expect(source).not.toMatch(/feature-flags|adsSwitchesPresent|adsAvailability/);
  });

  it('still purges when the rollup fails, so a defect in the totals never extends retention', async () => {
    const db = fakeDb([
      [
        /insert into public\.ad_metrics_daily/,
        () => {
          throw new Error('rollup defect');
        },
      ],
      [/from public\.ad_events\s+where created_at/, purgeCount([1])],
      [/from public\.ad_decisions\s+where created_at/, purgeCount([1])],
      [/from public\.ad_turn_facts\s+where created_at/, purgeCount([1])],
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result.rolledUpRows).toBe(0);
    expect(result.purged).toEqual({ ad_events: 1, ad_decisions: 1, ad_turn_facts: 1 });
  });

  it('rolls the cohorts up after the totals and before anything is deleted', async () => {
    const order: string[] = [];
    cohorts.rollUpAdCohorts.mockImplementation(async () => {
      order.push('cohorts');
      return 6;
    });
    const db = fakeDb([
      [/insert into public\.ad_metrics_daily/, () => (order.push('totals'), [{ inserted: 1 }])],
      [/from public\.ad_events\s+where created_at/, () => (order.push('purge'), [{ count: 0 }])],
      [/from public\.ad_decisions\s+where created_at/, [{ count: 0 }]],
      [/from public\.ad_turn_facts\s+where created_at/, [{ count: 0 }]],
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(order).toEqual(['totals', 'cohorts', 'purge']);
    expect(result.cohortRows).toBe(6);
  });

  it('still purges when the cohort rollup fails', async () => {
    cohorts.rollUpAdCohorts.mockRejectedValue(new Error('cohort defect'));
    const db = fakeDb([
      [/insert into public\.ad_metrics_daily/, [{ inserted: 0 }]],
      [/from public\.ad_events\s+where created_at/, purgeCount([2])],
      [/from public\.ad_decisions\s+where created_at/, purgeCount([0])],
      [/from public\.ad_turn_facts\s+where created_at/, purgeCount([0])],
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result.cohortRows).toBe(0);
    expect(result.purged.ad_events).toBe(2);
  });

  it('keeps going to the other tables when one purge fails, and reports that rows remain', async () => {
    const db = fakeDb([
      [/insert into public\.ad_metrics_daily/, [{ inserted: 0 }]],
      [
        /from public\.ad_events\s+where created_at/,
        () => {
          throw new Error('locked');
        },
      ],
      [/from public\.ad_decisions\s+where created_at/, purgeCount([4])],
      [/from public\.ad_turn_facts\s+where created_at/, purgeCount([4])],
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result.purged).toEqual({ ad_events: 0, ad_decisions: 4, ad_turn_facts: 4 });
    expect(result.remaining).toBe(true);
  });

  it('batches, and stops with rows remaining when the time budget is spent', async () => {
    let clock = 0;
    const db = fakeDb([
      [/insert into public\.ad_metrics_daily/, [{ inserted: 0 }]],
      [/from public\.ad_events\s+where created_at/, () => [{ count: 500 }]],
      [/from public\.ad_decisions\s+where created_at/, () => [{ count: 500 }]],
      [/from public\.ad_turn_facts\s+where created_at/, () => [{ count: 500 }]],
    ]);

    const result = await runAdsRetention(db, {
      budgetMs: 100,
      now: () => (clock += 40),
    });

    expect(result.remaining).toBe(true);
    expect(Object.values(result.purged).reduce((sum, count) => sum + count, 0)).toBeLessThan(
      10 * 500,
    );
  });

  it('does nothing and does not fail when the ads tables are not on this database yet', async () => {
    const db = fakeDb([
      [
        /insert into public\.ad_metrics_daily/,
        () => {
          throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
        },
      ],
    ]);

    expect(await runAdsRetention(db, { budgetMs: 10_000 })).toEqual({
      rolledUpRows: 0,
      cohortRows: 0,
      purged: { ad_events: 0, ad_decisions: 0, ad_turn_facts: 0 },
      remaining: false,
    });
    expect(db.calls).toHaveLength(1);
    expect(cohorts.rollUpAdCohorts).not.toHaveBeenCalled();
  });
});

describe('rollUpAdMetrics', () => {
  it('rolls up only closed days, idempotently, and keeps no user id', async () => {
    const db = fakeDb([[/insert into public\.ad_metrics_daily/, [{ inserted: 3 }]]]);

    expect(await rollUpAdMetrics(db)).toBe(3);

    const sql = db.calls[0]?.sql.replace(/\s+/g, ' ') ?? '';
    expect(sql).toContain('- 2');
    expect(sql).toContain('on conflict (day, arm, metric) do nothing');
    expect(sql).not.toMatch(/insert into public\.ad_metrics_daily \([^)]*user_id/);
    for (const metric of [
      'exposed_turns',
      'classifier_calls',
      'classifier_calls_per_ad',
      'fill_rate',
      'latency_p50_ms',
      'latency_p95_ms',
      'timeouts',
      'errors',
      'impressions',
      'clicks',
      'hides',
      'reports',
      'click_rate',
    ]) {
      expect(sql, metric).toContain(`'${metric}'`);
    }
  });

  it('counts a classifier call from the reasons only a classified turn can have', () => {
    for (const reason of AD_CLASSIFIER_CALL_REASONS) {
      expect(AD_DECISION_REASONS).toContain(reason);
    }
    expect(AD_CLASSIFIER_CALL_REASONS).not.toContain('holdout');
    expect(AD_CLASSIFIER_CALL_REASONS).not.toContain('cap_per_day');
    expect(AD_CLASSIFIER_CALL_REASONS).not.toContain('deadline');
  });
});
