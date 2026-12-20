import { describe, expect, it } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';

import { bridgeTaskResults } from '../tasks';

type Message = Record<string, unknown>;

/** The transport surface the bridge wraps, recording what reaches the SDK. */
function fakeConnection(
  send: (message: unknown, options?: { requestSignal?: AbortSignal }) => Promise<void> = async () =>
    undefined,
  request: (request: Message) => Promise<unknown> = async () => ({ resultType: 'complete' }),
) {
  const delivered: Message[] = [];
  const requests: Message[] = [];
  const transport = {
    send,
    onmessage: (message: unknown) => {
      delivered.push(message as Message);
    },
    onclose: () => undefined,
  };
  // The bridge's own requests (tasks/cancel) go through the SDK client.
  const client = {
    transport,
    request: (message: Message) => {
      requests.push(message);
      return request(message);
    },
  };
  const take = bridgeTaskResults(client as unknown as Client)!;
  return { transport, delivered, requests, take };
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

  it('is not unhooked by a server request that reuses a pending call id', async () => {
    const { transport, delivered, take } = fakeConnection();
    await sendToolCall(transport, 2);
    transport.onmessage({ jsonrpc: '2.0', id: 2, method: 'sampling/createMessage', params: {} });
    transport.onmessage(taskReply(2));
    expect(delivered[0]!['method']).toBe('sampling/createMessage');
    expect(take(delivered[1]!['result'])?.taskId).toBe('task-2');
  });

  it('forgets a call that ends without a reply, so a late reply is not rewritten', async () => {
    const { transport, delivered } = fakeConnection();
    const abort = new AbortController();
    await sendToolCall(transport, 3, abort.signal);
    abort.abort();
    transport.onmessage(taskReply(3));
    expect((delivered[0]!['result'] as Message)['resultType']).toBe('task');
  });

  it('forgets every pending call when the transport closes', async () => {
    const { transport, delivered } = fakeConnection();
    await sendToolCall(transport, 4);
    transport.onclose();
    transport.onmessage(taskReply(4));
    expect((delivered[0]!['result'] as Message)['resultType']).toBe('task');
  });

  it('forgets a call whose send failed', async () => {
    const { transport, delivered, take } = fakeConnection(async () => {
      throw new Error('connection reset');
    });
    await expect(sendToolCall(transport, 5)).rejects.toThrow('connection reset');
    transport.onmessage(taskReply(5));
    expect(take(delivered[0]!['result'])).toBeUndefined();
  });

  it('cancels at the server a task created for a call the host already gave up on', async () => {
    const { transport, delivered, requests } = fakeConnection();
    const abort = new AbortController();
    await sendToolCall(transport, 6, abort.signal);
    abort.abort();
    const late = taskReply(6);
    transport.onmessage(late);
    expect(requests).toEqual([{ method: 'tasks/cancel', params: { taskId: 'task-6' } }]);
    expect(delivered).toEqual([late]);
  });

  it('sends no cancel for a task reply to an id it never sent', () => {
    const { transport, delivered, requests } = fakeConnection();
    transport.onmessage(taskReply(7));
    expect(requests).toEqual([]);
    expect(delivered).toHaveLength(1);
  });

  it('keeps the message path running when the cancel cannot be sent', async () => {
    const { transport, delivered, requests } = fakeConnection(undefined, () => {
      throw new Error('closed');
    });
    const abort = new AbortController();
    await sendToolCall(transport, 8, abort.signal);
    abort.abort();
    expect(() => transport.onmessage(taskReply(8))).not.toThrow();
    expect(requests).toHaveLength(1);
    expect(delivered.at(-1)?.['id']).toBe(8);
  });
});
