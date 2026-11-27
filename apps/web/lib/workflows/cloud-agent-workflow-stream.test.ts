import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { projectCloudAgentWorkflowChunk } from './cloud-agent-workflow-stream';
import { AGENT_EVENT_SCHEMA_VERSION, type AgentEventEnvelope } from '@agiworkforce/types';
import { parseAgentEventDelta } from '@agiworkforce/cloud-contracts';
import { foldTurnEvidence } from '@agiworkforce/unified-chat/turn-evidence';

describe('cloud agent workflow stream projection', () => {
  it('drops legacy wire data and projects canonical public text into one replayable event', () => {
    const envelope = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: 'session-1',
      turnId: 'turn-1',
      sequence: 3,
      emittedAtMs: 1_000,
      event: { type: 'text-delta', delta: 'Visible answer' },
    };
    const chunk = new TextEncoder().encode(
      [
        `data: ${JSON.stringify({ choices: [{ delta: { content: 'legacy duplicate' } }] })}`,
        `data: ${JSON.stringify({ choices: [{ delta: { x_agent_event: envelope } }] })}`,
        '',
      ].join('\n'),
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(1);
    expect(projected[0]?.envelope).toEqual(envelope);
    expect(projected[0]?.sse).toContain('"content":"Visible answer"');
    expect(projected[0]?.sse).not.toContain('legacy duplicate');
  });

  it('keeps non-text canonical activity without inventing answer content', () => {
    const chunk = new TextEncoder().encode(
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              x_agent_event: {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'session-1',
                turnId: 'turn-1',
                sequence: 4,
                emittedAtMs: 1_100,
                event: { type: 'lifecycle', phase: 'heartbeat' },
              },
            },
          },
        ],
      })}\n\n`,
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(1);
    expect(projected[0]?.sse).not.toContain('"content"');
  });

  it('forwards a validated interactive card while leaving it out of the activity journal', () => {
    const card = {
      schemaVersion: 1,
      cardId: 'tool-map-fixture',
      kind: 'map-search.v1',
      createdAt: '2026-08-11T00:00:00.000Z',
      fallback: { headline: 'Map search', text: 'Map search: coffee near Austin' },
      producedBy: { toolCallId: 'tool-map-fixture', toolName: 'search_maps' },
      body: {
        title: 'Coffee near Austin',
        query: 'coffee near Austin',
        actions: [
          {
            provider: 'google_maps',
            label: 'Open in Google Maps',
            url: 'https://www.google.com/maps/search/?api=1&query=coffee%20near%20Austin',
          },
        ],
      },
    };
    const chunk = new TextEncoder().encode(
      `data: ${JSON.stringify({ choices: [{ delta: { x_interactive_card: { card } } }] })}\n\n`,
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(1);
    expect(projected[0]?.envelope).toBeUndefined();
    expect(projected[0]?.sse).toContain('"x_interactive_card"');
    expect(projected[0]?.sse).toContain('tool-map-fixture');
  });

  it('forwards tool status and search results deltas untouched', () => {
    const toolStatus = { type: 'mcp_tool_use', name: 'web_search', status: 'running' };
    const searchResults = { content: [{ type: 'web_search_result', url: 'https://example.com' }] };
    const chunk = new TextEncoder().encode(
      [
        `data: ${JSON.stringify({ choices: [{ delta: { x_tool_status: toolStatus } }] })}`,
        `data: ${JSON.stringify({ choices: [{ delta: { x_search_results: searchResults } }] })}`,
        '',
      ].join('\n'),
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(2);
    expect(projected[0]?.envelope).toBeUndefined();
    expect(projected[0]?.sse).toContain('"x_tool_status"');
    expect(projected[0]?.sse).toContain('web_search');
    expect(projected[1]?.sse).toContain('"x_search_results"');
    expect(projected[1]?.sse).toContain('example.com');
  });

  it('forwards unrecognized activity delta types without an allowlist entry', () => {
    const chunk = new TextEncoder().encode(
      `data: ${JSON.stringify({
        choices: [{ delta: { x_research_status: { phase: 'planning' } } }],
      })}\n\n`,
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(1);
    expect(projected[0]?.sse).toContain('"x_research_status"');
  });

  it('preserves the original interleaving of tool status and canonical agent events', () => {
    const envelope = {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: 'session-1',
      turnId: 'turn-1',
      sequence: 7,
      emittedAtMs: 2_000,
      event: { type: 'lifecycle', phase: 'heartbeat' },
    };
    const toolStatus = { type: 'mcp_tool_use', name: 'web_search', status: 'completed' };
    const chunk = new TextEncoder().encode(
      [
        `data: ${JSON.stringify({ choices: [{ delta: { x_tool_status: toolStatus } }] })}`,
        `data: ${JSON.stringify({ choices: [{ delta: { x_agent_event: envelope } }] })}`,
        '',
      ].join('\n'),
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(2);
    expect(projected[0]?.sse).toContain('"x_tool_status"');
    expect(projected[1]?.envelope).toEqual(envelope);
  });

  it('forwards the usage frame, which carries no choice', () => {
    const line = `data: ${JSON.stringify({
      choices: [],
      usage: { prompt_tokens: 598, completion_tokens: 23, total_tokens: 621 },
      model: 'fixture-model',
    })}`;

    const projected = projectCloudAgentWorkflowChunk(new TextEncoder().encode(`${line}\n\n`));

    expect(projected).toHaveLength(1);
    expect(projected[0]?.sse).toBe(`${line}\n\n`);
    expect(projected[0]?.envelope).toBeUndefined();
  });

  it('drops a content delta that carries no other forwardable key', () => {
    const chunk = new TextEncoder().encode(
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'partial token' } }] })}\n\n`,
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(0);
  });

  it('keeps how the turn ended, which arrives with an empty delta', () => {
    const chunk = new TextEncoder().encode(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`,
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);

    expect(projected).toHaveLength(1);
    expect(JSON.parse(projected[0]!.sse.slice(6))).toEqual({
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    });
  });

  it('gives the browser and the journal the same numbered sources and steps for one search turn', () => {
    const base = { schemaVersion: AGENT_EVENT_SCHEMA_VERSION, sessionId: 's-1', turnId: 't-1' };
    const sources = [
      { url: 'https://news.example/a', title: 'A', snippet: 'first', position: 1 },
      { url: 'https://news.example/b', title: 'B', snippet: 'second', position: 2 },
    ];
    const events: AgentEventEnvelope['event'][] = [
      { type: 'lifecycle', phase: 'started' },
      {
        type: 'tool-execution-start',
        toolCallId: 'call-1',
        name: 'web_search',
        category: 'web-search',
        summary: 'Searching the web',
        input: { query: 'news' },
      },
      {
        type: 'tool-execution-end',
        toolCallId: 'call-1',
        name: 'web_search',
        output: 'results',
        isError: false,
        elapsedMs: 300,
      },
      { type: 'source-list', toolCallId: 'call-1', query: 'news', sources },
      { type: 'text-delta', delta: 'Both say so. [2]' },
      { type: 'stop', reason: 'end-turn' },
    ];
    const frames = events.map((event, sequence) => ({
      choices: [
        { delta: { x_agent_event: { ...base, sequence, emittedAtMs: 1_000 + sequence, event } } },
      ],
    }));
    frames.splice(4, 0, {
      choices: [
        {
          delta: {
            x_search_results: {
              content: sources.map((source) => ({
                type: 'web_search_result',
                url: source.url,
                title: source.title,
                encrypted_content: source.snippet,
                position: source.position,
              })),
            },
          } as never,
        },
      ],
    });
    const chunk = new TextEncoder().encode(
      frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(''),
    );

    const projected = projectCloudAgentWorkflowChunk(chunk);
    const browser = projected.flatMap((entry) => {
      const payload = JSON.parse(entry.sse.slice('data: '.length)) as {
        choices?: Array<{ delta?: { x_agent_event?: unknown } }>;
      };
      const parsed = parseAgentEventDelta(payload.choices?.[0]?.delta?.x_agent_event);
      return parsed ? [parsed] : [];
    });
    const journal = projected.flatMap((entry) => {
      const parsed = parseAgentEventDelta(JSON.parse(JSON.stringify(entry.envelope ?? null)));
      return parsed ? [parsed] : [];
    });

    const live = foldTurnEvidence(browser);
    expect(foldTurnEvidence(journal)).toEqual(live);
    expect(live.searchResults).toEqual(sources);
    expect(live.agentActivity?.status).toBe('completed');
    expect(live.agentActivity?.entries.some((entry) => entry.kind === 'tool')).toBe(true);
  });
});
