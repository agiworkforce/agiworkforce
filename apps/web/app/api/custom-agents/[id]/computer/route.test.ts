import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserScopedDb } from '@/lib/server/rls-db';
import { AGENT_ID } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  agentScope,
  opened,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentHomeControlModule = typeof import('@/lib/e2b/agent-home-control');

type AgentRouteModule = typeof import('@/lib/agents/agent-route');

const mocks = vi.hoisted(() => ({
  openWrite: vi.fn(),
  plan: vi.fn(),
  allowed: vi.fn(),
  wake: vi.fn(),
  sleep: vi.fn(),
  recreate: vi.fn(),
  status: vi.fn(),
  clearControl: vi.fn(),
  renewLease: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentWrite: mocks.openWrite,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: mocks.plan,
}));
vi.mock('@/lib/feature-flags/cloud-computer-gate', () => ({
  readCloudComputerAllowed: mocks.allowed,
}));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  agentHomeAvailable: () => true,
  agentHomeStatus: mocks.status,
  wakeAgentHome: mocks.wake,
  sleepAgentHome: mocks.sleep,
  recreateAgentHome: mocks.recreate,
}));
vi.mock('@/lib/e2b/agent-home-control', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeControlModule>()),
  clearAgentHomeControl: mocks.clearControl,
  renewControlLease: mocks.renewLease,
}));

const { POST } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/computer`;

function computerScope(): UserScopedDb {
  const scope = agentScope();
  (scope.db.query as ReturnType<typeof vi.fn>).mockResolvedValue([
    { environment: 'computer', status: 'active' },
  ]);
  return scope;
}

describe('/api/custom-agents/[id]/computer POST', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openWrite.mockResolvedValue(opened(computerScope()));
    mocks.plan.mockResolvedValue('max');
    mocks.allowed.mockResolvedValue(true);
    mocks.wake.mockResolvedValue({ ok: true });
    mocks.sleep.mockResolvedValue(true);
    mocks.recreate.mockResolvedValue({ ok: true });
    mocks.status.mockResolvedValue({ state: 'running' });
  });

  it('enforces the shared action schema before touching the computer', async () => {
    const bodies = [
      {},
      { action: 'reboot' },
      { action: 'wake', extra: true },
      { action: 'recreate' },
      { action: 'recreate', confirmLoss: false },
    ];
    for (const body of bodies) {
      const response = await POST(agentRequest(PATH, 'POST', body), agentContext());
      expect(response.status).toBe(400);
    }
    expect(mocks.wake).not.toHaveBeenCalled();
    expect(mocks.sleep).not.toHaveBeenCalled();
    expect(mocks.recreate).not.toHaveBeenCalled();
  });

  it('renews the lease on control the person holds with every wake, and with nothing else', async () => {
    await POST(agentRequest(PATH, 'POST', { action: 'wake' }), agentContext());
    expect(mocks.renewLease).toHaveBeenCalledTimes(1);
    mocks.renewLease.mockClear();
    await POST(agentRequest(PATH, 'POST', { action: 'sleep' }), agentContext());
    expect(mocks.renewLease).not.toHaveBeenCalled();
  });

  it('does not renew the lease when the computer could not be woken', async () => {
    mocks.wake.mockResolvedValue({ ok: false, message: 'busy' });
    const response = await POST(agentRequest(PATH, 'POST', { action: 'wake' }), agentContext());
    expect(response.status).toBe(503);
    expect(mocks.renewLease).not.toHaveBeenCalled();
  });

  it('wakes, sleeps and, once the loss is confirmed, recreates', async () => {
    const wake = await POST(agentRequest(PATH, 'POST', { action: 'wake' }), agentContext());
    expect(wake.status).toBe(200);
    expect(mocks.wake).toHaveBeenCalledTimes(1);

    const sleep = await POST(agentRequest(PATH, 'POST', { action: 'sleep' }), agentContext());
    expect(sleep.status).toBe(200);
    expect(mocks.sleep).toHaveBeenCalledTimes(1);

    const recreate = await POST(
      agentRequest(PATH, 'POST', { action: 'recreate', confirmLoss: true }),
      agentContext(),
    );
    expect(recreate.status).toBe(200);
    expect(mocks.recreate).toHaveBeenCalledTimes(1);
    expect(mocks.clearControl).toHaveBeenCalledTimes(1);
  });
});
