import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { deleteAgent, setAgentStatus } from '@/lib/services/custom-agent-service';
import { AGENT_ID, OWNER, agentRow } from './agent-fixtures';

type AgentHomeModule = typeof import('@/lib/e2b/agent-home');

const mocks = vi.hoisted(() => ({
  stopActiveAgentRuns: vi.fn(async () => ({ cloudRuns: 0, scheduleRuns: 0 })),
  destroyAgentHomesForAgent: vi.fn(async () => true),
}));
vi.mock('@/lib/agents/agent-stop', () => ({ stopActiveAgentRuns: mocks.stopActiveAgentRuns }));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  destroyAgentHomesForAgent: mocks.destroyAgentHomesForAgent,
}));

function fakeDb(row: ReturnType<typeof agentRow>) {
  const order: string[] = [];
  const respond = (sql: string): unknown[] => {
    if (sql.includes('delete from public.user_agents')) order.push('delete');
    if (sql.includes('update public.user_agents')) order.push('update');
    return sql.includes('from public.user_agents a') ? [row] : [];
  };
  const db = {
    query: async (sql: string) => respond(sql),
    execute: async (sql: string) => {
      respond(sql);
      return 1;
    },
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      order.push('begin');
      const result = await fn(db);
      order.push('commit');
      return result;
    },
  };
  return { db: db as unknown as DatabaseAdapter, order };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.destroyAgentHomesForAgent.mockResolvedValue(true);
});

describe("an agent's cloud computer goes with the agent", () => {
  it('is destroyed after the delete commits, never inside its transaction', async () => {
    const { db, order } = fakeDb(agentRow({ environment: 'computer' }));
    mocks.destroyAgentHomesForAgent.mockImplementation(async () => {
      order.push('destroy');
      return true;
    });

    await deleteAgent(db, OWNER, AGENT_ID, fakeDb(agentRow()).db);

    expect(order).toEqual(['begin', 'delete', 'commit', 'destroy']);
    expect(mocks.destroyAgentHomesForAgent).toHaveBeenCalledWith(AGENT_ID);
  });

  it('still deletes the agent when the computer cannot be destroyed', async () => {
    const { db, order } = fakeDb(agentRow({ environment: 'computer' }));
    mocks.destroyAgentHomesForAgent.mockRejectedValue(new Error('E2B unreachable'));

    await expect(deleteAgent(db, OWNER, AGENT_ID, fakeDb(agentRow()).db)).resolves.toBeUndefined();
    expect(order).toContain('commit');
  });

  it('is destroyed when the agent is retired, and kept when it is only paused', async () => {
    const retired = fakeDb(agentRow({ environment: 'computer' }));
    await setAgentStatus(retired.db, OWNER, AGENT_ID, 'retired');
    expect(mocks.destroyAgentHomesForAgent).toHaveBeenCalledWith(AGENT_ID);

    mocks.destroyAgentHomesForAgent.mockClear();
    const paused = fakeDb(agentRow({ environment: 'computer' }));
    await setAgentStatus(paused.db, OWNER, AGENT_ID, 'paused');
    expect(mocks.destroyAgentHomesForAgent).not.toHaveBeenCalled();
  });

  it('is not looked for on a cloud agent', async () => {
    const { db } = fakeDb(agentRow({ environment: 'cloud' }));
    await deleteAgent(db, OWNER, AGENT_ID, fakeDb(agentRow()).db);
    expect(mocks.destroyAgentHomesForAgent).not.toHaveBeenCalled();
  });
});
