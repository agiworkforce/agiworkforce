import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserScopedDb } from '@/lib/server/rls-db';
import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  agentScope,
  opened,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type AgentRouteModule = typeof import('@/lib/agents/agent-route');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  openWrite: vi.fn(),
  plan: vi.fn(),
  allowed: vi.fn(),
  setControl: vi.fn(),
  readControl: vi.fn(),
  wake: vi.fn(),
  touch: vi.fn(),
  restart: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
  openAgentWrite: mocks.openWrite,
}));
vi.mock('@/lib/services/entitlement-resolution', () => ({ resolveEntitledPlanTier: mocks.plan }));
vi.mock('@/lib/feature-flags/cloud-computer-gate', () => ({
  readCloudComputerAllowed: mocks.allowed,
}));
vi.mock('@/lib/e2b/agent-home', () => ({
  agentHomeAvailable: () => true,
  wakeAgentHome: mocks.wake,
  touchAgentHome: mocks.touch,
}));
vi.mock('@/lib/e2b/agent-home-control', () => ({
  readAgentHomeControl: mocks.readControl,
  setAgentHomeControl: mocks.setControl,
}));
vi.mock('@/lib/e2b/agent-home-view', () => ({ restartAgentHomeStream: mocks.restart }));

const { GET, POST } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/computer/control`;

function scopeWithAgent(environment: string, status = 'active'): UserScopedDb {
  const scope = agentScope();
  (scope.db.query as ReturnType<typeof vi.fn>).mockResolvedValue([{ environment, status }]);
  return scope;
}

describe('/api/custom-agents/[id]/computer/control', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('computer')));
    mocks.openRead.mockResolvedValue(opened(scopeWithAgent('computer')));
    mocks.plan.mockResolvedValue('max');
    mocks.allowed.mockResolvedValue(true);
    mocks.wake.mockResolvedValue({ ok: true, sandbox: { sandboxId: 'sbx' }, created: false });
    mocks.restart.mockImplementation(async (_sandbox: unknown, holder: string) => ({
      ok: true,
      stream: {
        websocketUrl: 'wss://6080-sbx.e2b.app/websockify',
        password: holder === 'person' ? 'fullpass' : 'viewpass',
        viewOnly: holder !== 'person',
      },
    }));
  });

  it('take over moves the lock to the person first, then hands them full input', async () => {
    mocks.setControl.mockResolvedValue({ holder: 'person', epoch: 5, sinceMs: 1 });
    const response = await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(mocks.setControl).toHaveBeenCalledWith(OWNER, AGENT_ID, 'person');
    expect(mocks.setControl.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.restart.mock.invocationCallOrder[0]!,
    );
    expect(await response.json()).toEqual({
      control: { holder: 'person', epoch: 5 },
      stream: {
        websocketUrl: 'wss://6080-sbx.e2b.app/websockify',
        password: 'fullpass',
        viewOnly: false,
      },
    });
  });

  it('return hands control back and leaves the person only a view-only password', async () => {
    mocks.setControl.mockResolvedValue({ holder: 'agent', epoch: 6, sinceMs: 2 });
    const response = await POST(agentRequest(PATH, 'POST', { action: 'return' }), agentContext());
    const body = (await response.json()) as { stream: { viewOnly: boolean; password: string } };

    expect(mocks.setControl).toHaveBeenCalledWith(OWNER, AGENT_ID, 'agent');
    expect(body.stream).toMatchObject({ viewOnly: true, password: 'viewpass' });
  });

  it('enforces the shared control schema before anything moves', async () => {
    for (const body of [{ action: 'give' }, { action: 'take', extra: true }, {}]) {
      const response = await POST(agentRequest(PATH, 'POST', body), agentContext());
      expect(response.status).toBe(400);
    }
    expect(mocks.setControl).not.toHaveBeenCalled();
    expect(mocks.wake).not.toHaveBeenCalled();
  });

  it('changes nothing when the lock cannot be recorded', async () => {
    mocks.setControl.mockResolvedValue(null);
    const response = await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());
    expect(response.status).toBe(503);
    expect(mocks.wake).not.toHaveBeenCalled();
  });

  it('refuses an agent without a computer, and an account the flag or plan does not admit', async () => {
    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('cloud')));
    expect(
      (await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext())).status,
    ).toBe(409);

    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('computer')));
    mocks.allowed.mockResolvedValue(false);
    expect(
      (await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext())).status,
    ).toBe(403);
    expect(mocks.setControl).not.toHaveBeenCalled();
  });

  it('reads the holder without handing out any password', async () => {
    mocks.readControl.mockResolvedValue({
      ok: true,
      control: { holder: 'agent', epoch: 2, sinceMs: 0 },
    });
    const response = await GET(agentRequest(PATH), agentContext());
    expect(await response.json()).toEqual({ control: { holder: 'agent', epoch: 2 } });
    expect(mocks.restart).not.toHaveBeenCalled();
  });
});
