import { beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');

const mocks = vi.hoisted(() => ({ execute: vi.fn(), query: vi.fn() }));

vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const pool = {
    execute: mocks.execute,
    query: mocks.query,
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(pool),
  };
  return { ...(await importOriginal<NeonDbModule>()), getNeonDb: () => pool };
});

import { persistAssistantTurn } from './assistant-turn-persistence';
import type { ProcessedRequest } from './request-processor';

async function savedMetadata(offers: Partial<ProcessedRequest>): Promise<Record<string, unknown>> {
  await persistAssistantTurn({
    userId: 'user-1',
    processed: {
      requestId: 'request-1',
      organizationId: null,
      conversationId: '22222222-2222-4222-8222-222222222222',
      assistantMessageId: '33333333-3333-4333-8333-333333333333',
      conversationIsTemporary: false,
      ...offers,
    } as ProcessedRequest,
    snapshot: {
      content: 'Iron is cheaper than gold.',
      model: 'fixture-model',
      provider: 'fixture-provider',
      inputTokens: 10,
      outputTokens: 2,
      truncated: false,
    },
  });
  const [, params] = mocks.execute.mock.calls.find(([text]) =>
    String(text).includes('insert into web_messages'),
  ) as [string, unknown[]];
  return JSON.parse(String(params[7])) as Record<string, unknown>;
}

describe('the offers of an answer', () => {
  beforeEach(() => {
    mocks.execute.mockResolvedValue(1);
    mocks.query.mockResolvedValue([{ active_leaf_message_id: null }]);
  });

  it('are saved with it, for a page that was reloaded while it was written', async () => {
    const connectorOffer = [{ id: 'notion', state: 'connect' as const }];
    expect(await savedMetadata({ researchOffer: true, connectorOffer })).toMatchObject({
      researchOffer: true,
      connectorOffer,
    });
  });

  it('are not named on an answer that made none', async () => {
    const metadata = await savedMetadata({ connectorOffer: null });
    expect(metadata).not.toHaveProperty('researchOffer');
    expect(metadata).not.toHaveProperty('connectorOffer');
  });
});
