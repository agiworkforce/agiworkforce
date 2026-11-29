import { describe, expect, it } from 'vitest';
import type { StreamChunk } from '@agiworkforce/types';

import {
  translateOpenAIResponsesStream,
  type OpenAIResponsesStreamDiagnostics,
} from '../stream-responses';
import type {
  ResponseOutputItem,
  ResponseOutputMessagePhase,
  ResponsesStreamEvent,
} from '../responses-types';

const SENTENCE =
  'Scheduled tasks that run automatically aren’t included in your plan; Upgrade plan in Settings, under Billing, adds them.';

async function* fromArray(events: ResponsesStreamEvent[]): AsyncIterable<ResponsesStreamEvent> {
  yield* events;
}

async function run(
  events: ResponsesStreamEvent[],
): Promise<{ chunks: StreamChunk[]; diagnostics: OpenAIResponsesStreamDiagnostics[] }> {
  const chunks: StreamChunk[] = [];
  const diagnostics: OpenAIResponsesStreamDiagnostics[] = [];
  for await (const chunk of translateOpenAIResponsesStream(fromArray(events), {
    onDiagnostics: (value) => diagnostics.push(value),
  })) {
    chunks.push(chunk);
  }
  return { chunks, diagnostics };
}

function textOf(chunks: StreamChunk[]): string {
  return chunks
    .filter((chunk): chunk is Extract<StreamChunk, { type: 'text-delta' }> => {
      return chunk.type === 'text-delta';
    })
    .map((chunk) => chunk.delta)
    .join('');
}

function messageItem(
  id: string,
  text: string,
  phase?: ResponseOutputMessagePhase,
): ResponseOutputItem {
  return {
    type: 'message',
    id,
    role: 'assistant',
    status: 'completed',
    ...(phase ? { phase } : {}),
    content: [{ type: 'output_text', text, annotations: [] }],
  };
}

function splitDeltas(text: string, size: number): string[] {
  const parts: string[] = [];
  for (let start = 0; start < text.length; start += size)
    parts.push(text.slice(start, start + size));
  return parts;
}

/** The full event sequence the Responses API streams for one message item. */
function streamedMessage(
  outputIndex: number,
  id: string,
  text: string,
  phase?: ResponseOutputMessagePhase,
): ResponsesStreamEvent[] {
  const added: ResponseOutputItem = {
    type: 'message',
    id,
    role: 'assistant',
    status: 'in_progress',
    ...(phase ? { phase } : {}),
    content: [],
  };
  return [
    { type: 'response.output_item.added', output_index: outputIndex, item: added },
    {
      type: 'response.content_part.added',
      item_id: id,
      output_index: outputIndex,
      content_index: 0,
      part: { type: 'output_text', text: '', annotations: [] },
    },
    ...splitDeltas(text, 5).map((delta): ResponsesStreamEvent => ({
      type: 'response.output_text.delta',
      item_id: id,
      output_index: outputIndex,
      content_index: 0,
      delta,
    })),
    {
      type: 'response.output_text.done',
      item_id: id,
      output_index: outputIndex,
      content_index: 0,
      text,
    },
    {
      type: 'response.content_part.done',
      item_id: id,
      output_index: outputIndex,
      content_index: 0,
      part: { type: 'output_text', text, annotations: [] },
    },
    {
      type: 'response.output_item.done',
      output_index: outputIndex,
      item: messageItem(id, text, phase),
    },
  ];
}

function completed(output: ResponseOutputItem[], outputText?: string): ResponsesStreamEvent {
  return {
    type: 'response.completed',
    response: {
      id: 'resp_1',
      status: 'completed',
      output,
      ...(outputText !== undefined ? { output_text: outputText } : {}),
      usage: { input_tokens: 900, output_tokens: 57 },
    },
  };
}

describe('OpenAI Responses message phase', () => {
  it('shows the final answer once when a commentary item repeats it (recorded shape)', async () => {
    const { chunks, diagnostics } = await run([
      { type: 'response.created', response: { id: 'resp_1', status: 'in_progress', model: 'm' } },
      ...streamedMessage(0, 'msg_c', SENTENCE, 'commentary'),
      ...streamedMessage(1, 'msg_f', SENTENCE, 'final_answer'),
      completed(
        [
          messageItem('msg_c', SENTENCE, 'commentary'),
          messageItem('msg_f', SENTENCE, 'final_answer'),
        ],
        `${SENTENCE}${SENTENCE}`,
      ),
    ]);

    expect(textOf(chunks)).toBe(SENTENCE);
    expect(chunks.some((chunk) => chunk.type === 'thinking-delta')).toBe(false);
    expect(chunks.at(-1)).toEqual({ type: 'stop', reason: 'end_turn' });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      eventTypes: {
        'response.output_item.added': 2,
        'response.content_part.added': 2,
        'response.output_text.done': 2,
        'response.output_item.done': 2,
        'response.completed': 1,
      },
      finalOutputItemTypes: { message: 2 },
      messagePhases: { commentary: 1, final_answer: 1 },
      finalMessagePhases: { commentary: 1, final_answer: 1 },
      commentary: { shownAsText: 0, dropped: 1 },
      emitted: { text: true, functionCall: false },
    });
    expect(JSON.stringify(diagnostics)).not.toContain('Scheduled');
  });

  it('does not let the aggregate output_text re-add withheld commentary', async () => {
    const preamble = 'Checking your plan. ';
    const answer = 'Scheduled tasks are not in your plan.';
    const { chunks } = await run([
      ...streamedMessage(0, 'msg_c', preamble, 'commentary'),
      ...streamedMessage(1, 'msg_f', answer, 'final_answer'),
      completed(
        [
          messageItem('msg_c', preamble, 'commentary'),
          messageItem('msg_f', answer, 'final_answer'),
        ],
        `${preamble}${answer}`,
      ),
    ]);

    expect(textOf(chunks)).toBe(answer);
  });

  it('recovers a completed-only response without showing its commentary', async () => {
    const { chunks, diagnostics } = await run([
      completed(
        [
          messageItem('msg_c', SENTENCE, 'commentary'),
          messageItem('msg_f', SENTENCE, 'final_answer'),
        ],
        `${SENTENCE}${SENTENCE}`,
      ),
    ]);

    expect(textOf(chunks)).toBe(SENTENCE);
    expect(chunks.at(-1)).toEqual({ type: 'stop', reason: 'end_turn' });
    expect(diagnostics[0]).toMatchObject({ commentary: { shownAsText: 0, dropped: 1 } });
  });

  it('shows commentary as text before a function call so it becomes a pre-tool note', async () => {
    const preamble = 'Let me look that up.';
    const call: ResponseOutputItem = {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name: 'lookup',
      arguments: '{"q":"plan"}',
      status: 'completed',
    };
    const { chunks, diagnostics } = await run([
      ...streamedMessage(0, 'msg_c', preamble, 'commentary'),
      {
        type: 'response.output_item.added',
        output_index: 1,
        item: { ...call, arguments: '', status: 'in_progress' },
      },
      {
        type: 'response.function_call_arguments.delta',
        item_id: 'fc_1',
        output_index: 1,
        delta: '{"q":"plan"}',
      },
      {
        type: 'response.function_call_arguments.done',
        item_id: 'fc_1',
        output_index: 1,
        arguments: '{"q":"plan"}',
      },
      { type: 'response.output_item.done', output_index: 1, item: call },
      completed([messageItem('msg_c', preamble, 'commentary'), call], preamble),
    ]);

    expect(chunks).toEqual([
      { type: 'text-delta', delta: preamble },
      { type: 'tool-use-start', toolUseId: 'call_1', name: 'lookup' },
      { type: 'tool-use-delta', toolUseId: 'call_1', deltaJson: '{"q":"plan"}' },
      { type: 'tool-use-end', toolUseId: 'call_1' },
      { type: 'usage', inputTokens: 900, outputTokens: 57 },
      { type: 'stop', reason: 'tool_use' },
    ]);
    expect(diagnostics[0]).toMatchObject({ commentary: { shownAsText: 1, dropped: 0 } });
  });

  it('shows commentary as text when the response completes without a final answer', async () => {
    const { chunks } = await run([
      ...streamedMessage(0, 'msg_c', SENTENCE, 'commentary'),
      completed([messageItem('msg_c', SENTENCE, 'commentary')], SENTENCE),
    ]);

    expect(textOf(chunks)).toBe(SENTENCE);
    expect(chunks.at(-1)).toEqual({ type: 'stop', reason: 'end_turn' });
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(false);
  });

  it('shows commentary as text when the response is cut off before a final answer', async () => {
    const { chunks } = await run([
      ...streamedMessage(0, 'msg_c', SENTENCE, 'commentary'),
      {
        type: 'response.incomplete',
        response: { id: 'resp_1', incomplete_details: { reason: 'max_output_tokens' } },
      },
    ]);

    expect(textOf(chunks)).toBe(SENTENCE);
    expect(chunks.at(-1)).toEqual({ type: 'stop', reason: 'max_tokens' });
  });

  it('shows commentary as text before the error when the stream ends without a terminal event', async () => {
    const { chunks } = await run(streamedMessage(0, 'msg_c', SENTENCE, 'commentary'));

    expect(textOf(chunks)).toBe(SENTENCE);
    expect(chunks.slice(-2)).toEqual([
      expect.objectContaining({ type: 'error', code: 'incomplete_stream' }),
      { type: 'stop', reason: 'error' },
    ]);
  });

  it('leaves a single unlabeled message unchanged', async () => {
    const { chunks, diagnostics } = await run([
      ...streamedMessage(0, 'msg_1', SENTENCE),
      completed([messageItem('msg_1', SENTENCE)], SENTENCE),
    ]);

    expect(chunks).toEqual([
      ...splitDeltas(SENTENCE, 5).map((delta) => ({ type: 'text-delta', delta })),
      { type: 'usage', inputTokens: 900, outputTokens: 57 },
      { type: 'stop', reason: 'end_turn' },
    ]);
    expect(diagnostics[0]).toMatchObject({
      messagePhases: { unlabeled: 1 },
      finalMessagePhases: { unlabeled: 1 },
    });
    expect(diagnostics[0]).not.toHaveProperty('commentary');
  });

  it('still shows two unlabeled messages in full, since nothing marks either as commentary', async () => {
    const { chunks, diagnostics } = await run([
      ...streamedMessage(0, 'msg_1', SENTENCE),
      ...streamedMessage(1, 'msg_2', SENTENCE),
      completed(
        [messageItem('msg_1', SENTENCE), messageItem('msg_2', SENTENCE)],
        `${SENTENCE}${SENTENCE}`,
      ),
    ]);

    expect(textOf(chunks)).toBe(`${SENTENCE}${SENTENCE}`);
    expect(diagnostics[0]).toMatchObject({ messagePhases: { unlabeled: 2 } });
  });
});
