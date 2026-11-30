import { describe, expect, it } from 'vitest';

import {
  AGENT_MEMORY_MAX_PAGE_SIZE,
  AgentComputerActionRequestSchema,
  AgentComputerControlRequestSchema,
  AgentMemoryDeleteQuerySchema,
  AgentMemoryListQuerySchema,
} from '../agent-computer';

const ID = '6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f';

describe('agent computer request contracts', () => {
  it('accepts wake and sleep and refuses extra keys', () => {
    expect(AgentComputerActionRequestSchema.safeParse({ action: 'wake' }).success).toBe(true);
    expect(AgentComputerActionRequestSchema.safeParse({ action: 'sleep' }).success).toBe(true);
    expect(AgentComputerActionRequestSchema.safeParse({ action: 'wake', x: 1 }).success).toBe(
      false,
    );
  });

  it('recreate needs the confirmed loss', () => {
    expect(AgentComputerActionRequestSchema.safeParse({ action: 'recreate' }).success).toBe(false);
    expect(
      AgentComputerActionRequestSchema.safeParse({ action: 'recreate', confirmLoss: false })
        .success,
    ).toBe(false);
    expect(
      AgentComputerActionRequestSchema.safeParse({ action: 'recreate', confirmLoss: true }).success,
    ).toBe(true);
  });

  it('control takes only take or return', () => {
    expect(AgentComputerControlRequestSchema.safeParse({ action: 'take' }).success).toBe(true);
    expect(AgentComputerControlRequestSchema.safeParse({ action: 'return' }).success).toBe(true);
    expect(AgentComputerControlRequestSchema.safeParse({ action: 'give' }).success).toBe(false);
  });
});

describe('agent memory query contracts', () => {
  it('lists with defaults and bounds the page', () => {
    expect(AgentMemoryListQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
    expect(AgentMemoryListQuerySchema.parse({ limit: '100', offset: '10' })).toEqual({
      limit: 100,
      offset: 10,
    });
    expect(
      AgentMemoryListQuerySchema.safeParse({ limit: String(AGENT_MEMORY_MAX_PAGE_SIZE + 1) })
        .success,
    ).toBe(false);
    expect(AgentMemoryListQuerySchema.safeParse({ offset: '10001' }).success).toBe(false);
  });

  it('deletes one memory or all, never both or neither', () => {
    expect(AgentMemoryDeleteQuerySchema.safeParse({ id: ID }).success).toBe(true);
    expect(AgentMemoryDeleteQuerySchema.safeParse({ all: 'true' }).success).toBe(true);
    expect(AgentMemoryDeleteQuerySchema.safeParse({}).success).toBe(false);
    expect(AgentMemoryDeleteQuerySchema.safeParse({ id: ID, all: 'true' }).success).toBe(false);
    expect(AgentMemoryDeleteQuerySchema.safeParse({ id: 'nope' }).success).toBe(false);
  });
});
