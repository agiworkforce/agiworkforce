import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  opened,
  refused,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';
import { createError } from '@/lib/errors';

type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');

type AgentRouteModule = typeof import('@/lib/agents/agent-route');
type AgentServiceModule = typeof import('@/lib/services/custom-agent-service');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  requireReadableAgent: vi.fn(),
  listRunsForAgent: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
}));
vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<AgentServiceModule>()),
  requireReadableAgent: mocks.requireReadableAgent,
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  listCloudAgentRunsForAgent: mocks.listRunsForAgent,
}));

const { GET } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/runs`;
const RUN = {
  id: '0190a000-0000-7000-8000-000000000001',
  userId: OWNER,
  requestId: 'agi.chat.web.send.turn-1',
  conversationId: '0190a000-0000-7000-8000-000000000099',
  agentId: AGENT_ID,
  originSurface: 'web',
  workMode: 'chat',
  state: 'running',
  provider: 'anthropic',
  model: 'claude-test',
  lastEventSequence: 2,
  cancellationRequestedAt: null,
  completedAt: null,
  createdAt: '2026-07-17T20:00:00.000Z',
  updatedAt: '2026-07-17T20:00:01.000Z',
  staleForMs: 0,
};

describe('GET /api/custom-agents/[id]/runs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openRead.mockResolvedValue(opened());
    mocks.requireReadableAgent.mockResolvedValue({ id: AGENT_ID });
    mocks.listRunsForAgent.mockResolvedValue({ runs: [RUN], next: null });
  });

  it("lists the caller's own runs of the agent and never caches them", async () => {
    const response = await GET(agentRequest(PATH), agentContext());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.listRunsForAgent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: OWNER, agentId: AGENT_ID }),
    );
    expect(await response.json()).toEqual({ runs: [RUN], nextCursor: null });
  });

  it('answers 404 and lists nothing when the agent is not readable by the caller', async () => {
    mocks.requireReadableAgent.mockRejectedValue(createError.notFound('Agent not found'));

    const response = await GET(agentRequest(PATH), agentContext());

    expect(response.status).toBe(404);
    expect(mocks.listRunsForAgent).not.toHaveBeenCalled();
  });

  it('narrows to the requested states and page size', async () => {
    await GET(agentRequest(`${PATH}?state=running&state=awaiting_input&limit=5`), agentContext());

    expect(mocks.listRunsForAgent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ states: ['running', 'awaiting_input'], limit: 5 }),
    );
  });

  it('hands back an opaque cursor that reads the next page', async () => {
    const next = { updatedAt: RUN.updatedAt, id: RUN.id };
    mocks.listRunsForAgent.mockResolvedValueOnce({ runs: [RUN], next });

    const first = (await (await GET(agentRequest(PATH), agentContext())).json()) as {
      nextCursor: string;
    };
    expect(first.nextCursor).toMatch(/^[A-Za-z0-9_-]+$/);

    await GET(agentRequest(`${PATH}?cursor=${first.nextCursor}`), agentContext());
    expect(mocks.listRunsForAgent).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ before: next }),
    );
  });

  it.each(['?state=sleeping', '?limit=0', '?limit=101', '?cursor=%25%25', '?cursor=e30'])(
    'rejects malformed parameters before reading any run: %s',
    async (query) => {
      const response = await GET(agentRequest(`${PATH}${query}`), agentContext());

      expect(response.status).toBe(400);
      expect(mocks.listRunsForAgent).not.toHaveBeenCalled();
    },
  );

  it('returns the refusal and reads nothing when the read is limited', async () => {
    mocks.openRead.mockResolvedValue(refused());

    const response = await GET(agentRequest(PATH), agentContext());

    expect(response.status).toBe(403);
    expect(mocks.requireReadableAgent).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is not an agent id', async () => {
    const response = await GET(agentRequest(PATH), agentContext('not-an-id'));
    expect(response.status).toBe(404);
    expect(mocks.openRead).not.toHaveBeenCalled();
  });
});
