import { describe, expect, it } from 'vitest';
import type { StreamChunk } from '@agiworkforce/types';
import {
  OpenAIWireAssembler,
  assembleOpenAIWireResponse,
  openAIWireRequestToChatRequest,
  paragraphBreakBetween,
  replayableStepBlocks,
} from '../openai-wire-compat';
import { SYSTEM_PROMPT_CACHE_BOUNDARY } from '../system-prompt-cache-boundary';

const NOW = () => 1_750_000_000_000;
const FIXTURE_MODEL_ID = 'fixture-wire-model';

describe('openAIWireRequestToChatRequest', () => {
  it('keeps a system message sent mid-conversation out of the cached system prefix', () => {
    const history = [
      { role: 'system' as const, content: 'agent prompt' },
      { role: 'user' as const, content: 'explain' },
      { role: 'assistant' as const, content: 'a task CLI' },
    ];
    const without = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [...history, { role: 'user', content: 'fix it' }],
    });
    const withLater = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        ...history,
        { role: 'system', content: '<attached_files/>' },
        { role: 'user', content: 'fix it' },
      ],
    });

    expect(without.system).toBe('agent prompt');
    expect(withLater.system).toBe(`agent prompt${SYSTEM_PROMPT_CACHE_BOUNDARY}<attached_files/>`);
    expect(withLater.messages).toEqual(without.messages);
  });

  it('extracts system, maps tools and tool_choice, carries sampling params', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        { role: 'system', content: 'be terse' },
        { role: 'user', content: 'hi' },
      ],
      temperature: 0.3,
      max_tokens: 512,
      top_p: 0.9,
      stop: ['END'],
      tools: [
        {
          type: 'function',
          function: { name: 'search', description: 'find', parameters: { type: 'object' } },
        },
      ],
      tool_choice: 'required',
    });

    expect(req.system).toBe('be terse');
    expect(req.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(req.tools).toEqual([
      { name: 'search', description: 'find', inputSchema: { type: 'object' } },
    ]);
    expect(req.toolChoice).toBe('required');
    expect(req.maxOutputTokens).toBe(512);
    expect(req.temperature).toBe(0.3);
    expect(req.topP).toBe(0.9);
    expect(req.stopSequences).toEqual(['END']);
  });

  it('maps assistant tool_calls to tool_use blocks and tool messages to tool_result', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        { role: 'user', content: 'weather?' },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'weather', arguments: '{"city":"paris"}' },
            },
          ],
        },
        { role: 'tool', tool_call_id: 'call_1', content: 'sunny' },
      ],
    });

    expect(req.messages[1]).toEqual({
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'call_1', name: 'weather', input: { city: 'paris' } }],
    });
    expect(req.messages[2]).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', toolUseId: 'call_1', content: 'sunny' }],
    });
  });

  it('converts image_url parts (data URLs and https) into image blocks', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'what is this?' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } },
            { type: 'image_url', image_url: { url: 'https://example.com/a.png' } },
          ],
        },
      ],
    });

    expect(req.messages[0]?.content).toEqual([
      { type: 'text', text: 'what is this?' },
      { type: 'image', source: { type: 'base64', mediaType: 'image/png', data: 'QUJD' } },
      { type: 'image', source: { type: 'url', url: 'https://example.com/a.png' } },
    ]);
  });

  it('converts hydrated wire files into canonical file blocks', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Summarize this' },
            {
              type: 'file',
              file: {
                filename: 'brief.pdf',
                mime_type: 'application/pdf',
                file_data: 'data:application/pdf;base64,JVBERg==',
              },
            },
          ],
        },
      ],
    });

    expect(req.messages[0]?.content).toEqual([
      { type: 'text', text: 'Summarize this' },
      {
        type: 'file',
        filename: 'brief.pdf',
        source: { type: 'base64', mediaType: 'application/pdf', data: 'JVBERg==' },
      },
    ]);
  });

  it('keeps unparseable tool arguments as __raw instead of throwing', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        {
          role: 'assistant',
          content: '',
          tool_calls: [{ id: 'c1', function: { name: 'run', arguments: '{broken' } }],
        },
      ],
    });
    expect(req.messages[0]?.content).toEqual([
      { type: 'tool_use', id: 'c1', name: 'run', input: { __raw: '{broken' } },
    ]);
  });
});

describe('OpenAIWireAssembler streaming', () => {
  it('emits text deltas, tool-call frames, and the finish chunk', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      id: 'chatcmpl-x',
    });

    const text = assembler.sseChunk({ type: 'text-delta', delta: 'Hel' });
    expect(text).toMatchObject({
      id: 'chatcmpl-x',
      object: 'chat.completion.chunk',
      model: FIXTURE_MODEL_ID,
      choices: [{ index: 0, delta: { content: 'Hel' }, finish_reason: null }],
    });

    const start = assembler.sseChunk({ type: 'tool-use-start', toolUseId: 'tu_1', name: 'search' });
    expect(start?.['choices']).toEqual([
      {
        index: 0,
        delta: {
          tool_calls: [
            { index: 0, id: 'tu_1', type: 'function', function: { name: 'search', arguments: '' } },
          ],
        },
        finish_reason: null,
      },
    ]);

    const delta = assembler.sseChunk({
      type: 'tool-use-delta',
      toolUseId: 'tu_1',
      deltaJson: '{"q":',
    });
    expect(delta?.['choices']).toEqual([
      {
        index: 0,
        delta: { tool_calls: [{ index: 0, function: { arguments: '{"q":' } }] },
        finish_reason: null,
      },
    ]);

    expect(assembler.sseChunk({ type: 'tool-use-end', toolUseId: 'tu_1' })).toBeNull();
    expect(assembler.sseChunk({ type: 'usage', inputTokens: 10, outputTokens: 4 })).toBeNull();

    const stop = assembler.sseChunk({ type: 'stop', reason: 'tool_use' });
    expect(stop?.['choices']).toEqual([{ index: 0, delta: {}, finish_reason: 'tool_calls' }]);
  });

  it('drops thinking deltas unless reasoning emission is enabled', () => {
    const silent = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    expect(silent.sseChunk({ type: 'thinking-delta', delta: 'hmm' })).toBeNull();

    const loud = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      emitReasoningContent: true,
    });
    const chunk = loud.sseChunk({ type: 'thinking-delta', delta: 'hmm' });
    expect(chunk?.['choices']).toEqual([
      { index: 0, delta: { reasoning_content: 'hmm' }, finish_reason: null },
    ]);
  });

  it('assigns increasing tool indexes per toolUseId', () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    assembler.sseChunk({ type: 'tool-use-start', toolUseId: 'a', name: 'one' });
    const second = assembler.sseChunk({ type: 'tool-use-start', toolUseId: 'b', name: 'two' });
    const calls = (
      second?.['choices'] as Array<{ delta: { tool_calls: Array<{ index: number }> } }>
    )[0]?.delta.tool_calls;
    expect(calls?.[0]?.index).toBe(1);
  });

  it('adds native search activity and source cards in openai-passthrough mode', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'openai-passthrough',
    });

    const started = assembler.sseChunks({
      type: 'server-tool-use',
      toolUseId: 'ws_1',
      name: 'web_search',
    });
    const completed = assembler.sseChunks({
      type: 'server-tool-result',
      toolUseId: 'ws_1',
      payload: {
        type: 'web_search_tool_result',
        tool_use_id: 'ws_1',
        content: [
          {
            type: 'web_search_result',
            url: 'https://developers.openai.com/api/docs/guides/tools-web-search',
            title: 'Web search | OpenAI API',
          },
        ],
      },
    });

    expect((started.at(-1) as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_tool_status: {
        type: 'server_tool_use',
        name: 'web_search',
        status: 'searching',
        tool_use_id: 'ws_1',
        status_phrase: 'Searching the web',
      },
    });
    expect((completed[0] as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_search_results: {
        type: 'web_search_tool_result',
        tool_use_id: 'ws_1',
        content: [
          {
            type: 'web_search_result',
            url: 'https://developers.openai.com/api/docs/guides/tools-web-search',
            title: 'Web search | OpenAI API',
          },
        ],
      },
    });
  });

  it('says a hosted search failed when its result list is empty for that reason', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'openai-passthrough',
    });
    const payload = { type: 'web_search_tool_result', tool_use_id: 'ws_1', content: [] };
    const chunk = { type: 'server-tool-result', toolUseId: 'ws_1', payload } as const;
    const resultOf = (sent: unknown[]) =>
      (sent.at(-1) as { choices: Array<{ delta: unknown }> }).choices[0]?.delta;

    expect(resultOf(assembler.sseChunks({ ...chunk, isError: true }))).toEqual({
      x_search_results: { ...payload, is_error: true },
    });
    expect(resultOf(assembler.sseChunks(chunk))).toEqual({ x_search_results: payload });
  });

  it('closes a native web_fetch tool call with x_tool_result once the fetch result arrives', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });

    const completed = assembler.sseChunks({
      type: 'server-tool-result',
      toolUseId: 'wf_1',
      payload: {
        type: 'web_fetch_tool_result',
        tool_use_id: 'wf_1',
        content: { type: 'web_fetch_result', url: 'https://example.com/page' },
      },
    });

    expect((completed[0] as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_tool_result: {
        tool_call_id: 'wf_1',
        name: 'web_fetch',
        content: 'Fetched https://example.com/page',
        is_error: false,
      },
    });
  });

  it('registers the page a native web_fetch read as a url_fetch source, so its [n] marker can link', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });

    const completed = assembler.sseChunks({
      type: 'server-tool-result',
      toolUseId: 'wf_3',
      payload: {
        type: 'web_fetch_tool_result',
        tool_use_id: 'wf_3',
        content: {
          type: 'web_fetch_result',
          url: 'https://www.python.org/downloads/',
          content: { type: 'document', title: 'Download Python' },
        },
      },
    });

    expect((completed[1] as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_search_results: {
        tool: 'url_fetch',
        tool_use_id: 'wf_3',
        content: [
          {
            type: 'web_search_result',
            url: 'https://www.python.org/downloads/',
            title: 'Download Python',
            encrypted_content: '',
          },
        ],
      },
    });
  });

  it('closes a native web_fetch tool call as failed for a web_fetch_tool_result_error', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });

    const completed = assembler.sseChunks({
      type: 'server-tool-result',
      toolUseId: 'wf_2',
      payload: {
        type: 'web_fetch_tool_result',
        tool_use_id: 'wf_2',
        content: { type: 'web_fetch_tool_result_error', error_code: 'url_not_accessible' },
      },
    });

    expect((completed[0] as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_tool_result: {
        tool_call_id: 'wf_2',
        name: 'web_fetch',
        content: 'Web fetch failed: url_not_accessible',
        is_error: true,
      },
    });
  });

  it('streams reasoning as inline <thinking> tags in openai-passthrough mode, same shape as legacy-web', () => {
    const contents = (events: Record<string, unknown>[]): unknown[] =>
      events.map(
        (e) =>
          (e as { choices: Array<{ delta: { content?: unknown } }> }).choices[0]?.delta.content,
      );

    for (const wireMode of ['legacy-web', 'openai-passthrough'] as const) {
      const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW, wireMode });
      const opened = assembler.sseChunks({ type: 'thinking-delta', delta: 'weighing options' });
      const answered = assembler.sseChunks({ type: 'text-delta', delta: 'Answer.' });

      expect(contents(opened).slice(-2)).toEqual(['<thinking>', 'weighing options']);
      expect(contents(answered)).toEqual(['</thinking>', 'Answer.']);
      expect(assembler.canonicalText()).toBe('Answer.');
    }
  });

  it('emits nothing for a turn without reasoning, so no empty thinking block is fabricated', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'openai-passthrough',
    });
    const events = assembler.sseChunks({ type: 'text-delta', delta: 'Direct.' });
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain('<thinking>');
    expect(serialized).not.toContain('reasoning_content');
  });

  it('forwards each citation-delta as its own x_citation event in openai-passthrough mode, exact url and title, never dropped', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'openai-passthrough',
    });

    const first = assembler.sseChunks({
      type: 'citation-delta',
      blockIndex: 2,
      payload: {
        type: 'url_citation',
        url: 'https://openai.com/index/expanding-daybreak/',
        title: 'Expanding Daybreak',
        start_index: 0,
        end_index: 10,
      },
    });
    const second = assembler.sseChunks({
      type: 'citation-delta',
      blockIndex: 2,
      payload: {
        type: 'url_citation',
        url: 'https://blog.google/products/pixel-watch-5/',
        title: 'Pixel Watch 5: Proactive assistance and advanced health tracking',
        start_index: 20,
        end_index: 30,
      },
    });

    expect((first.at(-1) as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_citation: {
        url: 'https://openai.com/index/expanding-daybreak/',
        title: 'Expanding Daybreak',
      },
    });
    expect((second.at(-1) as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_citation: {
        url: 'https://blog.google/products/pixel-watch-5/',
        title: 'Pixel Watch 5: Proactive assistance and advanced health tracking',
      },
    });
  });

  /**
   * The two providers that carry native web search, Anthropic and Google, both
   * ride legacy-web, and legacy-web used to emit a citation ONLY as Anthropic's
   * raw `citations_delta` content_block_delta, which no web client reads. So a
   * native-search turn reached the transcript with no citation at all: the
   * model's outlet names stayed italic prose, no [n] marker was ever inserted,
   * and the Sources control had nothing but the flat search-result list to
   * count, missing every outlet that was cited but not listed.
   */
  it('legacy-web: emits x_citation beside the raw citations_delta for a google url_citation', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });

    const events = assembler.sseChunks({
      type: 'citation-delta',
      blockIndex: 3,
      payload: { type: 'url_citation', url: 'https://blog.google/pixel/', title: 'blog.google' },
    });

    expect(events[0]).toEqual({
      type: 'content_block_delta',
      index: 3,
      delta: {
        type: 'citations_delta',
        citation: { type: 'url_citation', url: 'https://blog.google/pixel/', title: 'blog.google' },
      },
    });
    expect((events[1] as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_citation: { url: 'https://blog.google/pixel/', title: 'blog.google' },
    });
  });

  /**
   * Anthropic speaks its own citation kind and routinely omits the title. Both
   * used to fall through the `url_citation`-only guard, so the provider that
   * cites most often was the one whose citations never survived the wire. The
   * hostname stands in for a missing title because every consumer requires one
   * to record the citation at all.
   */
  it('legacy-web: accepts anthropic web_search_result_location and falls back to the host as title', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });

    const events = assembler.sseChunks({
      type: 'citation-delta',
      blockIndex: 0,
      payload: {
        type: 'web_search_result_location',
        cited_text: 'cats are mammals',
        url: 'https://www.reuters.com/world/story',
      },
    });

    expect((events.at(-1) as { choices: Array<{ delta: unknown }> }).choices[0]?.delta).toEqual({
      x_citation: { url: 'https://www.reuters.com/world/story', title: 'reuters.com' },
    });
  });

  it('legacy-web: emits only the raw passthrough when the citation carries no usable url', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });

    const events = assembler.sseChunks({
      type: 'citation-delta',
      blockIndex: 0,
      payload: { type: 'web_search_result_location', cited_text: 'no link' },
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'content_block_delta' });
  });

  it('drops citation-delta in the plain (default) wire mode, same as before', () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    const events = assembler.sseChunks({
      type: 'citation-delta',
      blockIndex: 0,
      payload: { type: 'url_citation', url: 'https://example.com', title: 'Example' },
    });
    expect(events).toHaveLength(0);
  });
});

describe('assembleOpenAIWireResponse (non-streaming)', () => {
  it('assembles text, tool calls, usage, and finish reason', () => {
    const chunks: StreamChunk[] = [
      { type: 'text-delta', delta: 'Hello ' },
      { type: 'text-delta', delta: 'world' },
      { type: 'tool-use-start', toolUseId: 'tu_9', name: 'lookup' },
      { type: 'tool-use-delta', toolUseId: 'tu_9', deltaJson: '{"id":1}' },
      { type: 'tool-use-end', toolUseId: 'tu_9' },
      { type: 'usage', inputTokens: 12, outputTokens: 7 },
      { type: 'stop', reason: 'tool_use' },
    ];

    const response = assembleOpenAIWireResponse(chunks, {
      model: FIXTURE_MODEL_ID,
      now: NOW,
      id: 'chatcmpl-y',
    });

    expect(response).toEqual({
      id: 'chatcmpl-y',
      object: 'chat.completion',
      created: Math.floor(NOW() / 1000),
      model: FIXTURE_MODEL_ID,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: 'Hello world',
            tool_calls: [
              {
                id: 'tu_9',
                type: 'function',
                index: 0,
                function: { name: 'lookup', arguments: '{"id":1}' },
              },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
      usage: { prompt_tokens: 12, completion_tokens: 7, total_tokens: 19 },
    });
  });

  it('null content when only tool calls, records error as stop', () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    assembler.ingest({ type: 'error', message: 'boom' });
    expect(assembler.lastError).toBe('boom');
    const response = assembler.response();
    expect((response['choices'] as Array<{ finish_reason: string }>)[0]?.finish_reason).toBe(
      'stop',
    );
    expect(
      (response['choices'] as Array<{ message: { content: null } }>)[0]?.message.content,
    ).toBeNull();
  });

  it('carries google grounding sources into search_results, same as native web_search_tool_result', () => {
    const chunks: StreamChunk[] = [
      { type: 'text-delta', delta: 'Grounded answer.' },
      {
        type: 'server-tool-result',
        toolUseId: 'gemini-grounding-1',
        payload: {
          type: 'gemini_grounding_result',
          results: [
            { type: 'web_search_result', url: 'https://example.com/a', title: 'A', position: 1 },
          ],
        },
      },
      { type: 'stop', reason: 'end_turn' },
    ];

    const response = assembleOpenAIWireResponse(chunks, {
      model: FIXTURE_MODEL_ID,
      now: NOW,
      id: 'chatcmpl-grounding',
      wireMode: 'legacy-web',
    });

    expect(response['search_results']).toEqual([
      {
        content: [
          { type: 'web_search_result', url: 'https://example.com/a', title: 'A', position: 1 },
        ],
      },
    ]);
  });

  it('forwards google citation spans beside the grounded sources on the streaming wire', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      id: 'chatcmpl-spans',
      wireMode: 'legacy-web',
    });

    const events = assembler.sseChunks({
      type: 'server-tool-result',
      toolUseId: 'gemini-grounding-1',
      payload: {
        type: 'gemini_grounding_result',
        results: [
          { type: 'web_search_result', url: 'https://example.com/a', title: 'A', position: 1 },
        ],
        citationSpans: [{ endIndex: 18, positions: [1] }],
      },
    });

    expect(
      (events[0] as { choices: Array<{ delta: { x_search_results: unknown } }> }).choices[0]?.delta
        .x_search_results,
    ).toEqual({
      content: [
        { type: 'web_search_result', url: 'https://example.com/a', title: 'A', position: 1 },
      ],
      citation_spans: [{ endIndex: 18, positions: [1] }],
    });
  });

  it('omits search_results when no grounding or web_search_tool_result payload was ingested', () => {
    const response = assembleOpenAIWireResponse(
      [
        { type: 'text-delta', delta: 'No search here.' },
        { type: 'stop', reason: 'end_turn' },
      ],
      { model: FIXTURE_MODEL_ID, now: NOW, id: 'chatcmpl-no-search', wireMode: 'legacy-web' },
    );

    expect(response['search_results']).toBeUndefined();
  });
});

describe('OpenAIWireAssembler usage forwarding (sseChunks)', () => {
  it('legacy-web: a usage StreamChunk reaches the client SSE with prompt, completion, cache read, and thoughts tokens', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      id: 'chatcmpl-usage-legacy',
      wireMode: 'legacy-web',
    });

    assembler.sseChunks({ type: 'text-delta', delta: 'answer' });
    const wireEvents = assembler.sseChunks({
      type: 'usage',
      inputTokens: 5796,
      outputTokens: 68,
      cacheReadTokens: 5620,
      reasoningTokens: 492,
    });

    expect(wireEvents).toHaveLength(1);
    const [event] = wireEvents as Array<{
      choices: Array<{ delta: Record<string, unknown>; index: number }>;
      usage: Record<string, unknown>;
    }>;
    expect(event.choices).toEqual([{ delta: {}, index: 0 }]);
    expect(event.usage).toEqual({
      prompt_tokens: 5796,
      completion_tokens: 68,
      total_tokens: 5864,
      prompt_tokens_details: { cached_tokens: 5620 },
      completion_tokens_details: { reasoning_tokens: 492 },
    });
  });

  it('legacy-web: a usage StreamChunk with no input/output tokens yet emits nothing', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      id: 'chatcmpl-usage-empty',
      wireMode: 'legacy-web',
    });

    expect(assembler.sseChunks({ type: 'usage', cacheReadTokens: 5620 })).toEqual([]);
  });
});

describe('OpenAIWireAssembler mid-stream error signaling (x_stream_error)', () => {
  const midStreamFailure: StreamChunk[] = [
    { type: 'text-delta', delta: 'partial answer' },
    { type: 'error', message: 'Anthropic API overloaded', code: '529', retryable: true },
    { type: 'stop', reason: 'error' },
  ];

  function extractErrorMarkers(wire: Record<string, unknown>[]): unknown[] {
    return wire
      .map(
        (e) =>
          (e as { choices?: Array<{ delta?: { x_stream_error?: unknown } }> }).choices?.[0]?.delta
            ?.x_stream_error,
      )
      .filter((m): m is Record<string, unknown> => m !== undefined && m !== null);
  }

  it("legacy-web: emits x_stream_error as {message,code,retryable} and a literal finish_reason:'error' (both wire-mode-agnostic AND legacy-web-specific signals present)", () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const chunk of midStreamFailure) wire.push(...assembler.sseChunks(chunk));

    expect(assembler.lastError).toBe('Anthropic API overloaded');

    const errorMarkers = extractErrorMarkers(wire);
    expect(errorMarkers).toEqual([
      { message: 'Anthropic API overloaded', code: '529', retryable: true },
    ]);

    const finishReasons = wire
      .map(
        (e) => (e as { choices?: Array<{ finish_reason?: unknown }> }).choices?.[0]?.finish_reason,
      )
      .filter((f): f is string => typeof f === 'string');
    expect(finishReasons.at(-1)).toBe('error');
  });

  it('carries a provider supplied wait and the request reference on the same frame', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const chunk of [
      { type: 'text-delta', delta: 'partial answer' },
      {
        type: 'error',
        message: 'At capacity',
        code: 'provider_rate_limited',
        retryable: true,
        retryAfterSeconds: 45,
        requestId: 'req_reference_1',
      },
      { type: 'stop', reason: 'error' },
    ] as StreamChunk[]) {
      wire.push(...assembler.sseChunks(chunk));
    }

    expect(extractErrorMarkers(wire)).toEqual([
      {
        message: 'At capacity',
        code: 'provider_rate_limited',
        retryable: true,
        retryAfterSeconds: 45,
        requestId: 'req_reference_1',
      },
    ]);
  });

  it('legacy-web: omits code/retryable from the payload when the provider adapter did not supply them', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const chunk of [
      { type: 'error' as const, message: 'connection reset' },
      { type: 'stop' as const, reason: 'error' as const },
    ]) {
      wire.push(...assembler.sseChunks(chunk));
    }
    const errorMarkers = extractErrorMarkers(wire);
    expect(errorMarkers).toEqual([{ message: 'connection reset' }]);
  });

  it('openai-passthrough: emits x_stream_error as {message,code,retryable} but NEVER an out-of-spec finish_reason (real-OpenAI byte-compat preserved)', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'openai-passthrough',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const chunk of midStreamFailure) wire.push(...assembler.sseChunks(chunk));

    expect(assembler.lastError).toBe('Anthropic API overloaded');

    const errorMarkers = extractErrorMarkers(wire);
    expect(errorMarkers).toEqual([
      { message: 'Anthropic API overloaded', code: '529', retryable: true },
    ]);

    const finishReasons = wire
      .map(
        (e) => (e as { choices?: Array<{ finish_reason?: unknown }> }).choices?.[0]?.finish_reason,
      )
      .filter((f): f is string => typeof f === 'string');
    expect(finishReasons.every((f) => f === 'stop')).toBe(true);
  });

  it('default mode: sseChunk() (singular, services/api-gateway) is UNCHANGED, no x_stream_error, matching its documented no-new-output contract for extension chunk types', () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    assembler.ingest({ type: 'text-delta', delta: 'partial' });
    const chunk = assembler.sseChunk({ type: 'error', message: 'boom' });
    expect(chunk).toEqual({
      id: expect.any(String),
      object: 'chat.completion.chunk',
      created: expect.any(Number),
      model: FIXTURE_MODEL_ID,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    });
  });
});

describe('OpenAIWireAssembler safety refusal (first-class StreamChunkStop refusal member)', () => {
  it("default mode: a 'refusal' stop reaches the wire as finish_reason 'content_filter', the OpenAI wire's own safety vocabulary, never a normal 'stop'", () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    const chunk = assembler.sseChunk({ type: 'stop', reason: 'refusal' });
    expect(
      (chunk as { choices: Array<{ finish_reason?: string }> }).choices[0]!.finish_reason,
    ).toBe('content_filter');
  });

  it("legacy-web mode: a 'refusal' stop emits the literal finish_reason 'refusal' (the legacy wire's literal-passthrough rule), never 'error' and never 'stop'", () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const c of assembler.sseChunks({ type: 'stop', reason: 'refusal' })) wire.push(c);
    const finishReasons = wire
      .map(
        (e) => (e as { choices?: Array<{ finish_reason?: unknown }> }).choices?.[0]?.finish_reason,
      )
      .filter((f): f is string => typeof f === 'string');
    expect(finishReasons).toEqual(['refusal']);
  });
});

describe('OpenAIWireAssembler paused turn (StreamChunkStop pause_turn member)', () => {
  it("default mode: a 'pause_turn' stop reaches the wire as the continuable finish_reason 'length', never a normal 'stop'", () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    const chunk = assembler.sseChunk({ type: 'stop', reason: 'pause_turn' });
    expect(
      (chunk as { choices: Array<{ finish_reason?: string }> }).choices[0]!.finish_reason,
    ).toBe('length');
  });

  it("legacy-web mode: a 'pause_turn' stop emits the literal finish_reason 'pause_turn', which the client treats as continuable", () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const c of assembler.sseChunks({ type: 'stop', reason: 'pause_turn' })) wire.push(c);
    const finishReasons = wire
      .map(
        (e) => (e as { choices?: Array<{ finish_reason?: unknown }> }).choices?.[0]?.finish_reason,
      )
      .filter((f): f is string => typeof f === 'string');
    expect(finishReasons).toEqual(['pause_turn']);
  });
});

describe('OpenAIWireAssembler canonical thinking capture (legacy-web)', () => {
  const thinkingThenToolUse: StreamChunk[] = [
    { type: 'thinking-delta', delta: 'Let me ' },
    { type: 'thinking-delta', delta: 'check the time.' },
    { type: 'thinking-delta', delta: '', signature: 'sig-abc123' },
    { type: 'text-delta', delta: 'Checking now.' },
    { type: 'tool-use-start', toolUseId: 'call_1', name: 'get_time', vendorIndex: 1 },
    { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{}' },
    { type: 'tool-use-end', toolUseId: 'call_1' },
    { type: 'stop', reason: 'tool_use' },
  ];

  it('reconstructs signed thinking blocks and tag-free text without altering the wire', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const wire: Record<string, unknown>[] = [];
    for (const chunk of thinkingThenToolUse) wire.push(...assembler.sseChunks(chunk));

    expect(assembler.canonicalThinkingBlocks()).toEqual([
      { type: 'thinking', thinking: 'Let me check the time.', signature: 'sig-abc123' },
    ]);
    expect(assembler.canonicalText()).toBe('Checking now.');

    const contents = wire
      .map(
        (e) =>
          (e as { choices?: Array<{ delta?: { content?: string } }> }).choices?.[0]?.delta?.content,
      )
      .filter((c): c is string => typeof c === 'string');
    expect(contents).toEqual([
      '<thinking>',
      'Let me ',
      'check the time.',
      '',
      '</thinking>',
      'Checking now.',
    ]);
    expect(JSON.stringify(wire)).not.toContain('sig-abc123');
  });

  it('captures multiple signed thinking blocks, delimited by their signatures', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    const chunks: StreamChunk[] = [
      { type: 'thinking-delta', delta: 'first' },
      { type: 'thinking-delta', delta: '', signature: 'sig-1' },
      { type: 'thinking-delta', delta: 'second' },
      { type: 'thinking-delta', delta: '', signature: 'sig-2' },
      { type: 'stop', reason: 'tool_use' },
    ];
    for (const chunk of chunks) assembler.ingest(chunk);
    expect(assembler.canonicalThinkingBlocks()).toEqual([
      { type: 'thinking', thinking: 'first', signature: 'sig-1' },
      { type: 'thinking', thinking: 'second', signature: 'sig-2' },
    ]);
  });

  it('omits a dangling unsigned thinking block (only signed blocks round-trip)', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'legacy-web',
      now: NOW,
    });
    assembler.ingest({ type: 'thinking-delta', delta: 'no signature here' });
    assembler.ingest({ type: 'stop', reason: 'end_turn' });
    expect(assembler.canonicalThinkingBlocks()).toEqual([]);
  });

  it('captures nothing for a non-thinking stream (behavior-identical path)', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      wireMode: 'openai-passthrough',
      now: NOW,
    });
    assembler.ingest({ type: 'text-delta', delta: 'hello' });
    assembler.ingest({ type: 'stop', reason: 'end_turn' });
    expect(assembler.canonicalThinkingBlocks()).toEqual([]);
    expect(assembler.canonicalText()).toBe('hello');
  });
});

describe('openAIWireRequestToChatRequest __canonicalThinking reconstruction', () => {
  it('prepends signed ThinkingBlocks before text and tool_use on the assistant turn', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        { role: 'user', content: 'what time is it?' },
        {
          role: 'assistant',
          content: 'Checking now.',
          tool_calls: [
            { id: 'call_1', type: 'function', function: { name: 'get_time', arguments: '{}' } },
          ],
          __canonicalThinking: [
            { type: 'thinking', thinking: 'Let me check the time.', signature: 'sig-abc123' },
          ],
        },
        { role: 'tool', tool_call_id: 'call_1', content: '12:00' },
      ],
    });

    const assistant = req.messages.find((m) => m.role === 'assistant');
    expect(assistant?.content).toEqual([
      { type: 'thinking', thinking: 'Let me check the time.', signature: 'sig-abc123' },
      { type: 'text', text: 'Checking now.' },
      { type: 'tool_use', id: 'call_1', name: 'get_time', input: {} },
    ]);
  });

  it('drops unsigned thinking blocks (an unsigned block would be rejected by Anthropic)', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        {
          role: 'assistant',
          content: 'hi',
          tool_calls: [{ id: 'c1', type: 'function', function: { name: 'f', arguments: '{}' } }],
          __canonicalThinking: [{ type: 'thinking', thinking: 'unsigned' }],
        },
      ],
    });
    const assistant = req.messages.find((m) => m.role === 'assistant');
    expect(assistant?.content).toEqual([
      { type: 'text', text: 'hi' },
      { type: 'tool_use', id: 'c1', name: 'f', input: {} },
    ]);
  });

  it('is unchanged for an assistant message without __canonicalThinking', () => {
    const req = openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        {
          role: 'assistant',
          content: 'hi',
          tool_calls: [{ id: 'c1', type: 'function', function: { name: 'f', arguments: '{}' } }],
        },
      ],
    });
    const assistant = req.messages.find((m) => m.role === 'assistant');
    expect(assistant?.content).toEqual([
      { type: 'text', text: 'hi' },
      { type: 'tool_use', id: 'c1', name: 'f', input: {} },
    ]);
  });
});

describe('OpenAIWireAssembler text around a server tool step', () => {
  const PRE_TOOL = "I'll run the search now, as you asked.";
  const POST_TOOL = "You're right that artifacts exist.";

  function streamedContent(
    assembler: OpenAIWireAssembler,
    chunks: StreamChunk[],
  ): { content: string; frames: string[] } {
    const frames = chunks.flatMap((chunk) =>
      assembler.sseChunks(chunk).flatMap((envelope) => {
        const content = (envelope as { choices?: Array<{ delta?: { content?: unknown } }> })
          .choices?.[0]?.delta?.content;
        return typeof content === 'string' ? [content] : [];
      }),
    );
    return { content: frames.join(''), frames };
  }

  function searchTurn(before: string, after: string): StreamChunk[] {
    return [
      { type: 'text-delta', delta: before },
      { type: 'server-tool-use', toolUseId: 'ws_1', name: 'web_search' },
      {
        type: 'server-tool-result',
        toolUseId: 'ws_1',
        payload: { type: 'web_search_tool_result', tool_use_id: 'ws_1', content: [] },
      },
      { type: 'text-delta', delta: after },
      { type: 'stop', reason: 'end_turn' },
    ];
  }

  it.each(['legacy-web', 'openai-passthrough'] as const)(
    'starts the post-tool text as a new paragraph on the wire and in canonical text (%s)',
    (wireMode) => {
      const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW, wireMode });
      const { content } = streamedContent(assembler, searchTurn(PRE_TOOL, POST_TOOL));

      expect(content).toBe(`${PRE_TOOL}\n\n${POST_TOOL}`);
      expect(assembler.canonicalText()).toBe(content);
    },
  );

  it('separates in the non-streaming response the same way', () => {
    const response = assembleOpenAIWireResponse(searchTurn(PRE_TOOL, POST_TOOL), {
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    }) as { choices: Array<{ message: { content: string } }> };

    expect(response.choices[0]?.message.content).toBe(`${PRE_TOOL}\n\n${POST_TOOL}`);
  });

  it('adds only the missing newlines when either side already carries one', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });
    expect(streamedContent(assembler, searchTurn(`${PRE_TOOL}\n`, POST_TOOL)).content).toBe(
      `${PRE_TOOL}\n\n${POST_TOOL}`,
    );

    const leading = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });
    expect(streamedContent(leading, searchTurn(PRE_TOOL, `\n\n${POST_TOOL}`)).content).toBe(
      `${PRE_TOOL}\n\n${POST_TOOL}`,
    );
  });

  it('inserts the break once, before the first post-tool delta, and never inside a segment', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });
    const { frames } = streamedContent(assembler, [
      { type: 'text-delta', delta: 'Line one ' },
      { type: 'text-delta', delta: 'continues.' },
      { type: 'server-tool-use', toolUseId: 'ws_1', name: 'web_search' },
      { type: 'text-delta', delta: '' },
      { type: 'text-delta', delta: 'After' },
      { type: 'text-delta', delta: ' the search.' },
    ]);

    expect(frames).toEqual(['Line one ', 'continues.', '', '\n\nAfter', ' the search.']);
  });

  it('leaves a tool step that opens the turn unseparated', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });
    const { content } = streamedContent(assembler, searchTurn('', POST_TOOL));

    expect(content).toBe(POST_TOOL);
  });

  it('does not separate consecutive text blocks that no tool step divides', () => {
    const assembler = new OpenAIWireAssembler({
      model: FIXTURE_MODEL_ID,
      now: NOW,
      wireMode: 'legacy-web',
    });
    const { content } = streamedContent(assembler, [
      { type: 'text-delta', delta: 'Sources agree ' },
      { type: 'citation-delta', blockIndex: 2, payload: { url: 'https://example.com/a' } },
      { type: 'text-delta', delta: 'on this point.' },
    ]);

    expect(content).toBe('Sources agree on this point.');
  });

  it('keeps the default OpenAI-compatible wire byte-for-byte unchanged', () => {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    const { content } = streamedContent(assembler, searchTurn(PRE_TOOL, POST_TOOL));

    expect(content).toBe(`${PRE_TOOL}${POST_TOOL}`);
  });
});

describe('paragraphBreakBetween', () => {
  it.each([
    ['Before.', 'After', '\n\n'],
    ['Before.\n', 'After', '\n'],
    ['Before.\n\n', 'After', ''],
    ['Before.  ', 'After', '\n\n'],
    ['Before.', '\nAfter', '\n'],
    ['Before.', '\n\nAfter', ''],
    ['', 'After', ''],
    ['  \n', 'After', ''],
    ['Before.', '', ''],
  ])('between %j and %j is %j', (before, after, expected) => {
    expect(paragraphBreakBetween(before, after)).toBe(expected);
  });
});

describe('a reply with reasoning between its text and its call', () => {
  // A model that writes progress updates, after a tool result: reasoning, the text it shows, a
  // progress update (a second signed thinking block), then the call.
  const RESPONSE: StreamChunk[] = [
    { type: 'thinking-delta', delta: '' },
    { type: 'thinking-delta', delta: '', signature: 'sig-reasoning' },
    { type: 'text-delta', delta: "Micro Center's pages won't load, " },
    { type: 'text-delta', delta: 'so I will search.' },
    { type: 'thinking-delta', delta: 'The fetches failed; searching instead.' },
    { type: 'thinking-delta', delta: '', signature: 'sig-progress' },
    { type: 'tool-use-start', toolUseId: 'toolu_search', name: 'web_search', vendorIndex: 3 },
    { type: 'tool-use-delta', toolUseId: 'toolu_search', deltaJson: '{"query":"m5 ultra"}' },
    { type: 'tool-use-end', toolUseId: 'toolu_search' },
    { type: 'stop', reason: 'tool_use' },
  ];
  const AS_PRODUCED = [
    { type: 'thinking', thinking: '', signature: 'sig-reasoning' },
    { type: 'text', text: "Micro Center's pages won't load, so I will search." },
    {
      type: 'thinking',
      thinking: 'The fetches failed; searching instead.',
      signature: 'sig-progress',
    },
    { type: 'tool_use', id: 'toolu_search', name: 'web_search', input: { query: 'm5 ultra' } },
  ];

  function replayedReply() {
    const assembler = new OpenAIWireAssembler({ model: FIXTURE_MODEL_ID, now: NOW });
    for (const chunk of RESPONSE) assembler.sseChunks(chunk);
    const { thinking, order } = replayableStepBlocks(
      assembler.canonicalThinkingBlocks(),
      assembler.canonicalBlockOrder(),
    );
    return openAIWireRequestToChatRequest({
      model: FIXTURE_MODEL_ID,
      messages: [
        { role: 'user', content: 'Find the Cyber Monday price.' },
        {
          role: 'assistant',
          content: assembler.canonicalText(),
          tool_calls: [
            {
              id: 'toolu_search',
              type: 'function',
              function: { name: 'web_search', arguments: '{"query":"m5 ultra"}' },
            },
          ],
          __canonicalThinking: thinking,
          __canonicalBlockOrder: order,
        },
        { role: 'tool', tool_call_id: 'toolu_search', content: 'results' },
      ],
    }).messages[1];
  }

  it('is replayed with its blocks in the order the provider produced them', () => {
    expect(replayedReply()?.content).toEqual(AS_PRODUCED);
  });
});
