import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

const logged = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: logged.error, debug: vi.fn() },
}));

import {
  UPTIME_HEARTBEAT_URL_ENV,
  heartbeatSignalBeforeAlert,
  heartbeatSignalForProbe,
  heartbeatUrl,
  sendUptimeHeartbeat,
} from './uptime-heartbeat';

const PING = 'https://heartbeat.monitor.test/api/v1/heartbeat/secret-token-123';

beforeEach(() => {
  logged.error.mockClear();
});

describe('heartbeatSignalForProbe', () => {
  it('is alive when the platform measured healthy', () => {
    expect(
      heartbeatSignalForProbe({ status: 'healthy', alerted: false, delivery: 'not_needed' }),
    ).toBe('alive');
  });

  it('sends nothing while a first miss is held, so it cannot resolve an open incident', () => {
    for (const status of ['unhealthy', 'degraded']) {
      expect(
        heartbeatSignalForProbe({ status, alerted: false, delivery: 'not_needed' }),
      ).toBeNull();
    }
  });

  it('fails on a delivered critical page', () => {
    expect(
      heartbeatSignalForProbe({
        status: 'unhealthy',
        alerted: true,
        severity: 'critical',
        delivery: 'delivered',
      }),
    ).toBe('failing');
  });

  it('stays alive on a delivered warning', () => {
    expect(
      heartbeatSignalForProbe({
        status: 'degraded',
        alerted: true,
        severity: 'warning',
        delivery: 'delivered',
      }),
    ).toBe('alive');
  });

  it('fails on any alert that reached nobody', () => {
    expect(
      heartbeatSignalForProbe({
        status: 'degraded',
        alerted: true,
        severity: 'warning',
        delivery: 'undeliverable',
      }),
    ).toBe('failing');
  });
});

describe('heartbeatSignalBeforeAlert', () => {
  it('sends early only what the run would send after the alert, whatever its delivery', () => {
    for (const delivery of ['delivered', 'undeliverable'] as const) {
      expect(heartbeatSignalBeforeAlert('critical')).toBe(
        heartbeatSignalForProbe({
          status: 'unhealthy',
          alerted: true,
          severity: 'critical',
          delivery,
        }),
      );
    }
  });

  it('waits for the delivery of a warning, which decides its signal', () => {
    expect(heartbeatSignalBeforeAlert('warning')).toBeNull();
  });
});

describe('heartbeatUrl', () => {
  it('pings the configured URL for alive and appends /fail for failing', () => {
    expect(heartbeatUrl(PING, 'alive')).toBe(PING);
    expect(heartbeatUrl(`${PING}/`, 'failing')).toBe(`${PING}/fail`);
  });

  it.each([
    ['plain http', 'http://heartbeat.monitor.test/api/v1/heartbeat/x'],
    ['not a url', 'heartbeat token'],
    ['embedded credentials', 'https://user:pass@heartbeat.monitor.test/x'],
    ['a query string', 'https://heartbeat.monitor.test/x?token=1'],
  ])('refuses %s', (_label, configured) => {
    expect(heartbeatUrl(configured, 'alive')).toBeNull();
  });
});

describe('sendUptimeHeartbeat', () => {
  it('does nothing when no monitor is configured', async () => {
    const fetchImpl = vi.fn();
    expect(await sendUptimeHeartbeat('alive', { env: {}, fetchImpl })).toBe('unconfigured');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends a bodiless GET and reports it sent', async () => {
    const fetchImpl = vi.fn(async () => new Response('OK', { status: 200 }));

    const outcome = await sendUptimeHeartbeat('failing', {
      env: { [UPTIME_HEARTBEAT_URL_ENV]: PING },
      fetchImpl,
    });

    expect(outcome).toBe('sent');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${PING}/fail`);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
  });

  it('never logs the URL, which is the credential', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError(`fetch failed for ${PING}`);
    });

    expect(
      await sendUptimeHeartbeat('alive', { env: { [UPTIME_HEARTBEAT_URL_ENV]: PING }, fetchImpl }),
    ).toBe('failed');
    expect(
      await sendUptimeHeartbeat('alive', {
        env: { [UPTIME_HEARTBEAT_URL_ENV]: PING.replace('https', 'http') },
        fetchImpl,
      }),
    ).toBe('invalid');

    expect(logged.error).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logged.error.mock.calls)).not.toContain('secret-token-123');
  });

  it('reports a rejected ping as failed without throwing', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 404 }));
    expect(
      await sendUptimeHeartbeat('alive', { env: { [UPTIME_HEARTBEAT_URL_ENV]: PING }, fetchImpl }),
    ).toBe('failed');
  });
});
