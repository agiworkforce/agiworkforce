import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

const pageOnCall = vi.fn();
vi.mock('@/lib/server/incident/pager', () => ({ pageOnCall }));

const { raiseFreeUsageAlerts } = await import('../free-usage-program');

const SPENT = {
  line_id: 'public_free_all_day',
  period_day: '2026-12-02',
  threshold_pct: 100,
  at_ceiling: false,
  committed_microusd: '12000000',
  limit_microusd: '12000000',
};
const CROSSED_80 = { ...SPENT, threshold_pct: 80, committed_microusd: '9600000' };

function fakeDb(freeAlerts: readonly object[]) {
  const execute = vi.fn(async () => undefined);
  const query = vi.fn(async (sql: string) =>
    sql.includes('free_usage_take_alerts') ? [...freeAlerts] : [],
  );
  return { db: { query, execute } as unknown as DatabaseAdapter, execute, query };
}

function settled(execute: ReturnType<typeof vi.fn>) {
  return execute.mock.calls.map(([sql, params]) => ({ sql, params }));
}

describe('Free budget alerts', () => {
  beforeEach(() => {
    pageOnCall.mockReset();
  });

  it('pages the owner when the shared daily stop trips and reports it once delivered', async () => {
    pageOnCall.mockResolvedValue('paged');
    const { db, execute } = fakeDb([SPENT]);

    await expect(raiseFreeUsageAlerts(db)).resolves.toBe(1);

    expect(pageOnCall).toHaveBeenCalledTimes(1);
    const [severity, subject, text, target, source] = pageOnCall.mock.calls[0]!;
    expect(severity).toBe('warning');
    expect(subject).toContain('Free budget stop tripped');
    expect(subject).toContain('public_free_all_day');
    expect(text).toContain('Committed: $12.00 of $12.00');
    expect(target).toBeUndefined();
    expect(source).toBe('free-usage-budget');
    expect(settled(execute)).toEqual([
      {
        sql: 'select public.free_usage_settle_alert($1, $2::date, $3, $4, $5)',
        params: ['public_free_all_day', '2026-12-02', 100, false, true],
      },
    ]);
  });

  it.each(['unconfigured', 'failed'] as const)(
    'keeps a tripped stop unreported when the page is %s, so the next sweep pages again',
    async (outcome) => {
      pageOnCall.mockResolvedValue(outcome);
      const { db, execute } = fakeDb([SPENT]);

      await raiseFreeUsageAlerts(db);

      expect(settled(execute)[0]?.params).toEqual([
        'public_free_all_day',
        '2026-12-02',
        100,
        false,
        false,
      ]);
    },
  );

  it('logs a threshold below the stop without paging and reports it', async () => {
    const { db, execute } = fakeDb([CROSSED_80]);

    await raiseFreeUsageAlerts(db);

    expect(pageOnCall).not.toHaveBeenCalled();
    expect(settled(execute)[0]?.params).toEqual([
      'public_free_all_day',
      '2026-12-02',
      80,
      false,
      true,
    ]);
  });

  it('tells the owner whether a tripped stop can still reopen or is closed at its ceiling', async () => {
    pageOnCall.mockResolvedValue('paged');
    const { db, execute } = fakeDb([SPENT, { ...SPENT, at_ceiling: true }]);

    await raiseFreeUsageAlerts(db);

    expect(pageOnCall).toHaveBeenCalledTimes(2);
    const [below, ceiling] = pageOnCall.mock.calls;
    expect(below?.[2]).toContain('reopens as newly active Free accounts raise it');
    expect(ceiling?.[1]).toContain('at its ceiling');
    expect(ceiling?.[2]).toContain('refused until its period ends');
    expect(settled(execute).map(({ params }) => params)).toEqual([
      ['public_free_all_day', '2026-12-02', 100, false, true],
      ['public_free_all_day', '2026-12-02', 100, true, true],
    ]);
  });

  it('reads the period day as text so the settle call names the same alert', async () => {
    const { db, query } = fakeDb([]);

    await raiseFreeUsageAlerts(db);

    const takeSql = query.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('take_alerts'));
    expect(takeSql).toMatch(/period_start::text as period_day/);
  });
});
