import { describe, expect, it } from 'vitest';
import { getModelsForProvider, type ChatRequest, type ProviderMessage } from '@agiworkforce/types';
import {
  formatTurnContext,
  type OpenAICompletionsCompatDefaults,
} from '@agiworkforce/provider-protocol';
import { translateChatRequestToResponses } from '../translate-responses';
import type { ResponsesInputContent, ResponsesInputMessage } from '../responses-types';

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

const BREAKPOINT_MODEL_ID = getModelsForProvider('openai').find(
  (model) => model.cachePolicy?.explicitBreakpoints === true,
)?.id;

if (!BREAKPOINT_MODEL_ID) {
  throw new Error('The catalog must describe an OpenAI model with explicit cache breakpoints');
}

const UNCATALOGUED_MODEL_ID = 'fixture-uncatalogued-responses-model';

const SYSTEM = 'Stable product instructions for every turn of the conversation.';
const TOOLS: ChatRequest['tools'] = [
  {
    name: 'lookup',
    description: 'Looks a term up.',
    inputSchema: {
      type: 'object',
      properties: { term: { type: 'string' } },
      required: ['term'],
      additionalProperties: false,
    },
  },
];

function userTurn(text: string, turnTime?: string): ProviderMessage {
  if (!turnTime) return { role: 'user', content: text };
  return {
    role: 'user',
    content: [
      { type: 'text', text },
      { type: 'text', text: formatTurnContext(turnTime) },
    ],
  };
}

function turnRequest(model: string, messages: ProviderMessage[]): ChatRequest {
  return {
    model,
    system: SYSTEM,
    tools: TOOLS,
    messages,
    promptCache: { userId: 'user-1', organizationId: 'org-1' },
  };
}

function translate(req: ChatRequest, promptCacheBreakpoints = true) {
  return translateChatRequestToResponses(req, { compat, promptCacheBreakpoints });
}

function withoutBreakpoints(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, field: unknown) =>
      key === 'prompt_cache_breakpoint' ? undefined : field,
    ),
  );
}

function messageParts(item: unknown): ResponsesInputContent[] {
  const content = (item as ResponsesInputMessage).content;
  if (typeof content === 'string') throw new Error('expected content parts');
  return content;
}

describe('Responses prompt cache breakpoints', () => {
  const firstTurn = turnRequest(BREAKPOINT_MODEL_ID, [
    userTurn('Name three primary colors.', 'Thursday 26 November 2026, 23:01'),
  ]);
  const secondTurn = turnRequest(BREAKPOINT_MODEL_ID, [
    userTurn('Name three primary colors.'),
    { role: 'assistant', content: 'Red, yellow and blue.' },
    userTurn('And three secondary colors.', 'Thursday 26 November 2026, 23:02'),
  ]);

  it('marks the part before the turn context, never the turn context itself', () => {
    const parts = messageParts(translate(firstTurn).input[0]);

    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({
      type: 'input_text',
      text: 'Name three primary colors.',
      prompt_cache_breakpoint: { mode: 'explicit' },
    });
    expect(parts[1]?.prompt_cache_breakpoint).toBeUndefined();
  });

  it('serializes the cached prefix of one turn byte for byte on the next', () => {
    const first = translate(firstTurn);
    const second = translate(secondTurn);

    expect(second.instructions).toBe(first.instructions);
    expect(JSON.stringify(second.tools)).toBe(JSON.stringify(first.tools));
    expect(second.prompt_cache_key).toBe(first.prompt_cache_key);

    const cachedPart = withoutBreakpoints(messageParts(first.input[0])[0]);
    const repeatedPart = withoutBreakpoints(messageParts(second.input[0])[0]);
    expect(JSON.stringify(repeatedPart)).toBe(JSON.stringify(cachedPart));
    expect(messageParts(second.input[0])).toHaveLength(1);
    expect((second.input[0] as ResponsesInputMessage).role).toBe('user');
  });

  it('puts the new breakpoint on the latest user text, ahead of its turn context', () => {
    const parts = messageParts(translate(secondTurn).input[2]);

    expect(parts[0]?.prompt_cache_breakpoint).toEqual({ mode: 'explicit' });
    expect(parts[1]?.prompt_cache_breakpoint).toBeUndefined();
    expect(
      translate(secondTurn).input.filter((item) =>
        JSON.stringify(item).includes('prompt_cache_breakpoint'),
      ),
    ).toHaveLength(1);
  });

  it('sends no breakpoint for a model the catalog does not mark', () => {
    const translated = translate(
      turnRequest(UNCATALOGUED_MODEL_ID, [userTurn('Hello.', 'Thursday 23:01')]),
    );

    expect(JSON.stringify(translated)).not.toContain('prompt_cache_breakpoint');
    expect((translated.input[0] as ResponsesInputMessage).content).toBe(
      `Hello.\n\n${formatTurnContext('Thursday 23:01')}`,
    );
  });

  it('leaves a request without turn context exactly as it was serialized before', () => {
    const translated = translate(turnRequest(BREAKPOINT_MODEL_ID, [userTurn('Hello.')]));

    expect(JSON.stringify(translated)).not.toContain('prompt_cache_breakpoint');
    expect((translated.input[0] as ResponsesInputMessage).content).toBe('Hello.');
  });

  it('sends no breakpoint on a temporary chat or when the route does not ask for one', () => {
    const temporary: ChatRequest = {
      ...firstTurn,
      promptCache: { ...firstTurn.promptCache, privacyClass: 'temporary' },
    };

    expect(JSON.stringify(translate(temporary))).not.toContain('prompt_cache_breakpoint');
    expect(JSON.stringify(translate(firstTurn, false))).not.toContain('prompt_cache_breakpoint');
  });

  it('keeps a step of a tool loop on the prefix the previous step wrote', () => {
    const step1 = translate(firstTurn);
    const step2 = translate(
      turnRequest(BREAKPOINT_MODEL_ID, [
        ...firstTurn.messages,
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'call_1', name: 'lookup', input: { term: 'red' } }],
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', toolUseId: 'call_1', content: 'A primary color.' }],
        },
      ]),
    );

    expect(JSON.stringify(step2.input[0])).toBe(JSON.stringify(step1.input[0]));
    expect(step2.input.slice(1).map((item) => item.type)).toEqual([
      'function_call',
      'function_call_output',
    ]);
  });
});
