import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { IncidentDispatchResult } from '@/lib/server/incident/dispatch';

vi.mock('server-only', () => ({}));

type LoggerModule = typeof import('@/lib/logger');

const notifyIncident = vi.fn();
vi.mock('@/lib/server/incident/dispatch', () => ({ notifyIncident }));

const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger,
}));

const { raiseFreeUsageAlerts, flagFreeUsageCostOutliers, FREE_STOP_ALERT_TOP_ACCOUNTS } =
  await import('../free-usage-program');

const SPENT = {
  line_id: 'public_free_all_day',
  period_day: '2026-12-02',
  threshold_pct: 100,
  at_ceiling: false,
  committed_microusd: '12000000',
  limit_microusd: '12000000',
  crossed_at: '2026-12-02T09:30:00.000Z',
};
const CROSSED_80 = { ...SPENT, threshold_pct: 80, committed_microusd: '9600000' };
const HEAVY = {
  line_id: 'public_free_all_day',
  period_day: '2026-12-02',
  user_id: 'user_heavy_1',
  committed_microusd: '4800000',
  limit_microusd: '12000000',
  alert_pct: 25,
  over_share: true,
};
/** A top committer under the share: one capped hold, the attack the cap is for. */
const HOLDER = {
  ...HEAVY,
  user_id: 'user_holder_1',
  committed_microusd: '1200000',
  over_share: false,
};

function dispatched(
  delivery: IncidentDispatchResult['delivery'],
  overrides: Partial<IncidentDispatchResult> = {},
): IncidentDispatchResult {
  return {
    level: 1,
    notified: ['support mailbox'],
    delivery,
    paged: 'unconfigured',
    channel: 'unconfigured',
    outOfBand: 'unconfigured',
    ...overrides,
  } as IncidentDispatchResult;
}

function fakeDb(
  freeAlerts: readonly object[],
  shares: readonly object[] | Error = [],
  medians: readonly object[] = [],
) {
  const execute = vi.fn(async () => undefined);
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('free_usage_take_alerts')) return [...freeAlerts];
    if (sql.includes('free_usage_account_shares')) {
      if (shares instanceof Error) throw shares;
      return [...shares];
    }
    if (sql.includes('free_usage_cost_outliers')) return [...medians];
    return [];
  });
  return { db: { query, execute } as unknown as DatabaseAdapter, execute, query };
}

function settled(execute: ReturnType<typeof vi.fn>) {
  return execute.mock.calls.map(([sql, params]) => ({ sql, params }));
}

describe('Free budget alerts', () => {
  beforeEach(() => {
    notifyIncident.mockReset();
    logger.error.mockReset();
  });

  it('raises a tripped shared stop as an incident on every channel and reports it once delivered', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered'));
    const { db, execute } = fakeDb([SPENT]);

    await expect(raiseFreeUsageAlerts(db)).resolves.toBe(1);

    expect(notifyIncident).toHaveBeenCalledTimes(1);
    const [notification] = notifyIncident.mock.calls[0]!;
    expect(notification).toMatchObject({
      key: 'free-usage-stop:public_free_all_day:2026-12-02:below-ceiling',
      severity: 'warning',
      source: 'free-usage-budget',
      publishStatus: false,
    });
    expect(notification.subject).toContain('Free budget stop tripped');
    expect(notification.subject).toContain('public_free_all_day');
    expect(notification.text).toContain('Crossed: 2026-12-02T09:30:00.000Z');
    expect(notification.text).toContain('Committed: $12.00 of $12.00');
    expect(settled(execute)).toEqual([
      {
        sql: 'select public.free_usage_settle_alert($1, $2::date, $3, $4, $5)',
        params: ['public_free_all_day', '2026-12-02', 100, false, true],
      },
    ]);
  });

  it('counts the alert delivered when only the email reached someone, with no pager set', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered', { paged: 'unconfigured' }));
    const { db, execute } = fakeDb([SPENT]);

    await raiseFreeUsageAlerts(db);

    expect(settled(execute)[0]?.params).toEqual([
      'public_free_all_day',
      '2026-12-02',
      100,
      false,
      true,
    ]);
    expect(logger.error).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: 'free_usage_budget_stop_unpaged' }),
      expect.any(String),
    );
  });

  it('keeps a tripped stop unreported when no channel carried it, so the next sweep raises it again', async () => {
    notifyIncident.mockResolvedValue(dispatched('undeliverable', { reason: 'no api key' }));
    const { db, execute } = fakeDb([SPENT]);

    await raiseFreeUsageAlerts(db);

    expect(settled(execute)[0]?.params).toEqual([
      'public_free_all_day',
      '2026-12-02',
      100,
      false,
      false,
    ]);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'free_usage_budget_stop_unpaged', reason: 'no api key' }),
      expect.any(String),
    );
  });

  it('logs a threshold below the stop without raising an incident and reports it', async () => {
    const { db, execute } = fakeDb([CROSSED_80]);

    await raiseFreeUsageAlerts(db);

    expect(notifyIncident).not.toHaveBeenCalled();
    expect(settled(execute)[0]?.params).toEqual([
      'public_free_all_day',
      '2026-12-02',
      80,
      false,
      true,
    ]);
  });

  it('raises the two states of one period as two incidents, saying whether the stop can still reopen', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered'));
    const { db, execute } = fakeDb([SPENT, { ...SPENT, at_ceiling: true }]);

    await raiseFreeUsageAlerts(db);

    expect(notifyIncident).toHaveBeenCalledTimes(2);
    const below = notifyIncident.mock.calls[0]![0];
    const ceiling = notifyIncident.mock.calls[1]![0];
    expect(below.key).toBe('free-usage-stop:public_free_all_day:2026-12-02:below-ceiling');
    expect(ceiling.key).toBe('free-usage-stop:public_free_all_day:2026-12-02:ceiling');
    expect(below.text).toContain('reopens as newly active Free accounts raise it');
    expect(ceiling.subject).toContain('at its ceiling');
    expect(ceiling.text).toContain('refused until its period ends');
    expect(settled(execute).map(({ params }) => params)).toEqual([
      ['public_free_all_day', '2026-12-02', 100, false, true],
      ['public_free_all_day', '2026-12-02', 100, true, true],
    ]);
  });

  it('lists the largest committers of the tripped line and marks those over its share', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered'));
    const { db, query } = fakeDb([SPENT], [HEAVY, HOLDER]);

    await raiseFreeUsageAlerts(db);

    const shareCall = query.mock.calls.find(([sql]) =>
      String(sql).includes('free_usage_account_shares'),
    ) as unknown as [string, unknown[]];
    expect(shareCall[1]).toEqual([
      'public_free_all_day',
      '2026-12-02',
      FREE_STOP_ALERT_TOP_ACCOUNTS,
    ]);
    const [notification] = notifyIncident.mock.calls[0]!;
    expect(notification.text).toContain('Accounts over 25% of the line at this sweep: 1.');
    expect(notification.text).toContain(
      '- user_heavy_1: $4.80 committed, 40% of the line, over the share',
    );
    expect(notification.text).toContain('- user_holder_1: $1.20 committed, 10% of the line');
    expect(notification.text).not.toContain(
      'user_holder_1: $1.20 committed, 10% of the line, over',
    );
    expect(notification.text).not.toMatch(/suspen/i);
  });

  it('still names who held a stop that no account was over its share of', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered'));
    const { db } = fakeDb([SPENT], [HOLDER, { ...HOLDER, user_id: 'user_holder_2' }]);

    await raiseFreeUsageAlerts(db);

    const [notification] = notifyIncident.mock.calls[0]!;
    expect(notification.text).toContain('Accounts over 25% of the line at this sweep: none.');
    expect(notification.text).toContain('Largest committers at this sweep');
    expect(notification.text).toContain('- user_holder_1:');
    expect(notification.text).toContain('- user_holder_2:');
  });

  it('says no account had an amount committed rather than naming none over the share', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered'));
    const { db } = fakeDb([SPENT], []);

    await raiseFreeUsageAlerts(db);

    const [notification] = notifyIncident.mock.calls[0]!;
    expect(notification.text).toContain('no account had an amount committed at this sweep');
    expect(notification.text).not.toContain('none.');
  });

  it('still raises the stop when the accounts behind it cannot be read', async () => {
    notifyIncident.mockResolvedValue(dispatched('delivered'));
    const { db, execute } = fakeDb([SPENT], new Error('connection reset'));

    await raiseFreeUsageAlerts(db);

    const [notification] = notifyIncident.mock.calls[0]!;
    expect(notification.text).toContain('Accounts behind the stop: could not be read');
    expect(settled(execute)[0]?.params?.[4]).toBe(true);
  });

  it('reads the period day as text so the settle call names the same alert', async () => {
    const { db, query } = fakeDb([]);

    await raiseFreeUsageAlerts(db);

    const takeSql = query.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('take_alerts'));
    expect(takeSql).toMatch(/period_start::text as period_day/);
  });
});

describe('Free cost outliers', () => {
  beforeEach(() => {
    logger.error.mockReset();
    logger.warn.mockReset();
  });

  it('flags an account over its share of the line even when the median names no one', async () => {
    const { db, query } = fakeDb([], [HEAVY], []);

    await expect(flagFreeUsageCostOutliers(db)).resolves.toBe(1);

    const shareCall = query.mock.calls.find(([sql]) =>
      String(sql).includes('free_usage_account_shares'),
    ) as unknown as [string, unknown[]];
    expect(shareCall[1]).toEqual([null, null, 0]);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'free_usage_account_share_outlier',
        rule: 'line_share',
        userId: 'user_heavy_1',
        lineId: 'public_free_all_day',
        committedMicrousd: 4_800_000,
        limitMicrousd: 12_000_000,
        alertPct: 25,
      }),
      expect.any(String),
    );
  });

  it('names an account over its share once per line and period when the store remembers it', async () => {
    const seen = new Set<string>();
    const store = {
      set: vi.fn(async (key: string) => {
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    };
    const { db } = fakeDb([], [HEAVY], []);

    await flagFreeUsageCostOutliers(db, Date.now(), store);
    await flagFreeUsageCostOutliers(db, Date.now(), store);

    const named = logger.error.mock.calls.filter(
      ([fields]) => (fields as { event?: string }).event === 'free_usage_account_share_outlier',
    );
    expect(named).toHaveLength(1);
    expect(store.set).toHaveBeenCalledWith(
      'free-usage:share-outlier-logged:public_free_all_day:2026-12-02:user_heavy_1',
      '1',
      { onlyIfAbsent: true, ttlSeconds: 2 * 24 * 60 * 60 },
    );
  });

  it('names the account anyway when the store cannot remember it', async () => {
    const store = { set: vi.fn(async () => Promise.reject(new Error('store down'))) };
    const { db } = fakeDb([], [HEAVY], []);

    await flagFreeUsageCostOutliers(db, Date.now(), store);
    await flagFreeUsageCostOutliers(db, Date.now(), store);

    const named = logger.error.mock.calls.filter(
      ([fields]) => (fields as { event?: string }).event === 'free_usage_account_share_outlier',
    );
    expect(named).toHaveLength(2);
  });

  it('logs only the accounts over their share, not every committer the reader returns', async () => {
    const { db } = fakeDb([], [HEAVY, HOLDER], []);

    await expect(flagFreeUsageCostOutliers(db)).resolves.toBe(1);

    expect(logger.error).not.toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user_holder_1' }),
      expect.any(String),
    );
  });

  it('still runs the class-median rule when the share rule cannot be read', async () => {
    const { db } = fakeDb([], new Error('statement timeout'), [
      {
        user_id: 'user_median_1',
        funding_class: 'public_free',
        spent_microusd: '900000',
        median_microusd: '1000',
      },
    ]);

    await expect(flagFreeUsageCostOutliers(db)).resolves.toBe(1);

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'free_usage_cost_outlier', userId: 'user_median_1' }),
      expect.any(String),
    );
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ rule: 'line_share' }),
      '[free-usage] a cost-outlier rule could not run',
    );
  });

  it('keeps the class-median rule beside the share rule', async () => {
    const { db } = fakeDb(
      [],
      [HEAVY],
      [
        {
          user_id: 'user_median_1',
          funding_class: 'public_free',
          spent_microusd: '900000',
          median_microusd: '1000',
        },
      ],
    );

    await expect(flagFreeUsageCostOutliers(db)).resolves.toBe(2);

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'free_usage_cost_outlier',
        rule: 'class_median',
        userId: 'user_median_1',
      }),
      expect.any(String),
    );
  });
});
