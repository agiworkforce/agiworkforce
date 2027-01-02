import { describe, expect, it } from 'vitest';
import type { ChatRequest, ToolDef } from '@agiworkforce/types';
import {
  applyAnthropicPayloadPolicyToParams,
  resolveAnthropicPayloadPolicy,
} from '@agiworkforce/provider-protocol';

import { anthropicSharedToolCount, translateChatRequest } from '../translate';
import { ANTHROPIC_DEFAULT_MODEL_ID } from './model-fixtures';

const tool = (name: string, extra: Partial<ToolDef> = {}): ToolDef => ({
  name,
  description: name,
  inputSchema: { type: 'object' },
  ...extra,
});

const DIRECTORY = tool('load_connector_tools', { accountScoped: true });
const CALENDAR = tool('mcp__calendar__list', { accountScoped: true, deferLoading: true });
const MAIL = tool('mcp__mail__search', { accountScoped: true, deferLoading: true });

function wire(overrides: Partial<ChatRequest> = {}) {
  const req: ChatRequest = {
    model: ANTHROPIC_DEFAULT_MODEL_ID,
    messages: [
      { role: 'system', content: 'You are AGI Workforce.' },
      { role: 'user', content: 'What is on today?' },
    ],
    // The account's own tools arrive in the middle, as a surface may list them.
    tools: [tool('get_weather'), DIRECTORY, CALENDAR, MAIL, tool('world_time')],
    rawVendorTools: [{ type: 'web_search_20260318', name: 'web_search' }],
    ...overrides,
  };
  const payload = translateChatRequest(req) as unknown as Record<string, unknown>;
  applyAnthropicPayloadPolicyToParams(
    payload,
    resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      enableCacheControl: true,
      cacheRetention: 'short',
    }),
    undefined,
    anthropicSharedToolCount(req),
  );
  return payload as {
    tools: Array<{ name: string; defer_loading?: boolean; cache_control?: unknown }>;
    messages: Array<{ content: Array<Record<string, unknown>> }>;
  };
}

describe('tools Claude loads on demand', () => {
  it("follow the tools everyone is sent and the account's own, marked deferred", () => {
    expect(wire().tools.map(({ name, defer_loading }) => [name, defer_loading === true])).toEqual([
      ['get_weather', false],
      ['world_time', false],
      ['web_search', false],
      ['load_connector_tools', false],
      ['mcp__calendar__list', true],
      ['mcp__mail__search', true],
    ]);
  });

  it('leave the breakpoint on the last tool everyone is sent, never on a deferred one', () => {
    const marked = wire().tools.filter((entry) => entry.cache_control !== undefined);
    expect(marked.map((entry) => entry.name)).toEqual(['web_search']);
  });

  it("put no marker on the tools when all of them are the account's own", () => {
    const { tools } = wire({ tools: [DIRECTORY, CALENDAR], rawVendorTools: [] });
    expect(tools.some((entry) => entry.cache_control !== undefined)).toBe(false);
  });

  it('are loaded where a result names them, in place of its text', () => {
    const { messages } = wire({
      messages: [
        { role: 'user', content: 'What is on today?' },
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'load', name: DIRECTORY.name, input: {} }],
        },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              toolUseId: 'load',
              content: 'Loaded 1 tool schema(s).',
              toolReferences: [CALENDAR.name],
            },
          ],
        },
      ],
    });
    expect(messages.at(-1)!.content[0]).toMatchObject({
      type: 'tool_result',
      tool_use_id: 'load',
      content: [{ type: 'tool_reference', tool_name: CALENDAR.name }],
    });
  });

  it('change nothing for a request whose tools are the same for everyone', () => {
    const { tools } = wire({ tools: [tool('get_weather')], rawVendorTools: [] });
    expect(tools).toEqual([
      {
        name: 'get_weather',
        description: 'get_weather',
        input_schema: { type: 'object' },
        cache_control: { type: 'ephemeral' },
      },
    ]);
  });
});
