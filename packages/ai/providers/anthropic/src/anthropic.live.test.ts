import { describe, expect, it } from 'vitest';
import {
  getModelsForProvider,
  requireProviderDefaultModel,
  type StreamChunk,
} from '@agiworkforce/types';
import { formatStandaloneTurnContext } from '@agiworkforce/provider-protocol';

import { createAnthropicAdapter } from './index';

const liveEnabled = process.env['AGIWORKFORCE_LIVE_TEST'] === '1';
const apiKey = process.env['ANTHROPIC_API_KEY'];
const skip = !liveEnabled || !apiKey;
const LIVE_MODEL_ID = requireProviderDefaultModel('anthropic');
const TAKES_SYSTEM_MESSAGES = getModelsForProvider('anthropic').filter(
  (model) => model.cachePolicy?.effortUpdates === true,
);

// llm-guardrail-allow: env-gated live-provider test; makes real paid API calls, deliberately skipped without keys
describe.skipIf(skip)('Anthropic adapter live', () => {
  it('streams a tiny completion end-to-end', async () => {
    const adapter = createAnthropicAdapter({ apiKey });

    const ctrl = new AbortController();
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream(
      {
        model: LIVE_MODEL_ID,
        messages: [{ role: 'user', content: 'Say "ok" and nothing else.' }],
        maxOutputTokens: 32,
      },
      ctrl.signal,
    )) {
      chunks.push(chunk);
      if (chunks.length > 200) {
        ctrl.abort();
        break;
      }
    }

    const text = chunks
      .filter((c): c is Extract<StreamChunk, { type: 'text-delta' }> => c.type === 'text-delta')
      .map((c) => c.delta)
      .join('');
    const usage = chunks.find((c) => c.type === 'usage');
    const stop = chunks.find((c) => c.type === 'stop');
    const errors = chunks.filter((c) => c.type === 'error');

    expect(errors, `expected no error chunks, got: ${JSON.stringify(errors)}`).toHaveLength(0);
    expect(text.length).toBeGreaterThan(0);
    expect(usage).toBeDefined();
    expect(stop).toBeDefined();
    expect(stop?.type === 'stop' && stop.reason).not.toBe('error');
  }, 30_000);

  it.each(
    TAKES_SYSTEM_MESSAGES.map((model) => [model.id, model.reasoning?.defaultEffort] as const),
  )(
    '%s takes turn context as a system message after a tool result, with an effort message',
    async (model, defaultEffort) => {
      const effort = defaultEffort === 'low' ? 'high' : 'low';
      const context = formatStandaloneTurnContext(
        `The current UTC date and time is ${new Date().toISOString()}.`,
      );
      const requests: Array<{ messages: unknown[]; thinking?: unknown }> = [];
      const refusals: string[] = [];
      const adapter = createAnthropicAdapter({
        apiKey,
        fetch: async (input, init) => {
          requests.push(JSON.parse(String(init?.body)) as (typeof requests)[number]);
          const response = await fetch(input, init);
          if (!response.ok) refusals.push(`${response.status} ${await response.clone().text()}`);
          return response;
        },
      });

      const chunks: StreamChunk[] = [];
      for await (const chunk of adapter.stream(
        {
          model,
          system: 'You edit files with the tools you are given.',
          messages: [
            { role: 'user', content: 'Change the first comment in format.js, then answer: done.' },
            {
              role: 'assistant',
              content: [
                {
                  type: 'tool_use',
                  id: 'toolu_edit_1',
                  name: 'edit_file',
                  input: { path: 'format.js' },
                },
              ],
            },
            {
              role: 'user',
              content: [
                {
                  type: 'tool_result',
                  toolUseId: 'toolu_edit_1',
                  content: 'Successfully edited format.js',
                },
              ],
            },
            { role: 'user', content: [{ type: 'text', text: context, turnContext: true }] },
          ],
          tools: [
            {
              name: 'edit_file',
              description: 'Edit a file',
              inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
            },
          ],
          thinking: { type: 'adaptive' },
          effort,
          promptCache: { repliesRecordEffort: true },
          maxOutputTokens: 1024,
        },
        AbortSignal.timeout(60_000),
      )) {
        chunks.push(chunk);
      }

      // The adapter drops what a 400 refuses and asks again, so an answer alone proves nothing.
      expect(refusals).toEqual([]);
      expect(chunks.filter((chunk) => chunk.type === 'error')).toEqual([]);
      expect(chunks.some((chunk) => chunk.type === 'stop')).toBe(true);
      expect(requests[0]?.thinking).toMatchObject({ type: 'adaptive' });
      expect(requests[0]?.messages[1]).toEqual({
        role: 'system',
        content: [],
        output_config: { effort },
      });
      expect(requests[0]?.messages.at(-1)).toEqual({
        role: 'system',
        content: [{ type: 'text', text: context }],
      });
    },
    90_000,
  );

  it('exposes a non-empty model catalog', async () => {
    const adapter = createAnthropicAdapter({ apiKey });
    const catalog = await adapter.catalog();
    expect(catalog.length).toBeGreaterThan(0);
    expect(catalog.every((m) => m.provider === 'anthropic')).toBe(true);
  });
});

// llm-guardrail-allow: visible placeholder row so skipped live suites stay discoverable in test output
describe.skipIf(!skip)('Anthropic adapter live (skipped)', () => {
  it.skip('set AGIWORKFORCE_LIVE_TEST=1 + ANTHROPIC_API_KEY to run', () => {});
});
