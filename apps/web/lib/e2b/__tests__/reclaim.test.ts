import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crons } from '../../../../../vercel.json';

type LoggerModule = typeof import('@/lib/logger');
type GateModule = typeof import('../gate');
type ComputeMeteringModule = typeof import('../compute-metering');
type TemplatesModule = typeof import('../templates');
type SessionStoreModule = typeof import('../session-store');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('../gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bExecutionEnabled: vi.fn(() => true),
}));

const meterSandboxComputeInterval = vi.fn(async (_interval: unknown) => 5);
vi.mock('../compute-metering', async (importOriginal) => ({
  ...(await importOriginal<ComputeMeteringModule>()),
  meterSandboxComputeInterval: (interval: unknown) => meterSandboxComputeInterval(interval),
}));

const templateComputeShape = vi.fn(
  async (
    _templateId: unknown,
  ): Promise<{ vcpuCount: number | null; memoryGib: number | null }> => ({
    vcpuCount: null,
    memoryGib: null,
  }),
);
vi.mock('../templates', async (importOriginal) => ({
  ...(await importOriginal<TemplatesModule>()),
  templateComputeShape: (templateId: unknown) => templateComputeShape(templateId),
}));

interface FakeSession {
  sandboxId: string;
  activeSinceMs?: number;
  templateId?: string;
  computeReservation?: { idempotencyKey: string };
}

const sessions = new Map<string, FakeSession>();
let storeUnreadable = false;
const deleteE2BSession = vi.fn(async (_scope?: unknown) => {});
const saveE2BSession = vi.fn(async (_scope: unknown, _session: unknown) => {});
vi.mock('../session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  AGENT_HOME_METADATA_KEY: 'agentHome',
  MANAGED_CLOUD_E2B_TENANT_ID: 'managed-cloud',
  lookupE2BSession: async (scope: { userId: string; resource?: { id: string } }) => {
    if (storeUnreadable) return { status: 'unreadable' };
    const session = sessions.get(scope.resource?.id ?? scope.userId);
    return session ? { status: 'found', session } : { status: 'missing' };
  },
  saveE2BSession: (scope: unknown, session: unknown) => saveE2BSession(scope, session),
  deleteE2BSession: (scope: unknown) => deleteE2BSession(scope),
}));

const kill = vi.fn(async () => true);
let listedSandboxes: Array<{
  sandboxId: string;
  startedAt: Date;
  metadata: Record<string, string>;
  state?: 'running' | 'paused';
}> = [];
const list = vi.fn(() => {
  let served = false;
  return {
    get hasNext() {
      return !served;
    },
    nextItems: vi.fn(async () => {
      if (served) return [];
      served = true;
      return listedSandboxes;
    }),
  };
});

vi.mock('@e2b/code-interpreter', () => ({ Sandbox: { kill, list } }));

beforeEach(() => {
  vi.clearAllMocks();
  sessions.clear();
  listedSandboxes = [];
  meterSandboxComputeInterval.mockResolvedValue(5);
  templateComputeShape.mockResolvedValue({ vcpuCount: null, memoryGib: null });
  storeUnreadable = false;
});

describe('reclaimAbandonedE2BSandboxes', () => {
  it('kills an aged code-session sandbox and meters its open interval using the template size', async () => {
    sessions.set('code-1', { sandboxId: 'sbx-1', activeSinceMs: 0, templateId: 'claude' });
    templateComputeShape.mockResolvedValue({ vcpuCount: 4, memoryGib: 8 });
    listedSandboxes = [
      {
        sandboxId: 'sbx-1',
        startedAt: new Date(0),
        metadata: { userId: 'user-1', codeSessionId: 'code-1' },
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const { SANDBOX_MAX_AGE_MS } = await import('../reclaim-schedule');
    const report = await reclaimAbandonedE2BSandboxes({
      now: new Date(SANDBOX_MAX_AGE_MS + 1),
    });

    expect(report.reclaimed).toBe(1);
    expect(kill).toHaveBeenCalledWith('sbx-1');
    expect(templateComputeShape).toHaveBeenCalledWith('claude');
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({
        vcpuCount: 4,
        memoryGib: 8,
        sandboxId: 'sbx-1',
        codeSessionId: 'code-1',
      }),
    );
    expect(deleteE2BSession).toHaveBeenCalledTimes(1);
  });

  it('retains the paused agent home long past both age caps', async () => {
    sessions.set('agent-1', { sandboxId: 'sbx-home' });
    listedSandboxes = [
      {
        sandboxId: 'sbx-home',
        startedAt: new Date(0),
        state: 'paused',
        metadata: { userId: 'user-home', agentHome: 'agent-1' },
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const { SANDBOX_MAX_AGE_MS } = await import('../reclaim-schedule');
    const report = await reclaimAbandonedE2BSandboxes({
      now: new Date(SANDBOX_MAX_AGE_MS * 30),
    });

    expect(kill).not.toHaveBeenCalled();
    expect(report.retained).toBe(1);
    expect(deleteE2BSession).not.toHaveBeenCalled();
  });

  it('kills an agent home whose mapping is gone, as after account erasure', async () => {
    listedSandboxes = [
      {
        sandboxId: 'sbx-erased',
        startedAt: new Date(0),
        state: 'paused',
        metadata: { userId: 'user-erased', agentHome: 'agent-9' },
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now: new Date(1_000) });

    expect(kill).toHaveBeenCalledWith('sbx-erased');
    expect(report.reclaimed).toBe(1);
  });

  it('kills an agent home that the mapping no longer points at', async () => {
    sessions.set('agent-1', { sandboxId: 'sbx-current' });
    listedSandboxes = [
      {
        sandboxId: 'sbx-replaced',
        startedAt: new Date(0),
        state: 'paused',
        metadata: { userId: 'user-home', agentHome: 'agent-1' },
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now: new Date(1_000) });

    expect(kill).toHaveBeenCalledWith('sbx-replaced');
    expect(report.reclaimed).toBe(1);
    expect(deleteE2BSession).not.toHaveBeenCalled();
  });

  it('retains a sandbox that is neither expired nor orphaned', async () => {
    sessions.set('code-2', { sandboxId: 'sbx-2', activeSinceMs: 0 });
    listedSandboxes = [
      {
        sandboxId: 'sbx-2',
        startedAt: new Date(0),
        metadata: { userId: 'user-1', codeSessionId: 'code-2' },
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ maxAgeMs: 60_000, now: new Date(1_000) });

    expect(report.retained).toBe(1);
    expect(kill).not.toHaveBeenCalled();
  });

  it('reclaims an orphan whose mapping already moved to a different sandbox, without metering it', async () => {
    sessions.set('code-3', { sandboxId: 'sbx-current' });
    listedSandboxes = [
      {
        sandboxId: 'sbx-orphan',
        startedAt: new Date(0),
        metadata: { userId: 'user-1', codeSessionId: 'code-3' },
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ maxAgeMs: 60_000, now: new Date(1_000) });

    expect(report.reclaimed).toBe(1);
    expect(kill).toHaveBeenCalledWith('sbx-orphan');
    expect(meterSandboxComputeInterval).not.toHaveBeenCalled();
    expect(deleteE2BSession).not.toHaveBeenCalled();
  });

  it('is skipped when E2B execution is not enabled', async () => {
    const { e2bExecutionEnabled } = await import('../gate');
    vi.mocked(e2bExecutionEnabled).mockReturnValueOnce(false);

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes();

    expect(report.skipped).toBe(true);
    expect(list).not.toHaveBeenCalled();
  });
});

describe('paused sandboxes give up their slot sooner', () => {
  const HOUR_MS = 60 * 60 * 1000;

  it('reclaims a paused chat sandbox past the paused window a running one would keep', async () => {
    const now = new Date(20 * HOUR_MS);
    listedSandboxes = [
      {
        sandboxId: 'sbx-paused',
        startedAt: new Date(now.getTime() - 3 * HOUR_MS),
        metadata: { userId: 'user-1', chatRunId: 'run-1' },
        state: 'paused',
      },
      {
        sandboxId: 'sbx-running',
        startedAt: new Date(now.getTime() - 3 * HOUR_MS),
        metadata: { userId: 'user-1', chatRunId: 'run-2' },
        state: 'running',
      },
    ];
    sessions.set('run-1', { sandboxId: 'sbx-paused' });
    sessions.set('run-2', { sandboxId: 'sbx-running' });

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now });

    expect(report.reclaimed).toBe(1);
    expect(report.retained).toBe(1);
    expect(kill).toHaveBeenCalledWith('sbx-paused');
    expect(kill).not.toHaveBeenCalledWith('sbx-running');
  });

  it('keeps a paused Code session, whose files exist nowhere else, for the full age cap', async () => {
    const now = new Date(40 * HOUR_MS);
    const pausedFor = (sandboxId: string, codeSessionId: string, ageMs: number) => {
      sessions.set(codeSessionId, { sandboxId });
      return {
        sandboxId,
        startedAt: new Date(now.getTime() - ageMs),
        metadata: { userId: 'user-1', codeSessionId },
        state: 'paused' as const,
      };
    };
    listedSandboxes = [
      pausedFor('sbx-lunch', 'cs-lunch', 3 * HOUR_MS),
      pausedFor('sbx-overnight', 'cs-overnight', 23 * HOUR_MS),
      pausedFor('sbx-stale', 'cs-stale', 24 * HOUR_MS),
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now });

    expect(kill.mock.calls).toEqual([['sbx-stale']]);
    expect(report).toMatchObject({ reclaimed: 1, retained: 2 });
  });

  it('settles the interval a kept Code session left open once the paused window has passed', async () => {
    const now = new Date(40 * HOUR_MS);
    const computeReservation = { idempotencyKey: 'agi.e2b.compute.1' };
    sessions.set('cs-open', {
      sandboxId: 'sbx-open',
      activeSinceMs: now.getTime() - 3 * HOUR_MS,
      templateId: 'claude',
      computeReservation,
    });
    sessions.set('cs-fresh', {
      sandboxId: 'sbx-fresh',
      activeSinceMs: now.getTime() - HOUR_MS,
    });
    listedSandboxes = [
      {
        sandboxId: 'sbx-open',
        startedAt: new Date(now.getTime() - 3 * HOUR_MS),
        metadata: { userId: 'user-1', codeSessionId: 'cs-open' },
        state: 'paused',
      },
      {
        sandboxId: 'sbx-fresh',
        startedAt: new Date(now.getTime() - 3 * HOUR_MS),
        metadata: { userId: 'user-1', codeSessionId: 'cs-fresh' },
        state: 'paused',
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now });

    expect(kill).not.toHaveBeenCalled();
    expect(meterSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-open', reservation: computeReservation }),
    );
    expect(saveE2BSession.mock.calls).toEqual([
      [
        expect.objectContaining({ resource: { kind: 'code_session', id: 'cs-open' } }),
        { sandboxId: 'sbx-open', templateId: 'claude' },
      ],
    ]);
    expect(report).toMatchObject({ retained: 2, meteredCents: 5 });
  });

  it('leaves the interval a person opened while the sweep was settling the old one', async () => {
    const now = new Date(40 * HOUR_MS);
    const resumed = {
      sandboxId: 'sbx-race',
      activeSinceMs: now.getTime() + 1,
      computeReservation: { idempotencyKey: 'agi.e2b.compute.2' },
    };
    sessions.set('cs-race', {
      sandboxId: 'sbx-race',
      activeSinceMs: now.getTime() - 3 * HOUR_MS,
      computeReservation: { idempotencyKey: 'agi.e2b.compute.1' },
    });
    listedSandboxes = [
      {
        sandboxId: 'sbx-race',
        startedAt: new Date(now.getTime() - 3 * HOUR_MS),
        metadata: { userId: 'user-1', codeSessionId: 'cs-race' },
        state: 'paused',
      },
    ];
    saveE2BSession.mockImplementationOnce(async (_scope, session) => {
      sessions.set('cs-race', session as FakeSession);
    });
    meterSandboxComputeInterval.mockImplementationOnce(async () => {
      sessions.set('cs-race', resumed);
      return 5;
    });

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now });

    expect(sessions.get('cs-race')).toEqual(resumed);
    expect(report).toMatchObject({ retained: 1, reclaimed: 0, meteredCents: 5 });
  });

  it('kills nothing it could not look up, because an unreadable store says nothing about the mapping', async () => {
    storeUnreadable = true;
    const now = new Date(20 * HOUR_MS);
    const startedAt = new Date(now.getTime() - 30 * 60 * 1000);
    listedSandboxes = [
      {
        sandboxId: 'sbx-code',
        startedAt,
        metadata: { userId: 'user-1', codeSessionId: 'cs-1' },
        state: 'paused',
      },
      {
        sandboxId: 'sbx-home',
        startedAt: new Date(0),
        metadata: { userId: 'user-1', agentHome: 'agent-1' },
        state: 'paused',
      },
      {
        sandboxId: 'sbx-chat',
        startedAt,
        metadata: { userId: 'user-1', conversationId: 'conv-1' },
        state: 'running',
      },
    ];

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now });

    expect(kill).not.toHaveBeenCalled();
    expect(report).toMatchObject({ inspected: 3, retained: 3, reclaimed: 0 });
  });

  it('keeps a paused sandbox that is still inside the paused window', async () => {
    const now = new Date(20 * HOUR_MS);
    listedSandboxes = [
      {
        sandboxId: 'sbx-warm',
        startedAt: new Date(now.getTime() - 10 * 60 * 1000),
        metadata: { userId: 'user-1', codeSessionId: 'cs-1' },
        state: 'paused',
      },
    ];
    sessions.set('cs-1', { sandboxId: 'sbx-warm' });

    const { reclaimAbandonedE2BSandboxes } = await import('../reclaim');
    const report = await reclaimAbandonedE2BSandboxes({ now });

    expect(report.reclaimed).toBe(0);
    expect(report.retained).toBe(1);
    expect(kill).not.toHaveBeenCalled();
  });
});

function minutesOfHour(field: string): number[] {
  if (field === '*') return Array.from({ length: 60 }, (_, minute) => minute);
  const step = /^\*\/(\d+)$/u.exec(field);
  if (step) {
    const every = Number(step[1]);
    return Array.from({ length: Math.ceil(60 / every) }, (_, index) => index * every);
  }
  return field
    .split(',')
    .map(Number)
    .sort((a, b) => a - b);
}

describe('the reclaim sweep schedule', () => {
  it('runs at least as often as sandbox reservation leases assume', async () => {
    const { RECLAIM_SWEEP_INTERVAL_MS } = await import('../reclaim-schedule');
    const schedule = crons.find(({ path }) => path === '/api/cron/reclaim-sandboxes')?.schedule;
    const [minuteField = '', ...hourAndDayFields] = (schedule ?? '').split(' ');
    expect(hourAndDayFields).toEqual(['*', '*', '*', '*']);

    const minutes = minutesOfHour(minuteField);
    const longestGapMinutes = Math.max(
      ...minutes.map((minute, index) => (minutes[index + 1] ?? minutes[0]! + 60) - minute),
    );
    expect(longestGapMinutes * 60_000).toBeLessThanOrEqual(RECLAIM_SWEEP_INTERVAL_MS);
  });
});
