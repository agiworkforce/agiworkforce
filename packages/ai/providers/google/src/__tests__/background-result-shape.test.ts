import { describe, expect, it } from 'vitest';
import type { ChatRequest } from '@agiworkforce/types';
import { translateChatRequest } from '../translate';
import { GOOGLE_DEFAULT_MODEL_ID } from './model-fixtures';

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

// Gemini: every functionCall the adapter sends carries the documented
// validator-skip signature (translate.ts, tool_use case), so a call the host
// placed is accepted; the response is named after the call it answers.
describe('Gemini · a delivered background result', () => {
  it('sends the call in a model turn and its response, named for it, right after', () => {
    const out = translateChatRequest({
      model: GOOGLE_DEFAULT_MODEL_ID,
      messages: deliveredShape(),
      tools: DELIVERED_TOOLS,
    });
    const contents = out.contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
    for (let index = 1; index < contents.length; index += 1) {
      expect(contents[index - 1]!.role === 'model' && contents[index]!.role === 'model').toBe(
        false,
      );
    }
    const caller = contents.findIndex((content) =>
      content.parts.some((part) => 'functionCall' in part),
    );
    const call = contents[caller]!.parts.find((part) => 'functionCall' in part)!;
    expect(contents[caller]!.role).toBe('model');
    expect(call['thoughtSignature']).toBe('skip_thought_signature_validator');
    const response = contents[caller + 1]!.parts.find((part) => 'functionResponse' in part) as {
      functionResponse: { name: string };
    };
    expect(response.functionResponse.name).toBe(DELIVERED_TOOL);
  });
});
