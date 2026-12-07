import { describe, expect, it } from 'vitest';
import { getProviderProxyUsageParser, stoppedProviderProxyUsage } from './provider-proxy-usage';

const parser = getProviderProxyUsageParser('anthropic');
if (!parser) throw new Error('anthropic provider-proxy usage parser is not registered');

function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

describe('provider-proxy usage parser', () => {
  it('has no parser registered for an unsupported provider', () => {
    expect(getProviderProxyUsageParser('google')).toBeNull();
  });

  describe('anthropic non-streaming bodies', () => {
    it('extracts usage and model from a completed message', () => {
      expect(
        parser.parseJsonBody({
          model: 'test-anthropic-model',
          usage: {
            input_tokens: 120,
            output_tokens: 45,
            cache_read_input_tokens: 10,
            cache_creation_input_tokens: 5,
            cache_creation: { ephemeral_1h_input_tokens: 3 },
          },
        }),
      ).toEqual({
        model: 'test-anthropic-model',
        inputTokens: 120,
        outputTokens: 45,
        cacheReadTokens: 10,
        cacheWriteTokens: 5,
        cacheWrite1hTokens: 3,
      });
    });

    it('defaults missing cache fields to zero', () => {
      expect(
        parser.parseJsonBody({
          model: 'test-anthropic-model',
          usage: { input_tokens: 8, output_tokens: 2 },
        }),
      ).toEqual({
        model: 'test-anthropic-model',
        inputTokens: 8,
        outputTokens: 2,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });

    it('returns null when the body has no usage', () => {
      expect(parser.parseJsonBody({ model: 'test-anthropic-model' })).toBeNull();
      expect(parser.parseJsonBody(null)).toBeNull();
      expect(parser.parseJsonBody('not an object')).toBeNull();
    });
  });

  describe('anthropic streaming bodies', () => {
    it('combines message_start input/cache usage with message_delta output usage', () => {
      const accumulator = parser.createStreamAccumulator();
      accumulator.push(
        sseFrame('message_start', {
          type: 'message_start',
          message: {
            model: 'test-anthropic-model',
            usage: {
              input_tokens: 200,
              cache_read_input_tokens: 50,
              cache_creation_input_tokens: 20,
              cache_creation: { ephemeral_1h_input_tokens: 7 },
            },
          },
        }),
      );
      accumulator.push(
        sseFrame('content_block_delta', {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: 'hi' },
        }),
      );
      accumulator.push(
        sseFrame('message_delta', {
          type: 'message_delta',
          delta: { stop_reason: 'end_turn' },
          usage: { output_tokens: 33 },
        }),
      );

      expect(accumulator.finish()).toEqual({
        model: 'test-anthropic-model',
        inputTokens: 200,
        outputTokens: 33,
        cacheReadTokens: 50,
        cacheWriteTokens: 20,
        cacheWrite1hTokens: 7,
      });
    });

    it('handles a frame split across multiple push() calls', () => {
      const accumulator = parser.createStreamAccumulator();
      const frame = sseFrame('message_start', {
        type: 'message_start',
        message: { model: 'test-anthropic-model', usage: { input_tokens: 9 } },
      });
      accumulator.push(frame.slice(0, 10));
      accumulator.push(frame.slice(10));
      accumulator.push(
        sseFrame('message_delta', {
          type: 'message_delta',
          usage: { output_tokens: 4 },
        }),
      );

      expect(accumulator.finish()).toEqual({
        model: 'test-anthropic-model',
        inputTokens: 9,
        outputTokens: 4,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });

    it('parses a final unterminated frame at finish()', () => {
      const accumulator = parser.createStreamAccumulator();
      const frame = sseFrame('message_start', {
        type: 'message_start',
        message: { model: 'test-anthropic-model', usage: { input_tokens: 6, output_tokens: 0 } },
      });
      // No trailing blank line: the last frame in a real stream is not
      // always followed by another event before the connection closes.
      accumulator.push(frame.trimEnd());

      expect(accumulator.finish()).toEqual({
        model: 'test-anthropic-model',
        inputTokens: 6,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });

    it('returns null when no usage-bearing event was seen', () => {
      const accumulator = parser.createStreamAccumulator();
      accumulator.push(
        sseFrame('content_block_delta', {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: 'hi' },
        }),
      );
      accumulator.push('event: ping\ndata: not json\n\n');
      expect(accumulator.finish()).toBeNull();
    });
  });
});

const openaiParser = getProviderProxyUsageParser('openai');
if (!openaiParser) throw new Error('openai provider-proxy usage parser is not registered');

function rawSseData(data: unknown): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

describe('openai provider-proxy usage parser', () => {
  describe('non-streaming bodies', () => {
    it('extracts usage and model from a Responses API body', () => {
      expect(
        openaiParser.parseJsonBody({
          model: 'test-openai-model',
          usage: {
            input_tokens: 100,
            output_tokens: 40,
            input_tokens_details: { cached_tokens: 20, cache_write_tokens: 5 },
          },
        }),
      ).toEqual({
        model: 'test-openai-model',
        inputTokens: 100,
        outputTokens: 40,
        cacheReadTokens: 20,
        cacheWriteTokens: 5,
        cacheWrite1hTokens: 0,
      });
    });

    it('extracts usage and model from a Chat Completions body', () => {
      expect(
        openaiParser.parseJsonBody({
          model: 'test-openai-model',
          usage: {
            prompt_tokens: 80,
            completion_tokens: 30,
            prompt_tokens_details: { cached_tokens: 15 },
          },
        }),
      ).toEqual({
        model: 'test-openai-model',
        inputTokens: 80,
        outputTokens: 30,
        cacheReadTokens: 15,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });

    it('returns null when the body has no recognizable usage', () => {
      expect(openaiParser.parseJsonBody({ model: 'test-openai-model' })).toBeNull();
      expect(openaiParser.parseJsonBody(null)).toBeNull();
      expect(openaiParser.parseJsonBody('not an object')).toBeNull();
    });
  });

  describe('Responses API streaming', () => {
    it('takes the model from response.created and the usage from response.completed', () => {
      const accumulator = openaiParser.createStreamAccumulator();
      accumulator.push(
        rawSseData({
          type: 'response.created',
          response: { id: 'resp_1', status: 'in_progress', model: 'test-openai-model' },
        }),
      );
      accumulator.push(
        rawSseData({
          type: 'response.output_text.delta',
          item_id: 'item_1',
          output_index: 0,
          content_index: 0,
          delta: 'hi',
        }),
      );
      accumulator.push(
        rawSseData({
          type: 'response.completed',
          response: {
            id: 'resp_1',
            status: 'completed',
            usage: {
              input_tokens: 100,
              output_tokens: 40,
              input_tokens_details: { cached_tokens: 20, cache_write_tokens: 0 },
            },
          },
        }),
      );

      expect(accumulator.finish()).toEqual({
        model: 'test-openai-model',
        inputTokens: 100,
        outputTokens: 40,
        cacheReadTokens: 20,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });

    it('handles a frame split across multiple push() calls', () => {
      const accumulator = openaiParser.createStreamAccumulator();
      const created = rawSseData({
        type: 'response.created',
        response: { id: 'resp_2', status: 'in_progress', model: 'test-openai-model' },
      });
      accumulator.push(created.slice(0, 10));
      accumulator.push(created.slice(10));
      accumulator.push(
        rawSseData({
          type: 'response.completed',
          response: {
            id: 'resp_2',
            status: 'completed',
            usage: { input_tokens: 5, output_tokens: 1 },
          },
        }),
      );

      expect(accumulator.finish()).toEqual({
        model: 'test-openai-model',
        inputTokens: 5,
        outputTokens: 1,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });

    it('returns null when no usage-bearing event was seen', () => {
      const accumulator = openaiParser.createStreamAccumulator();
      accumulator.push(
        rawSseData({
          type: 'response.created',
          response: { id: 'resp_3', status: 'in_progress', model: 'test-openai-model' },
        }),
      );
      accumulator.push('data: not json\n\n');
      expect(accumulator.finish()).toBeNull();
    });
  });

  describe('Chat Completions streaming', () => {
    it('takes model and usage from the final untyped chunk, ignoring [DONE]', () => {
      const accumulator = openaiParser.createStreamAccumulator();
      accumulator.push(
        rawSseData({
          id: 'chatcmpl_1',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'test-openai-model',
          choices: [{ index: 0, delta: { role: 'assistant', content: 'hi' } }],
        }),
      );
      accumulator.push(
        rawSseData({
          id: 'chatcmpl_1',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'test-openai-model',
          choices: [],
          usage: {
            prompt_tokens: 80,
            completion_tokens: 30,
            prompt_tokens_details: { cached_tokens: 15 },
          },
        }),
      );
      accumulator.push('data: [DONE]\n\n');

      expect(accumulator.finish()).toEqual({
        model: 'test-openai-model',
        inputTokens: 80,
        outputTokens: 30,
        cacheReadTokens: 15,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      });
    });
  });
});

describe('a proxied stream the caller stops before the usage frame', () => {
  it('settles a Responses stream cut short by its output limit on the usage it reports', () => {
    const accumulator = openaiParser.createStreamAccumulator();
    accumulator.push(
      sseFrame('response.incomplete', {
        type: 'response.incomplete',
        response: {
          id: 'resp_1',
          model: 'test-openai-model',
          usage: { input_tokens: 900, output_tokens: 4_000 },
          incomplete_details: { reason: 'max_output_tokens' },
        },
      }),
    );

    expect(accumulator.finish()).toMatchObject({
      model: 'test-openai-model',
      inputTokens: 900,
      outputTokens: 4_000,
    });
  });

  it('collects the generated text, reasoning and tool arguments each stream delivered', () => {
    const anthropic = parser.createStreamAccumulator();
    anthropic.push(
      sseFrame('content_block_delta', {
        type: 'content_block_delta',
        delta: { type: 'thinking_delta', thinking: 'plan ' },
      }),
    );
    anthropic.push(
      sseFrame('content_block_delta', {
        type: 'content_block_delta',
        delta: { type: 'text_delta', text: 'answer ' },
      }),
    );
    anthropic.push(
      sseFrame('content_block_delta', {
        type: 'content_block_delta',
        delta: { type: 'input_json_delta', partial_json: '{"a":1}' },
      }),
    );
    expect(anthropic.deliveredText()).toBe('plan answer {"a":1}');

    const responses = openaiParser.createStreamAccumulator();
    responses.push(
      sseFrame('response.output_text.delta', { type: 'response.output_text.delta', delta: 'hi ' }),
    );
    responses.push(
      sseFrame('response.function_call_arguments.delta', {
        type: 'response.function_call_arguments.delta',
        delta: '{"q":"x"}',
      }),
    );
    responses.push(
      sseFrame('response.audio.delta', { type: 'response.audio.delta', delta: 'AAAA' }),
    );
    expect(responses.deliveredText()).toBe('hi {"q":"x"}');

    const chat = openaiParser.createStreamAccumulator();
    chat.push(
      rawSseData({
        choices: [
          {
            index: 0,
            delta: { content: 'yo ', tool_calls: [{ function: { arguments: '{"b":2}' } }] },
          },
        ],
      }),
    );
    expect(chat.deliveredText()).toBe('yo {"b":2}');
  });

  const metering = { estimatedPromptTokens: 2_500, reservedModel: 'test-openai-model' };
  const delivered = 'A long answer the caller already received. '.repeat(30);

  it('bills the prompt estimate and the delivered output when no usage frame arrived', () => {
    const usage = stoppedProviderProxyUsage(metering, null, delivered);

    expect(usage?.inputTokens).toBe(2_500);
    expect(usage?.outputTokens).toBeGreaterThan(0);
  });

  it('keeps the input count the stream did report and estimates only the missing output', () => {
    const usage = stoppedProviderProxyUsage(
      metering,
      {
        model: 'test-anthropic-model',
        inputTokens: 700,
        outputTokens: 0,
        cacheReadTokens: 30,
        cacheWriteTokens: 0,
        cacheWrite1hTokens: 0,
      },
      delivered,
    );

    expect(usage).toMatchObject({
      model: 'test-anthropic-model',
      inputTokens: 700,
      cacheReadTokens: 30,
    });
    expect(usage?.outputTokens).toBeGreaterThan(0);
  });

  it('keeps a reported output count larger than what reached the caller', () => {
    const reported = {
      model: 'test-openai-model',
      inputTokens: 10,
      outputTokens: 5_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
    };

    expect(stoppedProviderProxyUsage(metering, reported, delivered)).toMatchObject({
      inputTokens: 10,
      outputTokens: 5_000,
    });
  });

  it('bills the prompt estimate for a stream that ended before reporting or delivering anything', () => {
    expect(stoppedProviderProxyUsage(metering, null, '')).toMatchObject({
      inputTokens: 2_500,
      outputTokens: 0,
    });
  });
});

describe('the frame that closes a stream', () => {
  const metering = { estimatedPromptTokens: 2_500, reservedModel: 'test-anthropic-model' };

  it('does not take the message_start output placeholder as the final count when the stream is cut', () => {
    const accumulator = parser.createStreamAccumulator();
    accumulator.push(
      sseFrame('message_start', {
        type: 'message_start',
        message: {
          model: 'test-anthropic-model',
          usage: { input_tokens: 900, output_tokens: 1 },
        },
      }),
    );
    const answer = 'A long streamed answer the caller already received. '.repeat(40);
    accumulator.push(
      sseFrame('content_block_delta', {
        type: 'content_block_delta',
        delta: { type: 'text_delta', text: answer },
      }),
    );

    expect(accumulator.terminalUsageSeen()).toBe(false);
    const usage = stoppedProviderProxyUsage(
      metering,
      accumulator.finish(),
      accumulator.deliveredText(),
    );
    expect(usage.inputTokens).toBe(900);
    expect(usage.outputTokens).toBeGreaterThan(100);
  });

  it('takes every count message_delta carries, including a grown input and the searches it ran', () => {
    const accumulator = parser.createStreamAccumulator();
    accumulator.push(
      sseFrame('message_start', {
        type: 'message_start',
        message: {
          model: 'test-anthropic-model',
          usage: { input_tokens: 2_679, output_tokens: 3, cache_read_input_tokens: 0 },
        },
      }),
    );
    accumulator.push(
      sseFrame('message_delta', {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn' },
        usage: {
          input_tokens: 10_682,
          output_tokens: 510,
          cache_read_input_tokens: null,
          server_tool_use: { web_search_requests: 1 },
        },
      }),
    );
    accumulator.push(sseFrame('message_stop', { type: 'message_stop' }));

    expect(accumulator.terminalUsageSeen()).toBe(true);
    expect(accumulator.finish()).toMatchObject({
      inputTokens: 10_682,
      outputTokens: 510,
      cacheReadTokens: 0,
      webSearchRequests: 1,
    });
  });

  it('carries the served speed tier from a streamed and a non-streamed answer', () => {
    const accumulator = parser.createStreamAccumulator();
    accumulator.push(
      sseFrame('message_start', {
        type: 'message_start',
        message: { model: 'test-anthropic-model', usage: { input_tokens: 5, output_tokens: 1 } },
      }),
    );
    accumulator.push(
      sseFrame('message_delta', {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn' },
        usage: { output_tokens: 9, speed: 'fast' },
      }),
    );
    expect(accumulator.finish()?.speed).toBe('fast');
    expect(
      parser.parseJsonBody({ usage: { input_tokens: 5, output_tokens: 9, speed: 'fast' } })?.speed,
    ).toBe('fast');
  });

  it('counts the hosted searches an OpenAI response ran, not failed calls or page reads', () => {
    const output = [
      { type: 'web_search_call', id: 'ws_1', status: 'completed', action: { type: 'search' } },
      { type: 'web_search_call', id: 'ws_2', status: 'completed', action: { type: 'search' } },
      { type: 'web_search_call', id: 'ws_3', status: 'failed', action: { type: 'search' } },
      { type: 'web_search_call', id: 'ws_4', status: 'completed', action: { type: 'open_page' } },
    ];
    expect(
      openaiParser.parseJsonBody({
        model: 'test-openai-model',
        output,
        usage: { input_tokens: 10, output_tokens: 4 },
      }),
    ).toMatchObject({ webSearchRequests: 2, webFetchRequests: 1 });

    const accumulator = openaiParser.createStreamAccumulator();
    accumulator.push(rawSseData({ type: 'response.output_item.done', item: output[0] }));
    accumulator.push(
      rawSseData({
        type: 'response.completed',
        response: {
          model: 'test-openai-model',
          output,
          usage: { input_tokens: 10, output_tokens: 4 },
        },
      }),
    );
    expect(accumulator.terminalUsageSeen()).toBe(true);
    expect(accumulator.finish()).toMatchObject({ webSearchRequests: 2 });
  });

  it('reads the 12-hour cache writes an OpenAI response reports', () => {
    expect(
      openaiParser.parseJsonBody({
        usage: {
          input_tokens: 100,
          output_tokens: 1,
          input_tokens_details: {
            cached_tokens: 0,
            cache_write_tokens: 60,
            cache_write_tokens_details: { ttl_12h_tokens: 40 },
          },
        },
      }),
    ).toMatchObject({ cacheWriteTokens: 60, cacheWrite12hTokens: 40 });
  });

  it('treats an OpenAI stream as closed only at its terminal response event', () => {
    const accumulator = openaiParser.createStreamAccumulator();
    accumulator.push(
      rawSseData({ type: 'response.created', response: { model: 'test-openai-model' } }),
    );
    accumulator.push(rawSseData({ type: 'response.output_text.delta', delta: 'hi' }));
    expect(accumulator.terminalUsageSeen()).toBe(false);
    accumulator.push(
      rawSseData({
        type: 'response.failed',
        response: { model: 'test-openai-model', usage: { input_tokens: 7, output_tokens: 2 } },
      }),
    );
    expect(accumulator.terminalUsageSeen()).toBe(true);
  });
});
