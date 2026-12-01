import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AGENT_ID, OWNER, agentRow } from '@/lib/agents/__tests__/agent-fixtures';
import {
  ORGANIZATION_ID,
  agentRequest,
  opened,
  refused,
} from '@/app/api/custom-agents/__tests__/agent-route-kit';

type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');

type AgentRouteModule = typeof import('@/lib/agents/agent-route');
type AgentServiceModule = typeof import('@/lib/services/custom-agent-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const mocks = vi.hoisted(() => ({
  openRead: vi.fn(),
  openWrite: vi.fn(),
  listAgentRows: vi.fn(),
  createAgent: vi.fn(),
  readOwnerNames: vi.fn(),
  serviceQuery: vi.fn(),
  listAgentThreadConversationIds: vi.fn(),
  readAgentPresences: vi.fn(),
  readCloudComputerAvailability: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentRead: mocks.openRead,
  openAgentWrite: mocks.openWrite,
}));
vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<AgentServiceModule>()),
  listAgentRows: mocks.listAgentRows,
  createAgent: mocks.createAgent,
  readOwnerNames: mocks.readOwnerNames,
  listAgentThreadConversationIds: mocks.listAgentThreadConversationIds,
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  readAgentPresences: mocks.readAgentPresences,
}));
vi.mock('@/lib/agents/computer-availability', () => ({
  readCloudComputerAvailability: mocks.readCloudComputerAvailability,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: mocks.serviceQuery }),
}));

const { GET, POST } = await import('./route');

const PATH = '/api/custom-agents';

describe('/api/custom-agents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openRead.mockResolvedValue(opened());
    mocks.openWrite.mockResolvedValue(opened());
    mocks.readOwnerNames.mockResolvedValue(new Map());
    mocks.listAgentRows.mockResolvedValue([agentRow()]);
    mocks.createAgent.mockResolvedValue(agentRow());
    mocks.listAgentThreadConversationIds.mockResolvedValue(new Map());
    mocks.readAgentPresences.mockResolvedValue(new Map());
    mocks.readCloudComputerAvailability.mockResolvedValue(false);
  });

  it('GET says whether the account may give an agent a cloud computer', async () => {
    const closed = await GET(agentRequest(PATH, 'GET'));
    expect(
      ((await closed.json()) as { cloudComputerAvailable: boolean }).cloudComputerAvailable,
    ).toBe(false);
    mocks.readCloudComputerAvailability.mockResolvedValue(true);
    const open = await GET(agentRequest(PATH, 'GET'));
    expect(
      ((await open.json()) as { cloudComputerAvailable: boolean }).cloudComputerAvailable,
    ).toBe(true);
  });

  it('POST refuses a cloud computer agent for an account without the cloud computer', async () => {
    const response = await POST(
      agentRequest(PATH, 'POST', { name: 'Site checker', environment: 'computer' }),
    );
    expect(response.status).toBe(403);
    expect(mocks.createAgent).not.toHaveBeenCalled();
  });

  it('POST creates a cloud computer agent when the account has the cloud computer', async () => {
    mocks.readCloudComputerAvailability.mockResolvedValue(true);
    const response = await POST(
      agentRequest(PATH, 'POST', { name: 'Site checker', environment: 'computer' }),
    );
    expect(response.status).toBe(201);
    expect(mocks.createAgent).toHaveBeenCalledWith(
      expect.anything(),
      OWNER,
      ORGANIZATION_ID,
      expect.objectContaining({ environment: 'computer' }),
    );
  });

  it('GET lists the agents the caller can see in their workspace, uncached', async () => {
    const response = await GET(agentRequest(PATH));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.listAgentRows).toHaveBeenCalledWith(expect.anything(), OWNER, ORGANIZATION_ID);
    const body = (await response.json()) as { agents: Array<{ id: string }> };
    expect(body.agents.map((agent) => agent.id)).toEqual([AGENT_ID]);
  });

  it('GET carries each agent’s kind, template, environment, presence and the person’s thread', async () => {
    const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000c1';
    mocks.listAgentRows.mockResolvedValue([
      agentRow({ kind: 'assistant', template_id: 'personal-assistant', environment: 'computer' }),
    ]);
    mocks.listAgentThreadConversationIds.mockResolvedValue(new Map([[AGENT_ID, CONVERSATION_ID]]));
    mocks.readAgentPresences.mockResolvedValue(new Map([[AGENT_ID, 'working']]));

    const response = await GET(agentRequest(PATH));

    expect(mocks.listAgentThreadConversationIds).toHaveBeenCalledWith(expect.anything(), OWNER, [
      AGENT_ID,
    ]);
    const body = (await response.json()) as { agents: Array<Record<string, unknown>> };
    expect(body.agents[0]).toMatchObject({
      kind: 'assistant',
      templateId: 'personal-assistant',
      environment: 'computer',
      presence: 'working',
      threadConversationId: CONVERSATION_ID,
    });
  });

  it('GET reads every agent’s presence in one call, and shows one agent Working and the rest Idle', async () => {
    const OTHER_ID = '0190a000-0000-7000-8000-0000000000a2';
    mocks.listAgentRows.mockResolvedValue([
      agentRow({ id: AGENT_ID }),
      agentRow({ id: OTHER_ID, name: 'Second' }, { name: 'Second' }),
      agentRow({ id: '0190a000-0000-7000-8000-0000000000a3', status: 'paused' }),
    ]);
    mocks.readAgentPresences.mockResolvedValue(
      new Map([
        [AGENT_ID, 'working'],
        [OTHER_ID, 'idle'],
      ]),
    );

    const response = await GET(agentRequest(PATH));

    expect(mocks.readAgentPresences).toHaveBeenCalledTimes(1);
    expect(mocks.readAgentPresences).toHaveBeenCalledWith(
      expect.anything(),
      OWNER,
      ORGANIZATION_ID,
      expect.arrayContaining([
        expect.objectContaining({ id: AGENT_ID }),
        expect.objectContaining({ id: OTHER_ID }),
      ]),
    );
    const body = (await response.json()) as { agents: Array<{ id: string; presence: string }> };
    expect(body.agents.map((agent) => agent.presence)).toEqual(['working', 'idle', 'paused']);
  });

  it('GET leaves the thread empty for an agent the person has not opened', async () => {
    const response = await GET(agentRequest(PATH));
    const body = (await response.json()) as { agents: Array<Record<string, unknown>> };
    expect(body.agents[0]).toMatchObject({ kind: 'specialist', threadConversationId: null });
  });

  it('GET returns the refusal when the read is limited', async () => {
    mocks.openRead.mockResolvedValue(refused());
    const response = await GET(agentRequest(PATH));
    expect(response.status).toBe(403);
    expect(mocks.listAgentRows).not.toHaveBeenCalled();
  });

  it('POST creates the agent through the CSRF-checked write path', async () => {
    const response = await POST(agentRequest(PATH, 'POST', { name: 'Release notes writer' }));

    expect(response.status).toBe(201);
    expect(mocks.openRead).not.toHaveBeenCalled();
    expect(mocks.createAgent).toHaveBeenCalledWith(
      expect.anything(),
      OWNER,
      ORGANIZATION_ID,
      expect.objectContaining({ name: 'Release notes writer' }),
    );
    expect(((await response.json()) as { agent: { id: string } }).agent.id).toBe(AGENT_ID);
  });

  it('POST creates a specialist and refuses a body that asks for an assistant', async () => {
    const response = await POST(
      agentRequest(PATH, 'POST', { name: 'Second one', kind: 'assistant' }),
    );
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toContain(
      '/api/custom-agents/assistant',
    );
    expect(mocks.createAgent).not.toHaveBeenCalled();
  });

  it('POST carries the new agent’s kind and an idle presence', async () => {
    const response = await POST(agentRequest(PATH, 'POST', { name: 'Release notes writer' }));
    const body = (await response.json()) as { agent: Record<string, unknown> };
    expect(body.agent).toMatchObject({ kind: 'specialist', presence: 'idle' });
  });

  it('POST refuses a body that is not an agent definition', async () => {
    const response = await POST(agentRequest(PATH, 'POST', { name: 42 }));
    expect(response.status).toBe(400);
    expect(mocks.createAgent).not.toHaveBeenCalled();
  });

  it('POST returns the refusal when the write is not allowed', async () => {
    mocks.openWrite.mockResolvedValue(refused());
    const response = await POST(agentRequest(PATH, 'POST', { name: 'x' }));
    expect(response.status).toBe(403);
    expect(mocks.createAgent).not.toHaveBeenCalled();
  });
});
