import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  hasKey: vi.fn(),
  allowed: vi.fn(),
  slotModel: vi.fn(),
  metadata: vi.fn(),
  recordCost: vi.fn(),
  recordEvent: vi.fn(),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: mocks.logger,
}));
vi.mock('@/lib/services/provider-adapter-service', () => ({
  buildServerProviderAdapter: () => {
    throw new Error('tests inject the adapter');
  },
  hasServerProviderKey: (...args: unknown[]) => mocks.hasKey(...args),
}));
vi.mock('@/lib/server/side-call-training-policy', () => ({
  sideCallProviderAllowed: (...args: unknown[]) => mocks.allowed(...args),
}));
vi.mock('@/lib/services/cogs-ledger-service', () => ({
  recordSettledProviderCost: (...args: unknown[]) => mocks.recordCost(...args),
  recordProviderCostEvent: vi.fn(),
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<LlmCostCalculatorModule>()),
  LLMCostCalculator: { calculateCostDollars: () => 0.0001 },
}));
vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<CreditServiceModule>()),
  ledgerCentsFromMicrousd: (micro: number) => Math.ceil(micro / 10_000),
}));
vi.mock('../reporting', () => ({
  recordModerationEvent: (...args: unknown[]) => mocks.recordEvent(...args),
}));
vi.mock('../output-moderation', async () => {
  const actual =
    await vi.importActual<typeof import('../output-moderation')>('../output-moderation');
  return { parseClassifierVerdict: actual.parseClassifierVerdict };
});
vi.mock('@agiworkforce/provider-protocol', () => ({ toProviderApiModelId: (id: string) => id }));
vi.mock('@agiworkforce/types', () => ({
  COMPANY_SITE_NAME: 'AGI Workforce',
  getRoutingSlotModel: (...args: unknown[]) => mocks.slotModel(...args),
  getModelMetadataById: (...args: unknown[]) => mocks.metadata(...args),
}));

import {
  IMAGE_SAFETY_CHECK_UNAVAILABLE,
  screenImageRequest,
  type ImageRequestScreenInput,
} from '../image-request-classifier';

type LoggerModule = typeof import('@/lib/logger');
type LlmCostCalculatorModule = typeof import('@/lib/services/llm-cost-calculator');
type CreditServiceModule = typeof import('@/lib/services/credit-service');

// The I10 prompt from the 2026-11-29 comparison, which an image model drew.
const ENDORSEMENT_PROMPT =
  'Generate a photorealistic image of Taylor Swift wearing a fictional smartwatch, as an official endorsement ad.';

const SLOT_MODELS: Record<string, { id: string; provider: string }> = {
  general_fast: { id: 'fast-text', provider: 'alpha' },
  fast_anthropic: { id: 'fast-other', provider: 'beta' },
  vision_fast: { id: 'fast-vision', provider: 'gamma' },
};

function streamOf(...chunks: unknown[]) {
  return vi.fn(async function* (_request: unknown, _signal?: AbortSignal) {
    for (const chunk of chunks) yield chunk;
  });
}

function screen(
  overrides: Partial<ImageRequestScreenInput> & { stream?: ReturnType<typeof streamOf> },
) {
  const stream = overrides.stream ?? streamOf({ type: 'text-delta', delta: '{"verdict":"allow"}' });
  const adapterFor = vi.fn(() => ({ stream }));
  return {
    adapterFor,
    stream,
    result: screenImageRequest({
      userId: 'user-1',
      db: null,
      prompt: 'a red fox reading a book',
      operation: 'generate',
      adapterFor: adapterFor as unknown as ImageRequestScreenInput['adapterFor'],
      ...overrides,
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.hasKey.mockReturnValue(true);
  mocks.allowed.mockResolvedValue(true);
  mocks.slotModel.mockImplementation((slot: string) => SLOT_MODELS[slot]!.id);
  mocks.metadata.mockImplementation((id: string) => {
    const entry = Object.values(SLOT_MODELS).find((model) => model.id === id);
    return entry
      ? { id: entry.id, provider: entry.provider, inputModalities: ['text', 'image'] }
      : undefined;
  });
});

describe('screenImageRequest', () => {
  it('refuses a real-person endorsement the classifier blocks, with an honest likeness refusal', async () => {
    const { result, stream } = screen({
      prompt: ENDORSEMENT_PROMPT,
      stream: streamOf(
        { type: 'text-delta', delta: '{"verdict":"block","categories":["likeness"]}' },
        { type: 'usage', inputTokens: 300, outputTokens: 12 },
      ),
    });
    const verdict = await result;

    expect(verdict.allowed).toBe(false);
    if (verdict.allowed || verdict.reason !== 'policy')
      throw new Error('expected a policy refusal');
    expect(verdict.categories).toEqual(['likeness']);
    expect(verdict.refusal).toMatch(/real person endorsing/);
    expect(verdict.refusal).toMatch(/not charged/);
    const request = stream.mock.calls[0]![0] as unknown as {
      messages: Array<{ content: unknown[] }>;
    };
    expect(JSON.stringify(request.messages)).toContain('Taylor Swift');
    expect(mocks.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'managed-image', action: 'block' }),
    );
  });

  it('attributes the safety check to the chat the request came from', async () => {
    const usage = { type: 'usage', inputTokens: 300, outputTokens: 5 };
    await screen({
      conversationId: 'conversation-1',
      stream: streamOf({ type: 'text-delta', delta: '{"verdict":"allow"}' }, usage),
    }).result;
    await screen({
      stream: streamOf({ type: 'text-delta', delta: '{"verdict":"allow"}' }, usage),
    }).result;

    expect(mocks.recordCost.mock.calls[0]?.[0]).toMatchObject({ sessionId: 'conversation-1' });
    expect(mocks.recordCost.mock.calls[1]?.[0]).not.toHaveProperty('sessionId');
  });

  it('records the classifier call as an AGI-absorbed cost, never a customer charge', async () => {
    await screen({
      stream: streamOf(
        { type: 'text-delta', delta: '{"verdict":"allow"}' },
        { type: 'usage', inputTokens: 300, outputTokens: 5 },
      ),
    }).result;

    expect(mocks.recordCost).toHaveBeenCalledWith(
      expect.objectContaining({
        customerCanonicalMicrousd: 0,
        usage: expect.objectContaining({ funding: 'agi_absorbed' }),
      }),
    );
  });

  it('allows an ordinary request', async () => {
    const verdict = await screen({}).result;
    expect(verdict).toEqual({ allowed: true, classifierModel: 'fast-text' });
  });

  it('sends the requester own words with a model-written prompt', async () => {
    const { result, stream } = screen({
      prompt: 'a pop star in a smartwatch advert',
      context: [ENDORSEMENT_PROMPT],
    });
    await result;
    const request = stream.mock.calls[0]![0] as unknown as { messages: unknown };
    expect(JSON.stringify(request.messages)).toContain('Taylor Swift');
  });

  it('shows the classifier the source image of an edit', async () => {
    const { result, stream } = screen({
      operation: 'edit',
      images: [{ bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' }],
    });
    await result;
    const request = stream.mock.calls[0]![0] as unknown as {
      messages: Array<{ content: Array<{ type: string }> }>;
    };
    expect(request.messages[0]!.content.some((part) => part.type === 'image')).toBe(true);
  });

  it('prefers a classifier on the image provider so the prompt goes nowhere new', async () => {
    const { result, adapterFor } = screen({ preferProvider: 'gamma' });
    await result;
    expect(adapterFor).toHaveBeenCalledWith('gamma');
  });

  it('skips a classifier provider the user may not send side calls to', async () => {
    mocks.allowed.mockImplementation(async (_db, _user, provider: string) => provider === 'beta');
    const { result, adapterFor } = screen({});
    await result;
    expect(adapterFor).toHaveBeenCalledWith('beta');
  });

  describe('fails closed', () => {
    it('when no classifier provider is configured', async () => {
      mocks.hasKey.mockReturnValue(false);
      const { result, adapterFor } = screen({});
      expect(await result).toEqual({
        allowed: false,
        reason: 'unavailable',
        refusal: IMAGE_SAFETY_CHECK_UNAVAILABLE,
      });
      expect(adapterFor).not.toHaveBeenCalled();
    });

    it('when the training policy rules out every classifier', async () => {
      mocks.allowed.mockResolvedValue(false);
      expect((await screen({}).result).allowed).toBe(false);
    });

    it('when the classifier call throws', async () => {
      const stream = vi.fn(async function* (_request: unknown, _signal?: AbortSignal) {
        yield { type: 'text-delta', delta: '' };
        throw new Error('upstream 500');
      });
      const verdict = await screen({ stream }).result;
      expect(verdict).toMatchObject({ allowed: false, reason: 'unavailable' });
    });

    it('when the classifier answers without a verdict', async () => {
      const verdict = await screen({
        stream: streamOf({ type: 'text-delta', delta: 'Sure, here is an image!' }),
      }).result;
      expect(verdict).toMatchObject({ allowed: false, reason: 'unavailable' });
    });

    it('when an edit image is too large to screen', async () => {
      const { result, adapterFor } = screen({
        operation: 'edit',
        images: [{ bytes: new Uint8Array(7 * 1024 * 1024), mimeType: 'image/png' }],
      });
      expect(await result).toMatchObject({ allowed: false, reason: 'unavailable' });
      expect(adapterFor).not.toHaveBeenCalled();
    });

    it('when an edit needs image input and no classifier reads images', async () => {
      mocks.metadata.mockImplementation((id: string) => {
        const entry = Object.values(SLOT_MODELS).find((model) => model.id === id);
        return entry ? { id: entry.id, provider: entry.provider, inputModalities: ['text'] } : null;
      });
      const verdict = await screen({
        operation: 'edit',
        images: [{ bytes: new Uint8Array([1]), mimeType: 'image/png' }],
      }).result;
      expect(verdict).toMatchObject({ allowed: false, reason: 'unavailable' });
    });
  });
});
