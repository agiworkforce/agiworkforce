import type { SupportToolDefinitionView, SupportToolInvoker, SupportToolResult } from '../types';

/**
 * An in-memory invoker for tests of code that calls tools (the assistant's turn
 * runner). It has the real invoker's shape and contract: unknown tools and a
 * missing key are refused, a repeated key replays the first result, and every
 * call is kept in `calls` for assertions. It never touches a database.
 */

export type FakeToolResponse =
  | Omit<SupportToolResult, 'runId' | 'tool'>
  | ((input: unknown) => Omit<SupportToolResult, 'runId' | 'tool'>);

export interface FakeSupportToolInvoker extends SupportToolInvoker {
  readonly calls: { name: string; input: unknown; idempotencyKey: string }[];
}

export function createFakeSupportToolInvoker(fixtures: {
  conversationId?: string;
  definitions: SupportToolDefinitionView[];
  responses: Record<string, FakeToolResponse>;
}): FakeSupportToolInvoker {
  const calls: FakeSupportToolInvoker['calls'] = [];
  const byKey = new Map<string, SupportToolResult>();
  let next = 0;
  const runId = () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;

  return {
    conversationId: fixtures.conversationId ?? '00000000-0000-4000-8000-000000000000',
    calls,
    definitions: () => fixtures.definitions.map((definition) => ({ ...definition })),
    async invoke(name, input, options) {
      calls.push({ name, input, idempotencyKey: options?.idempotencyKey ?? '' });
      const key = `${name}:${options?.idempotencyKey ?? ''}`;
      const prior = byKey.get(key);
      if (prior) return { ...prior, replayed: true };
      const known = fixtures.definitions.some((definition) => definition.name === name);
      const response = fixtures.responses[name];
      let result: SupportToolResult;
      if (!known || !response) {
        result = {
          runId: runId(),
          tool: name,
          status: 'refused',
          summary: 'There is no such support tool.',
          findings: {},
          errorCode: 'unknown_tool',
        };
      } else if (!/^[A-Za-z0-9._:-]{8,120}$/.test(options?.idempotencyKey ?? '')) {
        result = {
          runId: runId(),
          tool: name,
          status: 'refused',
          summary: 'The tool call had no valid key, so nothing ran.',
          findings: {},
          errorCode: 'invalid_idempotency_key',
        };
      } else {
        const body = typeof response === 'function' ? response(input) : response;
        result = { runId: runId(), tool: name, ...body };
      }
      byKey.set(key, result);
      return result;
    },
  };
}
