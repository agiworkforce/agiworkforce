// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * Drives a real agent home on E2B: wake, steps through the executor, the
 * control lock, an idle-style pause, and a filesystem-only resume. Runs only
 * with AGI_E2B_AGENT_HOME_LIVE=1, E2B_API_KEY and AGI_E2B_AGENT_HOME_TEMPLATE
 * set; every sandbox it makes is killed in afterAll. Metering and the session
 * mapping are in memory, so it touches no database.
 */
const live =
  process.env['AGI_E2B_AGENT_HOME_LIVE'] === '1' &&
  Boolean(process.env['E2B_API_KEY']) &&
  Boolean(process.env['AGI_E2B_AGENT_HOME_TEMPLATE']);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('../templates', () => ({
  AGENT_HOME_TEMPLATE_ENV: 'AGI_E2B_AGENT_HOME_TEMPLATE',
  agentHomeComputeShape: async () => ({ vcpuCount: 2, memoryGib: 4 }),
}));
const metered = vi.hoisted(() => [] as Array<{ startedAtMs: number; endedAtMs: number }>);
vi.mock('../compute-metering', () => ({
  getSandboxComputeMicrousdPerSecond: () => 46,
  reserveSandboxComputeInterval: async () => ({
    outcome: 'reserved',
    ttlMs: 30 * 60_000,
    reservation: {
      idempotencyKey: 'live',
      requestHash: 'live',
      leaseToken: 'live',
      estimatedCostMicrousd: 46 * 1800,
      provider: 'e2b',
      model: 'agi-agent-home',
    },
  }),
  markSandboxComputeStarted: async () => undefined,
  releaseSandboxComputeReservation: async () => undefined,
  meterSandboxComputeInterval: async (interval: { startedAtMs: number; endedAtMs: number }) => {
    metered.push(interval);
    return 0;
  },
}));
const sessions = vi.hoisted(() => new Map<string, Record<string, unknown>>());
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
  withUserSandboxLock: async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  }),
}));
let holder: 'agent' | 'person' = 'agent';
let epoch = 0;
vi.mock('../agent-home-control', () => ({
  readAgentHomeControl: async () => ({ ok: true, control: { holder, epoch, sinceMs: 0 } }),
  clearAgentHomeControl: async () => undefined,
}));
vi.mock('@/lib/feature-flags/cloud-computer-gate', () => ({ readCloudComputerAllowed: vi.fn() }));

const OWNER = {
  userId: 'live-test-user',
  agentId: `live-${Date.now()}`,
  planTier: 'max',
  conversationId: '00000000-0000-4000-8000-0000000011ee',
};
const HOST = { ...OWNER, rules: {} };
const SAFETY = { toolApprovalPolicy: 'autonomous' as const, textMayReachSite: () => true };

// llm-guardrail-allow: spends real E2B sandbox time, so it runs only when AGI_E2B_AGENT_HOME_LIVE=1 with an E2B key and the agent home template set; it kills every sandbox it makes.
describe.skipIf(!live)('a real agent home', () => {
  afterAll(async () => {
    const { Sandbox } = await import('@e2b/desktop');
    const mapped = sessions.get(OWNER.agentId)?.['sandboxId'];
    if (typeof mapped === 'string') await Sandbox.kill(mapped).catch(() => undefined);
  });

  it('wakes, opens a page as the browser user, and shows the screen', async () => {
    const { wakeAgentHome } = await import('../agent-home');
    const { executeCloudHostStep } = await import('@/lib/device-steps/cloud-host-executor');

    const woken = await wakeAgentHome(OWNER);
    expect(woken.ok).toBe(true);
    if (!woken.ok) return;

    const opened = await executeCloudHostStep(
      HOST,
      {
        qualifiedName: 'device_browser_navigate',
        args: { url: 'https://example.com/' },
      },
      undefined,
      SAFETY,
    );
    expect(opened.isError).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    const title = await woken.sandbox.commands.run(
      'xdotool search --name "Example Domain" getwindowname',
      { user: 'root', envs: { DISPLAY: ':0', XAUTHORITY: '/root/.Xauthority' } },
    );
    expect(title.stdout).toContain('Example Domain');

    const shot = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_screenshot', args: {} },
      undefined,
      SAFETY,
    );
    expect(shot.isError).toBe(false);
    expect(Buffer.from(shot.screenshot!.base64, 'base64').subarray(1, 4).toString()).toBe('PNG');
  }, 120_000);

  it('takes no step while the person holds control', async () => {
    const { executeCloudHostStep } = await import('@/lib/device-steps/cloud-host-executor');
    holder = 'person';
    epoch = 1;
    const refused = await executeCloudHostStep(
      HOST,
      {
        qualifiedName: 'device_type',
        args: { text: 'should not appear' },
      },
      undefined,
      SAFETY,
    );
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain('taken over');
    holder = 'agent';
    epoch = 2;
  }, 60_000);

  it('runs commands as the agent user, who cannot reach root or the browser profile', async () => {
    const { executeCloudHostStep } = await import('@/lib/device-steps/cloud-host-executor');
    const probe = await executeCloudHostStep(
      HOST,
      {
        qualifiedName: 'device_run_command',
        args: {
          rootId: 'home',
          command:
            'id -un; (echo "" | timeout 5 su -c id root) >/dev/null 2>&1 && echo su_root_ok || echo su_root_refused; ls /home/browser >/dev/null 2>&1 && echo profile_readable || echo profile_private',
        },
      },
      undefined,
      SAFETY,
    );
    expect(probe.content).toContain('agent');
    expect(probe.content).toContain('su_root_refused');
    expect(probe.content).toContain('profile_private');
  }, 60_000);

  it('after a filesystem-only pause, wakes with the desktop up and the lockdown re-applied', async () => {
    const { Sandbox } = await import('@e2b/desktop');
    const { agentHomeStatus, wakeAgentHome } = await import('../agent-home');
    const { executeCloudHostStep } = await import('@/lib/device-steps/cloud-host-executor');
    const sandboxId = sessions.get(OWNER.agentId)!['sandboxId'] as string;

    await Sandbox.pause(sandboxId, { mode: 'filesystem' });
    expect(await agentHomeStatus(OWNER)).toEqual({ state: 'asleep' });
    expect(metered.length).toBeGreaterThan(0);

    const woken = await wakeAgentHome(OWNER);
    expect(woken.ok).toBe(true);
    const probe = await executeCloudHostStep(
      HOST,
      {
        qualifiedName: 'device_run_command',
        args: {
          rootId: 'home',
          command:
            'cat /proc/uptime; (echo "" | timeout 5 su -c id root) >/dev/null 2>&1 && echo su_root_ok || echo su_root_refused',
        },
      },
      undefined,
      SAFETY,
    );
    expect(probe.content).toContain('su_root_refused');
    const shot = await executeCloudHostStep(
      HOST,
      { qualifiedName: 'device_screenshot', args: {} },
      undefined,
      SAFETY,
    );
    expect(shot.isError).toBe(false);
  }, 180_000);
});
