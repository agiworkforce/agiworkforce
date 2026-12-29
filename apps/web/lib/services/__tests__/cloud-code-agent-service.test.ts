import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/cloud-code-agent-loop');
type ScanModule1 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule2 = typeof import('@/lib/services/cloud-code-session-service');
type ScanModule3 = typeof import('next/server');

type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');
// These turns test what a Code turn does once its model is admitted. Admission
// itself (kill switches, workspace policy, retention) is covered by
// cloud-code-training-opt-out.test.ts.
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<AdmissionModule>()),
  admitManagedCloudRoute: async ({ need }: { need: { selection: string } }) => ({
    status: 'admitted',
    dispatchProvider: 'anthropic',
    route: { modelKey: need.selection },
  }),
}));
vi.mock('server-only', () => ({}));
const switchMocks = vi.hoisted(() => ({ assertCapabilityAvailable: vi.fn() }));
vi.mock('@/lib/feature-flags/capability-gate', () => ({
  assertCapabilityAvailable: switchMocks.assertCapabilityAvailable,
  readKillSwitchGate: vi.fn(),
}));
const accessMocks = vi.hoisted(() => ({
  evaluateManagedComputeAccess: vi.fn(),
  resolveEntitlementBundle: vi.fn(),
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  evaluateManagedComputeAccess: accessMocks.evaluateManagedComputeAccess,
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveEntitlementBundle: accessMocks.resolveEntitlementBundle,
}));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/e2b/runtime', () => ({
  revokeE2BSessionCredentials: vi.fn(async () => undefined),
  getE2BExecutor: vi.fn(),
  killE2BSession: vi.fn(),
}));
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  MANAGED_CLOUD_E2B_TENANT_ID: 'managed-cloud',
  managedCloudCodeSessionScope: vi.fn(() => ({ scope: 'test' })),
  CHAT_SANDBOX_NETWORK_ACCESS: 'trusted',
  deleteE2BSession: vi.fn(),
  getE2BSession: vi.fn(),
  saveE2BSession: vi.fn(),
  withUserSandboxLock: vi.fn(async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  })),
}));
vi.mock('@/lib/services/provider-adapter-service', () => ({
  buildServerProviderAdapter: vi.fn(() => ({ stream: vi.fn() })),
  resolveProviderFromModel: vi.fn(() => 'anthropic'),
  listAvailableManagedProviderIds: vi.fn(() => new Set<string>()),
}));
vi.mock('@/lib/services/cloud-code-agent-runner', () => ({
  createCloudCodeToolRunner: vi.fn(() => ({})),
}));
vi.mock('workflow/api', () => ({ start: vi.fn() }));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  after: vi.fn(),
}));
// importOriginal, not a bare factory: the service also imports the loop's
// constants, and a factory that only supplies the function makes those undefined.
vi.mock('@/lib/services/cloud-code-agent-loop', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  runCloudCodeAgentTurn: vi.fn(),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  fingerprintManagedUsageRequest: vi.fn(() => 'request-hash'),
  reserveManagedUsageRequest: vi.fn(),
  reserveManagedUsageProviderStep: vi.fn(),
  markManagedUsageProviderStarted: vi.fn(async () => undefined),
  finalizeManagedUsageRequest: vi.fn(),
}));
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return {
    ...actual,
    getCloudCodeSession: vi.fn(),
    getCloudCodeAgentTurn: vi.fn(actual.getCloudCodeAgentTurn),
    claimCloudCodeSessionForRun: vi.fn(async () => ({ state: 'running' })),
    releaseCloudCodeSessionAfterRun: vi.fn(async () => ({ state: 'ready' })),
  };
});

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { after } from 'next/server';
import { dirname, join, sep } from 'node:path';

import { SLOT_REGISTRY, listCanonicalModels } from '@agiworkforce/types';
import { getE2BExecutor } from '@/lib/e2b/runtime';
import {
  CLOUD_CODE_SESSION_FAILURES,
  CloudCodeConflictError,
  claimCloudCodeSessionForRun,
  getCloudCodeAgentTurn,
  getCloudCodeSession,
  releaseCloudCodeSessionAfterRun,
} from '@/lib/services/cloud-code-session-service';
import {
  CLOUD_CODE_AGENT_MAX_STEPS,
  runCloudCodeAgentTurn,
} from '@/lib/services/cloud-code-agent-loop';
import {
  CloudCodeTurnStillRunningError,
  runCloudCodeTurn,
} from '@/lib/services/cloud-code-turn-transport';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageProviderStep,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import type {
  CloudCodeAgentStopReason,
  CloudCodeTurnUsage,
} from '@/lib/services/cloud-code-agent-loop';
import {
  CLOUD_CODE_AGENT_TURN_BUDGET_MS,
  CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS,
  CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
} from '@/lib/services/cloud-code-turn-budget';
import { executePersistedAgentTurn } from '@/lib/services/cloud-code-agent-service';

type SessionStoreModule = typeof import('@/lib/e2b/session-store');

const FLAT_RESERVATION_CENTS = 25;

const FLAGSHIP_MODEL = SLOT_REGISTRY.flagship_coding.modelId;
const STANDARD_MODEL = SLOT_REGISTRY.coding_balanced.modelId;
// Auto's own everyday model: closed weights, but outside the proprietary share.
const SHARE_EXEMPT_MODEL = SLOT_REGISTRY.workhorse_general.modelId;
const TIERED_MODEL = (() => {
  const candidate = listCanonicalModels().find(
    (model) => (model.inputTokenPricingTiers?.length ?? 0) > 0,
  );
  const firstTier = candidate?.inputTokenPricingTiers?.[0];
  if (!candidate || !firstTier) throw new Error('Expected a catalog tiered-pricing fixture');
  return { ...candidate, firstTier };
})();

const NO_USAGE: CloudCodeTurnUsage = createObservedProviderUsage();

function usage(partial: Partial<CloudCodeTurnUsage>): CloudCodeTurnUsage {
  return { ...NO_USAGE, ...partial };
}

function dbStub() {
  return { query: vi.fn(async () => [{ id: 'turn-1' }]) };
}

async function runTurn(options: {
  model?: string;
  turnUsage?: CloudCodeTurnUsage;
  stopReason?: 'done' | 'error' | 'max_steps';
  steps?: number;
}) {
  vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (input) => {
    await input.onStepCommitted?.(0, options.turnUsage ?? NO_USAGE);
    return {
      stopReason: options.stopReason ?? 'done',
      stepsUsed: options.steps ?? 1,
      usage: options.turnUsage ?? NO_USAGE,
      finalMessage: 'done',
      messages: [],
    };
  });

  await runCloudCodeTurn({
    db: dbStub() as never,
    owner: { userId: 'user-1', organizationId: null },
    sessionId: 'session-1',
    goal: 'Fix the failing test',
    model: options.model ?? STANDARD_MODEL,
    planTier: 'premium',
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    signal: new AbortController().signal,
  });
}

function settledCostCents(): number {
  const call = vi.mocked(finalizeManagedUsageRequest).mock.calls.at(-1);
  return call?.[0].actualCostCents ?? Number.NaN;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCloudCodeSession).mockResolvedValue({
    state: 'ready',
    repositoryUrl: null,
    networkAccess: 'none',
    workspacePath: '/workspace',
  } as never);
  vi.mocked(getE2BExecutor).mockResolvedValue({
    dispose: vi.fn(),
    pause: vi.fn(),
  } as never);
  vi.mocked(reserveManagedUsageRequest).mockResolvedValue({
    db: dbStub(),
    userId: 'user-1',
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    requestHash: 'request-hash',
    leaseToken: 'lease-1',
    estimatedCostCents: FLAT_RESERVATION_CENTS,
  } as never);
  vi.mocked(reserveManagedUsageProviderStep).mockResolvedValue({} as never);
  vi.mocked(markManagedUsageProviderStarted).mockResolvedValue(undefined as never);
  vi.mocked(finalizeManagedUsageRequest).mockResolvedValue({} as never);
  switchMocks.assertCapabilityAvailable.mockResolvedValue(undefined);
  accessMocks.resolveEntitlementBundle.mockResolvedValue({ plan: 'max', subscription: null });
  accessMocks.evaluateManagedComputeAccess.mockResolvedValue({ allowed: true });
});

describe('Cloud Code and the operator switch for cloud execution (S-F57)', () => {
  const SWITCHED_OFF =
    'Running code is temporarily switched off while we investigate a problem with it.';

  it('refuses a turn before anything is reserved once cloud execution is switched off', async () => {
    const { createError } = await import('@/lib/errors');
    switchMocks.assertCapabilityAvailable.mockRejectedValue(
      createError.serviceUnavailable(SWITCHED_OFF).asUserSafe(),
    );

    await expect(runTurn({})).rejects.toThrow(SWITCHED_OFF);

    expect(switchMocks.assertCapabilityAvailable).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        plan: 'premium',
        country: null,
        clientVersion: null,
      }),
      'canUseCloudExecution',
      'Running code',
    );
    expect(reserveManagedUsageRequest).not.toHaveBeenCalled();
    expect(runCloudCodeAgentTurn).not.toHaveBeenCalled();
  });

  it('reads the switch again before each workspace call of a running turn', async () => {
    const { createCloudCodeToolRunner } = await import('@/lib/services/cloud-code-agent-runner');
    const runCommand = vi.fn(async () => ({ output: 'ran', isError: false }));
    vi.mocked(createCloudCodeToolRunner).mockReturnValue({
      readFile: vi.fn(),
      listFiles: vi.fn(),
      runCommand,
      runSharedExecutionTool: vi.fn(),
    } as never);
    let outcome: unknown;
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (input) => {
      switchMocks.assertCapabilityAvailable.mockRejectedValue(new Error('flag store down'));
      outcome = await input.runner.runCommand('npm test', 1_000);
      return { stopReason: 'done', stepsUsed: 1, usage: NO_USAGE, finalMessage: '', messages: [] };
    });

    await runCloudCodeTurn({
      db: dbStub() as never,
      owner: { userId: 'user-1', organizationId: null },
      sessionId: 'session-1',
      goal: 'Run the tests',
      model: STANDARD_MODEL,
      planTier: 'premium',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      signal: new AbortController().signal,
    });

    expect(runCommand).not.toHaveBeenCalled();
    expect(outcome).toEqual({ output: 'Running code is unavailable right now.', isError: true });
  });
});

describe('Cloud Code turn lifecycle', () => {
  it('attributes the turn reservation to the code workload and its session', async () => {
    await runTurn({});

    expect(reserveManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ attribution: { workload: 'code', sessionId: 'session-1' } }),
    );
  });

  it('starts the reservation before the first provider step is charged', async () => {
    await runTurn({});

    expect(markManagedUsageProviderStarted).toHaveBeenCalledTimes(1);
    const startedAt = vi.mocked(markManagedUsageProviderStarted).mock.invocationCallOrder[0] ?? 0;
    const chargedAt = vi.mocked(reserveManagedUsageProviderStep).mock.invocationCallOrder[0] ?? 0;
    expect(startedAt).toBeLessThan(chargedAt);
  });

  it('returns the tools the turn ran so the transcript can show them', async () => {
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (input) => {
      await input.onEvent?.({
        type: 'tool-end',
        stepIndex: 1,
        toolName: 'run_command',
        toolArgs: { command: 'node --version' },
        output: 'v22.11.0',
        isError: false,
      });
      return {
        stopReason: 'done',
        stepsUsed: 1,
        usage: NO_USAGE,
        finalMessage: 'Node 22 is installed.',
        messages: [],
      };
    });

    const outcome = await runCloudCodeTurn({
      db: dbStub() as never,
      owner: { userId: 'user-1', organizationId: null },
      sessionId: 'session-1',
      goal: 'Print the node version',
      model: STANDARD_MODEL,
      planTier: 'premium',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      signal: new AbortController().signal,
    });

    expect(outcome.steps).toEqual([
      {
        index: 1,
        toolName: 'run_command',
        label: 'node --version',
        output: 'v22.11.0',
        isError: false,
      },
    ]);
  });
});

describe('Cloud Code keeps how a file stood before the turn wrote it', () => {
  async function runWrites(
    files: Record<string, string>,
    writes: { path: string; content: string }[],
  ) {
    const executor = {
      dispose: vi.fn(),
      pause: vi.fn(),
      readFileBytes: vi.fn(async (path: string) =>
        path in files ? new TextEncoder().encode(files[path]) : null,
      ),
      runCommand: vi.fn(async () => ({
        ok: true,
        output: 'agi-file-absent\n',
        stdout: 'agi-file-absent\n',
        stderr: '',
        exitCode: 0,
      })),
    };
    vi.mocked(getE2BExecutor).mockResolvedValue(executor as never);
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (input) => {
      let index = 0;
      for (const toolArgs of writes) {
        index += 1;
        await input.onEvent?.({
          type: 'tool-start',
          stepIndex: index,
          toolName: 'write_file',
          toolArgs,
        });
        // The write lands between the two events, so a read after it would see the new text.
        files[`/workspace/${toolArgs.path}`] = toolArgs.content;
        await input.onEvent?.({
          type: 'tool-end',
          stepIndex: index,
          toolName: 'write_file',
          toolArgs,
          output: `Wrote ${toolArgs.path}`,
          isError: false,
        });
      }
      return {
        stopReason: 'done',
        stepsUsed: index,
        usage: NO_USAGE,
        finalMessage: 'ok',
        messages: [],
      };
    });
    const db = dbStub();
    const outcome = await runCloudCodeTurn({
      db: db as never,
      owner: { userId: 'user-1', organizationId: null },
      sessionId: 'session-1',
      goal: 'Write the files',
      model: STANDARD_MODEL,
      planTier: 'premium',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      signal: new AbortController().signal,
    });
    const calls = db.query.mock.calls as unknown as [string, unknown[]][];
    const inserts = calls.filter(([sql]) => /insert into cloud_code_agent_steps/.test(sql));
    return { outcome, inserts };
  }

  it('stores that a new file did not exist, and marks its change undoable', async () => {
    const { outcome, inserts } = await runWrites({}, [{ path: 'hello.py', content: 'print(1)\n' }]);

    expect(JSON.parse(String(inserts[0]?.[1][6]))).toEqual({ path: 'hello.py', existed: false });
    expect(outcome.steps[0]?.change).toMatchObject({ path: 'hello.py', undoable: true });
  });

  it('stores the text an overwrite replaced, and only for the first write to a file', async () => {
    const { outcome, inserts } = await runWrites({ '/workspace/a.ts': 'old\n' }, [
      { path: 'a.ts', content: 'first\n' },
      { path: './a.ts', content: 'second\n' },
    ]);

    expect(JSON.parse(String(inserts[0]?.[1][6]))).toEqual({
      path: 'a.ts',
      existed: true,
      content: 'old\n',
    });
    expect(inserts[1]?.[1][6]).toBeNull();
    expect(outcome.steps.map((step) => step.change?.undoable)).toEqual([true, true]);
  });

  it('marks no undo for a file it could not keep', async () => {
    const { outcome, inserts } = await runWrites({ '/workspace/big.txt': 'x'.repeat(200_000) }, [
      { path: 'big.txt', content: 'y' },
    ]);

    expect(JSON.parse(String(inserts[0]?.[1][6]))).toEqual({
      path: 'big.txt',
      skipped: 'oversized',
    });
    expect(outcome.steps[0]?.change?.undoable).toBeUndefined();
  });
});

describe('Cloud Code turn settlement uses measured tokens', () => {
  it('settles a cheap turn well below the flat reservation', async () => {
    await runTurn({ turnUsage: usage({ inputTokens: 200, outputTokens: 40 }) });
    const settled = settledCostCents();
    expect(settled).toBeGreaterThan(0);
    expect(settled).toBeLessThan(FLAT_RESERVATION_CENTS);
  });

  it('settles an expensive turn well above the flat reservation', async () => {
    await runTurn({
      turnUsage: usage({ inputTokens: 4_000_000, outputTokens: 400_000 }),
      steps: 20,
    });
    expect(settledCostCents()).toBeGreaterThan(FLAT_RESERVATION_CENTS * 10);
  });

  it('prices two different turns differently, rather than at one flat rate', async () => {
    await runTurn({ turnUsage: usage({ inputTokens: 10_000, outputTokens: 1_000 }) });
    const cheap = settledCostCents();
    await runTurn({ turnUsage: usage({ inputTokens: 900_000, outputTokens: 90_000 }) });
    expect(settledCostCents()).toBeGreaterThan(cheap);
  });

  it('keeps two subthreshold provider steps separate from one tiered request', async () => {
    const threshold = TIERED_MODEL.firstTier.thresholdTokens;
    const subthresholdTokens = Math.floor(threshold * 0.75);
    const twoCalls = createObservedProviderUsage();
    for (let call = 0; call < 2; call += 1) {
      accumulateObservedProviderUsage(
        twoCalls,
        { inputTokens: subthresholdTokens, outputTokens: 0 },
        { provider: TIERED_MODEL.provider, model: TIERED_MODEL.id },
      );
    }
    await runTurn({ model: TIERED_MODEL.id, turnUsage: twoCalls });
    const twoCallCost = settledCostCents();

    const oneLongCall = createObservedProviderUsage();
    accumulateObservedProviderUsage(
      oneLongCall,
      { inputTokens: subthresholdTokens * 2, outputTokens: 0 },
      { provider: TIERED_MODEL.provider, model: TIERED_MODEL.id },
    );
    await runTurn({ model: TIERED_MODEL.id, turnUsage: oneLongCall });

    expect(settledCostCents()).toBeGreaterThan(twoCallCost);
  });

  it('bills cache reads and writes the provider reported', async () => {
    await runTurn({ turnUsage: usage({ inputTokens: 1000, outputTokens: 100 }) });
    const withoutCache = settledCostCents();
    await runTurn({
      turnUsage: usage({
        inputTokens: 1000,
        outputTokens: 100,
        cacheReadTokens: 2_000_000,
        cacheWriteTokens: 2_000_000,
      }),
    });
    expect(settledCostCents()).toBeGreaterThan(withoutCache);
  });

  it('falls back to the reservation, not to zero, when the provider reported nothing', async () => {
    await runTurn({ turnUsage: NO_USAGE });
    expect(settledCostCents()).toBe(FLAT_RESERVATION_CENTS);
  });

  it('settles a failed turn at zero', async () => {
    await runTurn({
      stopReason: 'error',
      turnUsage: usage({ inputTokens: 900_000, outputTokens: 90_000 }),
    });
    expect(settledCostCents()).toBe(0);
  });
});

describe('a Cloud Code turn that ends early settles what it had spent', () => {
  const SPENT = usage({ inputTokens: 900_000, outputTokens: 90_000 });

  function lastSettlement() {
    return vi.mocked(finalizeManagedUsageRequest).mock.calls.at(-1)?.[0];
  }

  /** The loop reports usage through one object it keeps adding to. */
  function loopStopsAfterSpending(stop: () => unknown) {
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (loopInput) => {
      const running = createObservedProviderUsage();
      await loopInput.onStepCommitted?.(0, running);
      Object.assign(running, SPENT);
      await stop();
      await loopInput.onStepCommitted?.(1, running);
      throw new Error('unreachable');
    });
  }

  it.each([
    ['a plan window that ran out', 429, 'rolling_five_hour_limit_reached'],
    ['credits that ran out', 402, 'usage_credits_spent'],
  ])('charges the finished steps of a turn stopped by %s', async (_label, status, code) => {
    loopStopsAfterSpending(() => undefined);
    const refusal = new ManagedUsageRequestError('You reached your limit.', status, code);
    vi.mocked(reserveManagedUsageProviderStep)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(refusal);
    const db = trackedDb();

    await expect(startTurn(db)).rejects.toBe(refusal);

    const settled = lastSettlement();
    expect(settled?.outcome).toBe('completed');
    expect(settled?.actualCostCents).toBeGreaterThan(FLAT_RESERVATION_CENTS);
    expect(settled?.absorbedProviderCostMicrousd).toBeUndefined();
  });

  const WITHDRAWN = {
    allowed: false,
    code: 'managed_compute_disabled',
    reason: 'Your workspace administrator has turned off AGI-managed cloud compute.',
  };

  it('ends a running turn once the workspace withdraws managed compute, and pays its steps', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      loopStopsAfterSpending(() => {
        accessMocks.evaluateManagedComputeAccess.mockResolvedValue(WITHDRAWN);
        vi.setSystemTime(Date.now() + 30_000);
      });

      await expect(startTurn(trackedDb())).rejects.toThrow(WITHDRAWN.reason);
    } finally {
      vi.useRealTimers();
    }

    expect(vi.mocked(reserveManagedUsageProviderStep)).toHaveBeenCalledTimes(1);
    expect(lastSettlement()?.outcome).toBe('completed');
    expect(accessMocks.evaluateManagedComputeAccess).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      null,
      'automation',
      expect.objectContaining({ originRules: 'skip' }),
      'code',
    );
  });

  it('makes no model call when access was withdrawn before the first step', async () => {
    accessMocks.evaluateManagedComputeAccess.mockResolvedValue(WITHDRAWN);
    loopStopsAfterSpending(() => undefined);

    await expect(startTurn(trackedDb())).rejects.toThrow(WITHDRAWN.reason);

    expect(vi.mocked(reserveManagedUsageProviderStep)).not.toHaveBeenCalled();
    expect(lastSettlement()).toMatchObject({ outcome: 'failed', actualCostCents: 0 });
  });

  it('ends the turn when the access rules cannot be read twice in a row', async () => {
    accessMocks.resolveEntitlementBundle.mockRejectedValue(new Error('database unavailable'));
    loopStopsAfterSpending(() => undefined);

    await expect(startTurn(trackedDb())).rejects.toThrow('database unavailable');

    expect(accessMocks.resolveEntitlementBundle).toHaveBeenCalledTimes(2);
    expect(vi.mocked(reserveManagedUsageProviderStep)).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a read that failed',
      () => accessMocks.resolveEntitlementBundle.mockRejectedValueOnce(new Error('dropped')),
    ],
    [
      'a rule that could not be read',
      () =>
        accessMocks.evaluateManagedComputeAccess.mockResolvedValueOnce({
          allowed: false,
          code: 'billing_unavailable',
          reason: 'Managed usage billing is temporarily unavailable.',
        }),
    ],
  ])('goes on after %s when the next one allows it', async (_what, failOnce) => {
    failOnce();
    loopStopsAfterSpending(() => undefined);

    await expect(startTurn(trackedDb())).rejects.toThrow('unreachable');

    expect(vi.mocked(reserveManagedUsageProviderStep)).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice after a refusal', async () => {
    accessMocks.evaluateManagedComputeAccess.mockResolvedValue(WITHDRAWN);
    loopStopsAfterSpending(() => undefined);

    await expect(startTurn(trackedDb())).rejects.toThrow(WITHDRAWN.reason);

    expect(accessMocks.evaluateManagedComputeAccess).toHaveBeenCalledTimes(1);
  });

  it('gives the loop the same question to ask before each command', async () => {
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (loopInput) => {
      accessMocks.evaluateManagedComputeAccess.mockResolvedValue(WITHDRAWN);
      await loopInput.onBeforeWorkspaceCall?.();
      throw new Error('unreachable');
    });

    await expect(startTurn(trackedDb())).rejects.toThrow(WITHDRAWN.reason);
  });

  it('asks once for steps that follow each other quickly', async () => {
    loopStopsAfterSpending(() => undefined);

    await expect(startTurn(trackedDb())).rejects.toThrow('unreachable');

    expect(accessMocks.evaluateManagedComputeAccess).toHaveBeenCalledTimes(1);
  });

  it('charges nothing when the limit refused the first step', async () => {
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (loopInput) => {
      await loopInput.onStepCommitted?.(0, createObservedProviderUsage());
      throw new Error('unreachable');
    });
    vi.mocked(reserveManagedUsageProviderStep).mockRejectedValueOnce(
      new ManagedUsageRequestError('You reached your limit.', 429, 'rolling_weekly_limit_reached'),
    );

    await expect(startTurn(trackedDb())).rejects.toThrow('You reached your limit.');

    expect(lastSettlement()).toMatchObject({ outcome: 'failed', actualCostCents: 0 });
  });

  it('charges nothing for a failure that was not the limit, and books what it cost', async () => {
    loopStopsAfterSpending(() => {
      throw new Error('the sandbox connection dropped');
    });

    await expect(startTurn(trackedDb())).rejects.toThrow('the sandbox connection dropped');

    const settled = lastSettlement();
    expect(settled).toMatchObject({ outcome: 'failed', actualCostCents: 0 });
    expect(settled?.absorbedProviderCostMicrousd).toBeGreaterThan(0);
  });

  it('books what a turn cost when the provider failed after billed steps', async () => {
    await runTurn({ stopReason: 'error', turnUsage: SPENT });
    expect(lastSettlement()).toMatchObject({ outcome: 'failed', actualCostCents: 0 });
    expect(lastSettlement()?.absorbedProviderCostMicrousd).toBeGreaterThan(0);
  });

  it('charges a turn the clock cut off for what it used, not a flat amount', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (loopInput) => {
        await loopInput.onStepCommitted?.(0, SPENT);
        return new Promise((_resolve, reject) => {
          loopInput.signal.addEventListener('abort', () => reject(loopInput.signal.reason), {
            once: true,
          });
        });
      });
      const pending = startTurn(trackedDb());
      await vi.advanceTimersByTimeAsync(CLOUD_CODE_AGENT_TURN_BUDGET_MS + 1);
      const record = await pending;

      expect(record).toMatchObject({ stopReason: 'timeout', inputTokens: SPENT.inputTokens });
      expect(settledCostCents()).toBeGreaterThan(FLAT_RESERVATION_CENTS);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Cloud Code records a step whatever its tool printed', () => {
  const STEP_BYTE_LIMIT = 100_000;

  /** Refuses what Postgres refuses in the columns of 0082. */
  function columnRulesDb(refuseSteps = false): TrackedDb {
    return {
      query: vi.fn(async (text: string, params: unknown[] = []) => {
        const sql = String(text);
        if (sql.startsWith('insert into cloud_code_agent_turns')) return TURN_ROW;
        for (const value of params) {
          if (typeof value !== 'string') continue;
          if (value.includes('\u0000') || /\\u0000|\\ud[89a-f]/i.test(value)) {
            throw new Error('unsupported Unicode escape sequence');
          }
          if (Buffer.byteLength(value, 'utf8') > STEP_BYTE_LIMIT) {
            throw new Error('violates check constraint "cloud_code_agent_steps_output_check"');
          }
        }
        if (refuseSteps && sql.startsWith('insert into cloud_code_agent_steps')) {
          throw new Error('statement timeout');
        }
        return [];
      }),
    };
  }

  function loopReads(output: string, toolArgs: Record<string, unknown> = { path: 'CHANGELOG.md' }) {
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (loopInput) => {
      await loopInput.onEvent?.({
        type: 'tool-end',
        stepIndex: 1,
        toolName: 'read_file',
        toolArgs,
        output,
        isError: false,
      });
      return {
        stopReason: 'done',
        stepsUsed: 1,
        usage: NO_USAGE,
        finalMessage: `read \u0000${output}`,
        messages: [],
      };
    });
  }

  function storedOutput(db: TrackedDb): string {
    const call = db.query.mock.calls.find(([text]) =>
      String(text).startsWith('insert into cloud_code_agent_steps'),
    );
    return (call?.[1] as unknown[])[4] as string;
  }

  it.each([
    ['a long text with one sign outside ASCII', `\u20ac${'a'.repeat(150_000)}`],
    ['a long text in Hindi', '\u0928\u092e\u0938\u094d\u0924\u0947'.repeat(10_000)],
    ['a UTF-16 file', 'a\u0000b\u0000c\u0000'],
  ])('finishes the turn after a tool returned %s', async (_label, output) => {
    const db = columnRulesDb();
    loopReads(output, { path: 'CHANGELOG.md', note: 'x\u0000y' });

    const record = await startTurn(db);

    expect(record.stopReason).toBe('done');
    expect(vi.mocked(finalizeManagedUsageRequest).mock.calls.at(-1)?.[0].outcome).toBe('completed');
    const stored = storedOutput(db);
    expect(stored.length).toBeGreaterThan(0);
    expect(Buffer.byteLength(stored, 'utf8')).toBeLessThanOrEqual(STEP_BYTE_LIMIT);
    expect(record.steps[0]?.output).toBe(stored);
  });

  it('finishes the turn when a step row cannot be written', async () => {
    loopReads('fine');
    const record = await startTurn(columnRulesDb(true));
    expect(record.stopReason).toBe('done');
  });
});

describe('Cloud Code flagship flag reflects the model actually called', () => {
  it('reserves a flagship model as flagship, so the weekly cap applies', async () => {
    await runTurn({ model: FLAGSHIP_MODEL });
    expect(vi.mocked(reserveManagedUsageRequest).mock.calls[0]?.[0].isFlagship).toBe(true);
  });

  it('carries the flagship flag onto every per-step lease extension', async () => {
    await runTurn({ model: FLAGSHIP_MODEL });
    expect(vi.mocked(reserveManagedUsageProviderStep).mock.calls[0]?.[0].isFlagship).toBe(true);
  });

  it('does not flag a model outside the proprietary share', async () => {
    await runTurn({ model: SHARE_EXEMPT_MODEL });
    expect(vi.mocked(reserveManagedUsageRequest).mock.calls[0]?.[0].isFlagship).toBe(false);
    expect(vi.mocked(reserveManagedUsageProviderStep).mock.calls[0]?.[0].isFlagship).toBe(false);
  });
});

type TrackedDb = { query: ReturnType<typeof vi.fn> };

const TURN_ROW = [{ id: 'turn-1' }];

/** A db stub whose calls survive the turn, so the terminal writes can be read back. */
function trackedDb(): TrackedDb {
  return {
    query: vi.fn(async (text: string) =>
      String(text).startsWith('insert into cloud_code_agent_turns') ? TURN_ROW : [],
    ),
  };
}

/** The one write that moves a turn off `running` on a non-error stop reason. */
function terminalTurnUpdate(db: TrackedDb): unknown[] | undefined {
  const call = db.query.mock.calls.find(([text]) => String(text).includes('set state = $2'));
  return call?.[1] as unknown[] | undefined;
}

function startTurn(db: TrackedDb, signal?: AbortSignal) {
  return runCloudCodeTurn({
    db: db as never,
    owner: { userId: 'user-1', organizationId: null },
    sessionId: 'session-1',
    goal: 'Fix the failing test',
    model: STANDARD_MODEL,
    planTier: 'premium',
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    signal: signal ?? new AbortController().signal,
  });
}

async function runTurnOn(db: TrackedDb, stopReason: CloudCodeAgentStopReason) {
  vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
    stopReason,
    stepsUsed: 3,
    usage: NO_USAGE,
    finalMessage: '',
    messages: [],
  });
  return startTurn(db);
}

/** Works whether vitest was rooted at apps/web or at the monorepo root. */
function webAppRoot(): string {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(join(dir, 'app/api/code/sessions'))) return dir;
    if (existsSync(join(dir, 'apps/web/app/api/code/sessions'))) return join(dir, 'apps/web');
    dir = dirname(dir);
  }
  throw new Error(`Could not locate the web app root from ${process.cwd()}`);
}

function routeMaxDurationSeconds(relativePath: string): number {
  const source = readFileSync(join(webAppRoot(), 'app/api/code/sessions', relativePath), 'utf8');
  const match = /export const maxDuration = (\d+)/.exec(source);
  if (!match?.[1]) throw new Error(`No maxDuration literal in ${relativePath}`);
  return Number(match[1]);
}

describe('Cloud Code turn state does not launder a turn that stopped short', () => {
  it('records a timed-out turn as failed, not completed', async () => {
    const db = trackedDb();
    await runTurnOn(db, 'timeout');
    const params = terminalTurnUpdate(db);
    expect(params?.[1]).toBe('failed');
    expect(params?.[3]).toBe('timeout');
  });

  it('records a step-capped turn as failed, not completed', async () => {
    const db = trackedDb();
    await runTurnOn(db, 'max_steps');
    const params = terminalTurnUpdate(db);
    expect(params?.[1]).toBe('failed');
    expect(params?.[3]).toBe('max_steps');
  });

  it('still records a finished turn as completed', async () => {
    const db = trackedDb();
    await runTurnOn(db, 'done');
    expect(terminalTurnUpdate(db)?.[1]).toBe('completed');
  });

  it('explains a timeout instead of persisting a failed turn with no words', async () => {
    const db = trackedDb();
    const record = await runTurnOn(db, 'timeout');
    expect(terminalTurnUpdate(db)?.[5]).toMatch(/time budget/i);
    expect(record.errorMessage).toMatch(/time budget/i);
  });
});

describe('Cloud Code records the context a session has spent', () => {
  /** The one write that carries the turn totals. */
  function turnUsageParams(db: TrackedDb): unknown[] | undefined {
    const call = db.query.mock.calls.find(([text]) => String(text).includes('input_tokens = $8'));
    return call?.[1] as unknown[] | undefined;
  }

  it('writes the tokens the provider reported onto the turn', async () => {
    const db = trackedDb();
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'done',
      stepsUsed: 2,
      usage: usage({ inputTokens: 1_234, outputTokens: 567 }),
      finalMessage: 'done',
      messages: [],
    });
    const record = await startTurn(db);

    expect(turnUsageParams(db)?.[7]).toBe(1_234);
    expect(turnUsageParams(db)?.[8]).toBe(567);
    expect(record.inputTokens).toBe(1_234);
    expect(record.outputTokens).toBe(567);
  });

  it('re-sums the session from its turns rather than adding to a running total', async () => {
    const db = trackedDb();
    await runTurnOn(db, 'done');
    const call = db.query.mock.calls.find(([text]) =>
      String(text).includes('set context_input_tokens'),
    );
    expect(String(call?.[0])).toContain('coalesce(sum(input_tokens), 0)');
    expect(String(call?.[0])).toContain('cloud_code_sessions.user_id = $2');
    expect(call?.[1]).toEqual(['session-1', 'user-1', null]);
  });
});

describe('Cloud Code turn stops when the reader asks it to', () => {
  /** A db whose cancellation read answers that a stop has been recorded. */
  function stoppedDb(): TrackedDb {
    return {
      query: vi.fn(async (text: string) => {
        const sql = String(text);
        if (sql.startsWith('insert into cloud_code_agent_turns')) return TURN_ROW;
        if (sql.includes('select cancel_requested_at')) {
          return [{ cancel_requested_at: '2026-09-07T20:00:00.000Z' }];
        }
        return [];
      }),
    };
  }

  it('hands the loop something to read, so a stop can land between tool calls', async () => {
    await runTurnOn(trackedDb(), 'done');
    const input = vi.mocked(runCloudCodeAgentTurn).mock.calls.at(-1)?.[0];
    expect(typeof input?.isCancelled).toBe('function');
  });

  it('records the turn as cancelled when the poll finds a stop mid-run', async () => {
    vi.useFakeTimers();
    const db = stoppedDb();
    let releaseLoop: () => void = () => undefined;
    const loopGate = new Promise<void>((resolve) => {
      releaseLoop = resolve;
    });
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(async () => {
      await loopGate;
      return { stopReason: 'done', stepsUsed: 2, usage: NO_USAGE, finalMessage: '', messages: [] };
    });

    try {
      const running = startTurn(db);
      await vi.advanceTimersByTimeAsync(3_000);
      releaseLoop();
      const record = await running;

      expect(record.stopReason).toBe('cancelled');
      const params = terminalTurnUpdate(db);
      expect(params?.[1]).toBe('cancelled');
      expect(params?.[3]).toBe('cancelled');
      expect(params?.[5]).toMatch(/you stopped this turn/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('blames neither the reader nor a connection for a stop nobody asked for', async () => {
    const db = trackedDb();
    const record = await runTurnOn(db, 'cancelled');
    expect(terminalTurnUpdate(db)?.[5]).toBe('This turn stopped before it finished.');
    expect(record.errorMessage).not.toMatch(/you stopped|connection/i);
  });

  it('says the reader stopped the turn when the aborted provider stream reported an error', async () => {
    vi.useFakeTimers();
    const db = stoppedDb();
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(
      (loopInput) =>
        new Promise((resolve) => {
          loopInput.signal.addEventListener(
            'abort',
            () =>
              resolve({
                stopReason: 'error',
                stepsUsed: 2,
                usage: NO_USAGE,
                finalMessage: '',
                messages: [],
                errorMessage: 'The model failed to produce a response. Try again.',
              }),
            { once: true },
          );
        }),
    );

    try {
      const running = startTurn(db);
      await vi.advanceTimersByTimeAsync(3_000);
      const record = await running;

      expect(record.stopReason).toBe('cancelled');
      const params = terminalTurnUpdate(db);
      expect(params?.[1]).toBe('cancelled');
      expect(params?.[5]).toMatch(/^You stopped this turn\./);
      expect(params?.[5]).not.toMatch(/model failed/i);
      expect(record.errorMessage).not.toMatch(/model failed/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the reader stopped the turn when the stop killed a command before the poll saw it', async () => {
    const db = stoppedDb();
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'error',
      stepsUsed: 1,
      usage: NO_USAGE,
      finalMessage: '',
      messages: [],
      errorMessage: 'The model failed to produce a response. Try again.',
    });

    const record = await startTurn(db);

    expect(record.stopReason).toBe('cancelled');
    expect(terminalTurnUpdate(db)?.[5]).toMatch(/^You stopped this turn\./);
  });

  it('settles a stopped turn as delivered rather than forfeiting the work it did', async () => {
    const db = trackedDb();
    await runTurnOn(db, 'cancelled');
    const settlement = vi.mocked(finalizeManagedUsageRequest).mock.calls.at(-1)?.[0];
    expect(settlement?.outcome).toBe('completed');
  });
});

describe('an exception own words never become a persisted sentence', () => {
  /** The write that moves a turn to `failed` and records why. */
  function failedTurnMessage(db: TrackedDb): string | undefined {
    const call = db.query.mock.calls.find(([text]) =>
      String(text).includes("set state = 'failed'"),
    );
    return (call?.[1] as unknown[] | undefined)?.[1] as string | undefined;
  }

  it('persists generic copy for a thrown error carrying something that looks like a credential', async () => {
    const db = trackedDb();
    const leaked = 'connect ECONNREFUSED using key sk-ant-api03-Zx9QfakefakefakeKEY at db-1:5432';
    vi.mocked(reserveManagedUsageRequest).mockRejectedValue(new Error(leaked));

    await expect(startTurn(db)).rejects.toThrow(leaked);

    const persisted = failedTurnMessage(db);
    expect(persisted).toBeTruthy();
    expect(persisted).not.toBe(leaked);
    expect(persisted).not.toContain('sk-ant-api03');
    expect(persisted).not.toContain('ECONNREFUSED');
    expect(persisted).not.toContain('db-1:5432');
  });

  it('keeps the message of an error written for the reader', async () => {
    const db = trackedDb();
    const readable = 'Your workspace has reached its weekly limit for this model.';
    vi.mocked(reserveManagedUsageRequest).mockRejectedValue(
      new ManagedUsageRequestError(readable, 402, 'insufficient_quota'),
    );

    await expect(startTurn(db)).rejects.toThrow(readable);
    expect(failedTurnMessage(db)).toBe(readable);
  });
});

describe('Cloud Code loop budget fits inside the platform ceiling', () => {
  it('hands the loop a budget under the maxDuration both routes declare', () => {
    const agentRoute = routeMaxDurationSeconds('[sessionId]/agent/route.ts');
    const approvalsRoute = routeMaxDurationSeconds('[sessionId]/agent/approvals/route.ts');
    expect(approvalsRoute).toBe(agentRoute);
    // Strictly under, with room for the unwind: the loop's `timeout` guard is
    // dead code the moment the platform kill lands first.
    expect(CLOUD_CODE_AGENT_TURN_BUDGET_MS).toBeLessThan(agentRoute * 1000);
  });

  it('passes that budget to the loop rather than letting it default to 600s', async () => {
    await runTurnOn(trackedDb(), 'done');
    const passed = vi.mocked(runCloudCodeAgentTurn).mock.calls.at(-1)?.[0];
    expect(passed?.maxDurationMs).toBe(CLOUD_CODE_AGENT_TURN_BUDGET_MS);
    expect(passed?.maxSteps).toBe(CLOUD_CODE_AGENT_MAX_STEPS);
  });

  it('keeps the default step budget cumulative when a turn resumes after approval', async () => {
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'done',
      stepsUsed: 1,
      usage: NO_USAGE,
      finalMessage: '',
      messages: [],
    });
    const completedSteps = 3;
    await executePersistedAgentTurn({
      db: trackedDb() as never,
      owner: { userId: 'user-1', organizationId: null },
      session: {
        networkAccess: 'none',
        runtimeId: null,
        workspacePath: '/workspace',
        repositoryUrl: null,
      },
      sessionId: 'session-1',
      turnId: 'turn-1',
      goal: 'Fix the failing test',
      model: STANDARD_MODEL,
      provider: 'anthropic',
      planTier: 'premium',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      signal: new AbortController().signal,
      initialStepIndex: completedSteps,
      priorMessages: [],
    });

    const passed = vi.mocked(runCloudCodeAgentTurn).mock.calls.at(-1)?.[0];
    expect(passed?.maxSteps).toBe(CLOUD_CODE_AGENT_MAX_STEPS - completedSteps);
  });

  it('holds the sandbox for the turn and its unwind, never past the route ceiling', async () => {
    const startedMs = Date.now();
    await runTurnOn(trackedDb(), 'done');
    const endedMs = Date.now();

    const { releaseByMs } = vi.mocked(getE2BExecutor).mock.calls.at(-1)![0] as {
      releaseByMs: number;
    };
    expect(releaseByMs).toBeGreaterThanOrEqual(startedMs + CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS);
    expect(releaseByMs).toBeLessThanOrEqual(endedMs + CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS);
    expect(CLOUD_CODE_AGENT_TURN_SANDBOX_HOLD_MS).toBeLessThanOrEqual(
      routeMaxDurationSeconds('[sessionId]/agent/route.ts') * 1000,
    );
  });

  it('runs every other Code session route within the hold its sandbox operations take', () => {
    const sessionsRoot = join(webAppRoot(), 'app/api/code/sessions');
    const routes = (readdirSync(sessionsRoot, { recursive: true }) as string[]).filter(
      (path) => path.endsWith('route.ts') && !path.split(sep).includes('agent'),
    );
    expect(routes.length).toBeGreaterThan(5);
    for (const route of routes) {
      const declared = /export const maxDuration = (\d+)/.exec(
        readFileSync(join(sessionsRoot, route), 'utf8'),
      );
      if (!declared?.[1]) continue;
      expect(Number(declared[1]) * 1000, route).toBeLessThanOrEqual(
        CLOUD_CODE_SESSION_ROUTE_FUNCTION_LIMIT_MS,
      );
    }
  });
});

describe('Cloud Code turn releases its resources when it blows the budget', () => {
  it('pauses the sandbox, settles the reservation and closes the row on a budget abort', async () => {
    vi.useFakeTimers();
    try {
      const pause = vi.fn();
      const dispose = vi.fn();
      vi.mocked(getE2BExecutor).mockResolvedValue({ pause, dispose } as never);
      // A provider call that never returns: only the composed deadline signal
      // can end this turn.
      vi.mocked(runCloudCodeAgentTurn).mockImplementation(
        (loopInput) =>
          new Promise((_resolve, reject) => {
            loopInput.signal.addEventListener('abort', () => reject(loopInput.signal.reason), {
              once: true,
            });
          }),
      );

      const db = trackedDb();
      const pending = startTurn(db);
      await vi.advanceTimersByTimeAsync(CLOUD_CODE_AGENT_TURN_BUDGET_MS + 1);
      const record = await pending;

      expect(record.stopReason).toBe('timeout');
      expect(pause).toHaveBeenCalledTimes(1);
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(vi.mocked(finalizeManagedUsageRequest)).toHaveBeenCalledTimes(1);
      const params = terminalTurnUpdate(db);
      expect(params?.[1]).toBe('failed');
      expect(params?.[3]).toBe('timeout');
    } finally {
      vi.useRealTimers();
    }
  });

  it('disposes the sandbox even when pausing it throws', async () => {
    const dispose = vi.fn();
    vi.mocked(getE2BExecutor).mockResolvedValue({
      pause: vi.fn(async () => {
        throw new Error('pause failed');
      }),
      dispose,
    } as never);

    await runTurnOn(trackedDb(), 'done');
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('settles the reservation even when the terminal turn row cannot be written', async () => {
    const db: TrackedDb = {
      query: vi.fn(async (text: string) => {
        if (String(text).includes('set state = $2')) throw new Error('row write failed');
        return String(text).startsWith('insert into cloud_code_agent_turns') ? TURN_ROW : [];
      }),
    };
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'done',
      stepsUsed: 2,
      usage: NO_USAGE,
      finalMessage: 'done',
      messages: [],
    });

    await expect(startTurn(db)).rejects.toThrow(/could not be recorded/i);
    expect(vi.mocked(finalizeManagedUsageRequest)).toHaveBeenCalledTimes(1);
  });
});

describe('Cloud Code runs the harness the session was created with', () => {
  const CLAUDE_RESULT_LINE = `${JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    num_turns: 2,
    result: 'Patched the guard.',
    session_id: 'harness-session-1',
    total_cost_usd: 0.31,
  })}\n`;

  function harnessExecutor(stdout: string) {
    const runCommand = vi.fn(async (_input: { command: string; cwd?: string }) => ({
      ok: true,
      output: '',
      stdout,
      stderr: '',
      exitCode: 0,
    }));
    vi.mocked(getE2BExecutor).mockResolvedValue({
      runCommand,
      writeFile: vi.fn(async () => ({ ok: true, output: '' })),
      createFolder: vi.fn(async () => ({ ok: true, output: '' })),
      readFileBytes: vi.fn(async () => null),
      pause: vi.fn(),
      dispose: vi.fn(),
    } as never);
    return runCommand;
  }

  function sessionOn(runtimeId: string | null) {
    vi.mocked(getCloudCodeSession).mockResolvedValue({
      state: 'ready',
      repositoryUrl: null,
      networkAccess: 'none',
      workspacePath: '/home/user/project',
      runtimeId,
    } as never);
  }

  it('invokes the harness CLI instead of the generic tool loop', async () => {
    sessionOn('claude');
    const runCommand = harnessExecutor(CLAUDE_RESULT_LINE);

    const record = await startTurn(trackedDb());

    expect(String(runCommand.mock.calls[0]?.[0]?.command)).toContain(
      'claude --dangerously-skip-permissions --output-format stream-json',
    );
    expect(vi.mocked(runCloudCodeAgentTurn)).not.toHaveBeenCalled();
    expect(record.stopReason).toBe('done');
    expect(record.finalMessage).toBe('Patched the guard.');
  });

  it('ends a harness turn when cloud execution is switched off while it runs (S-F57)', async () => {
    sessionOn('claude');
    const toolUse = `${JSON.stringify({
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'npm test' } }],
      },
    })}\n`;
    harnessExecutor(toolUse + CLAUDE_RESULT_LINE);
    const switchedOff =
      'Running code is temporarily switched off while we investigate a problem with it.';
    const { createError } = await import('@/lib/errors');
    switchMocks.assertCapabilityAvailable
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(createError.serviceUnavailable(switchedOff).asUserSafe());

    const record = await startTurn(trackedDb());

    expect(switchMocks.assertCapabilityAvailable).toHaveBeenCalledTimes(2);
    expect(record.stopReason).toBe('error');
    expect(record.errorMessage).toContain(switchedOff);
  });

  it('ends a harness turn at its next tool once the workspace withdraws managed compute', async () => {
    sessionOn('claude');
    const toolUse = `${JSON.stringify({
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }],
      },
    })}\n`;
    harnessExecutor(toolUse + CLAUDE_RESULT_LINE);
    accessMocks.evaluateManagedComputeAccess.mockResolvedValue({
      allowed: false,
      code: 'managed_compute_disabled',
      reason: 'Your workspace has turned off managed compute.',
    });

    const record = await startTurn(trackedDb());

    expect(record.stopReason).toBe('error');
    expect(record.errorMessage).toContain('Your workspace has turned off managed compute.');
  });

  it('runs a harness turn to its end while the switch stays open', async () => {
    sessionOn('claude');
    const toolUse = `${JSON.stringify({
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'npm test' } }],
      },
    })}\n`;
    harnessExecutor(toolUse + CLAUDE_RESULT_LINE);

    const record = await startTurn(trackedDb());

    expect(switchMocks.assertCapabilityAvailable).toHaveBeenCalledTimes(2);
    expect(record.stopReason).toBe('done');
  });

  it('settles no model cost at the end of a harness turn, which the provider proxy charges call by call', async () => {
    sessionOn('claude');
    harnessExecutor(CLAUDE_RESULT_LINE);

    await startTurn(trackedDb());

    expect(settledCostCents()).toBe(0);
  });

  it('falls back to the generic loop when the runtime carries no harness binary', async () => {
    sessionOn('code-interpreter-v1');
    harnessExecutor(CLAUDE_RESULT_LINE);
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'done',
      stepsUsed: 1,
      usage: NO_USAGE,
      finalMessage: 'generic loop',
      messages: [],
    });

    const record = await startTurn(trackedDb());

    expect(vi.mocked(runCloudCodeAgentTurn)).toHaveBeenCalledTimes(1);
    expect(record.finalMessage).toBe('generic loop');
  });
  it('leaves an approval resume on the loop that asked for it', async () => {
    sessionOn('claude');
    const runCommand = harnessExecutor(CLAUDE_RESULT_LINE);
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'done',
      stepsUsed: 1,
      usage: NO_USAGE,
      finalMessage: 'ran the approved command',
      messages: [],
    });

    await executePersistedAgentTurn({
      db: trackedDb() as never,
      owner: { userId: 'user-1', organizationId: null },
      session: {
        state: 'ready',
        repositoryUrl: null,
        networkAccess: 'none',
        workspacePath: '/home/user/project',
        runtimeId: 'claude',
      } as never,
      sessionId: 'session-1',
      turnId: 'turn-1',
      goal: 'Fix the failing test',
      model: STANDARD_MODEL,
      provider: 'anthropic',
      planTier: 'premium',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      signal: new AbortController().signal,
      preApproved: {
        toolUseId: 'call-1',
        toolName: 'run_command',
        args: { command: 'rm build.log' },
        approved: true,
      },
    });

    expect(vi.mocked(runCloudCodeAgentTurn)).toHaveBeenCalledTimes(1);
    expect(runCommand).not.toHaveBeenCalled();
  });
});

describe('a Cloud Code turn outlives the request that started it', () => {
  /** A db whose stop row is written only when the test presses stop. */
  function stoppableDb(): TrackedDb & { pressStop: () => void } {
    let stopRequestedAt: string | null = null;
    return {
      pressStop: () => {
        stopRequestedAt = '2026-11-26T10:00:00.000Z';
      },
      query: vi.fn(async (text: string) => {
        const sql = String(text);
        if (sql.startsWith('insert into cloud_code_agent_turns')) return TURN_ROW;
        if (sql.includes('select cancel_requested_at')) {
          return [{ cancel_requested_at: stopRequestedAt }];
        }
        return [];
      }),
    };
  }

  function loopUntilAborted() {
    const seen: { signal?: AbortSignal } = {};
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(
      (loopInput) =>
        new Promise((resolve) => {
          seen.signal = loopInput.signal;
          loopInput.signal.addEventListener(
            'abort',
            () =>
              resolve({
                stopReason: 'cancelled',
                stepsUsed: 1,
                usage: NO_USAGE,
                finalMessage: '',
                messages: [],
              }),
            { once: true },
          );
        }),
    );
    return seen;
  }

  it('keeps running when the request aborts, and still ends on a stop', async () => {
    vi.useFakeTimers();
    const db = stoppableDb();
    const seen = loopUntilAborted();
    const request = new AbortController();

    try {
      const running = startTurn(db, request.signal);
      await vi.advanceTimersByTimeAsync(0);
      request.abort();
      await vi.advanceTimersByTimeAsync(6_000);

      expect(seen.signal?.aborted).toBe(false);
      expect(vi.mocked(finalizeManagedUsageRequest)).not.toHaveBeenCalled();
      expect(vi.mocked(releaseCloudCodeSessionAfterRun)).not.toHaveBeenCalled();

      db.pressStop();
      await vi.advanceTimersByTimeAsync(3_000);
      const record = await running;

      expect(seen.signal?.aborted).toBe(true);
      expect(record.stopReason).toBe('cancelled');
      expect(terminalTurnUpdate(db)?.[5]).toMatch(/^You stopped this turn\./);
      expect(vi.mocked(finalizeManagedUsageRequest)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(finalizeManagedUsageRequest).mock.calls[0]?.[0].outcome).toBe('completed');
      expect(vi.mocked(releaseCloudCodeSessionAfterRun)).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('settles a turn whose client left exactly once when it finishes on its own', async () => {
    const db = trackedDb();
    const request = new AbortController();
    let finish: () => void = () => undefined;
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              stopReason: 'done',
              stepsUsed: 2,
              usage: NO_USAGE,
              finalMessage: 'done',
              messages: [],
            });
        }),
    );

    const running = startTurn(db, request.signal);
    await vi.waitFor(() => expect(runCloudCodeAgentTurn).toHaveBeenCalled());
    request.abort();
    finish();
    const record = await running;

    expect(record.stopReason).toBe('done');
    expect(terminalTurnUpdate(db)?.[1]).toBe('completed');
    expect(vi.mocked(finalizeManagedUsageRequest)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(finalizeManagedUsageRequest).mock.calls[0]?.[0].outcome).toBe('completed');
  });

  it('holds the invocation open until the turn settles, not until the response is sent', async () => {
    const db = trackedDb();
    let finish: () => void = () => undefined;
    vi.mocked(runCloudCodeAgentTurn).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              stopReason: 'done',
              stepsUsed: 1,
              usage: NO_USAGE,
              finalMessage: 'done',
              messages: [],
            });
        }),
    );

    const running = startTurn(db);
    await vi.waitFor(() => expect(after).toHaveBeenCalledTimes(1));
    const held = vi.mocked(after).mock.calls[0]?.[0] as Promise<unknown>;
    let released = false;
    void held.then(() => {
      released = true;
    });
    await vi.waitFor(() => expect(runCloudCodeAgentTurn).toHaveBeenCalled());
    expect(released).toBe(false);

    finish();
    await running;
    await held;
    expect(released).toBe(true);
  });

  it('refuses a second start on the session while a turn whose client left still runs', async () => {
    vi.useFakeTimers();
    const db = stoppableDb();
    loopUntilAborted();
    const request = new AbortController();
    vi.mocked(claimCloudCodeSessionForRun)
      .mockResolvedValueOnce({ state: 'running', leaseToken: 'lease-1' } as never)
      .mockResolvedValueOnce(null);

    try {
      const first = startTurn(db, request.signal);
      await vi.advanceTimersByTimeAsync(0);
      request.abort();

      await expect(startTurn(db)).rejects.toThrow(/busy/i);

      db.pressStop();
      await vi.advanceTimersByTimeAsync(3_000);
      await expect(first).resolves.toMatchObject({ stopReason: 'cancelled' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a Code request sent again under the same key follows the turn it started', () => {
  const REPLAYED_TURN_ID = '22222222-2222-4222-8222-222222222222';

  /** A db where the key already named a turn: the insert conflicts and the lookup finds it. */
  function replayDb(sessionId = 'session-1'): TrackedDb {
    return {
      query: vi.fn(async (text: string) => {
        const sql = String(text);
        if (sql.startsWith('insert into cloud_code_agent_turns')) return [];
        if (sql.includes('where user_id = $1 and idempotency_key = $2')) {
          return [{ id: REPLAYED_TURN_ID, session_id: sessionId }];
        }
        return [];
      }),
    };
  }

  function storedTurn(stopReason: CloudCodeAgentStopReason | null) {
    return {
      turnId: REPLAYED_TURN_ID,
      goal: 'Fix the failing test',
      mode: 'agent',
      stopReason,
      stepsUsed: 3,
      inputTokens: 120,
      outputTokens: 40,
      cancelRequestedAt: null,
      finalMessage: stopReason ? 'All tests pass now.' : '',
      errorMessage: null,
      createdAt: '2026-12-13T10:00:00.000Z',
      steps: [],
    } as never;
  }

  function expectNotRunAgain(db: TrackedDb) {
    expect(vi.mocked(claimCloudCodeSessionForRun)).not.toHaveBeenCalled();
    expect(vi.mocked(reserveManagedUsageRequest)).not.toHaveBeenCalled();
    expect(vi.mocked(runCloudCodeAgentTurn)).not.toHaveBeenCalled();
    expect(
      db.query.mock.calls.some(([text]) => String(text).includes("set state = 'failed'")),
    ).toBe(false);
  }

  it('returns the stored outcome of a finished turn without running or failing it', async () => {
    const db = replayDb();
    vi.mocked(getCloudCodeAgentTurn).mockResolvedValueOnce(storedTurn('done'));

    const outcome = await startTurn(db);

    expect(outcome).toMatchObject({
      turnId: REPLAYED_TURN_ID,
      stopReason: 'done',
      stepsUsed: 3,
      finalMessage: 'All tests pass now.',
    });
    expectNotRunAgain(db);
  });

  it('answers that a turn still running is still running, without a second run', async () => {
    const db = replayDb();
    vi.mocked(getCloudCodeAgentTurn).mockResolvedValueOnce(storedTurn(null));

    await expect(startTurn(db)).rejects.toBeInstanceOf(CloudCodeTurnStillRunningError);
    expectNotRunAgain(db);
  });

  it('refuses a key that started a turn in a different session', async () => {
    const db = replayDb('another-session');

    await expect(startTurn(db)).rejects.toBeInstanceOf(CloudCodeConflictError);
    expectNotRunAgain(db);
  });

  it('ends a new turn that never started because the session was busy', async () => {
    const db = trackedDb();
    vi.mocked(claimCloudCodeSessionForRun).mockResolvedValueOnce(null as never);

    await expect(startTurn(db)).rejects.toBeInstanceOf(CloudCodeConflictError);

    const failed = db.query.mock.calls.find(([text]) =>
      String(text).includes("set state = 'failed'"),
    );
    expect(failed?.[1]?.[0]).toBe('turn-1');
    expect(vi.mocked(runCloudCodeAgentTurn)).not.toHaveBeenCalled();
  });

  it('runs a turn for a key it has not seen, as before', async () => {
    const db = trackedDb();
    vi.mocked(runCloudCodeAgentTurn).mockResolvedValue({
      stopReason: 'done',
      stepsUsed: 1,
      usage: NO_USAGE,
      finalMessage: 'done',
      messages: [],
    });

    const outcome = await startTurn(db);

    expect(outcome.turnId).toBe('turn-1');
    expect(vi.mocked(runCloudCodeAgentTurn)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getCloudCodeAgentTurn)).not.toHaveBeenCalled();
  });
});

describe('a Code turn whose session sandbox is gone', () => {
  const ENDED = CLOUD_CODE_SESSION_FAILURES.environmentEnded;
  const NOT_ATTACHED = 'Managed Code environment could not be attached';

  function sessionDb() {
    return {
      query: vi.fn(async (sql: string, _params?: unknown[]) =>
        sql.includes('update cloud_code_sessions') ? [] : [{ id: 'turn-1' }],
      ),
    };
  }

  function refuseAttach(cause: 'sandbox-ended' | 'provider-error'): void {
    vi.mocked(getE2BExecutor).mockImplementation(async (_scope, onUnavailable) => {
      onUnavailable?.(cause as never);
      return null;
    });
  }

  async function runTurnOn(db: ReturnType<typeof sessionDb>) {
    vi.mocked(claimCloudCodeSessionForRun).mockResolvedValueOnce({
      state: 'running',
      leaseToken: 'session-lease',
    } as never);
    return executePersistedAgentTurn({
      db: db as never,
      owner: { userId: 'user-1', organizationId: null },
      session: {
        state: 'ready',
        repositoryUrl: null,
        networkAccess: 'none',
        workspacePath: '/workspace',
        runtimeId: null,
      } as never,
      sessionId: 'session-1',
      turnId: 'turn-1',
      goal: 'Fix the failing test',
      model: STANDARD_MODEL,
      provider: 'anthropic',
      planTier: 'premium',
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      signal: new AbortController().signal,
    });
  }

  function sessionUpdates(db: ReturnType<typeof sessionDb>): unknown[][] {
    return db.query.mock.calls
      .filter(([sql]) => sql.includes('update cloud_code_sessions'))
      .map(([, params]) => params ?? []);
  }

  function turnFailures(db: ReturnType<typeof sessionDb>): unknown[] {
    return db.query.mock.calls
      .filter(([sql]) => sql.includes('update cloud_code_agent_turns'))
      .map(([, params]) => (params ?? [])[1]);
  }

  // Leaving the session ready refused every later turn the same way, with no
  // word that its files were gone or that a new session was the way on.
  it('ends the session and says its files are gone', async () => {
    const db = sessionDb();
    refuseAttach('sandbox-ended');

    await expect(runTurnOn(db)).rejects.toThrow(ENDED);

    expect(sessionUpdates(db)).toContainEqual(
      expect.arrayContaining(['session-1', 'failed', ENDED, 'session-lease']),
    );
    expect(turnFailures(db)).toContain(ENDED);
    expect(runCloudCodeAgentTurn).not.toHaveBeenCalled();
  });

  it('keeps the session when the sandbox could only not be reached', async () => {
    const db = sessionDb();
    refuseAttach('provider-error');

    await expect(runTurnOn(db)).rejects.toThrow(NOT_ATTACHED);

    expect(sessionUpdates(db)).toEqual([]);
    expect(turnFailures(db)).toContain(NOT_ATTACHED);
  });
});
