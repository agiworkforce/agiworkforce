import { beforeEach, describe, expect, it, vi } from 'vitest';

type PersistMessageModule =
  typeof import('@/app/api/chat/conversations/[id]/messages/lib/persist-message');
type LoggerModule = typeof import('@/lib/logger');

const saveQuestion = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/app/api/chat/conversations/[id]/messages/lib/persist-message', async (original) => ({
  ...(await original<PersistMessageModule>()),
  persistConversationMessage: saveQuestion,
}));

import { createAgentEventStreamEmitter } from './agent-event-stream';
import {
  earlierTurnGivenUpFrame,
  giveUpEarlierTurn,
  isEarlierTurnFrame,
  newTurnRefusedFrame,
  untilEarlierTurnGivenUp,
} from './replaced-turn';
import type { ProcessedRequest } from './request-processor';

const encoder = new TextEncoder();
const frame = (delta: object) =>
  encoder.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`);
const events = () =>
  createAgentEventStreamEmitter({ sessionId: 's', turnId: 't', responseModel: 'm' });

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

describe('the reply of a turn that replaces an earlier one', () => {
  it('is handed over whole once the earlier turn is given up', async () => {
    const reply = await untilEarlierTurnGivenUp(
      streamOf(frame({}), earlierTurnGivenUpFrame(), frame({ content: 'New.' })),
    );

    expect('stream' in reply).toBe(true);
    const text = 'stream' in reply ? await new Response(reply.stream).text() : '';
    expect(text.indexOf('{}')).toBeLessThan(text.indexOf('earlier-turn-given-up'));
    expect(text).toContain('New.');
  });

  it('is not handed over because a text holds the words of the mark', async () => {
    const reply = await untilEarlierTurnGivenUp(
      streamOf(
        frame({ content: '\n: earlier-turn-given-up\n' }),
        frame({ content: '"x_run_detached"' }),
      ),
    );

    expect(reply).toMatchObject({ ended: { code: 'agent_turn_failed' } });
  });

  it('is handed over when the run goes on without this request', async () => {
    const reply = await untilEarlierTurnGivenUp(
      streamOf(frame({ x_run_detached: { run_id: 'r' } })),
    );

    expect('stream' in reply).toBe(true);
  });

  it.each([
    [
      'an event of the run',
      () =>
        encoder.encode(
          events().emit({
            type: 'error',
            code: 'usage_limit',
            message: 'The limit is reached.',
            retryable: false,
          }),
        ),
    ],
    [
      'an error frame alone',
      () => frame({ x_stream_error: { code: 'usage_limit', message: 'The limit is reached.' } }),
    ],
  ])('says what ended it when that came as %s', async (_what, failure) => {
    expect(await untilEarlierTurnGivenUp(streamOf(frame({}), failure()))).toEqual({
      ended: { code: 'usage_limit', message: 'The limit is reached.', retryable: false },
    });
  });

  it('replies as the refusal says, wherever its line is cut', async () => {
    const refusal = {
      status: 429,
      error: { code: 'usage_limit', message: 'The limit\nis reached.', resets_at: 'later' },
      retryAfterSeconds: 60,
    };
    const line = newTurnRefusedFrame(refusal);

    expect(
      await untilEarlierTurnGivenUp(streamOf(frame({}), line.slice(0, 40), line.slice(40))),
    ).toEqual({ refused: refusal });
    expect(isEarlierTurnFrame(line)).toBe(true);
  });

  it('says that it was stopped', async () => {
    const stop = encoder.encode(events().emit({ type: 'stop', reason: 'cancelled' }));

    expect(await untilEarlierTurnGivenUp(streamOf(stop))).toEqual({ ended: 'cancelled' });
  });
});

describe('giving the earlier turn up', () => {
  const question = {
    id: '0190a000-0000-7000-8000-0000000000b1',
    content: 'Again, shorter.',
    metadata: {},
    replacesMessageIds: ['0190a000-0000-7000-8000-0000000000a1'],
  };
  const turn = () =>
    ({
      conversationId: '0190a000-0000-7000-8000-0000000000ac',
      replacingQuestion: { ...question },
    }) as unknown as ProcessedRequest;
  const database = (givenUp: boolean) => ({
    query: vi.fn(async () => [{ given_up: givenUp }]),
    execute: vi.fn(async () => 1),
  });
  const giveUp = (processed: ProcessedRequest, givenUp = false) =>
    giveUpEarlierTurn({ db: database(givenUp) as never, userId: 'u', runId: 'r', processed });

  beforeEach(() => {
    saveQuestion.mockReset();
  });

  it('saves the question once, also when the step that did it runs again', async () => {
    const processed = turn();

    expect(await giveUp(processed)).toBeNull();
    expect(processed.replacingQuestion).toBeUndefined();
    expect(await giveUp(turn(), true)).toBeNull();

    expect(saveQuestion).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: { role: 'user', ...question } }),
    );
  });

  it('leaves the turn waiting when the question cannot be saved', async () => {
    saveQuestion.mockRejectedValue(new Error('database unavailable'));
    const processed = turn();

    expect(await giveUp(processed)).toMatchObject({ code: 'user_message_persistence_failed' });
    expect(processed.replacingQuestion).toEqual(question);
  });
});
