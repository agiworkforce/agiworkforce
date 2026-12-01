import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserScopedDb } from '@/lib/server/rls-db';
import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  agentScope,
  opened,
  ORGANIZATION_ID,
  refused,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type AgentRouteModule = typeof import('@/lib/agents/agent-route');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentHomeControlModule = typeof import('@/lib/e2b/agent-home-control');
type AgentHomeViewModule = typeof import('@/lib/e2b/agent-home-view');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const mocks = vi.hoisted(() => ({
  openWrite: vi.fn(),
  plan: vi.fn(),
  allowed: vi.fn(),
  readControl: vi.fn(),
  wake: vi.fn(),
  touch: vi.fn(),
  restart: vi.fn(),
  recordAudit: vi.fn(),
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
  wakeAgentHome: mocks.wake,
  touchAgentHome: mocks.touch,
}));
vi.mock('@/lib/e2b/agent-home-control', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeControlModule>()),
  readAgentHomeControl: mocks.readControl,
}));
vi.mock('@/lib/e2b/agent-home-view', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeViewModule>()),
  restartAgentHomeStream: mocks.restart,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.recordAudit,
}));

const { POST } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/computer/view`;
const SANDBOX = { sandboxId: 'sbx' };

function scopeWithAgent(environment: string, status = 'active'): UserScopedDb {
  const scope = agentScope();
  (scope.db.query as ReturnType<typeof vi.fn>).mockResolvedValue([{ environment, status }]);
  return scope;
}

function holding(holder: 'agent' | 'person', epoch = 3) {
  mocks.readControl.mockResolvedValue({ ok: true, control: { holder, epoch, sinceMs: 0 } });
}

function openView() {
  return POST(agentRequest(PATH, 'POST'), agentContext());
}

describe('/api/custom-agents/[id]/computer/view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('computer')));
    mocks.plan.mockResolvedValue('max');
    mocks.allowed.mockResolvedValue(true);
    holding('agent');
    mocks.wake.mockResolvedValue({ ok: true, sandbox: SANDBOX, created: false });
    mocks.touch.mockResolvedValue(undefined);
    mocks.recordAudit.mockResolvedValue(undefined);
    mocks.restart.mockImplementation(async (_sandbox: unknown, holder: string) => ({
      ok: true,
      stream: {
        websocketUrl: 'wss://6080-sbx.e2b.app/websockify',
        password: holder === 'person' ? 'fullpass' : 'viewpass',
        viewOnly: holder !== 'person',
      },
    }));
  });

  it('wakes the computer and hands a view-only stream while the agent holds control', async () => {
    const response = await openView();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toEqual({
      control: { holder: 'agent', epoch: 3 },
      stream: {
        websocketUrl: 'wss://6080-sbx.e2b.app/websockify',
        password: 'viewpass',
        viewOnly: true,
      },
    });
    expect(mocks.restart).toHaveBeenCalledWith(SANDBOX, 'agent');
    expect(mocks.touch).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER, agentId: AGENT_ID }),
      SANDBOX,
    );
  });

  it('hands full input only to a person who already took over', async () => {
    holding('person', 7);
    const body = (await (await openView()).json()) as {
      control: { holder: string; epoch: number };
      stream: { viewOnly: boolean; password: string };
    };

    expect(body.control).toEqual({ holder: 'person', epoch: 7 });
    expect(body.stream).toMatchObject({ viewOnly: false, password: 'fullpass' });
    expect(mocks.restart).toHaveBeenCalledWith(SANDBOX, 'person');
  });

  it('records who opened the view, because opening it mints fresh stream passwords', async () => {
    await openView();

    expect(mocks.recordAudit).toHaveBeenCalledTimes(1);
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        organizationId: ORGANIZATION_ID,
        eventType: 'agent_computer_changed',
        detail: {
          resourceType: 'agent_computer',
          resourceId: AGENT_ID,
          status: 'view_opened',
          role: 'agent',
        },
      }),
    );
  });

  it('wakes nothing and hands out no password when control cannot be read', async () => {
    mocks.readControl.mockResolvedValue({ ok: false });

    expect((await openView()).status).toBe(503);
    expect(mocks.wake).not.toHaveBeenCalled();
    expect(mocks.restart).not.toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it('answers unavailable when the computer cannot wake, and starts no stream', async () => {
    mocks.wake.mockResolvedValue({ ok: false, message: 'The cloud computer did not start.' });

    expect((await openView()).status).toBe(503);
    expect(mocks.restart).not.toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it('records nothing when the stream cannot restart', async () => {
    mocks.restart.mockResolvedValue({ ok: false, message: 'The live view did not start.' });

    expect((await openView()).status).toBe(503);
    expect(mocks.touch).not.toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it('refuses an agent without a computer, a paused agent and an account the gate refuses', async () => {
    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('cloud')));
    expect((await openView()).status).toBe(409);

    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('computer', 'paused')));
    expect((await openView()).status).toBe(409);

    mocks.openWrite.mockResolvedValue(opened(scopeWithAgent('computer')));
    mocks.allowed.mockResolvedValue(false);
    expect((await openView()).status).toBe(403);

    expect(mocks.wake).not.toHaveBeenCalled();
  });

  it('returns the refusal of a request the agent gate turns away, untouched', async () => {
    mocks.openWrite.mockResolvedValue(refused());
    const response = await openView();

    expect(response.status).toBe(403);
    expect(mocks.readControl).not.toHaveBeenCalled();
    expect(mocks.wake).not.toHaveBeenCalled();
  });
});
