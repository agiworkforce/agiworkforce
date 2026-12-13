import { initMmkvEncryption, storage } from '@/lib/mmkv';
import { offlineQueue, type QueuedMessage } from '../services/offlineQueue';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

function makeMsg(
  overrides: Partial<Omit<QueuedMessage, 'id' | 'queuedAt' | 'retryCount'>> = {},
): Omit<QueuedMessage, 'id' | 'queuedAt' | 'retryCount' | 'onSuccess' | 'onFailure'> {
  return {
    conversationId: 'conv-1',
    content: `message-${Math.random().toString(36).slice(2)}`,
    model: 'fixture-queued-model',
    provenance: { scope: 'local' },
    ...overrides,
  };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
}

beforeAll(async () => {
  await initMmkvEncryption();
});

beforeEach(() => {
  offlineQueue.clear();
  jest.useFakeTimers();
});

afterEach(() => {
  offlineQueue.clear();
  jest.useRealTimers();
  jest.clearAllMocks();
});

describe('enqueue', () => {
  it('enqueues a message and increases queue size', () => {
    offlineQueue.enqueue(makeMsg());
    expect(offlineQueue.getQueueSize()).toBe(1);
  });

  it('enqueues multiple messages', () => {
    offlineQueue.enqueue(makeMsg({ content: 'msg-1' }));
    offlineQueue.enqueue(makeMsg({ content: 'msg-2', conversationId: 'conv-2' }));
    expect(offlineQueue.getQueueSize()).toBe(2);
  });

  it('returns the queued entry with auto-generated id and queuedAt', () => {
    const entry = offlineQueue.enqueue(makeMsg());

    expect(entry.id).toMatch(/^qmsg_/);
    expect(entry.queuedAt).toBeTruthy();
    expect(entry.retryCount).toBe(0);
  });

  it('keeps the same text sent twice in one chat as two turns', () => {
    const msg = makeMsg({ conversationId: 'conv-dup', content: 'yes' });
    const first = offlineQueue.enqueue(msg);
    const second = offlineQueue.enqueue(msg);

    expect(second.id).not.toBe(first.id);
    expect(offlineQueue.getQueue().map((entry) => entry.content)).toEqual(['yes', 'yes']);
  });

  it('allows same content in different conversations', () => {
    offlineQueue.enqueue({
      conversationId: 'conv-a',
      content: 'hello',
      model: 'fixture-shared-model',
      provenance: { scope: 'local' },
    });
    offlineQueue.enqueue({
      conversationId: 'conv-b',
      content: 'hello',
      model: 'fixture-shared-model',
      provenance: { scope: 'local' },
    });

    expect(offlineQueue.getQueueSize()).toBe(2);
  });
});

describe('processQueue, success path', () => {
  it('processes all items when sendFn succeeds for each', async () => {
    offlineQueue.enqueue(makeMsg({ content: 'a' }));
    offlineQueue.enqueue(makeMsg({ content: 'b', conversationId: 'conv-2' }));

    const sendFn = jest.fn().mockResolvedValue(undefined);

    const processPromise = offlineQueue.processQueue(sendFn);
    jest.runAllTimers();
    await processPromise;

    expect(sendFn).toHaveBeenCalledTimes(2);
    expect(offlineQueue.getQueueSize()).toBe(0);
  });

  it('keeps busy conversations saved without spending retries or blocking other conversations', async () => {
    const first = offlineQueue.enqueue(makeMsg({ conversationId: 'busy', content: 'first' }));
    const second = offlineQueue.enqueue(makeMsg({ conversationId: 'busy', content: 'second' }));
    const other = offlineQueue.enqueue(makeMsg({ conversationId: 'idle' }));
    const send = jest.fn(async (message: QueuedMessage) =>
      message.conversationId === 'busy' ? ('conversation-busy' as const) : undefined,
    );

    await offlineQueue.processQueue(send);

    expect(send.mock.calls.map(([message]) => message.id)).toEqual([first.id, other.id]);
    expect(offlineQueue.getQueue()).toEqual([first, second]);
    expect(first.retryCount).toBe(0);
    expect(second.retryCount).toBe(0);
  });

  it('persists the replay identity before dispatch and reuses it after restoration', async () => {
    offlineQueue.enqueue(makeMsg({ content: 'durable prompt' }));
    const first = jest.fn(async (entry: QueuedMessage) => {
      const saved = JSON.parse(storage.getString('offline_queue_v1') ?? '[]')[0];
      expect(entry.replayIdentity?.questionId).toBeDefined();
      expect(entry.replayIdentity?.assistantMessageId).not.toBe(entry.replayIdentity?.questionId);
      expect(saved.replayIdentity).toEqual(entry.replayIdentity);
      return 'conversation-busy' as const;
    });

    await offlineQueue.processQueue(first);
    const beforeRestart = storage.getString('offline_queue_v1')!;
    const identity = offlineQueue.getQueue()[0]?.replayIdentity;
    offlineQueue.clear();
    storage.set('offline_queue_v1', beforeRestart);
    offlineQueue.restoreFromStorage();
    const replay = jest.fn().mockResolvedValue(undefined);
    await offlineQueue.processQueue(replay);

    expect(replay).toHaveBeenCalledWith(expect.objectContaining({ replayIdentity: identity }));
    expect(offlineQueue.getQueueSize()).toBe(0);
  });

  it('passes the full QueuedMessage to sendFn', async () => {
    const msg = makeMsg({ content: 'check-payload', model: 'fixture-payload-model' });
    const entry = offlineQueue.enqueue(msg);

    const sendFn = jest.fn().mockResolvedValue(undefined);
    const processPromise = offlineQueue.processQueue(sendFn);
    jest.runAllTimers();
    await processPromise;

    const calledWith = sendFn.mock.calls[0]?.[0] as QueuedMessage;
    expect(calledWith.id).toBe(entry.id);
    expect(calledWith.content).toBe('check-payload');
    expect(calledWith.model).toBe('fixture-payload-model');
  });

  it('is a no-op when the queue is empty', async () => {
    const sendFn = jest.fn();

    await offlineQueue.processQueue(sendFn);

    expect(sendFn).not.toHaveBeenCalled();
  });
});

describe('onSuccess callback', () => {
  it('fires onSuccess after the message is sent', async () => {
    const onSuccess = jest.fn();

    offlineQueue.enqueue(makeMsg(), { onSuccess });

    const sendFn = jest.fn().mockResolvedValue(undefined);
    const processPromise = offlineQueue.processQueue(sendFn);
    jest.runAllTimers();
    await processPromise;

    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('continues processing if onSuccess throws', async () => {
    const onSuccess = jest.fn(() => {
      throw new Error('Callback error');
    });

    offlineQueue.enqueue(makeMsg({ content: 'first', conversationId: 'c1' }), { onSuccess });
    offlineQueue.enqueue(makeMsg({ content: 'second', conversationId: 'c2' }));

    const sendFn = jest.fn().mockResolvedValue(undefined);
    const processPromise = offlineQueue.processQueue(sendFn);
    jest.runAllTimers();
    await processPromise;

    expect(sendFn).toHaveBeenCalledTimes(2);
    expect(offlineQueue.getQueueSize()).toBe(0);
  });
});

async function runQueue(
  sendFn: Parameters<typeof offlineQueue.processQueue>[0],
  isReady?: () => boolean,
): Promise<void> {
  const processing = offlineQueue.processQueue(sendFn, isReady);
  await jest.runAllTimersAsync();
  await processing;
}

describe('exponential backoff', () => {
  it('retries a failed replay after its backoff while online, keeping chat order', async () => {
    const first = offlineQueue.enqueue(makeMsg({ content: 'first', conversationId: 'c1' }));
    const second = offlineQueue.enqueue(makeMsg({ content: 'second', conversationId: 'c1' }));
    const sendFn = jest
      .fn()
      .mockRejectedValueOnce(new Error('Server unavailable'))
      .mockResolvedValue(undefined);

    await runQueue(sendFn);

    expect(sendFn.mock.calls.map(([entry]) => entry.id)).toEqual([first.id, first.id, second.id]);
    expect(offlineQueue.getQueueSize()).toBe(0);
  });

  it('waits 1s before the second attempt', async () => {
    offlineQueue.enqueue(makeMsg());
    const sendFn = jest.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue(undefined);
    const processing = offlineQueue.processQueue(sendFn);

    await jest.advanceTimersByTimeAsync(999);
    expect(sendFn).toHaveBeenCalledTimes(1);
    expect(offlineQueue.isProcessing).toBe(true);

    await jest.advanceTimersByTimeAsync(1);
    await processing;

    expect(sendFn).toHaveBeenCalledTimes(2);
    expect(offlineQueue.isProcessing).toBe(false);
  });
});

describe('refused replay', () => {
  it('marks a refused replay failed after one attempt, without repeating its prompt', async () => {
    const listener = jest.fn();
    const unsubscribe = offlineQueue.onEntryFailed(listener);
    const refused = offlineQueue.enqueue(makeMsg({ conversationId: 'c1', content: 'filtered' }));
    const next = offlineQueue.enqueue(makeMsg({ conversationId: 'c2', content: 'fine' }));
    const sendFn = jest.fn(async (entry: QueuedMessage) =>
      entry.id === refused.id ? ('refused' as const) : undefined,
    );

    await runQueue(sendFn);
    unsubscribe();

    expect(sendFn.mock.calls.map(([entry]) => entry.id)).toEqual([refused.id, next.id]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ id: refused.id }),
      expect.any(Error),
    );
    expect(offlineQueue.getQueue()).toEqual([]);
  });
});

describe('max retry count', () => {
  it('marks an item failed in one online run after 3 attempts, without waiting for a reconnect', async () => {
    const onFailure = jest.fn();
    const msg = makeMsg();

    offlineQueue.enqueue(msg, { onFailure });

    const sendFn = jest.fn().mockRejectedValue(new Error('Permanent failure'));

    await runQueue(sendFn);

    expect(sendFn).toHaveBeenCalledTimes(3);
    expect(onFailure).toHaveBeenCalledWith(expect.any(Error));
    expect(offlineQueue.getQueueSize()).toBe(0);
  });

  it('onFailure receives the error that caused the drop', async () => {
    const onFailure = jest.fn();
    offlineQueue.enqueue(makeMsg(), { onFailure });

    const error = new Error('Specific failure reason');
    const sendFn = jest.fn().mockRejectedValue(error);

    await runQueue(sendFn);

    expect(onFailure).toHaveBeenCalledWith(error);
  });

  it('tells failure listeners about a drop even when the entry has no callback', async () => {
    const listener = jest.fn();
    const unsubscribe = offlineQueue.onEntryFailed(listener);
    const entry = offlineQueue.enqueue(makeMsg({ conversationId: 'conv-restored' }));
    const error = new Error('Refused');
    const sendFn = jest.fn().mockRejectedValue(error);

    await runQueue(sendFn);
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ id: entry.id, conversationId: 'conv-restored' }),
      error,
    );
  });

  it('continues processing subsequent items after dropping an exhausted item', async () => {
    const onFailure = jest.fn();

    offlineQueue.enqueue(makeMsg({ content: 'exhausted', conversationId: 'c1' }), { onFailure });
    offlineQueue.enqueue(makeMsg({ content: 'success', conversationId: 'c2' }));

    const permanentError = new Error('Always fails');
    const sendFn = jest.fn(async (entry: QueuedMessage) => {
      if (entry.content === 'exhausted') throw permanentError;
    });

    await runQueue(sendFn);

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(sendFn.mock.calls.map(([entry]) => entry.content)).toEqual([
      'exhausted',
      'exhausted',
      'exhausted',
      'success',
    ]);
    expect(offlineQueue.getQueue()).toEqual([]);
  });
});

describe('clear()', () => {
  it('empties the queue', () => {
    offlineQueue.enqueue(makeMsg({ content: 'a' }));
    offlineQueue.enqueue(makeMsg({ content: 'b', conversationId: 'conv-2' }));

    offlineQueue.clear();

    expect(offlineQueue.getQueueSize()).toBe(0);
  });

  it('fires onFailure for every item being cleared', () => {
    const onFailure1 = jest.fn();
    const onFailure2 = jest.fn();

    offlineQueue.enqueue(makeMsg({ content: 'a' }), { onFailure: onFailure1 });
    offlineQueue.enqueue(makeMsg({ content: 'b', conversationId: 'conv-b' }), {
      onFailure: onFailure2,
    });

    offlineQueue.clear();

    expect(onFailure1).toHaveBeenCalledWith(expect.any(Error));
    expect(onFailure2).toHaveBeenCalledWith(expect.any(Error));
  });

  it('does not throw when there are no items to clear', () => {
    expect(() => offlineQueue.clear()).not.toThrow();
  });

  it('resets isProcessing flag', async () => {
    offlineQueue.enqueue(makeMsg());

    let resolveFirst!: () => void;
    const sendFn = jest.fn().mockReturnValue(
      new Promise<void>((resolve) => {
        resolveFirst = resolve;
      }),
    );

    const processPromise = offlineQueue.processQueue(sendFn);

    offlineQueue.clear();
    resolveFirst();
    jest.runAllTimers();
    await processPromise;

    expect(offlineQueue.isProcessing).toBe(false);
  });
});

describe('isProcessing flag', () => {
  it('is false initially', () => {
    expect(offlineQueue.isProcessing).toBe(false);
  });

  it('is true during processing', async () => {
    offlineQueue.enqueue(makeMsg());
    let wasProcessing = false;

    const sendFn = jest.fn().mockImplementation(async () => {
      wasProcessing = offlineQueue.isProcessing;
    });

    const processPromise = offlineQueue.processQueue(sendFn);
    jest.runAllTimers();
    await processPromise;

    expect(wasProcessing).toBe(true);
    expect(offlineQueue.isProcessing).toBe(false);
  });

  it('is a no-op if processQueue is called while already processing', async () => {
    offlineQueue.enqueue(makeMsg({ content: 'a', conversationId: 'c1' }));
    offlineQueue.enqueue(makeMsg({ content: 'b', conversationId: 'c2' }));

    let resolveFirst!: () => void;
    const firstSendPromise = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });

    const sendFn = jest.fn().mockReturnValueOnce(firstSendPromise).mockResolvedValue(undefined);

    const p1 = offlineQueue.processQueue(sendFn);
    const p2 = offlineQueue.processQueue(sendFn);

    resolveFirst();
    jest.runAllTimers();
    await Promise.all([p1, p2]);

    expect(sendFn.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe('processor ownership and readiness', () => {
  it.each(['success', 'failure'] as const)(
    'keeps a cleared processor locked until its late %s settles without changing replacement work',
    async (outcome) => {
      const onSuccess = jest.fn();
      const onFailure = jest.fn();
      const original = offlineQueue.enqueue(makeMsg(), { onSuccess, onFailure });
      let finish!: () => void;
      let fail!: (error: Error) => void;
      const send = jest.fn().mockReturnValue(
        new Promise<void>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
      );
      const processing = offlineQueue.processQueue(send);

      offlineQueue.clear();
      const replacement = offlineQueue.enqueue(makeMsg({ content: 'replacement' }));
      replacement.id = original.id;
      const replacementSend = jest.fn().mockResolvedValue(undefined);
      await offlineQueue.processQueue(replacementSend);

      expect(offlineQueue.isProcessing).toBe(true);
      expect(replacementSend).not.toHaveBeenCalled();
      if (outcome === 'success') finish();
      else fail(new Error('Old send failed'));
      await processing;

      expect(offlineQueue.getQueue()).toEqual([replacement]);
      expect(replacement.retryCount).toBe(0);
      expect(onSuccess).not.toHaveBeenCalled();
      expect(onFailure).toHaveBeenCalledTimes(1);
      expect(offlineQueue.isProcessing).toBe(false);

      await offlineQueue.processQueue(replacementSend);
      expect(replacementSend).toHaveBeenCalledTimes(1);
      expect(offlineQueue.getQueue()).toEqual([]);
    },
  );

  it('does not release an old backoff owner when the queue is cleared', async () => {
    offlineQueue.enqueue(makeMsg());
    const send = jest.fn().mockRejectedValue(new Error('Network error'));
    const processing = offlineQueue.processQueue(send);
    await flushMicrotasks();
    offlineQueue.clear();
    const replacement = offlineQueue.enqueue(makeMsg({ content: 'new generation' }));
    const replacementSend = jest.fn().mockResolvedValue(undefined);
    await offlineQueue.processQueue(replacementSend);

    expect(offlineQueue.isProcessing).toBe(true);
    expect(replacementSend).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_000);
    await processing;

    expect(send).toHaveBeenCalledTimes(1);
    expect(offlineQueue.getQueue()).toEqual([replacement]);
    expect(replacement.retryCount).toBe(0);
    expect(offlineQueue.isProcessing).toBe(false);
  });

  it('leaves entries and retry counters unchanged while readiness is false', async () => {
    const entry = offlineQueue.enqueue(makeMsg());
    const send = jest.fn();
    await offlineQueue.processQueue(send, () => false);

    expect(send).not.toHaveBeenCalled();
    expect(offlineQueue.getQueue()).toEqual([entry]);
    expect(entry.retryCount).toBe(0);
    expect(offlineQueue.isProcessing).toBe(false);
  });

  it('settles a successful in-flight entry but pauses before the next offline dispatch', async () => {
    const first = offlineQueue.enqueue(makeMsg({ content: 'first' }));
    const second = offlineQueue.enqueue(makeMsg({ content: 'second' }));
    let online = true;
    const send = jest.fn().mockImplementation(async () => {
      online = false;
    });

    await offlineQueue.processQueue(send, () => online);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(first);
    expect(offlineQueue.getQueue()).toEqual([second]);
    expect(second.retryCount).toBe(0);
  });

  it('releases the processor when readiness throws without counting a send failure', async () => {
    const entry = offlineQueue.enqueue(makeMsg());
    const send = jest.fn();
    const error = new Error('Readiness unavailable');

    await expect(
      offlineQueue.processQueue(send, () => {
        throw error;
      }),
    ).rejects.toBe(error);

    expect(send).not.toHaveBeenCalled();
    expect(entry.retryCount).toBe(0);
    expect(offlineQueue.isProcessing).toBe(false);
    await offlineQueue.processQueue(jest.fn().mockResolvedValue(undefined));
    expect(offlineQueue.getQueue()).toEqual([]);
  });

  it('keeps one failed attempt when connectivity changes during backoff', async () => {
    const entry = offlineQueue.enqueue(makeMsg());
    let online = true;
    const send = jest.fn().mockRejectedValue(new Error('Network error'));
    const processing = offlineQueue.processQueue(send, () => online);
    await flushMicrotasks();
    online = false;
    jest.advanceTimersByTime(1_000);
    await processing;

    expect(send).toHaveBeenCalledTimes(1);
    expect(entry.retryCount).toBe(1);
    expect(offlineQueue.getQueue()).toEqual([entry]);
    expect(offlineQueue.isProcessing).toBe(false);
  });
});

describe('discardConversation', () => {
  it("removes a removed chat's unsent prompts so a reconnect never sends them", async () => {
    const listener = jest.fn();
    const unsubscribe = offlineQueue.onEntryFailed(listener);
    offlineQueue.enqueue(makeMsg({ conversationId: 'removed', content: 'one' }));
    offlineQueue.enqueue(makeMsg({ conversationId: 'removed', content: 'two' }));
    const kept = offlineQueue.enqueue(makeMsg({ conversationId: 'kept' }));

    offlineQueue.discardConversation('removed');
    const saved = JSON.parse(storage.getString('offline_queue_v1') ?? '[]') as QueuedMessage[];
    expect(saved.map((entry) => entry.id)).toEqual([kept.id]);
    const sendFn = jest.fn().mockResolvedValue(undefined);
    await runQueue(sendFn);
    unsubscribe();

    expect(sendFn.mock.calls.map(([entry]) => entry.id)).toEqual([kept.id]);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('subscribe (live badge)', () => {
  it('notifies subscribers on enqueue so the queued-count badge stays live', () => {
    let ticks = 0;
    const unsub = offlineQueue.subscribe(() => {
      ticks += 1;
    });
    offlineQueue.enqueue(makeMsg({ content: 'a' }));
    offlineQueue.enqueue(makeMsg({ content: 'b', conversationId: 'conv-2' }));
    expect(ticks).toBeGreaterThanOrEqual(2);
    unsub();
    const before = ticks;
    offlineQueue.enqueue(makeMsg({ content: 'c', conversationId: 'conv-3' }));
    expect(ticks).toBe(before);
  });
});

describe('retired per-send queue', () => {
  it('removes a prompt older builds could leave in the retired send queue key', async () => {
    jest.useRealTimers();
    let left: string | undefined = 'unread';
    await jest.isolateModulesAsync(async () => {
      /* eslint-disable @typescript-eslint/no-require-imports */
      const mmkv = require('@/lib/mmkv') as typeof import('@/lib/mmkv');
      await mmkv.initMmkvEncryption();
      mmkv.storage.set('agiworkforce.queue.mobile', JSON.stringify([{ value: 'left behind' }]));
      require('../services/offlineQueue');
      /* eslint-enable @typescript-eslint/no-require-imports */
      left = mmkv.storage.getString('agiworkforce.queue.mobile');
    });

    expect(left).toBeUndefined();
  });
});

describe('a turn queued as a task', () => {
  const cloud = { scope: 'cloud' as const, ownerId: 'task-owner' };
  beforeEach(() => {
    __resetCloudAccountSessionForTests();
    activateCloudAccount('task-owner');
  });

  it('keeps its work mode through a restart', () => {
    offlineQueue.enqueue(
      makeMsg({ content: 'do it as a task', provenance: cloud, workMode: 'agiwork' }),
    );
    const saved = storage.getString('offline_queue_v1')!;
    offlineQueue.clear();
    storage.set('offline_queue_v1', saved);
    offlineQueue.restoreFromStorage();

    expect(offlineQueue.getQueue()[0]).toMatchObject({
      content: 'do it as a task',
      workMode: 'agiwork',
    });
  });

  it('replays as plain chat when the stored work mode is unknown or on a Local turn', () => {
    offlineQueue.enqueue(makeMsg({ content: 'cloud turn', provenance: cloud }));
    offlineQueue.enqueue(makeMsg({ content: 'local turn' }));
    const saved = JSON.parse(storage.getString('offline_queue_v1')!) as Record<string, unknown>[];
    saved[0]!['workMode'] = 'something-else';
    saved[1]!['workMode'] = 'agiwork';
    offlineQueue.clear();
    storage.set('offline_queue_v1', JSON.stringify(saved));
    offlineQueue.restoreFromStorage();

    const restored = offlineQueue.getQueue();
    expect(restored.map((entry) => entry.content)).toEqual(['cloud turn', 'local turn']);
    expect(restored.every((entry) => entry.workMode === undefined)).toBe(true);
    const rewritten = JSON.parse(storage.getString('offline_queue_v1')!) as Record<
      string,
      unknown
    >[];
    expect(rewritten.every((entry) => entry['workMode'] === undefined)).toBe(true);
  });

  it('refuses a task on a Local turn', () => {
    expect(() => offlineQueue.enqueue(makeMsg({ workMode: 'agiwork' }))).toThrow(
      'A queued task requires Cloud scope',
    );
  });
});
