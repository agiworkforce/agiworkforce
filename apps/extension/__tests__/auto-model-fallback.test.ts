// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getModelMetadataById, listChatModels } from '@agiworkforce/types';
import type { createScriptedAgentRun, ModelTurn } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';
import {
  browserModelFallback,
  resolveManagedComputerUseModel,
} from '../src/features/computer-use/cloudAgentClient';

type Scripted = ReturnType<typeof createScriptedAgentRun>;

const access = {
  subscriptionTier: 'max',
  modelIds: listChatModels().map((model) => model.id),
  allowedAutoModes: ['auto-economy', 'auto-balanced', 'auto-premium'],
};
const message = 'This model is unavailable because of a problem on our side.';

/** Runs a task in which each turn is answered as written, and returns the providers asked in order. */
async function providersAsked(turns: readonly ModelTurn[], selection = 'auto'): Promise<string[]> {
  run.model(turns);
  const model = resolveManagedComputerUseModel(access, selection);
  const task = runAgentLoop('Read the page', 42, {
    onBeforeAction: async () => true,
    model,
    fallbackAfterProviderFailure: browserModelFallback(access, selection),
  });
  const ended = task.then(
    () => undefined,
    () => undefined,
  );
  await vi.runAllTimersAsync();
  await ended;
  return run.requests.map((request) => getModelMetadataById(request.model)!.provider);
}

beforeEach(() => {
  (run as Scripted).reset();
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
});

afterEach(() => vi.useRealTimers());

describe('Auto moves on when the provider of its model fails', () => {
  it.each([
    ['refused before the answer', { status: 401 }],
    ['refused after the answer began', {}],
  ])('when its credentials are %s', async (_when, how) => {
    const [first, second, ...rest] = await providersAsked([
      { ...how, error: { message, code: 'provider_credentials_rejected' } },
      { text: 'Done.' },
    ]);
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(rest).toEqual([]);
  });

  it.each(['provider_quota_exhausted', 'provider_error', 'model_not_found'])(
    'when the answer ends in %s',
    async (code) => {
      const [first, second] = await providersAsked([
        { error: { message, code } },
        { text: 'Done.' },
      ]);
      expect(second).toBeDefined();
      expect(second).not.toBe(first);
    },
  );

  it('and leaves a provider account without money once, not twice', async () => {
    const asked = await providersAsked([
      { error: { message, code: 'provider_billing_exhausted' } },
    ]);
    expect(new Set(asked).size).toBe(2);
    expect(asked).toHaveLength(2);
  });

  it('but never takes a refused request or a refused content to another provider', async () => {
    for (const code of ['content_blocked', 'provider_rejected_request']) {
      run.reset();
      expect(await providersAsked([{ error: { message, code } }])).toHaveLength(1);
    }
  });

  it('and leaves a model the person chose alone', async () => {
    const chosen = resolveManagedComputerUseModel(access);
    expect(
      await providersAsked([{ error: { message, code: 'provider_credentials_rejected' } }], chosen),
    ).toHaveLength(1);
  });
});
