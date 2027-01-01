import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { dbLowPowerEnabled, lowPowerCronSkip } from '@/lib/server/cron-low-power';
import {
  runHealthChecks,
  type CapabilityCheck,
  type HealthCheckResult,
} from '@/lib/server/health-check';
import { clearIncident, notifyIncident } from '@/lib/server/incident/dispatch';
import type { AlertSeverity, PageOutcome } from '@/lib/server/incident/pager';
import { renewPublicReadings } from '@/lib/server/published-readings';
import { reportMissingMigrations } from '@/lib/server/schema-version';
import {
  heartbeatSignalBeforeAlert,
  heartbeatSignalForProbe,
  sendUptimeHeartbeat,
} from '@/lib/observability/uptime-heartbeat';

export const runtime = 'nodejs';

export const maxDuration = 30;

const HEALTH_CHECK_TIMEOUT_MS = 8_000;
const INCIDENT_KEY = 'health-probe';
const FAILURE_STREAK_REDIS_KEY = 'agi-health-probe:consecutive-failures';
const FAILURE_STREAK_TTL_SECONDS = 1_800;
const CONSECUTIVE_FAILURES_BEFORE_PAGE = 2;
const HEALTHY_FAILURE_STREAK = 0;

async function recordFailureStreak(healthy: boolean): Promise<number | null> {
  const store = getKeyValueStore();
  if (!store) return null;
  try {
    if (healthy) {
      await store.delete(FAILURE_STREAK_REDIS_KEY);
      return HEALTHY_FAILURE_STREAK;
    }
    const streak = await store.increment(FAILURE_STREAK_REDIS_KEY);
    await store.expire(FAILURE_STREAK_REDIS_KEY, FAILURE_STREAK_TTL_SECONDS);
    return streak;
  } catch (error) {
    logger.error({ error }, 'Health probe failure-streak tracking failed');
    return null;
  }
}

/** A first miss waits for a second look, which low power must not put off to the next hour. */
async function firstMissAwaitsConfirmation(): Promise<boolean> {
  try {
    const streak = await getKeyValueStore()?.get<number>(FAILURE_STREAK_REDIS_KEY);
    return Number(streak ?? HEALTHY_FAILURE_STREAK) === CONSECUTIVE_FAILURES_BEFORE_PAGE - 1;
  } catch (error) {
    logger.error({ error }, 'Health probe failure streak could not be read');
    return false;
  }
}

const TIMED_OUT = Symbol('health-check-timeout');

const NOT_MEASURED: CapabilityCheck = { status: 'unhealthy', message: 'not measured' };

export type { AlertSeverity };

interface ProbeSummary {
  status: HealthCheckResult['status'] | 'probe_failed';
  alerted: boolean;
  delivery: 'not_needed' | 'delivered' | 'undeliverable';
  severity?: AlertSeverity;
  reason?: string;
  paged?: PageOutcome;
  escalationLevel?: number;
}

function failingChecks(result: HealthCheckResult): string[] {
  return Object.entries(result.checks)
    .filter(([, check]) => check.status !== 'healthy')
    .map(([name]) => name);
}

function checkDetail(
  check: HealthCheckResult['checks'][keyof HealthCheckResult['checks']],
): string {
  if ('message' in check && check.message) {
    return ` (${check.message})`;
  }
  if ('missingCount' in check && check.missingCount) {
    return ` (${check.missingCount} core dependency configuration gap(s))`;
  }
  return '';
}

function buildAlert(
  severity: AlertSeverity,
  result: HealthCheckResult,
  failed: string[],
): { subject: string; text: string } {
  const environment = deploymentEnvironment();
  const subject = `[AGI ${severity === 'critical' ? 'CRITICAL' : 'WARNING'}] ${environment} health ${result.status} · ${failed.join(', ')}`;

  const lines = [
    `Environment: ${environment}`,
    `Overall status: ${result.status}`,
    `Observed at: ${result.timestamp}`,
    `Failing checks: ${failed.join(', ')}`,
    '',
    'CHECKS',
    ...Object.entries(result.checks).map(
      ([name, check]) => `- ${name}: ${check.status}${checkDetail(check)}`,
    ),
    '',
    severity === 'critical'
      ? 'CRITICAL means the platform cannot serve requests. Follow docs/runbooks/incident-response.md.'
      : `WARNING means the core checks passed and these did not: ${failed.join(', ')}. It does not show that any capability completed a request. Follow docs/runbooks/incident-response.md.`,
  ];
  return { subject, text: lines.join('\n') };
}

interface DispatchedAlert {
  summary: ProbeSummary;
  heartbeatSent: boolean;
}

async function dispatchAlert(
  severity: AlertSeverity,
  result: HealthCheckResult,
  failed: string[],
): Promise<DispatchedAlert> {
  const { subject, text } = buildAlert(severity, result, failed);
  const earlySignal = heartbeatSignalBeforeAlert(severity);
  const [dispatched] = await Promise.all([
    notifyIncident({
      key: INCIDENT_KEY,
      severity,
      subject,
      text,
      conditions: Object.fromEntries(failed.map((name) => [name, 1])),
      publishStatus: true,
    }),
    earlySignal ? sendUptimeHeartbeat(earlySignal) : null,
  ]);

  if (dispatched.paged === 'unconfigured') {
    logger.warn(
      { severity },
      'PAGER_WEBHOOK_URL is unset · this alert reached an inbox and nothing else',
    );
  }

  logger.error(
    {
      severity,
      status: result.status,
      failed,
      paged: dispatched.paged,
      channel: dispatched.channel,
      escalationLevel: dispatched.level,
      notified: dispatched.notified,
    },
    dispatched.delivery === 'delivered'
      ? 'Health probe alert dispatched'
      : 'Health probe alert email failed',
  );

  return {
    summary: {
      status: result.status,
      alerted: true,
      delivery: dispatched.delivery,
      severity,
      paged: dispatched.paged,
      escalationLevel: dispatched.level,
      ...(dispatched.reason ? { reason: dispatched.reason } : {}),
    },
    heartbeatSent: earlySignal !== null,
  };
}

/**
 * Every run that reached a conclusion tells the external heartbeat monitor, so
 * a deployment, scheduler or alert path that has gone silent is noticed by
 * something that does not share its fate. A run skipped for low power,
 * refused for a bad secret, or holding a first miss sends nothing; a critical
 * page already sent its signal beside the alert.
 */
async function respond(
  summary: ProbeSummary,
  status: number,
  heartbeatSent = false,
): Promise<NextResponse> {
  const signal = heartbeatSent ? null : heartbeatSignalForProbe(summary);
  if (signal) await sendUptimeHeartbeat(signal);
  return NextResponse.json(summary, { status });
}

async function runHealthChecksWithTimeout(): Promise<HealthCheckResult | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      runHealthChecks(),
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), HEALTH_CHECK_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function pageProbeFailure(cause: string): Promise<NextResponse> {
  const { summary, heartbeatSent } = await dispatchAlert(
    'critical',
    {
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      checks: {
        database: { status: 'unhealthy', message: 'not measured' },
        stripe: { status: 'unhealthy', message: 'not measured' },
        environment: { status: 'unhealthy' },
        chat: NOT_MEASURED,
        work: NOT_MEASURED,
        voice: NOT_MEASURED,
        search: NOT_MEASURED,
        vector: NOT_MEASURED,
        cache: NOT_MEASURED,
        email: NOT_MEASURED,
        identity: NOT_MEASURED,
      },
    },
    [`health-probe (${cause})`],
  );
  return respond({ ...summary, status: 'probe_failed' }, 500, heartbeatSent);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized health probe cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const lowPower = lowPowerCronSkip();
  if (lowPower && !(await firstMissAwaitsConfirmation())) return lowPower;

  // This run wakes the database anyway: a server start leaves the first out in low power, and
  // the second saves the visits of the next hour from waking it.
  if (!dbLowPowerEnabled()) return probe();
  void reportMissingMigrations();
  const response = await probe();
  // After the checks: some of them wait a second or two, and reading the lists could use that up.
  await renewPublicReadings();
  return response;
}

async function probe(): Promise<NextResponse> {
  let result: HealthCheckResult;
  try {
    const raced = await runHealthChecksWithTimeout();
    if (raced === TIMED_OUT) {
      logger.error(
        { timeoutMs: HEALTH_CHECK_TIMEOUT_MS },
        'Health probe timed out running the health checks · a dependency is hanging',
      );
      return await pageProbeFailure(`timed out after ${HEALTH_CHECK_TIMEOUT_MS}ms`);
    }
    result = raced;
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Health probe could not run the health checks',
    );
    return await pageProbeFailure('checks threw');
  }

  if (result.status === 'healthy') {
    await recordFailureStreak(true);
    await clearIncident(INCIDENT_KEY);
    return respond({ status: result.status, alerted: false, delivery: 'not_needed' }, 200);
  }

  const streak = await recordFailureStreak(false);
  if (streak !== null && streak < CONSECUTIVE_FAILURES_BEFORE_PAGE) {
    logger.warn(
      { status: result.status, streak },
      'Health probe miss did not repeat on the next run yet; holding the page',
    );
    return respond({ status: result.status, alerted: false, delivery: 'not_needed' }, 200);
  }

  const severity: AlertSeverity = result.status === 'unhealthy' ? 'critical' : 'warning';
  const { summary, heartbeatSent } = await dispatchAlert(severity, result, failingChecks(result));

  return respond(summary, summary.delivery === 'delivered' ? 200 : 500, heartbeatSent);
}
