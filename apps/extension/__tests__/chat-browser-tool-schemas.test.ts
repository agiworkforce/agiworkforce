import { describe, expect, it } from 'vitest';

import {
  CHAT_AUTOFILL_TOOL,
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
});
