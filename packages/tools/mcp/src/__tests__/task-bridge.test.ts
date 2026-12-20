import { describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';

import { bridgeTaskResults } from '../tasks';

type Message = Record<string, unknown>;

/** The transport surface the bridge wraps, recording what reaches the SDK. */
function fakeConnection(
  send: (message: unknown, options?: { requestSignal?: AbortSignal }) => Promise<void> = async () =>
    undefined,
) {
  const delivered: Message[] = [];
  const transport = {
    send,
    onmessage: (message: unknown) => {
      delivered.push(message as Message);
    },
    onclose: () => undefined,
  };
  const take = bridgeTaskResults({ transport } as unknown as Client)!;
  return { transport, delivered, take };
}

function taskReply(id: number): Message {
  const now = new Date().toISOString();
  return {
    jsonrpc: '2.0',
    id,
    result: {
      resultType: 'task',
      taskId: `task-${id}`,
      status: 'working',
      createdAt: now,
      lastUpdatedAt: now,
      ttlMs: 60_000,
    },
  };
}

async function sendToolCall(
  transport: ReturnType<typeof fakeConnection>['transport'],
  id: number,
  requestSignal?: AbortSignal,
) {
  await transport.send(
    { jsonrpc: '2.0', id, method: 'tools/call', params: { name: 't', arguments: {} } },
    requestSignal ? { requestSignal } : undefined,
  );
}

describe('the task bridge on the SDK transport', () => {
  it('hands a task reply on as an error-marked empty result the caller reads by key', async () => {
    const { transport, delivered, take } = fakeConnection();
    await sendToolCall(transport, 1);
    transport.onmessage(taskReply(1));
    const handed = delivered[0]!['result'] as Message;
    // isError keeps the SDK's output-schema check off a result that is only a carrier.
    expect(handed).toMatchObject({ resultType: 'complete', content: [], isError: true });
    expect(take(handed)?.taskId).toBe('task-1');
  });
});
