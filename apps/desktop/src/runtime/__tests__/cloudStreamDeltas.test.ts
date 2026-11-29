import { describe, it, expect } from 'vitest';
import type { StreamEvent } from '@agiworkforce/unified-chat';
import { createCloudStreamDeltaSink } from '../cloudStreamDeltas';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

function makeSink() {
  const events: StreamEvent[] = [];
  const sink = createCloudStreamDeltaSink((event) => events.push(event), 'https://cloud.example');
  return { sink, events };
}

function payload(delta: Record<string, unknown>): Record<string, unknown> {
  return { choices: [{ delta, index: 0 }], model: 'fixture-stream-model' };
}

describe('cloudStreamDeltas, every x_* delta key the wire can emit', () => {
  it('x_agent_event: validates, emits, and projects the canonical activity state', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_agent_event: {
          schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
          sessionId: 'session-1',
          turnId: 'turn-1',
          sequence: 0,
          emittedAtMs: 1_000,
          event: { type: 'lifecycle', phase: 'started' },
        },
      }),
    );

    expect(events).toContainEqual({
      type: 'agent_event',
      envelope: expect.objectContaining({ turnId: 'turn-1', sequence: 0 }),
    });
    expect(sink.getAgentActivity()).toMatchObject({
      turnId: 'turn-1',
      status: 'running',
      lastSequence: 0,
    });
  });

  it('x_agent_event: rejects malformed envelopes instead of publishing untrusted activity', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_agent_event: { schemaVersion: AGENT_EVENT_SCHEMA_VERSION, event: { type: 'lifecycle' } },
      }),
    );

    expect(events.some((event) => event.type === 'agent_event')).toBe(false);
    expect(sink.getAgentActivity()).toBeUndefined();
  });

  it('x_search_results: emits a search_results event, not silently dropped', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_search_results: {
          content: [{ type: 'web_search_result', url: 'https://a.com', title: 'A' }],
        },
      }),
    );
    expect(events.some((e) => e.type === 'search_results')).toBe(true);
  });

  it('x_code_result: emits a code_execution_result event AND resolves the code_execution tool card', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_tool_status: { type: 'server_tool_use', name: 'code_execution', status: 'executing' },
      }),
    );
    sink.onEvent(
      payload({
        x_code_result: {
          content: [{ type: 'text', text: '<stdout>42\n</stdout><return_code>0</return_code>' }],
        },
      }),
    );
    const resultEvent = events.find((e) => e.type === 'code_execution_result');
    expect(resultEvent).toBeDefined();
    expect(resultEvent).toMatchObject({
      type: 'code_execution_result',
      result: { stdout: '42\n', returnCode: 0 },
    });
    const toolResult = events.find(
      (e) => e.type === 'tool_result' && e.toolCallId === 'status:code_execution',
    );
    expect(toolResult).toBeDefined();
  });

  it('x_research_status: emits a research_status event, not silently dropped', () => {
    const { sink, events } = makeSink();
    sink.onEvent(payload({ x_research_status: { phase: 'searching', searches: 2 } }));
    const statusEvent = events.find((e) => e.type === 'research_status');
    expect(statusEvent).toBeDefined();
    expect(statusEvent).toMatchObject({ type: 'research_status', status: { phase: 'searching' } });
  });

  it('x_stream_error: captured as {message,code,retryable} via getStreamError(), not silently dropped', () => {
    const { sink } = makeSink();
    sink.onEvent(
      payload({
        x_stream_error: { message: 'Anthropic API overloaded', code: '529', retryable: true },
      }),
    );
    expect(sink.getStreamError()).toEqual({
      message: 'Anthropic API overloaded',
      code: '529',
      retryable: true,
    });
  });

  it('x_stream_error: accepts a bare string defensively (wraps it as {message})', () => {
    const { sink } = makeSink();
    sink.onEvent(payload({ x_stream_error: 'rate limited' }));
    expect(sink.getStreamError()).toEqual({ message: 'rate limited' });
  });

  it('x_stream_error: keeps the wait and the reference that ride the same frame', () => {
    const { sink } = makeSink();
    sink.onEvent(
      payload({
        x_stream_error: {
          message: 'This model is overloaded right now. Try again in about 2 minutes.',
          code: 'provider_overloaded',
          retryable: true,
          retryAfterSeconds: 120,
          requestId: 'req_desktop_overload',
        },
      }),
    );
    const captured = {
      message: 'This model is overloaded right now. Try again in about 2 minutes.',
      code: 'provider_overloaded',
      retryable: true,
      retryAfterSeconds: 120,
      requestId: 'req_desktop_overload',
    };
    expect(sink.getStreamError()).toEqual(captured);
    expect(sink.getMessageProjection().streamError).toEqual(captured);
  });

  it('x_stream_error: states no wait and no reference the gateway did not send', () => {
    const { sink } = makeSink();
    sink.onEvent(
      payload({
        x_stream_error: {
          message: 'The model could not be reached.',
          retryAfterSeconds: 200_000,
          requestId: 42,
        },
      }),
    );
    expect(sink.getStreamError()).toEqual({ message: 'The model could not be reached.' });
  });

  it('x_tool_approval_request: emits a tool_approval_request event and registers the pending call', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_tool_approval_request: {
          tool_call_id: 'tc_1',
          name: 'gmail_send',
          args: { to: 'a@b.com' },
        },
      }),
    );
    expect(events.some((e) => e.type === 'tool_approval_request')).toBe(true);
    expect(sink.getPendingApprovalCalls()).toEqual([
      { toolCallId: 'tc_1', name: 'gmail_send', args: { to: 'a@b.com' } },
    ]);
    expect(sink.isSuspended()).toBe(true);
  });

  it('x_tool_input_request: suspends the turn and keeps the renderable prompts', () => {
    const { sink } = makeSink();
    sink.onEvent(
      payload({
        x_tool_input_request: {
          tool_call_id: 'tc_in',
          name: 'github_create_issue',
          input_requests: {
            repo: {
              method: 'elicitation/create',
              params: {
                message: 'Which repository?',
                requestedSchema: {
                  type: 'object',
                  properties: { repo: { type: 'string' } },
                  required: ['repo'],
                },
              },
            },
          },
        },
      }),
    );
    expect(sink.isSuspended()).toBe(true);
    const [request] = sink.getPendingInputRequests();
    expect(request?.toolCallId).toBe('tc_in');
    expect(request?.name).toBe('github_create_issue');
    expect(request?.prompts[0]).toMatchObject({ key: 'repo', mode: 'form' });
    expect(sink.getMessageProjection().toolCalls?.[0]).toMatchObject({
      id: 'tc_in',
      status: 'pending',
    });
  });

  it('x_tool_input_request: ignores a request the shared contract cannot render', () => {
    const { sink } = makeSink();
    sink.onEvent(
      payload({
        x_tool_input_request: {
          tool_call_id: 'tc_bad',
          name: 'tool',
          input_requests: {
            a: {
              method: 'elicitation/create',
              params: { mode: 'url', message: 'x', url: 'http://plain.example' },
            },
          },
        },
      }),
    );
    expect(sink.isSuspended()).toBe(false);
    expect(sink.getPendingInputRequests()).toEqual([]);
  });

  it('x_tool_result: emits a tool_result event, not silently dropped', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_tool_result: {
          tool_call_id: 'tc_2',
          name: 'gmail_send',
          content: 'sent',
          is_error: false,
        },
      }),
    );
    const toolResult = events.find((e) => e.type === 'tool_result' && e.toolCallId === 'tc_2');
    expect(toolResult).toBeDefined();
  });

  it('x_tool_status: keys parallel calls of one tool by the call id, as their results are', () => {
    const { sink, events } = makeSink();
    for (const [id, query] of [
      ['call_a', 'capacity 2024'],
      ['call_b', 'top states'],
    ] as const) {
      sink.onEvent(
        payload({
          x_tool_status: {
            type: 'mcp_tool_use',
            name: 'web_search',
            tool_call_id: id,
            status: 'running',
            args: { query },
          },
        }),
      );
    }
    sink.onEvent(
      payload({
        x_tool_status: {
          type: 'mcp_tool_use',
          name: 'web_search',
          tool_call_id: 'call_b',
          status: 'completed',
        },
      }),
    );
    sink.onEvent(
      payload({
        x_tool_result: {
          tool_call_id: 'call_b',
          name: 'web_search',
          content: 'CA, TX, AZ',
          is_error: false,
        },
      }),
    );
    const calls = events.filter((e) => e.type === 'tool_call');
    expect(calls.map((e) => (e as { toolCall: { id: string } }).toolCall.id)).toEqual([
      'call_a',
      'call_b',
    ]);
    const results = events.filter((e) => e.type === 'tool_result');
    expect(results.every((e) => (e as { toolCallId: string }).toolCallId === 'call_b')).toBe(true);
    expect(results.at(-1)).toEqual(
      expect.objectContaining({ toolCallId: 'call_b', result: 'CA, TX, AZ' }),
    );
  });

  it('x_tool_status: emits a tool_call event for a running MCP tool, not silently dropped', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({ x_tool_status: { type: 'mcp_tool_use', name: 'gmail_send', status: 'running' } }),
    );
    expect(events.some((e) => e.type === 'tool_call')).toBe(true);
  });

  it('x_generated_files: emits a generated_files event, not silently dropped', () => {
    const { sink, events } = makeSink();
    sink.onEvent(
      payload({
        x_generated_files: {
          files: [
            {
              id: 'gf-1',
              file_name: 'report.pdf',
              mime_type: 'application/pdf',
              uri: '/api/files/gf-1',
              byte_count: 2048,
              kind: 'pdf',
            },
          ],
        },
      }),
    );
    expect(events.some((e) => e.type === 'generated_files')).toBe(true);
  });
});
