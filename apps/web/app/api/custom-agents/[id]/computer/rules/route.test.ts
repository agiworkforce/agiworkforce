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

type AgentRouteModule = typeof import('@/lib/agents/agent-route');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  openWrite: vi.fn(),
  plan: vi.fn(),
  allowed: vi.fn(),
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
}));

const { GET, PUT } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/computer/rules`;

function scopeReturning(...results: unknown[][]): UserScopedDb {
  const scope = agentScope();
  const query = scope.db.query as ReturnType<typeof vi.fn>;
  query.mockResolvedValueOnce([{ environment: 'computer', status: 'active' }]);
  for (const result of results) query.mockResolvedValueOnce(result);
  return scope;
}

describe('/api/custom-agents/[id]/computer/rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.plan.mockResolvedValue('max');
    mocks.allowed.mockResolvedValue(true);
  });

  it("saves the person's own rules on their thread with the agent", async () => {
    const scope = scopeReturning([{ computer_rules: { purchase: 'never' } }]);
    mocks.openWrite.mockResolvedValue(opened(scope));

    const response = await PUT(
      agentRequest(PATH, 'PUT', { rules: { purchase: 'never' } }),
      agentContext(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rules: { purchase: 'never' } });
    const update = (scope.db.query as ReturnType<typeof vi.fn>).mock.calls[1]!;
    expect(update[0]).toContain('update public.user_agent_threads');
    expect(update[1]).toEqual([AGENT_ID, OWNER, '{"purchase":"never"}']);
  });

  it('refuses a rule outside the closed list, so it never loosens or invents a class', async () => {
    for (const rules of [{ purchase: 'act' }, { credential: 'ask' }, { purchase: 'sometimes' }]) {
      mocks.openWrite.mockResolvedValue(opened(scopeReturning()));
      const response = await PUT(agentRequest(PATH, 'PUT', { rules }), agentContext());
      expect(response.status, JSON.stringify(rules)).toBe(400);
    }
  });

  it('says to open the agent first when the person has no thread with it', async () => {
    mocks.openWrite.mockResolvedValue(opened(scopeReturning([])));
    const response = await PUT(
      agentRequest(PATH, 'PUT', { rules: { send: 'ask' } }),
      agentContext(),
    );
    expect(response.status).toBe(409);
  });

  it('reads the rules, and none before a thread exists', async () => {
    mocks.openRead.mockResolvedValue(
      opened(scopeReturning([{ computer_rules: { send: 'never' } }])),
    );
    expect(await (await GET(agentRequest(PATH), agentContext())).json()).toEqual({
      rules: { send: 'never' },
    });
    mocks.openRead.mockResolvedValue(opened(scopeReturning([])));
    expect(await (await GET(agentRequest(PATH), agentContext())).json()).toEqual({ rules: {} });
  });
});
