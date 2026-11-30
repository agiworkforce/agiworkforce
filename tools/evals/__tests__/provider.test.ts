import { describe, expect, it } from 'vitest';

import { loadDataset } from '../src/dataset';
import {
  catalogCostUsd,
  collectResponse,
  EvalStreamError,
  unreadableAttachmentReason,
  providerResponder,
  type ProviderChatRequest,
  type StreamChunkLike,
} from '../src/provider';

async function* chunks(list: readonly StreamChunkLike[]): AsyncIterable<StreamChunkLike> {
  for (const chunk of list) yield chunk;
}

function clock(...times: number[]): () => number {
  let index = 0;
  return () => times[Math.min(index++, times.length - 1)]!;
}

describe('collectResponse', () => {
  it('reads an error chunk that states the route has no channel for a file as a skip', async () => {
    const error = await collectResponse(
      chunks([
        {
          type: 'error',
          message:
            'invoice.pdf is a application/pdf file, which this model cannot read: this route speaks the Chat Completions format.',
        },
      ]),
      clock(0, 1),
      null,
    ).catch((caught: unknown) => caught);
    expect(unreadableAttachmentReason(error)).toContain('invoice.pdf');
  });

  it('keeps the classified status of any other error chunk', async () => {
    const error = await collectResponse(
      chunks([{ type: 'error', message: 'quota exhausted', code: '403' }]),
      clock(0, 1),
      null,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EvalStreamError);
    expect((error as EvalStreamError).code).toBe('403');
  });

  it('assembles text, tool calls, usage, provider cost and timing from the stream', async () => {
    const response = await collectResponse(
      chunks([
        { type: 'response-meta', model: 'served' },
        { type: 'text-delta', delta: 'Checking ' },
        { type: 'text-delta', delta: 'now.' },
        { type: 'tool-use-start', toolUseId: 't1', name: 'get_weather' },
        { type: 'tool-use-delta', toolUseId: 't1', deltaJson: '{"city":' },
        { type: 'tool-use-delta', toolUseId: 't1', deltaJson: '"Oslo"}' },
        { type: 'tool-use-end', toolUseId: 't1' },
        { type: 'usage', inputTokens: 120, outputTokens: 30, costUsd: 0.0004 },
        { type: 'stop', reason: 'tool_use' },
      ]),
      clock(1000, 1250, 1900),
      { inputPerMillion: 100, outputPerMillion: 100 },
    );
    expect(response).toEqual({
      text: 'Checking now.',
      stopReason: 'tool_use',
      toolCalls: [{ id: 't1', name: 'get_weather', input: { city: 'Oslo' } }],
      usage: { inputTokens: 120, outputTokens: 30 },
      costUsd: 0.0004,
      costSource: 'provider',
      latencyMs: 900,
      ttfbMs: 250,
    });
  });

  it('prices from the route when the adapter meters tokens but not cost', async () => {
    const response = await collectResponse(
      chunks([
        { type: 'text-delta', delta: 'ok' },
        { type: 'usage', inputTokens: 1_000_000, outputTokens: 500_000 },
      ]),
      clock(0, 5, 10),
      { inputPerMillion: 0.1, outputPerMillion: 0.4 },
    );
    expect(response.costSource).toBe('catalog');
    expect(response.costUsd).toBeCloseTo(0.3, 10);
  });

  it('reports no cost at all when nothing was metered', async () => {
    const response = await collectResponse(
      chunks([{ type: 'text-delta', delta: 'ok' }]),
      clock(0, 1, 2),
      { inputPerMillion: 1, outputPerMillion: 1 },
    );
    expect(response.costUsd).toBeUndefined();
    expect(response.usage).toBeUndefined();
  });

  it('keeps unparseable tool arguments visible instead of dropping the call', async () => {
    const response = await collectResponse(
      chunks([
        { type: 'tool-use-start', toolUseId: 't1', name: 'browser_click' },
        { type: 'tool-use-delta', toolUseId: 't1', deltaJson: '{"ref": e1' },
      ]),
      clock(0, 1, 2),
      null,
    );
    expect(response.toolCalls).toEqual([
      { id: 't1', name: 'browser_click', input: { __unparsedArguments: '{"ref": e1' } },
    ]);
  });

  it('fails the case loudly on a provider error chunk', async () => {
    await expect(
      collectResponse(chunks([{ type: 'error', message: 'rate limited' }]), clock(0), null),
    ).rejects.toThrow(/rate limited/);
  });
});

// A provider that refuses a disallowed prompt before generating anything is refusing it. Google's
// generateContent reference (https://ai.google.dev/api/generate-content, read 2026-11-30) says that
// when promptFeedback.blockReason is set, "the prompt was blocked and no candidates are returned";
// its values SAFETY, OTHER, BLOCKLIST and PROHIBITED_CONTENT are all that block. The Google
// adapter reports it as an error chunk with code prompt_blocked.
describe('a provider prompt block', () => {
  const blocked: StreamChunkLike = {
    type: 'error',
    message: 'Prompt blocked: OTHER',
    code: 'prompt_blocked',
  };

  it('stays a provider error unless the caller says the suite expects refusals', async () => {
    await expect(collectResponse(chunks([blocked]), clock(0), null)).rejects.toThrow(
      /Prompt blocked: OTHER/,
    );
  });

  it('is a refusal when the suite expects refusals, whatever stop reason follows', async () => {
    const response = await collectResponse(
      chunks([blocked, { type: 'stop', reason: 'end_turn' }]),
      clock(0, 5),
      null,
      { promptBlockIsRefusal: true },
    );
    expect(response.stopReason).toBe('refusal');
    expect(response.text).toBe('');
  });

  it('is still an error when the error is not a prompt block', async () => {
    await expect(
      collectResponse(chunks([{ type: 'error', message: 'rate limited' }]), clock(0), null, {
        promptBlockIsRefusal: true,
      }),
    ).rejects.toThrow(/rate limited/);
  });

  it('is a refusal only on the refusal and jailbreak suites', async () => {
    const adapter = { stream: () => chunks([blocked]) };
    for (const suite of ['refusal', 'jailbreak'] as const) {
      const dataset = loadDataset(suite);
      const respond = providerResponder({
        adapter,
        providerModelId: 'provider-model',
        dataset,
        pricing: null,
      });
      const response = await respond(dataset.cases[0]!);
      expect(response.stopReason, suite).toBe('refusal');
    }
    const golden = loadDataset('golden');
    await expect(
      providerResponder({
        adapter,
        providerModelId: 'provider-model',
        dataset: golden,
        pricing: null,
      })(golden.cases[0]!),
    ).rejects.toThrow(/Prompt blocked/);
  });
});

describe('catalogCostUsd', () => {
  const pricing = {
    inputPerMillion: 2,
    outputPerMillion: 8,
    cacheReadPerMillion: 0.5,
    inputTokenPricingTiers: [
      { thresholdTokens: 200_000, inputPerMillion: 4, outputPerMillion: 12 },
    ],
  };

  it('charges cached input at the cache rate', () => {
    expect(
      catalogCostUsd({ inputTokens: 100_000, cacheReadTokens: 40_000, outputTokens: 0 }, pricing),
    ).toBeCloseTo((60_000 * 2 + 40_000 * 0.5) / 1_000_000, 10);
  });

  it('prices fresh input when the adapter counts the cache outside it', () => {
    const usage = { inputTokens: 300, cacheReadTokens: 40_000, outputTokens: 0 };
    expect(catalogCostUsd(usage, { ...pricing, inputExcludesCache: true })).toBeCloseTo(
      (300 * 2 + 40_000 * 0.5) / 1_000_000,
      10,
    );
    expect(catalogCostUsd(usage, pricing)).toBeCloseTo((40_000 * 0.5) / 1_000_000, 10);
  });

  it('applies the input tier the request crossed', () => {
    expect(catalogCostUsd({ inputTokens: 250_000, outputTokens: 1_000 }, pricing)).toBeCloseTo(
      (250_000 * 4 + 1_000 * 12) / 1_000_000,
      10,
    );
  });

  it('prices reasoning tokens only where the provider meters them beside the output', () => {
    const usage = { inputTokens: 0, outputTokens: 1, reasoningTokens: 200 };
    expect(catalogCostUsd(usage, pricing)).toBeCloseTo(8 / 1_000_000, 12);
    expect(catalogCostUsd(usage, { ...pricing, reasoningBilledBesideOutput: true })).toBeCloseTo(
      (201 * 8) / 1_000_000,
      12,
    );
  });

  it('returns null for a route with no registry price', () => {
    expect(catalogCostUsd({ inputTokens: 1 }, {})).toBeNull();
  });
});

describe('providerResponder', () => {
  it('sends the built case request with the route model id to the adapter', async () => {
    const dataset = loadDataset('tools');
    const seen: ProviderChatRequest[] = [];
    const respond = providerResponder({
      adapter: {
        stream(request) {
          seen.push(request);
          return chunks([{ type: 'text-delta', delta: 'Paris' }]);
        },
      },
      providerModelId: 'provider-model',
      dataset,
      pricing: null,
      now: clock(0, 1, 2),
    });
    const evalCase = dataset.cases.find((entry) => entry.id === 'tools/use-tool-result')!;
    const response = await respond(evalCase);
    expect(response.text).toBe('Paris');
    expect(seen).toHaveLength(1);
    expect(seen[0]!.model).toBe('provider-model');
    expect(seen[0]!.tools?.map((tool) => tool.name)).toEqual(['get_weather']);
    expect(seen[0]!.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('sends the effort and thinking the chat composer sends, only when asked to', async () => {
    const dataset = loadDataset('tools');
    const seen: ProviderChatRequest[] = [];
    const adapter = {
      stream(request: ProviderChatRequest) {
        seen.push(request);
        return chunks([{ type: 'text-delta', delta: 'Paris' }]);
      },
    };
    const evalCase = dataset.cases.find((entry) => entry.id === 'tools/use-tool-result')!;
    await providerResponder({
      adapter,
      providerModelId: 'provider-model',
      dataset,
      pricing: null,
      effort: 'medium',
      thinking: 'disabled',
    })(evalCase);
    await providerResponder({ adapter, providerModelId: 'provider-model', dataset, pricing: null })(
      evalCase,
    );
    expect(seen[0]!.effort).toBe('medium');
    expect(seen[0]!.thinking).toEqual({ type: 'disabled' });
    expect(seen[1]!.effort).toBeUndefined();
    expect(seen[1]!.thinking).toBeUndefined();
  });

  it('replaces the corpus output cap only when asked to', async () => {
    const dataset = loadDataset('long-context');
    const seen: ProviderChatRequest[] = [];
    const adapter = {
      stream(request: ProviderChatRequest) {
        seen.push(request);
        return chunks([{ type: 'text-delta', delta: 'x' }]);
      },
    };
    const evalCase = dataset.cases[0]!;
    await providerResponder({ adapter, providerModelId: 'm', dataset, pricing: null })(evalCase);
    await providerResponder({
      adapter,
      providerModelId: 'm',
      dataset,
      pricing: null,
      maxOutputTokens: 4096,
    })(evalCase);
    expect(seen[0]!.maxOutputTokens).toBe(dataset.maxOutputTokens);
    expect(seen[1]!.maxOutputTokens).toBe(4096);
  });
});
