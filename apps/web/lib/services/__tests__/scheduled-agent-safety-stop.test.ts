import { describe, expect, it, vi } from 'vitest';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const runToolLoop = vi.hoisted(() => vi.fn());
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  runToolLoop,
}));

import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';

import { runScheduledToolLoop } from '../scheduled-agent-executor';

const BLOCK_MESSAGE = "The provider's safety system declined this request.";

/** What the loop emits for a block on an unattended run (tool-loop.empty-response.test.ts). */
async function* blockedUnattendedLoop(): AsyncGenerator<Uint8Array> {
  yield new TextEncoder().encode(
    `data: ${JSON.stringify({
      choices: [
        {
          index: 0,
          delta: {
            x_agent_event: {
              schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
              sessionId: 'scheduled-session',
              turnId: 'scheduled-turn',
              sequence: 0,
              emittedAtMs: 1,
              event: {
                type: 'error',
                message: BLOCK_MESSAGE,
                code: 'content_blocked',
                retryable: false,
              },
            },
          },
        },
      ],
    })}\n\n`,
  );
}

describe('a provider safety block in a scheduled run', () => {
  it('runs unattended and fails the run with the block, not a declined answer', async () => {
    runToolLoop.mockImplementationOnce(blockedUnattendedLoop);

    const run = runScheduledToolLoop({
      processed: { requestId: 'scheduled-1', chatSurface: 'web' } as unknown as ProcessedRequest,
      plan: { mcpTools: [], toolApprovalPolicy: 'ask_every_time' } as never,
      approvalMode: 'auto',
      userId: 'user-1',
      signal: new AbortController().signal,
      usage: createObservedProviderUsage(),
      pricing: { provider: 'anthropic', model: 'claude-test' },
    });

    await expect(run).rejects.toThrow(BLOCK_MESSAGE);
    expect(runToolLoop).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ unattended: true }),
    );
  });
});
