import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/logger');

const mocks = vi.hoisted(() => ({
  readServiceHealth: vi.fn(),
  readRoutingHealth: vi.fn(),
  readJobQueueStats: vi.fn(),
  getMetrics: vi.fn(),
  checkAlerts: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('./service-health-metrics', () => ({
  REMOTE_DEVICE_ONLINE_WINDOW_MS: vi.fn(),
  SERVICE_HEALTH_CATEGORY_LIMIT: vi.fn(),
  SERVICE_HEALTH_WINDOW_MS: vi.fn(),
  readBrowserHealth: vi.fn(),
  readFileProcessingHealth: vi.fn(),
  readQueueDepth: vi.fn(),
  readRemoteConnectionHealth: vi.fn(),
  readToolHealth: vi.fn(),
  readServiceHealth: mocks.readServiceHealth,
}));
vi.mock('./routing-health-metrics', () => ({
  isKnownRoutingProvider: vi.fn(),
  readProviderRouteHealth: vi.fn(),
  readRouteScopeHealth: vi.fn(),
  readRoutingHealth: mocks.readRoutingHealth,
}));
vi.mock('@/lib/jobs/job-service', () => ({
  JOB_RETRY_REASON: vi.fn(),
  PermanentJobError: vi.fn(),
  claimJobs: vi.fn(),
  classifyJobFailure: vi.fn(),
  completeJob: vi.fn(),
  currentWorkerId: vi.fn(),
  deadReasonHeadline: vi.fn(),
  enqueueJob: vi.fn(),
  failJob: vi.fn(),
  listDeadJobs: vi.fn(),
  pruneFinishedJobs: vi.fn(),
  reapExpiredJobLeases: vi.fn(),
  retryDeadJob: vi.fn(),
  readJobQueueStats: mocks.readJobQueueStats,
}));
vi.mock('@/lib/services/security-monitoring-service', () => ({
  storedSeveritiesFor: vi.fn(),
  SecurityMonitoringService: { getMetrics: mocks.getMetrics, checkAlerts: mocks.checkAlerts },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: vi.fn(),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { FEEDBACK_IS_REPORT_SQL } from '@/lib/support/feedback-report';

import { BROKEN_PARTS, readBrokenRollup, type BrokenPart } from './broken-rollup';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const ALL = new Set<BrokenPart>(BROKEN_PARTS);

const db = {
  query: vi.fn(async () => [{ new_feedback: '3', unresolved_tickets: '5' }]),
  execute: vi.fn(),
} as unknown as DatabaseAdapter;

function health(tools: Array<{ calls: number; failures: number }> = []) {
  return {
    windowStart: '',
    windowEnd: '',
    tools: tools.map((row, i) => ({
      category: `t${i}`,
      blocked: 0,
      failureRate: null,
      latencyP50Ms: null,
      latencyP95Ms: null,
      ...row,
    })),
    browser: { commands: 10, handedOff: 0, failures: 2, blocked: 0, failureRate: 0.2 },
    remote: {
      deviceSteps: 4,
      resolved: 3,
      failed: 1,
      waiting: 0,
      failureRate: 0.25,
      resolveP50Ms: null,
      devicesOnline: 2,
      devicesSeenInWindow: 3,
    },
    queues: [
      { queue: 'a', depth: 2, inFlight: 0, oldestWaitingAt: '2026-12-08T10:00:00.000Z' },
      { queue: 'b', depth: 1, inFlight: 0, oldestWaitingAt: '2026-12-08T09:00:00.000Z' },
    ],
    files: { uploaded: 10, extracted: 8, withoutText: 2, extractionRate: 0.8 },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readServiceHealth.mockResolvedValue(
    health([
      { calls: 100, failures: 7 },
      { calls: 50, failures: 3 },
    ]),
  );
  mocks.readRoutingHealth.mockResolvedValue({
    providers: [
      {
        provider: 'zeta',
        providerState: 'closed',
        credentialState: 'closed',
        credentialUnfunded: false,
      },
      {
        provider: 'alpha',
        providerState: 'open',
        credentialState: 'closed',
        credentialUnfunded: false,
      },
      {
        provider: 'beta',
        providerState: 'closed',
        credentialState: 'degraded',
        credentialUnfunded: true,
      },
      {
        provider: 'gamma',
        providerState: 'half_open',
        credentialState: 'degraded',
        credentialUnfunded: false,
      },
    ],
  });
  mocks.readJobQueueStats.mockResolvedValue([
    { queue: 'q1', queued: 4, running: 1, dead: 2, stuck: 1, oldestQueuedAgeMs: 500 },
    { queue: 'q2', queued: 1, running: 0, dead: 1, stuck: 0, oldestQueuedAgeMs: 9000 },
  ]);
  mocks.getMetrics.mockResolvedValue({ critical_events_24h: 2, high_severity_events_24h: 5 });
  mocks.checkAlerts.mockResolvedValue([
    { triggered: true },
    { triggered: false },
    { triggered: true },
  ]);
});

describe('readBrokenRollup', () => {
  it('rolls every part up from the existing readers as counts and provider names', async () => {
    const rollup = await readBrokenRollup(ALL, NOW, db);
    expect(rollup.tools).toEqual({
      state: 'value',
      value: { calls: 150, failures: 10, rate: 10 / 150 },
    });
    expect(rollup.services).toMatchObject({
      state: 'value',
      value: { queues: { queued: 3, oldestQueuedAt: '2026-12-08T09:00:00.000Z' } },
    });
    expect(rollup.routing).toEqual({
      state: 'value',
      value: {
        providers: 4,
        open: ['alpha'],
        halfOpen: ['gamma'],
        degraded: ['beta'],
        unfunded: ['beta'],
      },
    });
    expect(rollup.jobs).toEqual({
      state: 'value',
      value: { queued: 5, running: 1, dead: 3, stuck: 1, oldestQueuedAgeMs: 9000 },
    });
    expect(rollup.support).toEqual({
      state: 'value',
      value: { newFeedback: 3, unresolvedTickets: 5 },
    });
    // A rating waits for nobody, so it is not new feedback to handle.
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining(`triage_status = 'new' and ${FEEDBACK_IS_REPORT_SQL}`),
      expect.anything(),
    );
    expect(rollup.security).toEqual({
      state: 'value',
      value: { triggeredAlerts: 2, criticalEvents24h: 2, highSeverityEvents24h: 5 },
    });
  });

  it('reads only the parts asked for, so a part a viewer may not see is never queried', async () => {
    const rollup = await readBrokenRollup(new Set<BrokenPart>(['support']), NOW, db);
    expect(Object.keys(rollup).sort()).toEqual(['generatedAt', 'support']);
    expect(mocks.readServiceHealth).not.toHaveBeenCalled();
    expect(mocks.readRoutingHealth).not.toHaveBeenCalled();
    expect(mocks.readJobQueueStats).not.toHaveBeenCalled();
    expect(mocks.getMetrics).not.toHaveBeenCalled();
  });

  it('reads service health once for the two parts built from it', async () => {
    await readBrokenRollup(new Set<BrokenPart>(['tools', 'services']), NOW, db);
    expect(mocks.readServiceHealth).toHaveBeenCalledTimes(1);
  });

  it('says there is nothing to measure for a tool failure rate with no calls', async () => {
    mocks.readServiceHealth.mockResolvedValue(health([]));
    const rollup = await readBrokenRollup(new Set<BrokenPart>(['tools']), NOW, db);
    expect(rollup.tools).toEqual({ state: 'empty' });
  });

  it('blanks only the part whose reader failed', async () => {
    mocks.readRoutingHealth.mockRejectedValue(new Error('store down'));
    mocks.readServiceHealth.mockRejectedValue(new Error('db down'));
    const rollup = await readBrokenRollup(ALL, NOW, db);
    expect(rollup.routing).toEqual({ state: 'unavailable' });
    expect(rollup.tools).toEqual({ state: 'unavailable' });
    expect(rollup.services).toEqual({ state: 'unavailable' });
    expect(rollup.jobs?.state).toBe('value');
    expect(rollup.support?.state).toBe('value');
  });

  it('carries no account, job payload or error text', async () => {
    const text = JSON.stringify(await readBrokenRollup(ALL, NOW, db));
    expect(text).not.toMatch(/user|email|payload|lastError|ip_address/i);
  });
});
