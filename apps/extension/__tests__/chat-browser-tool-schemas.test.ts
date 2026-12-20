import { describe, expect, it } from 'vitest';

import {
  CHAT_AUTOFILL_TOOL,
  CHAT_READ_PAGE_TOOL,
  chatBrowserToolDefinitions,
  parseChatBrowserToolCall,
} from '../src/features/computer-use/chatBrowserTools';

describe('chat browser tool schemas', () => {
  it('keeps every schema free of top-level oneOf, anyOf and allOf', () => {
    // Anthropic refuses a request whose tool schema has them at the top level.
    for (const tool of chatBrowserToolDefinitions('act', true)) {
      const parameters = tool.function.parameters as Record<string, unknown>;
      expect(Object.keys(parameters)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(oneOf|anyOf|allOf)$/)]),
      );
    }
  });

  it('refuses an autofill call that names neither a profile nor fields', () => {
    expect(
      parseChatBrowserToolCall({
        id: 'call-1',
        function: { name: CHAT_AUTOFILL_TOOL, arguments: '{"replaceExisting":true}' },
      }),
    ).toBeNull();
  });

  it('reads a page from an offset or for a phrase, and refuses anything else', () => {
    const read = (args: string) =>
      parseChatBrowserToolCall({
        id: 'call-2',
        function: { name: CHAT_READ_PAGE_TOOL, arguments: args },
      });
    expect(read('{}')).toEqual({ kind: 'read_page', toolCallId: 'call-2' });
    expect(read('{"start":30000}')).toEqual({
      kind: 'read_page',
      toolCallId: 'call-2',
      start: 30000,
    });
    expect(read('{"find":"  Section 2500 "}')).toEqual({
      kind: 'read_page',
      toolCallId: 'call-2',
      find: 'Section 2500',
    });
    for (const bad of [
      '{"start":-1}',
      '{"start":1.5}',
      '{"start":"10"}',
      '{"find":""}',
      `{"find":"${'x'.repeat(201)}"}`,
      '{"selector":"main"}',
      '{"start":0,"find":"x"}',
      '{"start":2000001}',
    ])
      expect(read(bad), bad).toBeNull();
  });
});
