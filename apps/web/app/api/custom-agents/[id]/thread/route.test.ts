import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AGENT_THREAD_SETTINGS } from '@agiworkforce/cloud-contracts';

import { AGENT_ID, OWNER } from '@/lib/agents/__tests__/agent-fixtures';
import { createError } from '@/lib/errors';
import {
  agentContext,
  agentRequest,
  opened,
  refused,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type AgentRouteModule = typeof import('@/lib/agents/agent-route');
type AgentServiceModule = typeof import('@/lib/services/custom-agent-service');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  openWrite: vi.fn(),
  readAgentThread: vi.fn(),
  getOrCreateAgentThread: vi.fn(),
  updateAgentThreadSettings: vi.fn(),
  requireReadableAgent: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
  openAgentWrite: mocks.openWrite,
}));
vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<AgentServiceModule>()),
  readAgentThread: mocks.readAgentThread,
  getOrCreateAgentThread: mocks.getOrCreateAgentThread,
  updateAgentThreadSettings: mocks.updateAgentThreadSettings,
  requireReadableAgent: mocks.requireReadableAgent,
}));

const { GET, POST, PATCH } = await import('./route');

const PATH = `/api/custom-agents/${AGENT_ID}/thread`;
const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000c1';
const thread = {
  agentId: AGENT_ID,
  conversationId: CONVERSATION_ID,
  settings: DEFAULT_AGENT_THREAD_SETTINGS,
};

describe('/api/custom-agents/[id]/thread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openRead.mockResolvedValue(opened());
    mocks.openWrite.mockResolvedValue(opened());
    mocks.requireReadableAgent.mockResolvedValue({});
    mocks.readAgentThread.mockResolvedValue(thread);
    mocks.getOrCreateAgentThread.mockResolvedValue(thread);
    mocks.updateAgentThreadSettings.mockResolvedValue(thread);
  });

  it('GET returns the person’s thread, uncached, and creates nothing', async () => {
    const response = await GET(agentRequest(PATH), agentContext());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual(thread);
    expect(mocks.readAgentThread).toHaveBeenCalledWith(expect.anything(), AGENT_ID, OWNER);
    expect(mocks.getOrCreateAgentThread).not.toHaveBeenCalled();
    expect(mocks.openWrite).not.toHaveBeenCalled();
  });

  it('GET answers 404 when the person has no thread with the agent yet', async () => {
    mocks.readAgentThread.mockResolvedValue(null);
    const response = await GET(agentRequest(PATH), agentContext());
    expect(response.status).toBe(404);
  });

  it('GET answers 404 for an agent the person cannot read, before looking for a thread', async () => {
    mocks.requireReadableAgent.mockRejectedValue(createError.notFound('Agent not found'));
    const response = await GET(agentRequest(PATH), agentContext());
    expect(response.status).toBe(404);
    expect(mocks.readAgentThread).not.toHaveBeenCalled();
  });

  it('POST opens the thread through the CSRF-checked write path and answers the same on a repeat', async () => {
    const first = await POST(agentRequest(PATH, 'POST'), agentContext());
    const second = await POST(agentRequest(PATH, 'POST'), agentContext());

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual(await second.json());
    expect(mocks.openRead).not.toHaveBeenCalled();
    expect(mocks.getOrCreateAgentThread).toHaveBeenCalledWith(expect.anything(), AGENT_ID, OWNER);
  });

  it('PATCH sets the caller’s notify level and memory choices', async () => {
    const response = await PATCH(
      agentRequest(PATH, 'PATCH', { notifyLevel: 'off', memoryEnabled: false }),
      agentContext(),
    );

    expect(response.status).toBe(200);
    expect(mocks.updateAgentThreadSettings).toHaveBeenCalledWith(
      expect.anything(),
      AGENT_ID,
      OWNER,
      { notifyLevel: 'off', memoryEnabled: false },
    );
  });

  it('PATCH refuses a field that is not a per-person choice, and an unknown level', async () => {
    const stranger = await PATCH(agentRequest(PATH, 'PATCH', { name: 'Renamed' }), agentContext());
    const level = await PATCH(
      agentRequest(PATH, 'PATCH', { notifyLevel: 'sometimes' }),
      agentContext(),
    );
    expect(stranger.status).toBe(400);
    expect(level.status).toBe(400);
    expect(mocks.updateAgentThreadSettings).not.toHaveBeenCalled();
  });

  it('returns the refusal and changes nothing when the write is not allowed', async () => {
    mocks.openWrite.mockResolvedValue(refused());
    const post = await POST(agentRequest(PATH, 'POST'), agentContext());
    const patch = await PATCH(agentRequest(PATH, 'PATCH', { notifyLevel: 'all' }), agentContext());
    expect(post.status).toBe(403);
    expect(patch.status).toBe(403);
    expect(mocks.getOrCreateAgentThread).not.toHaveBeenCalled();
    expect(mocks.updateAgentThreadSettings).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is not a uuid', async () => {
    const response = await POST(agentRequest(PATH, 'POST'), agentContext('not-a-uuid'));
    expect(response.status).toBe(404);
    expect(mocks.openWrite).not.toHaveBeenCalled();
  });
});
