import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { EmptyStreamError } from '@agiworkforce/provider-runtime';
import type { StreamChunk } from '@agiworkforce/types';

import { translateAnthropicStream } from '../stream';

type Event = Anthropic.MessageStreamEvent;

async function* fromArray(events: Event[]): AsyncIterable<Event> {
  for (const event of events) yield event;
}

async function collect(
  stream: AsyncIterable<StreamChunk>,
): Promise<{ chunks: StreamChunk[]; error: unknown }> {
  const chunks: StreamChunk[] = [];
  let error: unknown = null;
  try {
    for await (const item of stream) chunks.push(item);
  } catch (caught) {
    error = caught;
  }
  return { chunks, error };
}

const MESSAGE_START = {
  type: 'message_start',
  message: { usage: { input_tokens: 12 } },
} as unknown as Event;

function textDelta(text: string): Event {
  return {
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text },
  } as unknown as Event;
}

describe('translateAnthropicStream, a stream that ends without a stop reason', () => {
  it('reports an interruption instead of a finished turn', async () => {
    const { chunks, error } = await collect(
      translateAnthropicStream(fromArray([MESSAGE_START, textDelta('Half an ans')])),
    );

    expect(error).toBeInstanceOf(EmptyStreamError);
    expect((error as EmptyStreamError).variant).toBe('started_but_no_completion');
    expect(chunks.filter((c) => c.type === 'stop')).toEqual([]);
  });

  it('keeps the text the upstream did send before it went away', async () => {
    const { chunks } = await collect(
      translateAnthropicStream(fromArray([MESSAGE_START, textDelta('Half an ans')])),
    );

    expect(
      chunks
        .filter((c): c is Extract<StreamChunk, { type: 'text-delta' }> => c.type === 'text-delta')
        .map((c) => c.delta),
    ).toEqual(['Half an ans']);
  });

  it('separates a stream that carried nothing at all from one cut off mid-answer', async () => {
    const { error } = await collect(translateAnthropicStream(fromArray([])));

    expect(error).toBeInstanceOf(EmptyStreamError);
    expect((error as EmptyStreamError).variant).toBe('no_message_start');
  });

  it('reports an interruption when the turn closes with message_stop but no stop reason', async () => {
    const { error } = await collect(
      translateAnthropicStream(
        fromArray([MESSAGE_START, textDelta('Half'), { type: 'message_stop' } as unknown as Event]),
      ),
    );

    expect(error).toBeInstanceOf(EmptyStreamError);
  });

  it('leaves a turn the upstream closed properly alone', async () => {
    const { chunks, error } = await collect(
      translateAnthropicStream(
        fromArray([
          MESSAGE_START,
          textDelta('Answer.'),
          {
            type: 'message_delta',
            delta: { stop_reason: 'end_turn' },
            usage: { output_tokens: 3 },
          } as unknown as Event,
          { type: 'message_stop' } as unknown as Event,
        ]),
      ),
    );

    expect(error).toBeNull();
    expect(chunks[chunks.length - 1]).toEqual({ type: 'stop', reason: 'end_turn' });
  });

  it('does not report an interruption when the consumer stops reading early', async () => {
    const stream = translateAnthropicStream(
      fromArray([MESSAGE_START, textDelta('One'), textDelta('Two')]),
    );
    const seen: StreamChunk[] = [];
    let error: unknown = null;
    try {
      for await (const chunk of stream) {
        seen.push(chunk);
        break;
      }
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeNull();
    expect(seen).toHaveLength(1);
  });
});

describe('translateAnthropicStream, usage of a turn that did not finish', () => {
  async function* abortedAfter(events: Event[]): AsyncIterable<Event> {
    for (const event of events) yield event;
    throw Object.assign(new Error('Request was aborted.'), {
      name: 'AbortError',
    });
  }

  function usageChunks(chunks: StreamChunk[]): StreamChunk[] {
    return chunks.filter((chunk) => chunk.type === 'usage');
  }

  it('reports no usage for a stopped turn, even after text streamed', async () => {
    const { chunks, error } = await collect(
      translateAnthropicStream(abortedAfter([MESSAGE_START, textDelta('Half an ans')])),
    );

    expect((error as Error).message).toBe('Request was aborted.');
    expect(usageChunks(chunks)).toEqual([]);
  });

  it('reports no usage for a failed turn that streamed nothing', async () => {
    const { chunks, error } = await collect(
      translateAnthropicStream(abortedAfter([MESSAGE_START])),
    );

    expect(error).toBeInstanceOf(Error);
    expect(usageChunks(chunks)).toEqual([]);
  });

  it('reports no usage for a stream that was cut off before a stop reason', async () => {
    const { chunks, error } = await collect(
      translateAnthropicStream(fromArray([MESSAGE_START, textDelta('Half an ans')])),
    );

    expect(error).toBeInstanceOf(EmptyStreamError);
    expect(usageChunks(chunks)).toEqual([]);
  });

  const CACHED_START = {
    type: 'message_start',
    message: {
      usage: {
        input_tokens: 12,
        cache_read_input_tokens: 40_000,
        cache_creation_input_tokens: 9_000,
        cache_creation: { ephemeral_1h_input_tokens: 5_000 },
      },
    },
  } as unknown as Event;

  it('names the prompt counts the turn opened with, ahead of what it wrote', async () => {
    const { chunks } = await collect(
      translateAnthropicStream(abortedAfter([CACHED_START, textDelta('Half'), textDelta(' an')])),
    );

    expect(chunks).toEqual([
      {
        type: 'response-meta',
        openingUsage: {
          inputTokens: 12,
          cacheReadTokens: 40_000,
          cacheWriteTokens: 9_000,
          cacheWrite1hTokens: 5_000,
        },
      },
      { type: 'text-delta', delta: 'Half' },
      { type: 'text-delta', delta: ' an' },
    ]);
  });

  it('keeps a failure ahead of any output the first thing the caller sees', async () => {
    const { chunks } = await collect(translateAnthropicStream(abortedAfter([CACHED_START])));

    expect(chunks).toEqual([]);
  });

  it('reports nothing when the stream stopped before the provider measured anything', async () => {
    const { chunks } = await collect(translateAnthropicStream(abortedAfter([])));

    expect(usageChunks(chunks)).toEqual([]);
  });
});
