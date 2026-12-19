import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  createCloudAgentRun: vi.fn(),
  findActiveCloudAgentRunForConversation: vi.fn(),
}));

vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  createCloudAgentRun: mocks.createCloudAgentRun,
  findActiveCloudAgentRunForConversation: mocks.findActiveCloudAgentRunForConversation,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { admitConversationTurn } from './conversation-turn-admission';

type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');

const USER = 'user-1';
const CONVERSATION = '0190a000-0000-7000-8000-0000000000c1';
const AGENT = '0190a000-0000-7000-8000-0000000000a1';

const input = {
  userId: USER,
  requestId: 'agi.chat.web.send.turn-1',
  originSurface: 'web' as const,
  workMode: 'chat' as const,
  provider: 'anthropic',
  model: 'claude-test',
  planTier: 'premium',
};

function database(conversationAgent: { agent_id: string | null }[]) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) =>
    sql.includes('web_conversations') ? conversationAgent : [],
  );
  const tx = { query, execute: vi.fn() };
  const db = {
    query,
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
  };
  return { db: db as unknown as DatabaseAdapter, query };
}

describe('admitting a turn in an agent thread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findActiveCloudAgentRunForConversation.mockResolvedValue(null);
    mocks.createCloudAgentRun.mockResolvedValue({ id: 'run-1' });
  });

  it('binds the run to the agent the conversation belongs to', async () => {
    const { db, query } = database([{ agent_id: AGENT }]);

    const admission = await admitConversationTurn(db, { ...input, conversationId: CONVERSATION });

    expect(admission).toEqual({ admitted: true, run: { id: 'run-1' } });
    expect(mocks.createCloudAgentRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ agentId: AGENT, conversationId: CONVERSATION }),
    );
    const [sql, params] = query.mock.calls.find(([text]) =>
      String(text).includes('web_conversations'),
    ) as [string, unknown[]];
    expect(sql).toMatch(/select agent_id from public\.web_conversations/i);
    expect(sql).toMatch(/organization_id is not distinct from public\.current_app_org_id\(\)/);
    expect(params).toEqual([CONVERSATION, USER]);
  });

  it('leaves an ordinary chat unbound', async () => {
    const { db } = database([{ agent_id: null }]);

    await admitConversationTurn(db, { ...input, conversationId: CONVERSATION });

    expect(mocks.createCloudAgentRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ agentId: null }),
    );
  });

  it('leaves a turn with no conversation unbound and reads no conversation', async () => {
    const { db, query } = database([]);

    await admitConversationTurn(db, input);

    expect(query.mock.calls.some(([sql]) => String(sql).includes('web_conversations'))).toBe(false);
    expect(mocks.createCloudAgentRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ agentId: expect.anything() }),
    );
  });

  it('never takes the agent from the caller', async () => {
    const { db } = database([{ agent_id: null }]);

    await admitConversationTurn(db, {
      ...input,
      conversationId: CONVERSATION,
      agentId: AGENT,
    } as typeof input & { conversationId: string });

    expect(mocks.createCloudAgentRun).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ agentId: null }),
    );
  });

  it('starts no run while another is active in the thread', async () => {
    const { db } = database([{ agent_id: AGENT }]);
    mocks.findActiveCloudAgentRunForConversation.mockResolvedValue({ id: 'active' });

    const admission = await admitConversationTurn(db, { ...input, conversationId: CONVERSATION });

    expect(admission).toEqual({ admitted: false, activeRun: { id: 'active' } });
    expect(mocks.createCloudAgentRun).not.toHaveBeenCalled();
  });
});
