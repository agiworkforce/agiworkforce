import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserScopedDb } from '@/lib/server/rls-db';
import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  agentScope,
  opened,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentHomeControlModule = typeof import('@/lib/e2b/agent-home-control');
type AgentContinuationModule = typeof import('@/lib/agents/agent-continuation');
type AgentHomeViewModule = typeof import('@/lib/e2b/agent-home-view');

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
  markOwed: vi.fn(),
  claim: vi.fn(),
  settle: vi.fn(),
  startContinuation: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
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
  wakeAgentHome: mocks.wake,
  touchAgentHome: mocks.touch,
}));
vi.mock('@/lib/e2b/agent-home-control', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeControlModule>()),
  readAgentHomeControl: mocks.readControl,
  setAgentHomeControl: mocks.setControl,
  markContinuationOwed: mocks.markOwed,
  claimOwedContinuation: mocks.claim,
  settleOwedContinuation: mocks.settle,
}));
vi.mock('@/lib/agents/agent-continuation', async (importOriginal) => ({
  ...(await importOriginal<AgentContinuationModule>()),
  startAgentContinuation: mocks.startContinuation,
}));
vi.mock('@/lib/e2b/agent-home-view', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeViewModule>()),
  restartAgentHomeStream: mocks.restart,
}));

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
    mocks.readControl.mockResolvedValue({
      ok: true,
      control: { holder: 'agent', epoch: 4, sinceMs: 0 },
    });
    mocks.markOwed.mockResolvedValue(true);
    mocks.claim.mockResolvedValue('not-owed');
    mocks.startContinuation.mockResolvedValue({ started: true, runId: 'run-1' });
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
      continuation: 'none',
    });
  });

  it('return hands control back and leaves the person only a view-only password', async () => {
    mocks.setControl.mockResolvedValue({ holder: 'agent', epoch: 6, sinceMs: 2 });
    const response = await POST(agentRequest(PATH, 'POST', { action: 'return' }), agentContext());
    const body = (await response.json()) as { stream: { viewOnly: boolean; password: string } };

    expect(mocks.setControl).toHaveBeenCalledWith(OWNER, AGENT_ID, 'agent');
    expect(body.stream).toMatchObject({ viewOnly: true, password: 'viewpass' });
  });

  it('records the continuation as owed before the lock moves to the person', async () => {
    mocks.setControl.mockResolvedValue({ holder: 'person', epoch: 5, sinceMs: 1 });
    await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());
    expect(mocks.markOwed).toHaveBeenCalledWith(OWNER, AGENT_ID);
    expect(mocks.markOwed.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.setControl.mock.invocationCallOrder[0]!,
    );
  });

  it('owes nothing when the lock could not move to the person, and takes nothing over', async () => {
    mocks.setControl.mockResolvedValue(null);
    const response = await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());
    expect(response.status).toBe(503);
    expect(mocks.settle).toHaveBeenCalledWith(OWNER, AGENT_ID, true);
  });

  it('refuses a take over it cannot record as owed, before the lock moves', async () => {
    mocks.markOwed.mockResolvedValue(false);
    const response = await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());
    expect(response.status).toBe(503);
    expect(mocks.setControl).not.toHaveBeenCalled();
  });

  it('a take over by the person who already holds control owes and changes nothing more', async () => {
    mocks.readControl.mockResolvedValue({
      ok: true,
      control: { holder: 'person', epoch: 5, sinceMs: 1 },
    });
    mocks.setControl.mockResolvedValue({ holder: 'person', epoch: 5, sinceMs: 1 });
    await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());
    expect(mocks.markOwed).not.toHaveBeenCalled();
  });

  describe('the continuation after control comes back', () => {
    function giveBack() {
      return POST(agentRequest(PATH, 'POST', { action: 'return' }), agentContext());
    }

    beforeEach(() => {
      mocks.readControl.mockResolvedValue({
        ok: true,
        control: { holder: 'person', epoch: 5, sinceMs: 1 },
      });
      mocks.setControl.mockResolvedValue({ holder: 'agent', epoch: 6, sinceMs: 2 });
    });

    it('starts the turn in the agent thread from the server, with no call from the page', async () => {
      mocks.claim.mockResolvedValue('owed');
      const request = agentRequest(PATH, 'POST', { action: 'return' });
      const response = await POST(request, agentContext());
      expect((await response.json()) as { continuation: string }).toMatchObject({
        continuation: 'started',
      });
      expect(mocks.startContinuation).toHaveBeenCalledTimes(1);
      expect(mocks.startContinuation).toHaveBeenCalledWith({
        request,
        agentId: AGENT_ID,
        scope: expect.objectContaining({ userId: expect.any(String) }),
      });
      expect(mocks.settle).toHaveBeenCalledWith(OWNER, AGENT_ID, true);
    });

    it('starts it after the lock is released, so the first step is not discarded', async () => {
      mocks.claim.mockResolvedValue('owed');
      await giveBack();
      expect(mocks.setControl.mock.invocationCallOrder[0]!).toBeLessThan(
        mocks.startContinuation.mock.invocationCallOrder[0]!,
      );
    });

    it('starts nothing when nothing was taken over, or when it is already started', async () => {
      mocks.claim.mockResolvedValue('not-owed');
      expect(((await (await giveBack()).json()) as { continuation: string }).continuation).toBe(
        'none',
      );
      mocks.claim.mockResolvedValue('in-progress');
      expect(((await (await giveBack()).json()) as { continuation: string }).continuation).toBe(
        'resuming',
      );
      expect(mocks.startContinuation).not.toHaveBeenCalled();
    });

    it('leaves it owed when the turn could not be started, and says so', async () => {
      mocks.claim.mockResolvedValue('owed');
      mocks.startContinuation.mockResolvedValue({ started: false, reason: 'unavailable' });
      const response = await giveBack();
      expect(((await response.json()) as { continuation: string }).continuation).toBe(
        'not-started',
      );
      expect(mocks.settle).toHaveBeenCalledWith(OWNER, AGENT_ID, false);
    });

    it('settles the claim even when starting the turn throws', async () => {
      mocks.claim.mockResolvedValue('owed');
      mocks.startContinuation.mockRejectedValue(new Error('boom'));
      await giveBack().catch(() => undefined);
      expect(mocks.settle).toHaveBeenCalledWith(OWNER, AGENT_ID, false);
    });

    it('starts nothing for a take over', async () => {
      mocks.readControl.mockResolvedValue({
        ok: true,
        control: { holder: 'agent', epoch: 5, sinceMs: 1 },
      });
      mocks.setControl.mockResolvedValue({ holder: 'person', epoch: 6, sinceMs: 2 });
      await POST(agentRequest(PATH, 'POST', { action: 'take' }), agentContext());
      expect(mocks.claim).not.toHaveBeenCalled();
      expect(mocks.startContinuation).not.toHaveBeenCalled();
    });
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
