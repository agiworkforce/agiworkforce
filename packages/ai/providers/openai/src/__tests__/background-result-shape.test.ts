import { describe, expect, it } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';
import type { OpenAICompletionsCompatDefaults } from '@agiworkforce/provider-protocol';
import { translateChatRequest } from '../translate';
import { translateChatRequestToResponses } from '../translate-responses';
import { OPENAI_DEFAULT_MODEL_ID } from './model-fixtures';

const compat: OpenAICompletionsCompatDefaults = {
  supportsStore: true,
  supportsDeveloperRole: true,
  supportsReasoningEffort: true,
  supportsUsageInStreaming: true,
  maxTokensField: 'max_completion_tokens',
  thinkingFormat: 'openai',
  visibleReasoningDetailTypes: [],
  supportsStrictMode: true,
};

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

// Chat Completions (also every OpenAI-compatible family the factory builds on
// this translator) and the Responses dialect.
describe('OpenAI · a delivered background result', () => {
  const request = (): ChatRequest => ({
    model: OPENAI_DEFAULT_MODEL_ID,
    messages: deliveredShape(),
    tools: DELIVERED_TOOLS,
  });

  it('Chat Completions: the call on an assistant message, its tool message right after', () => {
    const out = translateChatRequest(request(), { compat, provider: 'openai' });
    const messages = out.messages as Array<{
      role: string;
      tool_calls?: Array<{ id: string }>;
      tool_call_id?: string;
    }>;
    for (let index = 1; index < messages.length; index += 1) {
      expect(
        messages[index - 1]!.role === 'assistant' && messages[index]!.role === 'assistant',
      ).toBe(false);
    }
    const caller = messages.findIndex((message) =>
      message.tool_calls?.some((call) => call.id === 'mcp-task-1'),
    );
    expect(messages[caller]?.role).toBe('assistant');
    expect(messages[caller + 1]).toMatchObject({ role: 'tool', tool_call_id: 'mcp-task-1' });
  });

  it('Responses: a function_call item, then its output, both before the person message', () => {
    const out = translateChatRequestToResponses(request(), { compat });
    const items = out.input as Array<{ type?: string; call_id?: string; content?: unknown }>;
    const call = items.findIndex((item) => item.type === 'function_call');
    const output = items.findIndex((item) => item.type === 'function_call_output');
    const person = items.findIndex((item) => item.content === 'Research Acme for me.');
    expect(items[call]?.call_id).toBe('mcp-task-1');
    expect(items[output]?.call_id).toBe('mcp-task-1');
    expect(call).toBeLessThan(output);
    expect(output).toBeLessThan(person);
  });
});
