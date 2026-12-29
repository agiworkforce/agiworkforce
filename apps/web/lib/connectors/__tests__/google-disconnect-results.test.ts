import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  CONNECTOR_RESULT_REMOVED_TEXT,
  checkpointMessagesWithoutResults,
  connectorResultsNotice,
  messageMetadataWithoutResults,
} from '../google-disconnect-results';

const GMAIL = new Set(['gmail']);

describe('what stays in a chat when a Google connector is disconnected', () => {
  it('drops the result and every copy of it, and keeps what was asked and written', () => {
    const draft = { to: ['a@example.test'], body: 'Written by the person' };
    const kept = messageMetadataWithoutResults(
      {
        model: 'm',
        tools: [
          {
            id: '1',
            name: 'mcp__gmail__create_draft',
            status: 'completed',
            args: draft,
            result: 'provider text',
            resultImage: 'data:image/png;base64,AA',
            inputRequests: { x: 1 },
            aFieldAddedLater: 'provider text',
          },
          { id: '2', name: 'mcp__gmail__search_threads', status: 'running', args: {} },
          { id: '3', name: 'web_search', status: 'completed', result: 'a page' },
        ],
        agentActivity: {
          status: 'done',
          entries: [
            {
              kind: 'tool',
              name: 'mcp__gmail__create_draft',
              summary: 'Draft',
              input: draft,
              output: 'provider text',
              sources: [{ url: 'https://mail.google.com/x' }],
              error: 'provider text',
            },
            { kind: 'reasoning', text: 'thinking' },
          ],
        },
      },
      GMAIL,
    );
    expect(kept).toEqual({
      model: 'm',
      tools: [
        {
          id: '1',
          name: 'mcp__gmail__create_draft',
          status: 'completed',
          args: draft,
          result: CONNECTOR_RESULT_REMOVED_TEXT,
        },
        { id: '2', name: 'mcp__gmail__search_threads', status: 'running', args: {} },
        { id: '3', name: 'web_search', status: 'completed', result: 'a page' },
      ],
      agentActivity: {
        status: 'done',
        entries: [
          { kind: 'tool', name: 'mcp__gmail__create_draft', summary: 'Draft', input: draft },
          { kind: 'reasoning', text: 'thinking' },
        ],
      },
    });
  });

  it('replaces only the tool messages that answer a call to the connector', () => {
    const messages = [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        tool_calls: [
          { id: 'a', function: { name: 'mcp__gmail__get_message' } },
          { id: 'b', function: { name: 'web_search' } },
        ],
      },
      { role: 'tool', tool_call_id: 'a', content: 'mail', __retainedToolResultReference: 'r' },
      { role: 'tool', tool_call_id: 'b', content: 'page' },
    ];
    expect(checkpointMessagesWithoutResults(messages, GMAIL)).toEqual([
      messages[0],
      messages[1],
      { role: 'tool', tool_call_id: 'a', content: CONNECTOR_RESULT_REMOVED_TEXT },
      messages[3],
    ]);
  });

  it('is said after the disconnect where the question did not say it', () => {
    expect(connectorResultsNotice('Gmail', undefined, false)).toBeNull();
    expect(connectorResultsNotice('Gmail', 'removed', true)).toBeNull();
    expect(connectorResultsNotice('Gmail', 'removed', false)).toBe(
      'What Gmail sent was removed from your chats. Your messages and the answers stay.',
    );
    expect(connectorResultsNotice('Gmail', 'pending', true)).toBe(
      'What Gmail sent is still being removed from your chats.',
    );
  });
});
