import { describe, expect, it } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';
import { translateChatRequest } from '../translate';
import { ANTHROPIC_PREMIUM_MODEL_ID } from './model-fixtures';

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

// Anthropic: consecutive user turns are combined into one turn (Messages API
// reference, `messages`); a tool_use id must match ^[a-zA-Z0-9_-]+$.
describe('Anthropic · a delivered background result', () => {
  it('keeps the call in the assistant turn and its result right after it', () => {
    const out = translateChatRequest({
      model: ANTHROPIC_PREMIUM_MODEL_ID,
      messages: deliveredShape(),
      tools: DELIVERED_TOOLS,
    });
    const messages = out.messages as Array<{ role: string; content: unknown }>;
    for (let index = 1; index < messages.length; index += 1) {
      expect(
        messages[index - 1]!.role === 'assistant' && messages[index]!.role === 'assistant',
      ).toBe(false);
    }
    const caller = messages.findIndex(
      (message) =>
        Array.isArray(message.content) &&
        (message.content as Array<{ type: string; id?: string }>).some(
          (block) => block.type === 'tool_use' && block.id === 'mcp-task-1',
        ),
    );
    expect(messages[caller]?.role).toBe('assistant');
    const next = messages[caller + 1]?.content as Array<{ type: string; tool_use_id?: string }>;
    expect(next[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'mcp-task-1' });
    expect('mcp-task-1').toMatch(/^[a-zA-Z0-9_-]+$/);
  });
});
