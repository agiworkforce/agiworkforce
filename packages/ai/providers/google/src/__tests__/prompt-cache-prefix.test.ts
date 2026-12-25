import { describe, expect, it } from 'vitest';
import type { ChatRequest, ProviderMessage, ToolDef } from '@agiworkforce/types';
import { SYSTEM_PROMPT_CACHE_BOUNDARY, formatTurnContext } from '@agiworkforce/provider-protocol';

import { translateChatRequest } from '../translate';
import { GOOGLE_DEFAULT_MODEL_ID } from './model-fixtures';

/**
 * Google matches a cached prompt from its first token and has no marker to ask
 * for one, so the only lever is that a later request starts with the bytes of
 * the earlier one. The order below is the one its caching guide gives: thinking
 * settings, tools, system instruction, then the conversation.
 */
function promptInCacheOrder(request: ChatRequest): string[] {
  const body = translateChatRequest(request);
  return [
    JSON.stringify(body.generationConfig?.thinkingConfig ?? null),
    ...(body.tools ?? []).map((tool) => JSON.stringify(tool)),
    JSON.stringify(body.systemInstruction ?? null),
    ...body.contents.flatMap((content) =>
      content.parts.map((part) => `${content.role}:${JSON.stringify(part)}`),
    ),
  ];
}

const TOOLS: ToolDef[] = [
  { name: 'web_search', description: 'Search the web.', inputSchema: { type: 'object' } },
  { name: 'read_page', description: 'Read a page.', inputSchema: { type: 'object' } },
];
const SYSTEM = `Shared instructions.${SYSTEM_PROMPT_CACHE_BOUNDARY}Remembered: metric units.`;

function question(text: string, time: string): ProviderMessage {
  return {
    role: 'user',
    content: [
      { type: 'text', text },
      { type: 'text', text: formatTurnContext(`The current UTC time is ${time}.`) },
    ],
  };
}

function request(messages: ProviderMessage[]): ChatRequest {
  return {
    model: GOOGLE_DEFAULT_MODEL_ID,
    system: SYSTEM,
    tools: TOOLS,
    thinking: { type: 'enabled', thinkingLevel: 'medium', includeThoughts: false },
    messages,
  };
}

describe('the prompt prefix Google can reuse', () => {
  const first = question('What is the weather in Austin?', '12:00');

  it('extends the whole earlier request on the next step of a tool loop', () => {
    const step = promptInCacheOrder(request([first]));
    const nextStep = promptInCacheOrder(
      request([
        first,
        {
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 'call_1', name: 'web_search', input: { q: 'austin weather' } },
          ],
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', toolUseId: 'call_1', content: 'Sunny, 31 C.' }],
        },
      ]),
    );

    expect(nextStep.slice(0, step.length)).toEqual(step);
    expect(nextStep.length).toBeGreaterThan(step.length);
  });

  it('keeps everything up to the earlier question on the next turn of a chat', () => {
    const turn = promptInCacheOrder(request([first]));
    const nextTurn = promptInCacheOrder(
      request([
        { role: 'user', content: [{ type: 'text', text: 'What is the weather in Austin?' }] },
        { role: 'assistant', content: 'Sunny, 31 C.' },
        question('And tomorrow?', '12:05'),
      ]),
    );

    // Only the earlier turn's own time is gone, and it was the last thing sent.
    const reusable = turn.slice(0, -1);
    expect(nextTurn.slice(0, reusable.length)).toEqual(reusable);
  });

  it('sends two separate chats the same thinking settings, tools and system instruction', () => {
    const opening = (messages: ProviderMessage[]) =>
      promptInCacheOrder(request(messages)).slice(0, 3);

    expect(opening([question('A new subject.', '13:00')])).toEqual(opening([first]));
  });
});
