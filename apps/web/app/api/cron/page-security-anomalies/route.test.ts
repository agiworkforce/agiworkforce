import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  evaluateAlerts: vi.fn(),
  notifyIncident: vi.fn(),
  clearIncident: vi.fn(),
  consumePendingSecurityAnomalyCheck: vi.fn(),
  markSecurityEventActivity: vi.fn(),
}));

vi.mock('@/lib/services/security-monitoring-service', () => ({
  SecurityMonitoringService: { evaluateAlerts: mocks.evaluateAlerts },
}));
vi.mock('@/lib/server/incident/dispatch', () => ({
  notifyIncident: mocks.notifyIncident,
  clearIncident: mocks.clearIncident,
}));
vi.mock('@/lib/server/security-event-activity', () => ({
  SECURITY_EVENT_ACTIVITY_REDIS_KEY: 'agi-security-audit:pending-anomaly-check',
  consumePendingSecurityAnomalyCheck: mocks.consumePendingSecurityAnomalyCheck,
  markSecurityEventActivity: mocks.markSecurityEventActivity,
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET } from './route';

const CRON_SECRET = 'anomaly-drill-secret';
const savedEnv = { ...process.env };

function req(withAuth = true): Request {
  return new Request('http://localhost/api/cron/page-security-anomalies', {
    headers: withAuth ? { authorization: `Bearer ${CRON_SECRET}` } : {},
  });
}

function evaluation(alerts: unknown[], unevaluated: string[] = []) {
  return { alerts, unevaluated };
}

function dispatched(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    level: 1,
    notified: ['support mailbox'],
    delivery: 'delivered',
    paged: 'unconfigured',
    channel: 'unconfigured',
    outOfBand: 'unconfigured',
    ...overrides,
  };
}

function alert(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    alert_name: 'High Auth Failures',
    triggered: true,
    current_count: 80,
    threshold: 50,
    window_minutes: 15,
    severity: 'warning' as const,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...savedEnv, CRON_SECRET };
  mocks.evaluateAlerts.mockResolvedValue(evaluation([]));
  mocks.notifyIncident.mockResolvedValue(dispatched());
  mocks.consumePendingSecurityAnomalyCheck.mockResolvedValue(null);
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe('GET /api/cron/page-security-anomalies', () => {
  it('401s without the cron auth header and never evaluates alerts', async () => {
    const response = await GET(req(false) as never);

    expect(response.status).toBe(401);
    expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
  });

  it('accepts a correct bearer cron auth header', async () => {
    const response = await GET(req() as never);

    expect(response.status).toBe(200);
    expect(mocks.evaluateAlerts).toHaveBeenCalledOnce();
  });

  it('does nothing when no threshold has been crossed', async () => {
    mocks.evaluateAlerts.mockResolvedValue(evaluation([alert({ triggered: false })]));

    const response = await GET(req() as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ triggered: 0, delivery: 'not_needed' });
    expect(mocks.notifyIncident).not.toHaveBeenCalled();
    expect(mocks.clearIncident).toHaveBeenCalledWith('security-anomaly');
  });

  it('tells a person through the incident dispatcher when a threshold is triggered', async () => {
    mocks.evaluateAlerts.mockResolvedValue(evaluation([alert()]));

    const response = await GET(req() as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      triggered: 1,
      severity: 'warning',
      delivery: 'delivered',
    });
    expect(mocks.notifyIncident).toHaveBeenCalledWith({
      key: 'security-anomaly',
      severity: 'warning',
      subject: expect.stringContaining('High Auth Failures'),
      text: expect.stringContaining('80/50'),
      conditions: { 'High Auth Failures': 1.6 },
      publishStatus: false,
    });
  });

  it('escalates to critical when any triggered alert is critical', async () => {
    mocks.evaluateAlerts.mockResolvedValue(
      evaluation([
        alert({ severity: 'warning' }),
        alert({ alert_name: 'Suspicious Activity', severity: 'critical' }),
      ]),
    );

    await GET(req() as never);

    expect(mocks.notifyIncident).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'critical' }),
    );
  });

  it('ignores an alert that did not cross its threshold while paging for one that did', async () => {
    mocks.evaluateAlerts.mockResolvedValue(
      evaluation([
        alert({ alert_name: 'Rate Limit Abuse', triggered: false }),
        alert({ alert_name: 'Invalid Signatures', severity: 'critical' }),
      ]),
    );

    const response = await GET(req() as never);

    await expect(response.json()).resolves.toMatchObject({ triggered: 1 });
    expect(mocks.notifyIncident).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'critical',
        subject: expect.not.stringContaining('Rate Limit Abuse'),
      }),
    );
  });

  it('fails the run and keeps the check pending when no channel reached a person', async () => {
    mocks.evaluateAlerts.mockResolvedValue(evaluation([alert()]));
    mocks.notifyIncident.mockResolvedValue(dispatched({ delivery: 'undeliverable' }));

    const response = await GET(req() as never);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ delivery: 'undeliverable' });
    expect(mocks.markSecurityEventActivity).toHaveBeenCalledOnce();
  });

  it('returns 500 and keeps the check pending when the evaluation itself fails', async () => {
    mocks.evaluateAlerts.mockRejectedValue(new Error('security_audit_logs unavailable'));

    const response = await GET(req() as never);

    expect(response.status).toBe(500);
    expect(mocks.notifyIncident).not.toHaveBeenCalled();
    expect(mocks.markSecurityEventActivity).toHaveBeenCalledOnce();
  });

  it('does not report all clear when a threshold could not be read', async () => {
    mocks.evaluateAlerts.mockResolvedValue(evaluation([], ['High Auth Failures']));

    const response = await GET(req() as never);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      unevaluated: ['High Auth Failures'],
    });
    expect(mocks.clearIncident).not.toHaveBeenCalled();
    expect(mocks.markSecurityEventActivity).toHaveBeenCalledOnce();
  });

  it('still sends the alerts it could read when another threshold could not be read', async () => {
    mocks.evaluateAlerts.mockResolvedValue(evaluation([alert()], ['Suspicious Activity']));

    const response = await GET(req() as never);

    expect(response.status).toBe(500);
    expect(mocks.notifyIncident).toHaveBeenCalledOnce();
    expect(mocks.markSecurityEventActivity).toHaveBeenCalledOnce();
  });

  it('skips Postgres entirely when no security events were written since the last check', async () => {
    mocks.consumePendingSecurityAnomalyCheck.mockResolvedValue(false);

    const response = await GET(req() as never);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ triggered: 0, delivery: 'not_needed' });
    expect(mocks.evaluateAlerts).not.toHaveBeenCalled();
  });

  it('runs the threshold check when security events were written since the last check', async () => {
    mocks.consumePendingSecurityAnomalyCheck.mockResolvedValue(true);
    mocks.evaluateAlerts.mockResolvedValue(evaluation([alert()]));

    const response = await GET(req() as never);

    expect(response.status).toBe(200);
    expect(mocks.evaluateAlerts).toHaveBeenCalledOnce();
    await expect(response.json()).resolves.toMatchObject({ triggered: 1 });
  });

  it('falls through to the threshold check when the activity marker cannot be read', async () => {
    mocks.consumePendingSecurityAnomalyCheck.mockResolvedValue(null);

    const response = await GET(req() as never);

    expect(response.status).toBe(200);
    expect(mocks.evaluateAlerts).toHaveBeenCalledOnce();
  });
});
