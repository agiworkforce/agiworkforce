import { describe, expect, it } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';
import { translateChatRequest } from '../translate';

// The shape the hosted loop delivers a finished background task in: its own
// tool call folded into the assistant message before the person's latest
// message, its own result right after, the tool offered by the request.
const DELIVERED_TOOL = 'mcp__onedrive__search_files';
function deliveredShape(): ChatRequest['messages'] {
  return [
    { role: 'user', content: 'Earlier question.' },
    {
      role: 'assistant',
      content: [
        { type: 'text', text: 'Done earlier.' },
        {
          type: 'tool_use',
          id: 'mcp-task-1',
          name: DELIVERED_TOOL,
          input: { background_task_of: 'call-research' },
        },
      ],
    },
    {
      role: 'user',
      content: [{ type: 'tool_result', toolUseId: 'mcp-task-1', content: 'Report ready.' }],
    },
    { role: 'user', content: 'Research Acme for me.' },
  ];
}
const DELIVERED_TOOLS = [
  {
    name: DELIVERED_TOOL,
    description: 'Search files.',
    inputSchema: { type: 'object', properties: {} },
  },
];

describe('Ollama · a delivered background result', () => {
  it('the call on an assistant message, its tool message right after', () => {
    const out = translateChatRequest({
      model: 'fixture-ollama-model',
      messages: deliveredShape(),
      tools: DELIVERED_TOOLS,
    });
    const messages = out.messages as Array<{ role: string; tool_calls?: unknown[] }>;
    for (let index = 1; index < messages.length; index += 1) {
      expect(
        messages[index - 1]!.role === 'assistant' && messages[index]!.role === 'assistant',
      ).toBe(false);
    }
    const caller = messages.findIndex((message) => (message.tool_calls ?? []).length > 0);
    expect(messages[caller]?.role).toBe('assistant');
    expect(messages[caller + 1]?.role).toBe('tool');
  });
});
