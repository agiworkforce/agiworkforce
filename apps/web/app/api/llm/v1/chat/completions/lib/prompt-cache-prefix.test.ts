import { describe, expect, it } from 'vitest';
import {
  applyAnthropicPayloadPolicyToParams,
  resolveAnthropicPayloadPolicy,
} from '@agiworkforce/provider-protocol';
import { translateChatRequest } from '@agiworkforce/providers-anthropic';
import { translateChatRequestToResponses } from '@agiworkforce/providers-openai';
import { getModelsForProvider, listCanonicalModels } from '@agiworkforce/types';

import { buildCapabilityPreamble } from './capability-preamble';
import { toCanonicalChatRequest } from './canonical-request';
import { composeManagedSystemPreamble, separateTurnTime } from './request-processor';
import type { ProcessedRequest } from './request-processor';

type Message = ProcessedRequest['llmRequest']['messages'][number];

const ANTHROPIC_MODEL = listCanonicalModels().find((model) => model.provider === 'anthropic');
const OPENAI_BREAKPOINT_MODEL = getModelsForProvider('openai').find(
  (model) => model.cachePolicy?.explicitBreakpoints === true,
);
if (!ANTHROPIC_MODEL || !OPENAI_BREAKPOINT_MODEL) {
  throw new Error('The prompt cache prefix test needs an Anthropic and an OpenAI catalog model');
}

const TOOLS = [
  {
    type: 'function',
    function: { name: 'read_file', description: 'Read a file', parameters: { type: 'object' } },
  },
  {
    type: 'function',
    function: { name: 'search_files', description: 'Search files', parameters: { type: 'object' } },
  },
];

const OPENAI_COMPAT = {
  supportsStore: true,
  supportsDeveloperRole: true,
  supportsReasoningEffort: true,
  supportsUsageInStreaming: true,
  maxTokensField: 'max_completion_tokens',
  thinkingFormat: 'openai',
  visibleReasoningDetailTypes: [] as string[],
  supportsStrictMode: true,
} as const;

function message(role: Message['role'], content: string, extra: Partial<Message> = {}): Message {
  return { role, content, ...extra };
}

function managedTurn(
  provider: 'anthropic' | 'openai',
  now: Date,
  history: Message[],
  perTurnContext = '',
): ProcessedRequest {
  const { capabilityPreamble, turnTime } = separateTurnTime(
    buildCapabilityPreamble({ tools: TOOLS, surface: 'cli', now, servingModel: null }),
  );
  const system = composeManagedSystemPreamble({
    capabilityPreamble,
    customInstructionsPreamble: null,
    dynamicSystemAddition: perTurnContext,
  });
  const messages = [message('system', system), ...history];
  return {
    provider,
    llmRequest: {
      model: provider === 'anthropic' ? ANTHROPIC_MODEL!.id : OPENAI_BREAKPOINT_MODEL!.id,
      messages,
      max_tokens: 1024,
      tools: TOOLS,
      usePromptCache: true,
      promptCacheScope: { userId: 'user-1', organizationId: 'org-1' },
      turnContext: { text: turnTime, afterMessages: messages.length },
    },
  } as ProcessedRequest;
}

type AnthropicPayload = {
  system: Array<Record<string, unknown>>;
  tools: unknown[];
  messages: Array<{ role: string; content: unknown }>;
};

function anthropicPayload(processed: ProcessedRequest): AnthropicPayload {
  const payload = translateChatRequest(toCanonicalChatRequest(processed)) as unknown as Record<
    string,
    unknown
  >;
  applyAnthropicPayloadPolicyToParams(
    payload,
    resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      enableCacheControl: true,
      cacheRetention: 'long',
    }),
  );
  return payload as unknown as AnthropicPayload;
}

function openAIPayload(processed: ProcessedRequest) {
  return translateChatRequestToResponses(toCanonicalChatRequest(processed), {
    compat: OPENAI_COMPAT,
    promptCacheBreakpoints: true,
  });
}

function withoutMarkers(value: unknown): string {
  return JSON.stringify(value, (key, field: unknown) =>
    key === 'cache_control' || key === 'prompt_cache_breakpoint' ? undefined : field,
  );
}

function blocksOf(content: unknown): Array<Record<string, unknown>> {
  return typeof content === 'string'
    ? [{ type: 'text', text: content }]
    : (content as Array<Record<string, unknown>>);
}

const FIRST = [message('user', 'What does calc.js do?')];
const SECOND = [
  ...FIRST,
  message('assistant', 'It adds two numbers.'),
  message('user', 'Does it handle strings?'),
];
const T1 = new Date('2026-11-26T23:01:10.000Z');
const T2 = new Date('2026-11-26T23:01:40.000Z');

describe('the cacheable prefix across two turns of one conversation', () => {
  it('Anthropic: tools, stable system and the first turn repeat byte for byte', () => {
    const first = anthropicPayload(managedTurn('anthropic', T1, FIRST));
    const second = anthropicPayload(managedTurn('anthropic', T2, SECOND));

    expect(JSON.stringify(second.tools)).toBe(JSON.stringify(first.tools));
    expect(withoutMarkers(second.system)).toBe(withoutMarkers(first.system));
    expect(first.system[0]?.['cache_control']).toEqual({ type: 'ephemeral', ttl: '1h' });

    const written = blocksOf(first.messages[0]!.content)[0];
    const repeated = blocksOf(second.messages[0]!.content)[0];
    expect(written?.['cache_control']).toEqual({ type: 'ephemeral' });
    expect(withoutMarkers(repeated)).toBe(withoutMarkers(written));
  });

  it('OpenAI Responses: system text, tools and the first turn repeat byte for byte', () => {
    const first = openAIPayload(managedTurn('openai', T1, FIRST));
    const second = openAIPayload(managedTurn('openai', T2, SECOND));

    expect(second.instructions).toBe(first.instructions);
    expect(JSON.stringify(second.tools)).toBe(JSON.stringify(first.tools));
    expect(second.prompt_cache_key).toBe(first.prompt_cache_key);

    const written = blocksOf((first.input[0] as { content: unknown }).content)[0];
    expect(written?.['prompt_cache_breakpoint']).toEqual({ mode: 'explicit' });
    expect(withoutMarkers(second.input[0])).toBe(withoutMarkers(first.input[0]));
    expect(withoutMarkers(second.input[1])).toBe(withoutMarkers(first.input[1]));
    expect((first.input[0] as { role?: string }).role).toBe('developer');
    expect((first.input[1] as { role?: string }).role).toBe('user');
  });

  it('keeps the tool order of the turn as it was assembled, on both providers', () => {
    const anthropic = anthropicPayload(managedTurn('anthropic', T2, SECOND));
    const openai = openAIPayload(managedTurn('openai', T2, SECOND));
    const names = TOOLS.map((tool) => tool.function.name);

    expect(anthropic.tools.map((tool) => (tool as { name: string }).name)).toEqual(names);
    expect(openai.tools?.map((tool) => (tool as { name: string }).name)).toEqual(names);
  });
});

describe('volatile text stays after the breakpoint that caches it', () => {
  it('puts the current time after the last breakpoint on both providers', () => {
    const anthropic = anthropicPayload(managedTurn('anthropic', T2, SECOND));
    const lastBlocks = blocksOf(anthropic.messages.at(-1)!.content);
    expect(lastBlocks.at(-1)?.['text']).toContain('<turn_context>');
    expect(lastBlocks.at(-1)?.['cache_control']).toBeUndefined();
    expect(lastBlocks.at(-2)?.['cache_control']).toBeDefined();
    expect(withoutMarkers(anthropic.system)).not.toContain('23:01');

    const openai = openAIPayload(managedTurn('openai', T2, SECOND));
    const last = openai.input.at(-1) as { role?: string; content: unknown };
    expect(last.role).toBe('developer');
    expect(blocksOf(last.content).at(-1)?.['text']).toContain('<turn_context>');
    expect(JSON.stringify(last)).not.toContain('prompt_cache_breakpoint');
    expect((openai.input.at(-2) as { role?: string }).role).toBe('user');
    expect(JSON.stringify(openai.input.at(-2))).not.toContain('<turn_context>');
    expect(openai.instructions).toBeUndefined();
    expect((openai.input[0] as { role?: string }).role).toBe('developer');
    expect(JSON.stringify(openai.input[0])).not.toContain('23:01');
  });

  it('Anthropic: per-turn context lands in its own system block after the system breakpoint', () => {
    const first = anthropicPayload(
      managedTurn('anthropic', T1, FIRST, 'Remembered: the person writes TypeScript.'),
    );
    const second = anthropicPayload(
      managedTurn('anthropic', T2, SECOND, 'Remembered: the person prefers short answers.'),
    );

    expect(withoutMarkers(second.system[0])).toBe(withoutMarkers(first.system[0]));
    expect(first.system[0]?.['cache_control']).toBeDefined();
    expect(first.system[1]?.['text']).toContain('Remembered: the person writes TypeScript.');
    expect(first.system[1]?.['cache_control']).toBeUndefined();
  });
});
