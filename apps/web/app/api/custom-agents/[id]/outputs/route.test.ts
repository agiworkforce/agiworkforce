import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import {
  ORGANIZATION_ID,
  agentContext,
  agentRequest,
  opened,
  refused,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';
import { createError } from '@/lib/errors';

type AgentRouteModule = typeof import('@/lib/agents/agent-route');
type AgentServiceModule = typeof import('@/lib/services/custom-agent-service');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  requireReadableAgent: vi.fn(),
  listAgentOutputs: vi.fn(),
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
vi.mock('@/lib/services/agent-outputs-service', () => ({
  AGENT_OUTPUTS_DEFAULT_LIMIT: 50,
  AGENT_OUTPUTS_MAX_LIMIT: 100,
  listAgentOutputs: mocks.listAgentOutputs,
}));

const { GET } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/outputs`;
const FILE = {
  id: '0190a000-0000-7000-8000-0000000000f1',
  name: 'report.pdf',
  mimeType: 'application/pdf',
  byteSize: 2048,
  createdAt: '2026-11-30T10:00:00.000Z',
};

describe('GET /api/custom-agents/[id]/outputs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openRead.mockResolvedValue(opened());
    mocks.requireReadableAgent.mockResolvedValue({ id: AGENT_ID });
    mocks.listAgentOutputs.mockResolvedValue([FILE]);
  });

  it('lists the files the agent generated for the caller in their workspace, uncached', async () => {
    const response = await GET(agentRequest(PATH), agentContext());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.listAgentOutputs).toHaveBeenCalledWith(expect.anything(), {
      userId: OWNER,
      organizationId: ORGANIZATION_ID,
      agentId: AGENT_ID,
      limit: 50,
    });
    expect(await response.json()).toEqual({ files: [FILE] });
  });

  it('answers 404 and lists nothing when the agent is not readable by the caller', async () => {
    mocks.requireReadableAgent.mockRejectedValue(createError.notFound('Agent not found'));

    const response = await GET(agentRequest(PATH), agentContext());

    expect(response.status).toBe(404);
    expect(mocks.listAgentOutputs).not.toHaveBeenCalled();
  });

  it('honours a page size within the cap', async () => {
    await GET(agentRequest(`${PATH}?limit=10`), agentContext());
    expect(mocks.listAgentOutputs).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ limit: 10 }),
    );
  });

  it.each(['?limit=0', '?limit=101', '?limit=abc'])(
    'rejects a page size outside the cap: %s',
    async (query) => {
      const response = await GET(agentRequest(`${PATH}${query}`), agentContext());
      expect(response.status).toBe(400);
      expect(mocks.listAgentOutputs).not.toHaveBeenCalled();
    },
  );

  it('returns the refusal and reads nothing when the read is limited', async () => {
    mocks.openRead.mockResolvedValue(refused());
    const response = await GET(agentRequest(PATH), agentContext());
    expect(response.status).toBe(403);
    expect(mocks.listAgentOutputs).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is not an agent id', async () => {
    const response = await GET(agentRequest(PATH), agentContext('not-an-id'));
    expect(response.status).toBe(404);
    expect(mocks.openRead).not.toHaveBeenCalled();
  });
});
