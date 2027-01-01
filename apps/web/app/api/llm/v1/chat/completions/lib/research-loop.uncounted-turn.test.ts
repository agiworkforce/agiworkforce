import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireProviderDefaultModel } from '@agiworkforce/types';

type LoggerModule = typeof import('@/lib/logger');
type RequestServiceModule = typeof import('@/lib/services/managed-usage-request-service');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');

const mocks = vi.hoisted(() => ({
  provider: vi.fn(),
  absorb: vi.fn(async (_input: Record<string, unknown>) => null),
  uncharged: vi.fn(async (..._args: unknown[]) => true),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: mocks.provider,
}));
vi.mock('./ungiven-step', () => ({ ungivenStepStaysUncharged: mocks.uncharged }));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<RequestServiceModule>()),
  coverManagedUsageStep: vi.fn(async () => ({ availableMicrousd: 1_000_000 })),
  recordAbsorbedManagedUsage: mocks.absorb,
}));

import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';
import type { ProcessedRequest } from './request-processor';
import { runResearchLoop } from './research-loop';
import type { ToolLoopStepSink } from './tool-loop-anthropic';

const MODEL = requireProviderDefaultModel('google');

function research(): ProcessedRequest {
  return {
    requestId: 'req-research-1',
    requestedModel: MODEL,
    provider: 'google',
    estimatedCostCents: 2,
    isFlagshipRequest: false,
    managedUsage: {
      userId: 'user-1',
      idempotencyKey: 'research-1',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostMicrousd: 1_000_000,
      estimatedCostCents: 100,
    },
    chatRequest: { model: MODEL },
    llmRequest: {
      model: MODEL,
      messages: [{ role: 'user', content: 'research the topic' }],
      max_tokens: 2_048,
      tools: [{ google_search: {} }],
    },
  } as unknown as ProcessedRequest;
}

/** Every call of the run thinks for a while, and then fails before its counts come. */
function everyCallFails(status: number, thinkingText = 'Let me see. '.repeat(50)): void {
  mocks.provider.mockImplementation(async (...args: unknown[]) => {
    Object.assign(args[4] as ToolLoopStepSink, { thinkingText });
    throw Object.assign(new Error('the provider answered'), { status });
  });
}

async function run() {
  const usage = createObservedProviderUsage();
  const faults: boolean[] = [];
  const loop = runResearchLoop(
    research(),
    { userId: 'user-1', token: '' },
    { usage, onProviderFault: (fault) => faults.push(fault) },
  );
  for await (const _chunk of loop) void _chunk;
  return { usage, faults };
}

describe('a Deep Research call that failed before its counts came', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uncharged.mockResolvedValue(true);
  });

  it('is booked at our estimate and left out of what the run used', async () => {
    everyCallFails(400);
    const { usage, faults } = await run();

    expect(usage.providerCalls).toBe(0);
    expect(mocks.absorb).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptRef: expect.stringMatching(/^research:/),
        providerCostMicrousd: expect.any(Number),
      }),
    );
    expect(mocks.absorb.mock.calls[0]![0]['providerCostMicrousd']).toBeGreaterThan(0);
    expect(mocks.uncharged.mock.calls[0]![1]).toMatchObject({ neverCharged: false });
    expect(faults.at(-1)).toBe(false);
  });

  it('is part of what the run used once the day allows no more uncharged turns', async () => {
    mocks.uncharged.mockResolvedValue(false);
    everyCallFails(400);
    const { usage } = await run();

    expect(usage.providerCalls).toBeGreaterThan(0);
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
    expect(mocks.absorb).not.toHaveBeenCalled();
  });

  it('is told apart when the provider alone failed it', async () => {
    everyCallFails(401);
    const { faults } = await run();

    expect(mocks.uncharged.mock.calls[0]![1]).toMatchObject({ neverCharged: true });
    expect(faults.at(-1)).toBe(true);
  });

  it('is booked nowhere when the provider refused it', async () => {
    everyCallFails(400, '');
    const { usage } = await run();

    expect(usage.providerCalls).toBe(0);
    expect(mocks.absorb).not.toHaveBeenCalled();
  });
});
