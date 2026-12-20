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

/** The three purge statements and the backlog statements, each answered from a queue of counts. */
function purgeRoutes(
  counts: { events: number[]; decisions: number[]; facts: number[] },
  backlog: Record<'ad_events' | 'ad_decisions' | 'ad_turn_facts', number> = {
    ad_events: 0,
    ad_decisions: 0,
    ad_turn_facts: 0,
  },
) {
  return [
    [
      /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+select/,
      [{ inserted: 0 }],
    ],
    [/select 1\s+from public\.ad_events/, [{ count: backlog.ad_events }]],
    [/select 1\s+from public\.ad_decisions/, [{ count: backlog.ad_decisions }]],
    [/select 1\s+from public\.ad_turn_facts/, [{ count: backlog.ad_turn_facts }]],
    [/insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/, []],
    [/from public\.ad_events\s+where created_at/, purgeCount(counts.events)],
    [/from public\.ad_decisions\s+where created_at/, purgeCount(counts.decisions)],
    [/from public\.ad_turn_facts\s+where created_at/, purgeCount(counts.facts)],
  ] as Array<readonly [RegExp, unknown[]]>;
}

const backlogWrite = (db: ReturnType<typeof fakeDb>) =>
  db.calls.find((call) =>
    /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/.test(call.sql),
  );

describe('runAdsRetention', () => {
  it('rolls up first, then deletes the events, decisions and facts past 30 days, in that order', async () => {
    const db = fakeDb([
      [
        /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+select/,
        [{ inserted: 12 }],
      ],
      [/insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/, []],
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
      backlog: 0,
      failures: [],
    });
    expect(db.calls[0]?.sql).toContain('insert into public.ad_metrics_daily');
    expect(db.calls.slice(1, 4).every((call) => call.params[0] === 30)).toBe(true);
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
        /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+select/,
        () => {
          throw new Error('rollup defect');
        },
      ],
      [/insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/, []],
      [/from public\.ad_events\s+where created_at/, purgeCount([7])],
      [/from public\.ad_decisions\s+where created_at/, purgeCount([0])],
      [/from public\.ad_turn_facts\s+where created_at/, purgeCount([0])],
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result.rolledUpRows).toBe(0);
    expect(result.purged.ad_events).toBe(7);
    expect(result.failures).toEqual(['rollup']);
  });

  it('runs the cohort rollup between the totals and the purge, which deletes the rows it reads', async () => {
    const order: string[] = [];
    cohorts.rollUpAdCohorts.mockImplementation(async () => {
      order.push('cohorts');
      return 6;
    });
    const db = fakeDb([
      [
        /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+select/,
        () => (order.push('totals'), [{ inserted: 1 }]),
      ],
      [/insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/, []],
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
    const db = fakeDb(purgeRoutes({ events: [2], decisions: [0], facts: [0] }));

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result.cohortRows).toBe(0);
    expect(result.purged.ad_events).toBe(2);
    expect(result.failures).toEqual(['cohorts']);
  });

  it('keeps going to the other tables when one purge fails, and reports what remains', async () => {
    const db = fakeDb([
      [
        /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+select/,
        [{ inserted: 0 }],
      ],
      [/select 1\s+from public\.ad_events/, [{ count: 40 }]],
      [/select 1\s+from public\.ad_decisions/, [{ count: 0 }]],
      [/select 1\s+from public\.ad_turn_facts/, [{ count: 0 }]],
      [/insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/, []],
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
    expect(result.backlog).toBe(40);
    expect(result.failures).toEqual(['purge:ad_events']);
  });

  it('deletes in batches until nothing older than the limit remains, however many batches that takes', async () => {
    const full = 5_000;
    const db = fakeDb(
      purgeRoutes({
        events: [...Array.from({ length: 60 }, () => full), 7],
        decisions: [full, full, 3],
        facts: [0],
      }),
    );

    const result = await runAdsRetention(db, { budgetMs: 60_000 });

    expect(result.purged).toEqual({
      ad_events: 60 * full + 7,
      ad_decisions: 2 * full + 3,
      ad_turn_facts: 0,
    });
    expect(result.remaining).toBe(false);
    expect(result.backlog).toBe(0);
    expect(
      db.calls.filter((call) =>
        /select 1\s+from public\.ad_(events|decisions|turn_facts)/.test(call.sql),
      ),
    ).toHaveLength(0);
    const purge = db.calls.find((call) =>
      /from public\.ad_events\s+where created_at/.test(call.sql),
    );
    expect(purge?.params).toEqual([30, full]);
  });

  it('gives each table a batch in turn, so a long backlog in one cannot use the whole budget', async () => {
    let clock = 0;
    const db = fakeDb(
      purgeRoutes(
        {
          events: Array.from({ length: 50 }, () => 5_000),
          decisions: Array.from({ length: 50 }, () => 5_000),
          facts: Array.from({ length: 50 }, () => 5_000),
        },
        { ad_events: 300_000, ad_decisions: 200_000, ad_turn_facts: 100_000 },
      ),
    );

    const result = await runAdsRetention(db, { budgetMs: 100, now: () => (clock += 20) });

    expect(result.remaining).toBe(true);
    expect(result.purged.ad_events).toBeGreaterThan(0);
    expect(result.purged.ad_decisions).toBeGreaterThan(0);
    expect(result.purged.ad_turn_facts).toBeGreaterThan(0);
    expect(result.backlog).toBe(600_000);
    expect(result.failures).toEqual([]);
  });

  it('reports a backlog total it could not write as a failed step, after the purge ran', async () => {
    const db = fakeDb([
      [
        /insert into public\.ad_metrics_daily\s+\(day, arm, metric, value\)\s+values/,
        () => {
          throw new Error('read only');
        },
      ],
      ...purgeRoutes({ events: [3], decisions: [0], facts: [0] }),
    ]);

    const result = await runAdsRetention(db, { budgetMs: 10_000 });

    expect(result.purged.ad_events).toBe(3);
    expect(result.failures).toEqual(['backlog_record']);
  });

  it('writes what remains as the day’s total, for no arm and no user', async () => {
    let clock = 0;
    const db = fakeDb(
      purgeRoutes(
        { events: [5_000, 5_000], decisions: [5_000, 5_000], facts: [5_000, 5_000] },
        { ad_events: 12, ad_decisions: 30, ad_turn_facts: 100 },
      ),
    );

    const result = await runAdsRetention(db, { budgetMs: 50, now: () => (clock += 20) });

    expect(result.backlog).toBe(142);
    const write = backlogWrite(db);
    expect(write?.params).toEqual(['all', 'purge_backlog_rows', 142]);
    expect(write?.sql).toContain(
      'on conflict (day, arm, metric) do update set value = excluded.value',
    );
    expect(write?.sql).not.toMatch(/user_id/);
  });

  it('writes zero when the purge finished, so a clean day reads as clean', async () => {
    const db = fakeDb(purgeRoutes({ events: [1], decisions: [0], facts: [0] }));

    await runAdsRetention(db, { budgetMs: 10_000 });

    expect(backlogWrite(db)?.params).toEqual(['all', 'purge_backlog_rows', 0]);
  });

  it('reports an unreadable backlog as a full one and as a failed step, after the purge ran', async () => {
    let clock = 0;
    const db = fakeDb([
      [
        /select 1\s+from public\.ad_(events|decisions|turn_facts)/,
        () => {
          throw new Error('timeout');
        },
      ],
      ...purgeRoutes({ events: [5_000, 5_000], decisions: [5_000, 5_000], facts: [5_000, 5_000] }),
    ]);

    const result = await runAdsRetention(db, { budgetMs: 50, now: () => (clock += 20) });

    expect(result.backlog).toBe(3_000_000);
    expect(result.remaining).toBe(true);
    expect(result.failures).toEqual(['backlog_count']);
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
      backlog: 0,
      failures: [],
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
