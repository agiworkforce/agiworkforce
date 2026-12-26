import { describe, expect, it } from 'vitest';

import {
  applyAnthropicPayloadPolicyToParams,
  planAnthropicCacheBreakpoints,
  resolveAnthropicPayloadPolicy,
} from '../anthropic-payload-policy';
import {
  SYSTEM_PROMPT_CACHE_BOUNDARY,
  SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY,
  splitSystemPromptCacheBoundary,
  stripSystemPromptCacheBoundary,
} from '../system-prompt-cache-boundary';
import { formatTurnContext, formatTurnContextAfterToolResults } from '../turn-context';

const TOOLS = [{ name: 'browser_read_page', input_schema: { type: 'object' } }];

function breakpointTtls(params: Record<string, unknown>): string[] {
  const ttls: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    const cacheControl = record['cache_control'] as { ttl?: string } | undefined;
    if (cacheControl) ttls.push(cacheControl.ttl ?? '5m');
    Object.entries(record)
      .filter(([key]) => key !== 'cache_control')
      .forEach(([, child]) => visit(child));
  };
  visit(params['tools']);
  visit(params['system']);
  visit(params['messages']);
  return ttls;
}

describe('resolveAnthropicPayloadPolicy', () => {
  it('returns no cacheControl when enableCacheControl is unset/false', () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
    });
    expect(policy.cacheControl).toBeUndefined();
  });

  it('returns ephemeral cacheControl when enableCacheControl is true on api.anthropic.com', () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      enableCacheControl: true,
    });
    expect(policy.cacheControl?.type).toBe('ephemeral');
  });

  it('honors explicit cacheRetention: long for 1h TTL on api.anthropic.com', () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      enableCacheControl: true,
      cacheRetention: 'long',
    });
    expect(policy.cacheControl?.ttl).toBe('1h');
  });

  it('cacheRetention: none disables cacheControl even when enable is true', () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      enableCacheControl: true,
      cacheRetention: 'none',
    });
    expect(policy.cacheControl).toBeUndefined();
  });

  it('passes serviceTier through to the policy', () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      serviceTier: 'standard_only',
    });
    expect(policy.serviceTier).toBe('standard_only');
  });
});

describe('applyAnthropicPayloadPolicyToParams', () => {
  it('attaches service_tier to the params when allowsServiceTier=true', () => {
    const params: Record<string, unknown> = { messages: [] };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: true,
      cacheControl: undefined,
      serviceTier: 'auto',
    });
    expect(params['service_tier']).toBe('auto');
  });

  it('does NOT overwrite service_tier the caller already supplied', () => {
    const params: Record<string, unknown> = { service_tier: 'standard_only', messages: [] };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: true,
      cacheControl: undefined,
      serviceTier: 'auto',
    });
    expect(params['service_tier']).toBe('standard_only');
  });

  it('attaches cache_control to a string-content last user turn (wraps as TextBlock)', () => {
    const params: Record<string, unknown> = {
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [{ role: 'user', content: 'hello' }],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const msgs = params['messages'] as Array<{ content: unknown }>;
    expect(Array.isArray(msgs[0]?.content)).toBe(true);
    const block = (msgs[0]?.content as Array<Record<string, unknown>>)[0];
    expect(block?.['type']).toBe('text');
    expect(block?.['text']).toBe('hello');
    expect(block?.['cache_control']).toEqual({ type: 'ephemeral' });
  });

  it('attaches cache_control to the LAST block of a content-array last user turn', () => {
    const params: Record<string, unknown> = {
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'hi' },
            { type: 'text', text: 'world' },
          ],
        },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const msgs = params['messages'] as Array<{ content: Array<Record<string, unknown>> }>;
    expect(msgs[0]?.content[0]?.['cache_control']).toBeUndefined();
    expect(msgs[0]?.content[1]?.['cache_control']).toEqual({ type: 'ephemeral' });
  });

  it('splits a system prompt with a cache boundary into stable + dynamic blocks', () => {
    const params: Record<string, unknown> = {
      system: [
        {
          type: 'text',
          text: `cache-stable preamble${SYSTEM_PROMPT_CACHE_BOUNDARY}user-specific addendum`,
        },
      ],
      messages: [{ role: 'user', content: 'q' }],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const system = params['system'] as Array<Record<string, unknown>>;
    expect(system).toHaveLength(2);
    expect(system[0]?.['text']).toBe('cache-stable preamble');
    expect(system[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
    expect(system[1]?.['text']).toBe('user-specific addendum');
    expect(system[1]?.['cache_control']).toBeUndefined();
  });

  it('strips the boundary marker when cache_control is disabled', () => {
    const params: Record<string, unknown> = {
      system: [
        {
          type: 'text',
          text: `cache-stable${SYSTEM_PROMPT_CACHE_BOUNDARY}dynamic`,
        },
      ],
      messages: [],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: undefined,
      serviceTier: undefined,
    });
    const system = params['system'] as Array<Record<string, unknown>>;
    expect(system[0]?.['text']).toBe('cache-stable\n\ndynamic');
    expect(system[0]?.['cache_control']).toBeUndefined();
  });

  it('writes the conversation breakpoint for five minutes when per-turn system text precedes it', () => {
    const params: Record<string, unknown> = {
      system: [{ type: 'text', text: `stable${SYSTEM_PROMPT_CACHE_BOUNDARY}time 16:33` }],
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [{ role: 'user', content: 'q' }],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral', ttl: '1h' },
      serviceTier: undefined,
    });
    const system = params['system'] as Array<Record<string, unknown>>;
    const messages = params['messages'] as Array<{ content: Array<Record<string, unknown>> }>;
    expect(system[0]?.['cache_control']).toEqual({ type: 'ephemeral', ttl: '1h' });
    expect(messages[0]?.content[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
  });

  it('puts the conversation breakpoint ahead of turn context in the same message', () => {
    const params: Record<string, unknown> = {
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'what time is it?' },
            { type: 'text', text: formatTurnContext('The current UTC date and time is X.') },
          ],
        },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const content = (params['messages'] as Array<{ content: Array<Record<string, unknown>> }>)[0]!
      .content;
    expect(content[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
    expect(content[1]?.['cache_control']).toBeUndefined();
  });

  it('puts the conversation breakpoint on the tool result before a turn-context message', () => {
    const params: Record<string, unknown> = {
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] },
        { role: 'user', content: formatTurnContext('The current UTC date and time is X.') },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const messages = params['messages'] as Array<{ content: unknown }>;
    expect((messages[0]!.content as Array<Record<string, unknown>>)[0]?.['cache_control']).toEqual({
      type: 'ephemeral',
    });
    expect(typeof messages[1]!.content).toBe('string');
  });

  it('keeps the conversation breakpoint on the tool result before a system message', () => {
    const context = { type: 'text', text: formatTurnContextAfterToolResults('The time is X.') };
    const params: Record<string, unknown> = {
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] },
        { role: 'system', content: [{ ...context }] },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const messages = params['messages'] as Array<{ content: Array<Record<string, unknown>> }>;
    expect(messages[0]!.content[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
    expect(messages[1]!.content).toEqual([context]);
  });

  it('holds the hour-long write for the system prefix and writes the conversation for five minutes', () => {
    const params: Record<string, unknown> = {
      system: [{ type: 'text', text: 'stable only' }],
      tools: TOOLS.map((tool) => ({ ...tool })),
      messages: [
        { role: 'user', content: 'summarize this page' },
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 't1', name: 'browser_read_page', input: {} }],
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 't1', content: 'page text' }],
        },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral', ttl: '1h' },
      serviceTier: undefined,
    });
    const system = params['system'] as Array<Record<string, unknown>>;
    const messages = params['messages'] as Array<{ content: Array<Record<string, unknown>> }>;
    expect(system[0]?.['cache_control']).toEqual({ type: 'ephemeral', ttl: '1h' });
    expect(messages[2]?.content[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
    expect(breakpointTtls(params)).toEqual(['1h', '1h', '5m', '5m']);
  });

  it('writes the conversation entry on a first turn without tools, which a quick reply reads', () => {
    const params: Record<string, unknown> = {
      system: [{ type: 'text', text: 'You are a coding assistant.' }],
      messages: [{ role: 'user', content: 'Fix the issues in this function.' }],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const messages = params['messages'] as Array<{ content: Array<Record<string, unknown>> }>;
    expect(messages[0]?.content[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
    expect(breakpointTtls(params)).toEqual(['5m', '5m']);
  });

  it('keeps the conversation entry for a tool-less turn that continues an exchange', () => {
    const params: Record<string, unknown> = {
      system: [{ type: 'text', text: 'stable' }],
      messages: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'reply' },
        { role: 'user', content: 'second' },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: { type: 'ephemeral' },
      serviceTier: undefined,
    });
    const messages = params['messages'] as Array<{ content: Array<Record<string, unknown>> }>;
    expect(messages[2]?.content[0]?.['cache_control']).toEqual({ type: 'ephemeral' });
  });
});

describe('planAnthropicCacheBreakpoints', () => {
  it('plans nothing when the turn may not be cached', () => {
    expect(planAnthropicCacheBreakpoints({ cacheControl: undefined }, { hasTools: true })).toEqual({
      tools: undefined,
      system: undefined,
      conversation: undefined,
    });
  });

  it('never gives the conversation entry the hour-long TTL', () => {
    expect(
      planAnthropicCacheBreakpoints(
        { cacheControl: { type: 'ephemeral', ttl: '1h' } },
        { hasTools: true },
      ),
    ).toEqual({
      tools: { type: 'ephemeral', ttl: '1h' },
      system: { type: 'ephemeral', ttl: '1h' },
      conversation: { type: 'ephemeral' },
    });
  });
});

describe('Anthropic cache breakpoint placement', () => {
  const HOUR = { type: 'ephemeral', ttl: '1h' } as const;
  const FIVE = { type: 'ephemeral' } as const;

  function policyFor(cacheControl: { type: 'ephemeral'; ttl?: '1h' }) {
    return { allowsServiceTier: false, cacheControl, serviceTier: undefined };
  }

  it('gives an Anthropic-dialect host that does not document the hour-long TTL five minutes', () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      baseUrl: 'https://api.deepseek.com/anthropic',
      enableCacheControl: true,
      cacheRetention: 'long',
    });
    expect(policy.cacheControl).toEqual(FIVE);
  });

  it("gives Anthropic's own API, the SDK default, the hour-long TTL", () => {
    const policy = resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      enableCacheControl: true,
      cacheRetention: 'long',
    });
    expect(policy.cacheControl).toEqual(HOUR);
  });

  it('marks the toolset so any conversation with the same tools reads it', () => {
    const params: Record<string, unknown> = {
      tools: [
        { name: 'a', input_schema: { type: 'object' } },
        { name: 'b', input_schema: { type: 'object' } },
      ],
      system: [{ type: 'text', text: 'stable' }],
      messages: [{ role: 'user', content: 'q' }],
    };
    applyAnthropicPayloadPolicyToParams(params, policyFor(HOUR));
    const tools = params['tools'] as Array<Record<string, unknown>>;
    expect(tools[0]?.['cache_control']).toBeUndefined();
    expect(tools[1]?.['cache_control']).toEqual(HOUR);
    expect(breakpointTtls(params)).toEqual(['1h', '1h', '5m']);
  });

  it('marks a system prompt of several blocks once, on its last stable block', () => {
    const params: Record<string, unknown> = {
      system: [
        { type: 'text', text: 'policy' },
        { type: 'text', text: 'persona' },
        { type: 'text', text: 'instructions' },
        { type: 'text', text: 'rules' },
      ],
      messages: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'reply' },
        { role: 'user', content: 'second' },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, policyFor(FIVE));
    const system = params['system'] as Array<Record<string, unknown>>;
    expect(system.map((block) => block['cache_control'])).toEqual([
      undefined,
      undefined,
      undefined,
      FIVE,
    ]);
    expect(breakpointTtls(params)).toEqual(['5m', '5m', '5m']);
  });

  function loopStep(index: number): Array<Record<string, unknown>> {
    return [
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: '', signature: `sig${index}` },
          { type: 'text', text: `step ${index}` },
          { type: 'tool_use', id: `t${index}`, name: 'read', input: {} },
        ],
      },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${index}`, content: 'ok' }] },
    ];
  }

  function markedBlocks(params: Record<string, unknown>): Array<[number, number]> {
    const sent = params['messages'] as Array<{ content: unknown }>;
    return sent.flatMap((message, messageIndex) =>
      Array.isArray(message.content)
        ? (message.content as Array<Record<string, unknown>>).flatMap((block, blockIndex) =>
            block['cache_control'] ? [[messageIndex, blockIndex] as [number, number]] : [],
          )
        : [],
    );
  }

  it("keeps a tool loop's person message marked on every step, so the entry stays alive", () => {
    const params: Record<string, unknown> = {
      tools: [{ name: 'read', input_schema: { type: 'object' } }],
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'audit the repo' },
            { type: 'text', text: formatTurnContext('The time is X.') },
          ],
        },
        ...Array.from({ length: 8 }, (_, index) => loopStep(index)).flat(),
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, policyFor(FIVE));
    const sent = params['messages'] as unknown[];
    expect(markedBlocks(params)).toEqual([
      [0, 0],
      [sent.length - 1, 0],
    ]);
  });

  it('reads the previous turn through its person message after a long tool loop', () => {
    const params: Record<string, unknown> = {
      tools: [{ name: 'read', input_schema: { type: 'object' } }],
      messages: [
        { role: 'user', content: 'audit the repo' },
        ...Array.from({ length: 8 }, (_, index) => loopStep(index)).flat(),
        { role: 'assistant', content: [{ type: 'text', text: 'done' }] },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'now summarize' },
            { type: 'text', text: formatTurnContext('The time is Y.') },
          ],
        },
      ],
    };
    applyAnthropicPayloadPolicyToParams(params, policyFor(FIVE));
    const sent = params['messages'] as unknown[];
    expect(markedBlocks(params)).toEqual([
      [0, 0],
      [sent.length - 1, 0],
    ]);
    expect(breakpointTtls(params)).toEqual(['5m', '5m', '5m']);
  });
});

describe('the system text every user shares', () => {
  const HOUR = { type: 'ephemeral', ttl: '1h' } as const;
  const SYSTEM_TEXT = `global rules${SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY}my own instructions${SYSTEM_PROMPT_CACHE_BOUNDARY}skills for this turn`;

  it('gets its own block and the marker the toolset had, so every user reads it', () => {
    const params: Record<string, unknown> = {
      tools: [{ name: 'a', input_schema: { type: 'object' } }],
      system: [{ type: 'text', text: SYSTEM_TEXT }],
      messages: [{ role: 'user', content: 'q' }],
    };
    applyAnthropicPayloadPolicyToParams(params, {
      allowsServiceTier: false,
      cacheControl: HOUR,
      serviceTier: undefined,
    });

    expect(params['system']).toEqual([
      { type: 'text', text: 'global rules', cache_control: HOUR },
      { type: 'text', text: 'my own instructions', cache_control: HOUR },
      { type: 'text', text: 'skills for this turn' },
    ]);
    const tools = params['tools'] as Array<Record<string, unknown>>;
    expect(tools[0]?.['cache_control']).toBeUndefined();
  });

  it('reads as a plain paragraph break to every other provider', () => {
    expect(stripSystemPromptCacheBoundary(SYSTEM_TEXT)).toBe(
      'global rules\n\nmy own instructions\n\nskills for this turn',
    );
    expect(splitSystemPromptCacheBoundary(SYSTEM_TEXT)).toEqual({
      stablePrefix: 'global rules\n\nmy own instructions',
      dynamicSuffix: 'skills for this turn',
    });
  });
});
