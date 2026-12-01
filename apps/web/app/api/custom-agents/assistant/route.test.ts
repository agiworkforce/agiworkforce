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
  openWrite: vi.fn(),
  createAssistant: vi.fn(),
  readOwnerNames: vi.fn(),
  readAgentPresence: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/agents/agent-route', async (importOriginal) => ({
  ...(await importOriginal<AgentRouteModule>()),
  openAgentWrite: mocks.openWrite,
}));
vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<AgentServiceModule>()),
  createAssistant: mocks.createAssistant,
  readOwnerNames: mocks.readOwnerNames,
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  readAgentPresence: mocks.readAgentPresence,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: vi.fn(async () => []) }),
}));

const { POST } = await import('./route');

const PATH = '/api/custom-agents/assistant';
const assistant = agentRow({ kind: 'assistant', template_id: 'personal-assistant' });

describe('POST /api/custom-agents/assistant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.openWrite.mockResolvedValue(opened());
    mocks.readOwnerNames.mockResolvedValue(new Map());
    mocks.readAgentPresence.mockResolvedValue('idle');
    mocks.createAssistant.mockResolvedValue({ agent: assistant, created: true });
  });

  it('creates the assistant in the caller’s workspace and answers 201', async () => {
    const response = await POST(agentRequest(PATH, 'POST'));

    expect(response.status).toBe(201);
    expect(mocks.createAssistant).toHaveBeenCalledWith(expect.anything(), OWNER, ORGANIZATION_ID);
    const body = (await response.json()) as {
      agent: { id: string; kind: string; templateId: string; presence: string };
    };
    expect(body.agent).toMatchObject({
      id: AGENT_ID,
      kind: 'assistant',
      templateId: 'personal-assistant',
      presence: 'idle',
    });
  });

  it('answers 200 with the same agent when it already exists', async () => {
    mocks.createAssistant.mockResolvedValue({ agent: assistant, created: false });
    const response = await POST(agentRequest(PATH, 'POST'));

    expect(response.status).toBe(200);
    expect(((await response.json()) as { agent: { id: string } }).agent.id).toBe(AGENT_ID);
  });

  it('shows what the existing assistant is doing now', async () => {
    mocks.createAssistant.mockResolvedValue({ agent: assistant, created: false });
    mocks.readAgentPresence.mockResolvedValue('working');
    const response = await POST(agentRequest(PATH, 'POST'));
    expect(((await response.json()) as { agent: { presence: string } }).agent.presence).toBe(
      'working',
    );
    expect(mocks.readAgentPresence).toHaveBeenCalledWith(
      expect.anything(),
      OWNER,
      ORGANIZATION_ID,
      expect.objectContaining({ id: AGENT_ID, status: 'active' }),
    );
  });

  it('returns the refusal when the write is not allowed', async () => {
    mocks.openWrite.mockResolvedValue(refused());
    const response = await POST(agentRequest(PATH, 'POST'));
    expect(response.status).toBe(403);
    expect(mocks.createAssistant).not.toHaveBeenCalled();
  });
});
