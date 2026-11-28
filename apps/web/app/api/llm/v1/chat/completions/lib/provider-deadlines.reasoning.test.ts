import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listCanonicalModels,
  type ChatRequest,
  type ModelMetadata,
  type ProviderAdapter,
} from '@agiworkforce/types';
import {
  CHAT_TOOL_LOOP_BUDGET_MS,
  FIRST_TOKEN_FAILOVER_RESERVE_MS,
  PROVIDER_FIRST_TOKEN_DEADLINE_MS,
  REASONING_FIRST_TOKEN_DEADLINES_MS,
  TURN_FIRST_TOKEN_BUDGET_MS,
} from '@/lib/deadline-policy';
import {
  ProviderFirstTokenDeadlineError,
  firstTokenDeadlineMs,
  firstTokenDeadlinesFor,
  hasFirstTokenBudgetLeft,
  startProviderStreamWithinTurnDeadlines,
} from './provider-deadlines';

vi.mock('server-only', () => ({}));

const DEFAULT_FIRST_TOKEN_DEADLINES = {
  providerMs: PROVIDER_FIRST_TOKEN_DEADLINE_MS,
  turnMs: TURN_FIRST_TOKEN_BUDGET_MS,
};

function find(predicate: (model: ModelMetadata) => boolean, what: string): ModelMetadata {
  const model = listCanonicalModels().find(predicate);
  if (!model) throw new Error(`the catalogue carries no ${what}`);
  return model;
}

const alwaysReasoning = find(
  (model) =>
    model.reasoning?.capable === true &&
    model.reasoning.canDisableThinking === false &&
    model.reasoning.defaultEffort === 'medium' &&
    (model.reasoning.supportedEfforts ?? []).includes('xhigh'),
  'model that always reasons with a medium default',
);

const optionalReasoning = find(
  (model) => model.reasoning?.capable === true && model.reasoning.canDisableThinking === true,
  'model whose reasoning can be switched off',
);

describe('firstTokenDeadlinesFor', () => {
  it.each(['high', 'xhigh', 'max'] as const)(
    'waits longer for a model that always reasons at %s',
    (effort) => {
      const providerMs = REASONING_FIRST_TOKEN_DEADLINES_MS[effort];
      expect(providerMs).toBeGreaterThan(PROVIDER_FIRST_TOKEN_DEADLINE_MS);
      expect(firstTokenDeadlinesFor(alwaysReasoning.id, effort)).toEqual({
        providerMs,
        turnMs: (providerMs ?? 0) + FIRST_TOKEN_FAILOVER_RESERVE_MS,
      });
    },
  );

  it('keeps the default deadline at low and medium effort and at the model default', () => {
    for (const effort of ['low', 'medium', undefined]) {
      expect(firstTokenDeadlinesFor(alwaysReasoning.id, effort)).toEqual(
        DEFAULT_FIRST_TOKEN_DEADLINES,
      );
    }
  });

  it('keeps the default deadline for a model that can stop reasoning', () => {
    expect(firstTokenDeadlinesFor(optionalReasoning.id, 'max')).toEqual(
      DEFAULT_FIRST_TOKEN_DEADLINES,
    );
  });

  it('leaves half the stream budget for the answer at the longest wait', () => {
    const longest = Math.max(
      ...Object.values(REASONING_FIRST_TOKEN_DEADLINES_MS).filter(
        (ms): ms is number => ms !== undefined,
      ),
    );
    expect(longest + FIRST_TOKEN_FAILOVER_RESERVE_MS).toBeLessThanOrEqual(
      CHAT_TOOL_LOOP_BUDGET_MS / 2,
    );
    expect(TURN_FIRST_TOKEN_BUDGET_MS - PROVIDER_FIRST_TOKEN_DEADLINE_MS).toBe(
      FIRST_TOKEN_FAILOVER_RESERVE_MS,
    );
  });

  it('still leaves the failover reserve after an extended attempt', () => {
    const deadlines = firstTokenDeadlinesFor(alwaysReasoning.id, 'xhigh');
    expect(firstTokenDeadlineMs(0, deadlines)).toBe(deadlines.providerMs);
    expect(hasFirstTokenBudgetLeft(deadlines.providerMs, deadlines)).toBe(true);
    expect(firstTokenDeadlineMs(deadlines.providerMs, deadlines)).toBe(
      FIRST_TOKEN_FAILOVER_RESERVE_MS,
    );
    expect(hasFirstTokenBudgetLeft(deadlines.turnMs, deadlines)).toBe(false);
  });
});

describe('startProviderStreamWithinTurnDeadlines for a long reasoning request', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function silentAdapter(): ProviderAdapter {
    return {
      id: 'openai',
      label: 'OpenAI',
      auth: [],
      config: {},
      async catalog() {
        return [];
      },
      stream: async function* (_req: ChatRequest, signal: AbortSignal) {
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
        yield { type: 'done' } as never;
      },
    };
  }

  it('waits the longer deadline for an extra high attempt, then leaves the failover its reserve', async () => {
    const deadlines = firstTokenDeadlinesFor(alwaysReasoning.id, 'xhigh');
    const started = startProviderStreamWithinTurnDeadlines(
      silentAdapter(),
      { model: alwaysReasoning.id, messages: [], effort: 'xhigh' } as ChatRequest,
      new AbortController().signal,
      () => new Error('mapped'),
      { firstTokenMs: firstTokenDeadlineMs(0, deadlines), firstTokenDeadlines: deadlines },
    );
    const outcome = started.then(
      () => null,
      (error: unknown) => error,
    );
    let settled = false;
    void outcome.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(PROVIDER_FIRST_TOKEN_DEADLINE_MS + 1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(deadlines.providerMs - PROVIDER_FIRST_TOKEN_DEADLINE_MS);
    const error = await outcome;
    expect(error).toBeInstanceOf(ProviderFirstTokenDeadlineError);
    expect((error as ProviderFirstTokenDeadlineError).deadlineMs).toBe(deadlines.providerMs);

    const elapsedMs = deadlines.providerMs + 1;
    expect(hasFirstTokenBudgetLeft(elapsedMs, deadlines)).toBe(true);
    expect(firstTokenDeadlineMs(elapsedMs, deadlines)).toBe(FIRST_TOKEN_FAILOVER_RESERVE_MS - 1);
  });
});
