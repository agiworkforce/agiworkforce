import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('../gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bExecutionEnabled: () => true,
}));
vi.mock('../agent-home-control', () => ({ clearAgentHomeControl: vi.fn(async () => undefined) }));
const lockdown = vi.hoisted(() => vi.fn(async () => ({ ok: true, failed: [] as string[] })));
vi.mock('../agent-home-lockdown', () => ({ applyAgentHomeLockdown: lockdown }));
vi.mock('../templates', () => ({
  AGENT_HOME_TEMPLATE_ENV: 'AGI_E2B_AGENT_HOME_TEMPLATE',
  agentHomeComputeShape: async () => ({ vcpuCount: 2, memoryGib: 4 }),
}));

const metering = vi.hoisted(() => ({
  reserve: vi.fn(),
  mark: vi.fn(),
  meter: vi.fn(),
  release: vi.fn(),
}));
vi.mock('../compute-metering', async (importOriginal) => ({
  ...(await importOriginal<ComputeMeteringModule>()),
  getSandboxComputeMicrousdPerSecond: () => 46,
  reserveSandboxComputeInterval: metering.reserve,
  markSandboxComputeStarted: metering.mark,
  meterSandboxComputeInterval: metering.meter,
  releaseSandboxComputeReservation: metering.release,
}));

const sessions = new Map<string, Record<string, unknown>>();
const forgottenAgents: string[] = [];
vi.mock('../session-store', () => ({
  AGENT_HOME_METADATA_KEY: 'agentHome',
  managedCloudAgentHomeScope: (userId: string, agentId: string) => ({
    tenantId: 'managed-cloud',
    userId,
    resource: { kind: 'agent_home', id: agentId },
  }),
  getE2BSession: async (scope: { resource: { id: string } }) =>
    sessions.get(scope.resource.id) ?? null,
  saveE2BSession: async (scope: { resource: { id: string } }, session: Record<string, unknown>) => {
    sessions.set(scope.resource.id, session);
  },
  deleteE2BSession: async (scope: { resource: { id: string } }) => {
    sessions.delete(scope.resource.id);
  },
  deleteAgentHomeMappingsForAgent: async (agentId: string) => {
    forgottenAgents.push(agentId);
    return { deleted: 1, failed: 0, reachable: true };
  },
  withUserSandboxLock: async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  }),
}));

const run = vi.fn(async () => ({ exitCode: 0, stdout: '', stderr: '' }));
const fakeSandbox = { sandboxId: 'sbx-new', commands: { run }, setTimeout: vi.fn() };
const desktop = vi.hoisted(() => ({
  create: vi.fn(),
  connect: vi.fn(),
  pause: vi.fn(),
  kill: vi.fn(),
  getInfo: vi.fn(),
  list: vi.fn(),
}));
vi.mock('@e2b/desktop', () => ({ Sandbox: desktop }));

import {
  AGENT_HOME_IDLE_MS,
  agentHomeStatus,
  destroyAgentHome,
  destroyAgentHomesForAgent,
  destroyAgentHomesForUser,
  wakeAgentHome,
} from '../agent-home';
import { getPlanMaxSandboxes } from '@agiworkforce/types';

type GateModule = typeof import('../gate');
type ComputeMeteringModule = typeof import('../compute-metering');

const OWNER = { userId: 'user-1', agentId: 'agent-1', planTier: 'max', conversationId: 'conv-1' };
const RESERVATION = {
  idempotencyKey: 'k',
  requestHash: 'h',
  leaseToken: 'l',
  estimatedCostMicrousd: 46 * 1800,
  provider: 'e2b',
  model: 'agi-agent-home',
};

beforeEach(() => {
  vi.clearAllMocks();
  sessions.clear();
  process.env['AGI_E2B_AGENT_HOME_TEMPLATE'] = 'agi-agent-home';
  desktop.create.mockResolvedValue(fakeSandbox);
  desktop.connect.mockResolvedValue({ ...fakeSandbox, sandboxId: 'sbx-old' });
  desktop.list.mockReturnValue({ hasNext: false, nextItems: async () => [] });
  desktop.pause.mockResolvedValue(true);
  desktop.kill.mockResolvedValue(true);
  metering.reserve.mockResolvedValue({
    outcome: 'reserved',
    reservation: RESERVATION,
    ttlMs: 1_800_000,
  });
});

describe('waking the agent home', () => {
  it('creates the home once, tagged as this agent, with private ranges denied and the desktop locked down', async () => {
    const woken = await wakeAgentHome(OWNER, () => 1_000);

    expect(woken.ok).toBe(true);
    expect(desktop.create).toHaveBeenCalledWith(
      'agi-agent-home',
      expect.objectContaining({
        timeoutMs: AGENT_HOME_IDLE_MS,
        lifecycle: { onTimeout: 'pause' },
        metadata: { userId: 'user-1', agentHome: 'agent-1' },
        network: { denyOut: expect.arrayContaining(['10.0.0.0/8', '169.254.0.0/16']) },
      }),
    );
    expect(lockdown).toHaveBeenCalledWith(fakeSandbox, undefined);
    expect(metering.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', planTier: 'max', ttlMs: 30 * 60_000 }),
    );
    expect(metering.mark).toHaveBeenCalledTimes(1);
    expect(sessions.get('agent-1')).toMatchObject({
      sandboxId: 'sbx-new',
      activeSinceMs: 1_000,
      lastActivityMs: 1_000,
      conversationId: 'conv-1',
    });
  });

  it("hands the turn's site rules to the lockdown", async () => {
    const siteRules = { allow: ['allowed.example'], deny: [] };
    await wakeAgentHome({ ...OWNER, siteRules }, () => 1_000);
    expect(lockdown).toHaveBeenLastCalledWith(fakeSandbox, siteRules);
  });

  it('starts nothing when the machine time cannot be reserved', async () => {
    metering.reserve.mockResolvedValue({
      outcome: 'refused',
      error: { status: 429, code: 'limit', message: 'no' },
    });
    const woken = await wakeAgentHome(OWNER);
    expect(woken).toMatchObject({ ok: false, reason: 'over-quota' });
    expect(desktop.create).not.toHaveBeenCalled();
  });

  it('asks to try again shortly on a busy Free day, not for more usage', async () => {
    metering.reserve.mockResolvedValue({
      outcome: 'refused',
      error: { status: 429, code: 'free_capacity_unavailable', freeReason: 'capacity_busy' },
    });
    expect(await wakeAgentHome(OWNER)).toMatchObject({
      ok: false,
      reason: 'billing',
      message: expect.stringContaining('Try again shortly'),
    });
  });

  it('gives back the reservation and kills a new home whose lockdown did not pass', async () => {
    lockdown.mockResolvedValueOnce({ ok: false, failed: ['x_refuses_agent'] });
    const woken = await wakeAgentHome(OWNER);
    expect(woken.ok).toBe(false);
    expect(metering.release).toHaveBeenCalledTimes(1);
    expect(desktop.kill).toHaveBeenCalledWith('sbx-new');
    expect(sessions.has('agent-1')).toBe(false);
  });

  it('settles an interval the home closed itself at its last activity plus the idle window', async () => {
    sessions.set('agent-1', {
      sandboxId: 'sbx-old',
      contexts: {},
      activeSinceMs: 0,
      lastActivityMs: 60_000,
      computeMicrousdPerSecond: 46,
      computeReservation: RESERVATION,
    });
    desktop.getInfo.mockResolvedValue({ sandboxId: 'sbx-old', state: 'paused' });

    const woken = await wakeAgentHome(OWNER, () => 3_600_000);

    expect(woken.ok).toBe(true);
    expect(metering.meter).toHaveBeenCalledWith(
      expect.objectContaining({ startedAtMs: 0, endedAtMs: 60_000 + AGENT_HOME_IDLE_MS }),
    );
    expect(desktop.connect).toHaveBeenCalledWith('sbx-old', { timeoutMs: AGENT_HOME_IDLE_MS });
    expect(desktop.create).not.toHaveBeenCalled();
    expect(metering.reserve).toHaveBeenCalledTimes(1);
  });

  it('reports a paused home as asleep and settles it', async () => {
    sessions.set('agent-1', {
      sandboxId: 'sbx-old',
      contexts: {},
      activeSinceMs: 0,
      lastActivityMs: 0,
      computeMicrousdPerSecond: 46,
      computeReservation: RESERVATION,
    });
    desktop.getInfo.mockResolvedValue({ sandboxId: 'sbx-old', state: 'paused' });
    expect(await agentHomeStatus(OWNER, 3_600_000)).toEqual({ state: 'asleep' });
    expect(metering.meter).toHaveBeenCalledWith(
      expect.objectContaining({ endedAtMs: AGENT_HOME_IDLE_MS }),
    );
    expect(sessions.get('agent-1')?.['activeSinceMs']).toBeUndefined();
  });

  it("does not create a home past the plan's sandbox allowance", async () => {
    const live = Array.from({ length: getPlanMaxSandboxes('max') }, (_, index) => ({
      sandboxId: `sbx-${index}`,
      state: 'running',
    }));
    desktop.list.mockImplementation((opts: { query: { metadata?: Record<string, string> } }) =>
      opts.query.metadata?.['agentHome']
        ? { hasNext: false, nextItems: async () => [] }
        : (() => {
            let served = false;
            return {
              get hasNext() {
                return !served;
              },
              nextItems: async () => {
                served = true;
                return live;
              },
            };
          })(),
    );
    const woken = await wakeAgentHome(OWNER);
    expect(woken).toMatchObject({ ok: false, reason: 'no-capacity' });
    expect(desktop.create).not.toHaveBeenCalled();
    expect(metering.release).toHaveBeenCalledTimes(1);
  });

  it('destroys the home: kills it, settles its time and forgets it', async () => {
    sessions.set('agent-1', {
      sandboxId: 'sbx-old',
      contexts: {},
      activeSinceMs: 0,
      lastActivityMs: 0,
      computeMicrousdPerSecond: 46,
      computeReservation: RESERVATION,
    });
    desktop.getInfo.mockResolvedValue({ sandboxId: 'sbx-old', state: 'running' });
    expect(await destroyAgentHome(OWNER, () => 10_000)).toBe(true);
    expect(desktop.kill).toHaveBeenCalledWith('sbx-old');
    expect(metering.meter).toHaveBeenCalledWith(
      expect.objectContaining({ endedAtMs: 10_000, reason: 'kill' }),
    );
    expect(sessions.has('agent-1')).toBe(false);
  });

  it('forgets a home whose kill failed, so the reclaim sweep kills it as an orphan', async () => {
    sessions.set('agent-1', { sandboxId: 'sbx-old', contexts: {} });
    desktop.getInfo.mockResolvedValue({ sandboxId: 'sbx-old', state: 'paused' });
    desktop.kill.mockRejectedValue(new Error('E2B unreachable'));
    expect(await destroyAgentHome(OWNER)).toBe(false);
    expect(sessions.has('agent-1')).toBe(false);
  });

  it("destroys every person's home of one agent, mapped or not", async () => {
    sessions.set('agent-1', { sandboxId: 'sbx-owner', contexts: {} });
    desktop.getInfo.mockResolvedValue({ sandboxId: 'sbx-owner', state: 'paused' });
    desktop.list.mockImplementation((opts: { query: { metadata?: Record<string, string> } }) => {
      expect(opts.query.metadata).toEqual({ agentHome: 'agent-1' });
      let served = false;
      return {
        get hasNext() {
          return !served;
        },
        nextItems: async () => {
          served = true;
          return [
            {
              sandboxId: 'sbx-owner',
              state: 'paused',
              metadata: { userId: 'user-1', agentHome: 'agent-1' },
            },
            {
              sandboxId: 'sbx-member',
              state: 'running',
              metadata: { userId: 'user-2', agentHome: 'agent-1' },
            },
          ];
        },
      };
    });
    expect(await destroyAgentHomesForAgent('agent-1')).toBe(true);
    expect(desktop.kill).toHaveBeenCalledWith('sbx-owner');
    expect(desktop.kill).toHaveBeenCalledWith('sbx-member');
    expect(sessions.has('agent-1')).toBe(false);
  });

  it('destroys every home a person has, for account erasure', async () => {
    desktop.list.mockImplementation((opts: { query: { metadata?: Record<string, string> } }) => {
      expect(opts.query.metadata).toEqual({ userId: 'user-1' });
      let served = false;
      return {
        get hasNext() {
          return !served;
        },
        nextItems: async () => {
          served = true;
          return [
            {
              sandboxId: 'sbx-home',
              state: 'paused',
              metadata: { userId: 'user-1', agentHome: 'agent-1' },
            },
            {
              sandboxId: 'sbx-chat',
              state: 'paused',
              metadata: { userId: 'user-1', conversationId: 'c' },
            },
          ];
        },
      };
    });
    expect(await destroyAgentHomesForUser('user-1')).toBe(true);
    expect(desktop.kill).toHaveBeenCalledWith('sbx-home');
    expect(desktop.kill).not.toHaveBeenCalledWith('sbx-chat');
  });

  it("forgets every person's mapping of the agent even when the homes cannot be listed", async () => {
    forgottenAgents.length = 0;
    desktop.list.mockImplementation(() => {
      throw new Error('E2B unreachable');
    });
    expect(await destroyAgentHomesForAgent('agent-1')).toBe(false);
    expect(forgottenAgents).toEqual(['agent-1']);
  });
});
