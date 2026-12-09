import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/features/admin/services/product-metrics', async (importOriginal) => ({
  ...(await importOriginal<object>()),
}));

import { COHORT_WINDOWS_DAYS, rollUpAdCohorts } from '../cohorts';
import { fakeDb } from './fakes';

const NOW = Date.parse('2026-12-20T09:30:00Z');

type Call = { sql: string; params: unknown[] };
const select = (calls: Call[]) => calls.filter((call) => /group by cohort\.arm/.test(call.sql));
const inserts = (calls: Call[]) =>
  calls.filter((call) => /insert into public\.ad_metrics_daily/.test(call.sql));

beforeEach(() => vi.clearAllMocks());

describe('rollUpAdCohorts', () => {
  it('measures each closed cohort day once per window, from the 30-day horizon up to the last closed day', async () => {
    const db = fakeDb([
      [/select distinct day/, []],
      [/group by cohort\.arm/, []],
      [/insert into public\.ad_metrics_daily/, []],
    ]);

    await rollUpAdCohorts(db, () => NOW);

    for (const days of COHORT_WINDOWS_DAYS) {
      const marker = db.calls.find(
        (call) => /select distinct day/.test(call.sql) && call.params[0] === `cohort_size_d${days}`,
      );
      const candidates = (marker?.params[1] as string[]).slice().sort();
      // today is 2026-12-20: the oldest day still holding rows is 29 days back, the newest closed one days + 1 back.
      expect(candidates[0]).toBe('2026-11-21');
      expect(candidates.at(-1)).toBe(days === 7 ? '2026-12-12' : '2026-11-21');
    }
  });

  it('skips a day already measured, and measures the rest', async () => {
    const db = fakeDb([
      [
        /select distinct day/,
        (_sql, params) => (params[0] === 'cohort_size_d7' ? [{ day: '2026-12-12' }] : []),
      ],
      [/group by cohort\.arm/, []],
      [/insert into public\.ad_metrics_daily/, []],
    ]);

    await rollUpAdCohorts(db, () => NOW);

    const measuredStarts = select(db.calls).map((call) => String(call.params[0]).slice(0, 10));
    expect(measuredStarts.filter((day) => day === '2026-12-12')).toHaveLength(0);
    expect(measuredStarts.filter((day) => day === '2026-12-11')).toHaveLength(1);
  });

  it('is idempotent: when every day is recorded it runs no cohort statement', async () => {
    const everyDay = Array.from({ length: 30 }, (_, index) => ({
      day: new Date(NOW - index * 86_400_000).toISOString().slice(0, 10),
    }));
    const db = fakeDb([[/select distinct day/, everyDay]]);

    expect(await rollUpAdCohorts(db, () => NOW)).toBe(0);
    expect(select(db.calls)).toHaveLength(0);
  });

  it('measures a window on the day N days after the cohort day, one day wide', async () => {
    const db = fakeDb([
      [
        /select distinct day/,
        (_sql, params) =>
          params[0] === 'cohort_size_d7'
            ? []
            : Array.from({ length: 30 }, (_, i) => ({
                day: new Date(NOW - i * 86_400_000).toISOString().slice(0, 10),
              })),
      ],
      [/group by cohort\.arm/, []],
      [/insert into public\.ad_metrics_daily/, []],
    ]);

    await rollUpAdCohorts(db, () => NOW);

    const first = select(db.calls)[0]!;
    const [from, to, windowFrom, windowTo] = first.params as string[];
    expect(from).toBe('2026-11-21T00:00:00.000Z');
    expect(to).toBe('2026-11-22T00:00:00.000Z');
    expect(windowFrom).toBe('2026-11-28T00:00:00.000Z');
    expect(windowTo).toBe('2026-11-29T00:00:00.000Z');
  });

  it('reuses the product-metrics activity definition and the entitled, non-free subscription test', async () => {
    const db = fakeDb([
      [/select distinct day/, []],
      [/group by cohort\.arm/, []],
      [/insert into public\.ad_metrics_daily/, []],
    ]);

    await rollUpAdCohorts(db, () => NOW);

    const sql = select(db.calls)[0]!.sql.replace(/\s+/g, ' ');
    expect(sql).toContain('from public.product_analytics_events');
    expect(sql).toContain('from public.provider_cost_events');
    expect(sql).toContain("m.role = 'user'");
    expect(sql).toContain("s.plan_tier <> 'free'");
    expect(sql).toContain('from public.subscriptions s');
    expect(select(db.calls)[0]!.params[4]).toEqual(expect.arrayContaining(['active']));
  });

  it('writes retention and upgrade rates per arm, with zero for an empty arm and no rate for it', async () => {
    const db = fakeDb([
      [
        /select distinct day/,
        (_sql, params) =>
          params[0] === 'cohort_size_d7'
            ? []
            : Array.from({ length: 30 }, (_, i) => ({
                day: new Date(NOW - i * 86_400_000).toISOString().slice(0, 10),
              })),
      ],
      [/group by cohort\.arm/, [{ arm: 'ads', cohort_size: 4, retained: 3, upgraded: 1 }]],
      [/insert into public\.ad_metrics_daily/, [{}, {}]],
    ]);

    const added = await rollUpAdCohorts(db, () => NOW);

    const first = inserts(db.calls)[0]!;
    const [, arms, names, values] = first.params as [string, string[], string[], number[]];
    const rows = arms.map((arm, index) => `${arm}:${names[index]}=${values[index]}`);
    expect(rows).toEqual(
      expect.arrayContaining([
        'ads:cohort_size_d7=4',
        'ads:retained_d7=3',
        'ads:retention_d7=0.75',
        'ads:upgrade_rate_d7=0.25',
        'control:cohort_size_d7=0',
        'control:retained_d7=0',
      ]),
    );
    expect(rows.some((row) => row.startsWith('control:retention_d7'))).toBe(false);
    expect(added).toBe(2 * inserts(db.calls).length);
  });

  it('keeps no user id in what it writes', async () => {
    const db = fakeDb([
      [/select distinct day/, []],
      [/group by cohort\.arm/, [{ arm: 'ads', cohort_size: 1, retained: 1, upgraded: 0 }]],
      [/insert into public\.ad_metrics_daily/, []],
    ]);

    await rollUpAdCohorts(db, () => NOW);

    for (const call of inserts(db.calls)) {
      expect(call.sql).not.toMatch(/user_id/);
      expect(JSON.stringify(call.params)).not.toMatch(/user_/);
    }
  });
});
