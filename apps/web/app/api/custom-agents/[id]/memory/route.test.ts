import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AGENT_MEMORY_MAX_PAGE_SIZE } from '@agiworkforce/cloud-contracts';

import { AGENT_ID } from '@/lib/agents/__tests__/agent-fixtures';
import {
  agentContext,
  agentRequest,
  agentScope,
  opened,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type CustomAgentServiceModule = typeof import('@/lib/services/custom-agent-service');
type ManagedMemoryContextServiceModule =
  typeof import('@/lib/services/managed-memory-context-service');

type AgentRouteModule = typeof import('@/lib/agents/agent-route');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  openWrite: vi.fn(),
  requireReadable: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
  removeAll: vi.fn(),
  choice: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
  openAgentWrite: mocks.openWrite,
}));
vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<CustomAgentServiceModule>()),
  requireReadableAgent: mocks.requireReadable,
}));
vi.mock('@/lib/services/agent-memory-service', () => ({
  deleteAgentMemory: mocks.remove,
  deleteAllAgentMemories: mocks.removeAll,
  listAgentMemories: mocks.list,
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedMemoryContextServiceModule>()),
  readAgentMemoryChoice: mocks.choice,
}));

const { GET, DELETE } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/memory`;
const MEMORY_ID = '0190a000-0000-7000-8000-0000000000a1';

describe('/api/custom-agents/[id]/memory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openRead.mockResolvedValue(opened(agentScope()));
    mocks.openWrite.mockResolvedValue(opened(agentScope()));
    mocks.requireReadable.mockResolvedValue({});
    mocks.list.mockResolvedValue({ memories: [], hasMore: false });
    mocks.choice.mockResolvedValue({ memoryEnabled: true, usesAccountMemory: false });
    mocks.remove.mockResolvedValue(1);
    mocks.removeAll.mockResolvedValue(3);
  });

  it('lists with the shared defaults and refuses a page the contract does not allow', async () => {
    const ok = await GET(agentRequest(PATH), agentContext());
    expect(ok.status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ limit: 50, offset: 0 }),
    );

    for (const query of [
      `?limit=${AGENT_MEMORY_MAX_PAGE_SIZE + 1}`,
      '?limit=0',
      '?offset=-1',
      '?offset=10001',
    ]) {
      const bad = await GET(agentRequest(`${PATH}${query}`), agentContext());
      expect(bad.status).toBe(400);
    }
    expect(mocks.list).toHaveBeenCalledTimes(1);
  });

  it('deletes one memory or all of them, and refuses anything else', async () => {
    const one = await DELETE(agentRequest(`${PATH}?id=${MEMORY_ID}`, 'DELETE'), agentContext());
    expect(one.status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledTimes(1);

    const all = await DELETE(agentRequest(`${PATH}?all=true`, 'DELETE'), agentContext());
    expect(await all.json()).toEqual({ deleted: 3 });

    for (const query of ['', `?id=${MEMORY_ID}&all=true`, '?id=nope', '?all=yes']) {
      const bad = await DELETE(agentRequest(`${PATH}${query}`, 'DELETE'), agentContext());
      expect(bad.status).toBe(400);
    }
    expect(mocks.remove).toHaveBeenCalledTimes(1);
    expect(mocks.removeAll).toHaveBeenCalledTimes(1);
  });
});
