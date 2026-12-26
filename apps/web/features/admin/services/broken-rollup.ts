import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { TicketStatus } from '@agiworkforce/cloud-contracts/support';
import type { RouteBreakerState } from '@agiworkforce/routing';

import { readJobQueueStats } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { FEEDBACK_IS_REPORT_SQL } from '@/lib/support/feedback-report';
import { SecurityMonitoringService } from '@/lib/services/security-monitoring-service';

import type { Kpi } from './founder-kpis';
import { readRoutingHealth } from './routing-health-metrics';
import { readServiceHealth, type ServiceHealthSummary } from './service-health-metrics';

/**
 * What is broken right now, from the readers the console already trusts, as counts
 * and provider names only: no account, no event row, no job payload and no error
 * text. Each part is read on its own and a failed read blanks only that part, so an
 * outage in one reader never reads as a quiet system.
 */

export const BROKEN_PARTS = [
  'tools',
  'services',
  'routing',
  'jobs',
  'support',
  'security',
] as const;
export type BrokenPart = (typeof BROKEN_PARTS)[number];

export interface ToolFailureStat {
  readonly calls: number;
  readonly failures: number;
  readonly rate: number;
}

export interface ServiceStat {
  readonly browser: { commands: number; failures: number; failureRate: number | null };
  readonly remote: { deviceSteps: number; failed: number; failureRate: number | null };
  readonly files: { uploaded: number; withoutText: number; extractionRate: number | null };
  readonly queues: { queued: number; oldestQueuedAt: string | null };
}

export interface RoutingStat {
  readonly providers: number;
  /** Provider names, never an account: a breaker or a credential cooldown that is not closed. */
  readonly open: readonly string[];
  readonly halfOpen: readonly string[];
  readonly degraded: readonly string[];
  readonly unfunded: readonly string[];
}

export interface JobStat {
  readonly queued: number;
  readonly running: number;
  readonly dead: number;
  readonly stuck: number;
  readonly oldestQueuedAgeMs: number;
}

export interface SupportStat {
  readonly newFeedback: number;
  readonly unresolvedTickets: number;
}

export interface SecurityStat {
  readonly triggeredAlerts: number;
  readonly criticalEvents24h: number;
  readonly highSeverityEvents24h: number;
}

export interface BrokenRollup {
  readonly generatedAt: string;
  readonly tools?: Kpi<ToolFailureStat>;
  readonly services?: Kpi<ServiceStat>;
  readonly routing?: Kpi<RoutingStat>;
  readonly jobs?: Kpi<JobStat>;
  readonly support?: Kpi<SupportStat>;
  readonly security?: Kpi<SecurityStat>;
}

const UNRESOLVED_TICKET_STATUSES = [
  'open',
  'in_progress',
] as const satisfies readonly TicketStatus[];

const SUPPORT_QUERY = `select
    (select count(*) from public.feedback f
      where f.triage_status = 'new' and ${FEEDBACK_IS_REPORT_SQL}) as new_feedback,
    (select count(*) from public.support_tickets where status = any($1::text[])) as unresolved_tickets`;

function toCount(value: string | number | null | undefined): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0;
}

async function measured<T>(label: string, read: () => Promise<Kpi<T>>): Promise<Kpi<T>> {
  try {
    return await read();
  } catch (error) {
    logger.error({ error, part: label }, '[broken-rollup] one part could not be read');
    return { state: 'unavailable' };
  }
}

function toolFailures(health: ServiceHealthSummary): Kpi<ToolFailureStat> {
  const calls = health.tools.reduce((sum, row) => sum + row.calls, 0);
  const failures = health.tools.reduce((sum, row) => sum + row.failures, 0);
  return calls === 0
    ? { state: 'empty' }
    : { state: 'value', value: { calls, failures, rate: failures / calls } };
}

function services(health: ServiceHealthSummary): Kpi<ServiceStat> {
  const waiting = health.queues
    .map((row) => row.oldestWaitingAt)
    .filter((at): at is string => at !== null)
    .sort();
  return {
    state: 'value',
    value: {
      browser: {
        commands: health.browser.commands,
        failures: health.browser.failures,
        failureRate: health.browser.failureRate,
      },
      remote: {
        deviceSteps: health.remote.deviceSteps,
        failed: health.remote.failed,
        failureRate: health.remote.failureRate,
      },
      files: {
        uploaded: health.files.uploaded,
        withoutText: health.files.withoutText,
        extractionRate: health.files.extractionRate,
      },
      queues: {
        queued: health.queues.reduce((sum, row) => sum + row.depth, 0),
        oldestQueuedAt: waiting[0] ?? null,
      },
    },
  };
}

const BREAKER_SEVERITY: Readonly<Record<RouteBreakerState, number>> = {
  closed: 0,
  degraded: 1,
  half_open: 2,
  open: 3,
};

async function routing(): Promise<Kpi<RoutingStat>> {
  const { providers } = await readRoutingHealth();
  if (providers.length === 0) return { state: 'empty' };
  const named = (state: RouteBreakerState) =>
    providers
      .filter((row) => {
        const worst =
          BREAKER_SEVERITY[row.providerState] >= BREAKER_SEVERITY[row.credentialState]
            ? row.providerState
            : row.credentialState;
        return worst === state;
      })
      .map((row) => row.provider)
      .sort();
  return {
    state: 'value',
    value: {
      providers: providers.length,
      open: named('open'),
      halfOpen: named('half_open'),
      degraded: named('degraded'),
      unfunded: providers
        .filter((row) => row.credentialUnfunded)
        .map((row) => row.provider)
        .sort(),
    },
  };
}

async function jobs(db: DatabaseAdapter): Promise<Kpi<JobStat>> {
  const queues = await readJobQueueStats(db);
  return {
    state: 'value',
    value: {
      queued: queues.reduce((sum, row) => sum + row.queued, 0),
      running: queues.reduce((sum, row) => sum + row.running, 0),
      dead: queues.reduce((sum, row) => sum + row.dead, 0),
      stuck: queues.reduce((sum, row) => sum + row.stuck, 0),
      oldestQueuedAgeMs: queues.reduce((max, row) => Math.max(max, row.oldestQueuedAgeMs), 0),
    },
  };
}

async function support(db: DatabaseAdapter): Promise<Kpi<SupportStat>> {
  const [row] = await db.query<{
    new_feedback: string | number;
    unresolved_tickets: string | number;
  }>(SUPPORT_QUERY, [UNRESOLVED_TICKET_STATUSES]);
  return {
    state: 'value',
    value: {
      newFeedback: toCount(row?.new_feedback),
      unresolvedTickets: toCount(row?.unresolved_tickets),
    },
  };
}

async function security(): Promise<Kpi<SecurityStat>> {
  const [metrics, alerts] = await Promise.all([
    SecurityMonitoringService.getMetrics(),
    SecurityMonitoringService.checkAlerts(),
  ]);
  return {
    state: 'value',
    value: {
      triggeredAlerts: alerts.filter((alert) => alert.triggered).length,
      criticalEvents24h: metrics.critical_events_24h,
      highSeverityEvents24h: metrics.high_severity_events_24h,
    },
  };
}

/** Reads only the parts asked for; the service health read is shared by the two parts built from it. */
export async function readBrokenRollup(
  parts: ReadonlySet<BrokenPart>,
  now: Date = new Date(),
  db: DatabaseAdapter = getNeonDb(),
): Promise<BrokenRollup> {
  const wantsHealth = parts.has('tools') || parts.has('services');
  const health = wantsHealth
    ? await measured<ServiceHealthSummary>('service-health', async () => ({
        state: 'value',
        value: await readServiceHealth(now, db),
      }))
    : null;

  const fromHealth = <T>(build: (value: ServiceHealthSummary) => Kpi<T>): Kpi<T> =>
    health?.state === 'value' ? build(health.value) : { state: 'unavailable' };

  const [routingStat, jobStat, supportStat, securityStat] = await Promise.all([
    parts.has('routing') ? measured('routing', routing) : undefined,
    parts.has('jobs') ? measured('jobs', () => jobs(db)) : undefined,
    parts.has('support') ? measured('support', () => support(db)) : undefined,
    parts.has('security') ? measured('security', security) : undefined,
  ]);

  return {
    generatedAt: now.toISOString(),
    ...(parts.has('tools') ? { tools: fromHealth(toolFailures) } : {}),
    ...(parts.has('services') ? { services: fromHealth(services) } : {}),
    ...(routingStat ? { routing: routingStat } : {}),
    ...(jobStat ? { jobs: jobStat } : {}),
    ...(supportStat ? { support: supportStat } : {}),
    ...(securityStat ? { security: securityStat } : {}),
  };
}
