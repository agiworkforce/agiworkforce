import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: mocks.query }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import vercelConfig from '../../../../vercel.json';
import { SecurityMonitoringService, storedSeveritiesFor } from './security-monitoring-service';

const ANOMALY_CRON_PATH = '/api/cron/page-security-anomalies';

describe('SecurityMonitoringService severity contract', () => {
  beforeEach(() => vi.clearAllMocks());

  it('filters on every stored value that reads back as the severity asked for', async () => {
    mocks.query.mockResolvedValue([]);

    await SecurityMonitoringService.getRecentEvents(10, 'high');

    const [sql, params] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('severity = any($2::text[])');
    expect(params[1]).toEqual(['high', 'error']);
  });

  it('widens each severity to the audit value that normalizes onto it', () => {
    expect(storedSeveritiesFor('low')).toEqual(['low', 'info']);
    expect(storedSeveritiesFor('medium')).toEqual(['medium', 'warning']);
    expect(storedSeveritiesFor('high')).toEqual(['high', 'error']);
    expect(storedSeveritiesFor('critical')).toEqual(['critical']);
  });

  it('counts an alert threshold over both vocabularies, not just its own', async () => {
    mocks.query.mockResolvedValue([{ count: 0 }]);

    await SecurityMonitoringService.checkAlerts();

    const severityFiltered = mocks.query.mock.calls.filter(([sql]) =>
      String(sql).includes('severity = any('),
    );
    expect(severityFiltered).not.toHaveLength(0);
    for (const [, params] of severityFiltered) {
      expect(params).toContainEqual(['critical']);
    }
  });

  it('normalizes legacy and current stored severities for API consumers', async () => {
    mocks.query.mockResolvedValue([
      {
        id: 'legacy-error',
        user_id: 'user-1',
        event_type: 'legacy_event',
        severity: 'error',
        ip_address: null,
        user_agent: null,
        endpoint: null,
        details: null,
        created_at: '2026-07-31T12:00:00.000Z',
      },
      {
        id: 'current-medium',
        user_id: 'user-2',
        event_type: 'auth_failed',
        severity: 'medium',
        ip_address: null,
        user_agent: null,
        endpoint: '/login',
        details: { source: 'web' },
        created_at: '2026-07-31T12:01:00.000Z',
      },
    ]);

    await expect(SecurityMonitoringService.getRecentEvents()).resolves.toEqual([
      expect.objectContaining({ id: 'legacy-error', severity: 'high', details: {} }),
      expect.objectContaining({ id: 'current-medium', severity: 'medium' }),
    ]);
  });
});

describe('SecurityMonitoringService alert evaluation', () => {
  beforeEach(() => vi.clearAllMocks());

  it('names every threshold it could not read instead of reporting an all clear', async () => {
    mocks.query.mockRejectedValue(new Error('database unavailable'));

    const { alerts, unevaluated } = await SecurityMonitoringService.evaluateAlerts();

    expect(alerts).toEqual([]);
    expect(unevaluated).toContain('High Auth Failures');
    expect(unevaluated).toContain('Suspicious Activity');
  });

  it('keeps the thresholds it could read when one of them fails', async () => {
    mocks.query.mockImplementation(async (_sql: string, params: unknown[]) => {
      if (params.includes('auth_failed')) throw new Error('statement timeout');
      return [{ count: 1_000 }];
    });

    const { alerts, unevaluated } = await SecurityMonitoringService.evaluateAlerts();

    expect(unevaluated).toEqual(['High Auth Failures']);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.every((alert) => alert.triggered)).toBe(true);
  });

  it('refuses to answer a console read that is missing a threshold', async () => {
    mocks.query.mockRejectedValue(new Error('database unavailable'));

    await expect(SecurityMonitoringService.checkAlerts()).rejects.toThrow('could not be read');
  });

  it('looks back at least as far as the time between two scheduled runs', async () => {
    const cron = vercelConfig.crons.find(({ path }) => path === ANOMALY_CRON_PATH);
    const everyMinutes = Number(/^\*\/(\d+) \* \* \* \*$/.exec(cron?.schedule ?? '')?.[1]);
    expect(everyMinutes).toBeGreaterThan(0);
    mocks.query.mockResolvedValue([{ count: 0 }]);

    const { alerts } = await SecurityMonitoringService.evaluateAlerts();

    for (const alert of alerts) {
      expect(alert.window_minutes, alert.alert_name).toBeGreaterThanOrEqual(everyMinutes);
    }
  });
});

describe('SecurityMonitoringService metrics', () => {
  beforeEach(() => vi.clearAllMocks());

  it('aggregates in the database and folds both severity vocabularies together', async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      /group by event_type, severity/.test(sql)
        ? [
            { event_type: 'auth_failed', severity: 'warning', count: 3 },
            { event_type: 'auth_failed', severity: 'medium', count: 2 },
            { event_type: 'legacy_event', severity: 'critical', count: 1 },
          ]
        : [{ events_24h: 6, events_7d: 40, unique_ips_24h: 4, unique_users_24h: 2 }],
    );

    const metrics = await SecurityMonitoringService.getMetrics();

    expect(metrics).toMatchObject({
      total_events_24h: 6,
      total_events_7d: 40,
      unique_ips_24h: 4,
      unique_users_24h: 2,
      critical_events_24h: 1,
      high_severity_events_24h: 0,
    });
    expect(metrics.by_severity).toEqual({ low: 0, medium: 5, high: 0, critical: 1 });
    expect(metrics.by_event_type.auth_failed).toBe(5);
    for (const [sql] of mocks.query.mock.calls as [string][]) {
      expect(sql).toMatch(/count\(/);
    }
  });
});
