import { describe, expect, it, vi } from 'vitest';
import { getDefaultModelFor, getModelMetadataById, modelsCatalog } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';

import { estimateManagedPromptTokens } from './request-processor';
import {
  affordableHostedTools,
  answeredPrompt,
  expectedImageTokens,
  expectedStepCost,
  hostedToolsMicrousd,
  withHostedToolLimits,
} from './step-hold';

const MODEL = getModelMetadataById(getDefaultModelFor('premium', 'chat')!)!;
const OUTPUT = 500;
type Input = Parameters<typeof expectedStepCost>[0];
type Request = Input['request'];

const request = (characters: number, text = 'word ', extra: Partial<Request> = {}): Request =>
  ({
    model: MODEL.id,
    messages: [{ role: 'user', content: text.repeat(Math.ceil(characters / text.length)) }],
    max_tokens: OUTPUT,
    ...extra,
  }) as Request;
const costOf = (asked: Request, options: Partial<Input> = {}) =>
  expectedStepCost({ provider: MODEL.provider, request: asked, ...options });
const cost = (asked: Request, options: Partial<Input> = {}) => costOf(asked, options).callMicrousd;
const charged = (
  model: string,
  usage: Partial<Parameters<typeof LLMCostCalculator.calculateListCostMicrousd>[2]>,
) =>
  LLMCostCalculator.calculateListCostMicrousd(getModelMetadataById(model)!.provider, model, {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    ...usage,
  })!;

function png(width: number, height: number): string {
  const bytes = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return `data:image/png;base64,${bytes.toString('base64')}`;
}
const withParts = (parts: unknown[]): Request => {
  const asked = request(40);
  (asked.messages[0] as unknown as Record<string, unknown>)['multimodal_content'] = parts;
  return asked;
};

describe('what a provider call is expected to cost', () => {
  it('is what admission estimates for plain text', () => {
    const asked = request(350_000);
    expect(cost(asked)).toBe(
      LLMCostCalculator.estimateListCostMicrousd(
        MODEL.id,
        estimateManagedPromptTokens(asked),
        OUTPUT,
      ),
    );
  });

  it('counts a dense script by its characters', () => {
    expect(cost(request(30_000, '漢字仮名'))).toBeGreaterThanOrEqual(
      charged(MODEL.id, { promptTokens: 30_000, completionTokens: OUTPUT }),
    );
  });

  it('covers the output cap that is sent', () => {
    const room = (cap: number) => cost(request(1_000, 'word ', { max_tokens: cap }));
    expect(room(8_000) - room(1_000)).toBeCloseTo(
      charged(MODEL.id, { completionTokens: 7_000 }),
      -1,
    );
  });

  it('adds the price of a cache write only when the request asks for one', () => {
    const cached = Object.values(modelsCatalog.models).find(
      (model) => model.cachePolicy?.explicitBreakpoints && model.cached_write && !model.fastTier,
    )!;
    const asked = { ...request(400_000), model: cached.id } as Request;
    const provider = cached.provider;
    const plain = cost(asked, { provider });
    expect(cost({ ...asked, usePromptCache: true }, { provider })).toBeGreaterThan(plain);
    expect(cost({ ...asked, usePromptCache: false }, { provider })).toBe(plain);
  });

  it('counts tool calls, which the text of a message does not show', () => {
    const call = request(400);
    (call.messages[0] as unknown as Record<string, unknown>)['tool_calls'] = [
      { id: '1', function: { name: 'create_file', arguments: 'x'.repeat(40_000) } },
    ];
    expect(cost(call)).toBeGreaterThan(cost(request(400)));
  });

  it('holds the next call by what the provider counted, plus what was added since', () => {
    const answered = request(200_000);
    const previous = answeredPrompt('fixture', answered, {
      inputTokens: 30_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    const next = {
      ...answered,
      messages: [...answered.messages, { role: 'user', content: 'x'.repeat(2_000) }],
    } as Request;
    expect(cost(next, { previous })).toBeLessThan(cost(next));
    expect(cost(next, { previous })).toBeGreaterThanOrEqual(
      charged(MODEL.id, { promptTokens: 30_500, completionTokens: OUTPUT }),
    );
    expect(cost(next, { previous: { ...previous!, model: 'another-model' } })).toBe(cost(next));
  });
});

describe('what a picture or a page is expected to bill', () => {
  const ruleOf = (prefix: string) =>
    Object.values(modelsCatalog.models).find(
      (model) => model.id.startsWith(prefix) && model.imageInput?.tokenRule,
    )!.imageInput!.tokenRule;

  it('follows the published rule of each provider', () => {
    const photo = { width: 1_024, height: 1_024 };
    expect(expectedImageTokens(ruleOf('gpt-'), photo)).toBe(Math.ceil(32 * 32 * 1.2));
    expect(expectedImageTokens(ruleOf('gpt-'), { width: 8_000, height: 8_000 }, 'high')).toBe(
      3_000,
    );
    expect(expectedImageTokens(ruleOf('gpt-'), { width: 8_000, height: 8_000 }, 'low')).toBe(
      Math.ceil(16 * 16 * 1.2),
    );
    expect(expectedImageTokens(ruleOf('claude-'), photo)).toBe(37 * 37);
    expect(expectedImageTokens(ruleOf('claude-'), { width: 8_000, height: 8_000 })).toBe(4_784);
    expect(expectedImageTokens(ruleOf('gemini-'), photo)).toBe(1_120);
    expect(expectedImageTokens(undefined, photo)).toBe(37 * 37);
  });

  it('measures the picture that is sent, and takes a middle size for one it cannot see', () => {
    const picture = (url: string) => cost(withParts([{ type: 'image_url', image_url: { url } }]));
    expect(picture(png(2_000, 2_000))).toBeGreaterThan(picture(png(200, 200)));
    expect(picture('https://example.com/photo.jpg')).toBe(picture(png(1_024, 1_024)));
  });

  it('counts a PDF by its pages, not by its bytes', () => {
    const pdf = (pages: number, bytes: number) =>
      cost(
        withParts([
          {
            type: 'text',
            text: 'report.pdf',
            x_native_document: {
              filename: 'report.pdf',
              mediaType: 'application/pdf',
              data: 'A'.repeat(bytes),
              pageCount: pages,
              extractedTextComplete: true,
              fallbackPartCount: 0,
            },
          },
        ]),
      );
    expect(pdf(20, 1_000)).toBeGreaterThan(pdf(2, 1_000));
    expect(pdf(20, 4_000_000)).toBe(pdf(20, 1_000));
  });
});

describe('the searches a provider runs itself', () => {
  const searching = (type: string, uses?: number): Request =>
    request(400, 'word ', {
      tools: [
        { type, name: 'web_search', ...(uses === undefined ? {} : { max_uses: uses }) },
        { type: 'function', function: { name: 'read_record' } },
      ],
    } as Partial<Request>);

  it('are priced at their fee and the text a search typically adds', () => {
    const one = costOf(searching('web_search_20260209', 1), { provider: 'anthropic' });
    const five = costOf(searching('web_search_20260209', 5), { provider: 'anthropic' });
    expect(hostedToolsMicrousd(one)).toBeGreaterThanOrEqual(
      10_000 + charged(MODEL.id, { promptTokens: 6_000 }),
    );
    expect(hostedToolsMicrousd(five)).toBe(5 * hostedToolsMicrousd(one));
    expect(five.callMicrousd).toBe(one.callMicrousd);
    const unlimited = costOf(searching('web_search'), { hostedSearches: 4 });
    expect(unlimited.hostedTools).toEqual([expect.objectContaining({ kind: 'search', uses: 4 })]);
  });

  it('are as many as the room pays for, at least one on a plan', () => {
    const wanted = costOf(searching('web_search_20260209', 5), { provider: 'anthropic' });
    const each = wanted.hostedTools[0]!.microusd;
    const room = (searches: number) => wanted.callMicrousd + searches * each;
    expect(affordableHostedTools(wanted, room(5), 1)).toBeNull();
    expect(affordableHostedTools(wanted, room(2.5), 1)).toEqual({ search: 2 });
    expect(affordableHostedTools(wanted, 0, 1)).toEqual({ search: 1 });
    expect(affordableHostedTools(wanted, 0, 0)).toEqual({ search: 0 });
  });

  it('are limited on the tool that is sent, and dropped when none is paid for', () => {
    const asked = searching('web_search_20260209', 5);
    expect(withHostedToolLimits(asked, null)).toBe(asked);
    expect(withHostedToolLimits(asked, { search: 2 }).tools).toEqual([
      expect.objectContaining({ type: 'web_search_20260209', max_uses: 2 }),
      asked.tools![1],
    ]);
    const forced = { ...asked, tool_choice: 'required' };
    expect(withHostedToolLimits(forced, { search: 0 })).toMatchObject({
      tools: [asked.tools![1]],
      tool_choice: 'auto',
    });
  });

  it('are offered to Google without a number, which it does not take', () => {
    const asked = request(400, 'word ', { tools: [{ google_search: {} }] } as Partial<Request>);
    expect(withHostedToolLimits(asked, { search: 2 }).tools).toEqual([{ google_search: {} }]);
    expect(withHostedToolLimits(asked, { search: 0 }).tools).toBeUndefined();
  });
});
