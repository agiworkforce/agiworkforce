import { describe, expect, it } from 'vitest';
import { getModelsForProvider, type ChatRequest, type ProviderMessage } from '@agiworkforce/types';
import {
  SYSTEM_PROMPT_CACHE_BOUNDARY,
  formatTurnContext,
  type OpenAICompletionsCompatDefaults,
} from '@agiworkforce/provider-protocol';
import { translateChatRequestToResponses } from '../translate-responses';
import type { ResponsesInputItem } from '../responses-types';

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

const MODEL_ID = getModelsForProvider('openai')[0]?.id;
if (!MODEL_ID) throw new Error('The catalog must describe an OpenAI model');

const STABLE = 'Stable product instructions for every turn of the conversation.';
const PER_TURN = 'Remembered: the person prefers metric units.';

function latestTurn(text: string): ProviderMessage {
  return {
    role: 'user',
    content: [
      { type: 'text', text },
      {
        type: 'text',
        text: formatTurnContext('The current UTC time is 12:00.'),
        turnContext: true,
      },
    ],
  };
}

function request(system: string, messages: ProviderMessage[]): ChatRequest {
  return { model: MODEL_ID!, system, messages };
}

function roleOf(item: ResponsesInputItem): string | undefined {
  return 'role' in item ? item.role : undefined;
}

describe('system text that holds for one turn on the Responses API', () => {
  const history: ProviderMessage[] = [
    { role: 'user', content: 'Earlier question.' },
    { role: 'assistant', content: 'Earlier answer.' },
  ];

  it('keeps the instructions to the text before the cache boundary', () => {
    const plain = translateChatRequestToResponses(
      request(STABLE, [...history, latestTurn('Next question.')]),
      { compat },
    );
    const withMemory = translateChatRequestToResponses(
      request(`${STABLE}${SYSTEM_PROMPT_CACHE_BOUNDARY}${PER_TURN}`, [
        ...history,
        latestTurn('Next question.'),
      ]),
      { compat },
    );

    expect(withMemory.instructions).toBe(plain.instructions);
    expect(withMemory.instructions).not.toContain(PER_TURN);
  });

  it('sends it as a developer message right after the turn that carries the turn context', () => {
    const params = translateChatRequestToResponses(
      request(`${STABLE}${SYSTEM_PROMPT_CACHE_BOUNDARY}${PER_TURN}`, [
        ...history,
        latestTurn('Next question.'),
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'call_1', name: 'lookup', input: {} }],
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', toolUseId: 'call_1', content: 'found' }],
        },
      ]),
      { compat },
    );
    const items = params.input as ResponsesInputItem[];
    const developerAt = items.findIndex((item) => roleOf(item) === 'developer');

    expect(roleOf(items[developerAt - 1]!)).toBe('user');
    expect(JSON.stringify(items[developerAt - 1])).toContain('<turn_context>');
    expect(JSON.stringify(items[developerAt])).toContain(PER_TURN);
    expect(items[developerAt + 1]?.type).toBe('function_call');
  });

  it('stays in the instructions when no turn context marks the turn or the route has no developer role', () => {
    const system = `${STABLE}${SYSTEM_PROMPT_CACHE_BOUNDARY}${PER_TURN}`;
    const unmarked = translateChatRequestToResponses(
      request(system, [...history, { role: 'user', content: 'Next question.' }]),
      { compat },
    );
    const noDeveloperRole = translateChatRequestToResponses(
      request(system, [...history, latestTurn('Next question.')]),
      { compat: { ...compat, supportsDeveloperRole: false } },
    );

    for (const params of [unmarked, noDeveloperRole]) {
      expect(params.instructions).toContain(PER_TURN);
      expect(
        (params.input as ResponsesInputItem[]).some((item) => roleOf(item) === 'developer'),
      ).toBe(false);
    }
  });
});
