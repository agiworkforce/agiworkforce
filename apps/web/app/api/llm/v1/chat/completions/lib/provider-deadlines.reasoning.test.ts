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
  REASONING_FIRST_TOKEN_CEILING_MS,
  TURN_FIRST_TOKEN_BUDGET_MS,
} from '@/lib/deadline-policy';
import {
  ProviderFirstTokenDeadlineError,
  firstTokenDeadlineMs,
  firstTokenDeadlinesFor,
  hasFirstTokenBudgetLeft,
  startProviderStreamWithinTurnDeadlines,
  withProviderDeadlines,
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

const aboveDefault = (() => {
  const reasoning = alwaysReasoning.reasoning;
  const supported = reasoning?.supportedEfforts ?? [];
  return supported.slice(supported.indexOf(reasoning?.defaultEffort ?? 'medium') + 1);
})();
const topEffort = aboveDefault.at(-1) ?? 'max';

describe('firstTokenDeadlinesFor', () => {
  it('waits longer for each step above the default, up to the ceiling at the top effort', () => {
    const waits = aboveDefault.map((effort) => firstTokenDeadlinesFor(alwaysReasoning.id, effort));
    expect(waits.length).toBeGreaterThan(1);
    for (const [index, wait] of waits.entries()) {
      expect(wait.providerMs).toBeGreaterThan(PROVIDER_FIRST_TOKEN_DEADLINE_MS);
      expect(wait.turnMs).toBe(wait.providerMs + FIRST_TOKEN_FAILOVER_RESERVE_MS);
      if (index > 0) expect(wait.providerMs).toBeGreaterThan(waits[index - 1]!.providerMs);
    }
    expect(waits.at(-1)?.providerMs).toBe(REASONING_FIRST_TOKEN_CEILING_MS);
  });

  it('lets the top effort of a frontier model think for minutes without a word', () => {
    expect(firstTokenDeadlinesFor(alwaysReasoning.id, topEffort).providerMs).toBeGreaterThanOrEqual(
      150_000,
    );
  });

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

  it('leaves a quarter of the stream budget for the answer at the longest wait', () => {
    expect(REASONING_FIRST_TOKEN_CEILING_MS + FIRST_TOKEN_FAILOVER_RESERVE_MS).toBeLessThanOrEqual(
      (CHAT_TOOL_LOOP_BUDGET_MS * 3) / 4,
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

describe('a provider stream that shows it is alive before it says anything', () => {
  const SILENT_THINK_MS = 150_000;
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function bounds() {
    const deadlines = firstTokenDeadlinesFor(alwaysReasoning.id, topEffort);
    return {
      firstTokenMs: deadlines.providerMs,
      connectMs: PROVIDER_FIRST_TOKEN_DEADLINE_MS,
      streamMs: CHAT_TOOL_LOOP_BUDGET_MS,
      model: alwaysReasoning.id,
    };
  }

  it('is not cut off by a 150 s silent think at the top effort once the response is created', async () => {
    const outcome = withProviderDeadlines(async (signal, markFirstToken, markAlive) => {
      markAlive();
      await new Promise((resolve) => setTimeout(resolve, SILENT_THINK_MS));
      expect(signal.aborted).toBe(false);
      markFirstToken();
      return 'answered';
    }, bounds());
    const settled = outcome.then(
      (value) => value,
      (error: unknown) => error,
    );

    await vi.advanceTimersByTimeAsync(SILENT_THINK_MS + 1);

    expect(await settled).toBe('answered');
  });

  it('still times out a stream that was never created, at the short connect deadline', async () => {
    const outcome = withProviderDeadlines(async (signal) => {
      await new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }, bounds());
    const settled = outcome.then(
      () => null,
      (error: unknown) => error,
    );

    await vi.advanceTimersByTimeAsync(PROVIDER_FIRST_TOKEN_DEADLINE_MS + 1);

    const error = await settled;
    expect(error).toBeInstanceOf(ProviderFirstTokenDeadlineError);
    expect((error as ProviderFirstTokenDeadlineError).deadlineMs).toBe(
      PROVIDER_FIRST_TOKEN_DEADLINE_MS,
    );
  });

  it('drops a stream that was never created also when less time is left than a first word may take', async () => {
    const timeLeft = bounds().firstTokenMs - 1_000;
    const cut = { ...bounds(), streamMs: timeLeft };
    const never = withProviderDeadlines(async (signal) => {
      await new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }, cut).then(
      () => null,
      (error: unknown) => error,
    );
    const working = withProviderDeadlines(async (signal, _markFirstToken, markAlive) => {
      markAlive();
      await new Promise((resolve) => setTimeout(resolve, timeLeft - 1));
      return signal.aborted ? 'stopped' : 'answered';
    }, cut);

    await vi.advanceTimersByTimeAsync(PROVIDER_FIRST_TOKEN_DEADLINE_MS + 1);
    expect(await never).toBeInstanceOf(ProviderFirstTokenDeadlineError);
    await vi.advanceTimersByTimeAsync(timeLeft);
    expect(await working).toBe('answered');
  });

  it('still times out a created stream that goes silent past the long deadline', async () => {
    const wanted = bounds().firstTokenMs;
    const outcome = withProviderDeadlines(async (signal, _markFirstToken, markAlive) => {
      markAlive();
      await new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }, bounds());
    const settled = outcome.then(
      () => null,
      (error: unknown) => error,
    );

    await vi.advanceTimersByTimeAsync(wanted - 1);
    let early = true;
    void settled.then(() => {
      early = false;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(early).toBe(true);
    await vi.advanceTimersByTimeAsync(2);

    const error = await settled;
    expect(error).toBeInstanceOf(ProviderFirstTokenDeadlineError);
    expect((error as ProviderFirstTokenDeadlineError).deadlineMs).toBe(wanted);
  });

  it('keeps the short deadline for a model at its default effort', async () => {
    expect(firstTokenDeadlinesFor(alwaysReasoning.id, undefined).providerMs).toBe(
      PROVIDER_FIRST_TOKEN_DEADLINE_MS,
    );
  });
});
