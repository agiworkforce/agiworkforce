import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommandExecutionResult } from '../types';

type LoggerModule = typeof import('@/lib/logger');
type GateModule = typeof import('../gate');
type ComputeMeteringModule = typeof import('../compute-metering');
type EffectiveSubscriptionServiceModule =
  typeof import('@/lib/services/effective-subscription-service');
type ProviderAdapterServiceModule = typeof import('@/lib/services/provider-adapter-service');
type SessionStoreModule = typeof import('../session-store');
type TemplatesModule = typeof import('../templates');

process.env['CSRF_SECRET'] ||= 'a'.repeat(40);
process.env['NEXT_PUBLIC_APP_URL'] ||= 'https://app.agiworkforce.test';

const logger = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger,
}));
vi.mock('../gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bExecutionEnabled: vi.fn(() => true),
}));
vi.mock('../templates', async (importOriginal) => ({
  ...(await importOriginal<TemplatesModule>()),
  templateComputeShape: async () => ({ vcpuCount: null, memoryGib: null }),
}));
vi.mock('../compute-metering', async (importOriginal) => ({
  ...(await importOriginal<ComputeMeteringModule>()),
  markSandboxComputeStarted: vi.fn(async () => {}),
  meterSandboxComputeInterval: vi.fn(async () => 0),
  sandboxComputeIsPriceable: () => true,
  getSandboxComputeMicrousdPerSecond: () => 46,
  reserveSandboxComputeInterval: vi.fn(async (input: unknown) => ({
    outcome: 'reserved' as const,
    ttlMs: (input as { ttlMs: number }).ttlMs,
    reservation: {
      idempotencyKey: 'agi.e2b.compute.res-1',
      requestHash: 'hash-1',
      leaseToken: 'lease-1',
      estimatedCostMicrousd: 1_000_000,
      provider: 'e2b',
      model: 'e2b',
    },
  })),
  releaseSandboxComputeReservation: vi.fn(async () => {}),
}));
vi.mock('@/lib/services/effective-subscription-service', async (importOriginal) => ({
  ...(await importOriginal<EffectiveSubscriptionServiceModule>()),
  resolveEntitlementBundle: async () => ({
    entitled: true,
    subscription: { plan_tier: 'premium' },
  }),
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterServiceModule>()),
  buildServerProviderAdapter: () => {
    throw new Error('no managed key configured');
  },
}));

interface Scope {
  tenantId: string;
  userId: string;
  conversationId: string;
  planTier: string;
}

function scope(conversationId: string): Scope {
  return { tenantId: 'managed-cloud', userId: 'user-1', conversationId, planTier: 'premium' };
}

const scopeKey = (value: Scope) => `${value.tenantId}:${value.userId}:${value.conversationId}`;

const sessions = new Map<string, Record<string, unknown>>();
vi.mock('../session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  getE2BSession: vi.fn(async (value: Scope) => sessions.get(scopeKey(value)) ?? null),
  saveE2BSession: vi.fn(async (value: Scope, session: Record<string, unknown>) => {
    sessions.set(scopeKey(value), session);
  }),
  deleteE2BSession: vi.fn(async (value: Scope) => {
    sessions.delete(scopeKey(value));
  }),
  withUserSandboxLock: vi.fn(async (_scope: Scope, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  })),
}));

function sdkError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

/** Mirrors the SDK's CommandExitError, which exposes the result through getters. */
class CommandExit extends Error {
  readonly #result: { exitCode: number; stdout: string; stderr: string; error?: string };
  constructor(result: { exitCode: number; stdout: string; stderr: string; error?: string }) {
    super(result.error);
    this.name = 'CommandExitError';
    this.#result = result;
  }
  get exitCode(): number {
    return this.#result.exitCode;
  }
  get stdout(): string {
    return this.#result.stdout;
  }
  get stderr(): string {
    return this.#result.stderr;
  }
  get error(): string | undefined {
    return this.#result.error;
  }
}

const SANDBOX_ID = 'sbx-qa7f3k9z2m';
const ADDRESS = '10.42.7.19:49983';
const TOKEN = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const HEADER_TOKEN = 'ghp_' + 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2';
const RAW_MESSAGE = `[deadline_exceeded] connect ECONNREFUSED ${ADDRESS} while asking https://x-access-token:${TOKEN}@49983-${SANDBOX_ID}.e2b.app/process.Process/Start?cwd=/home/user/project/secret with Authorization: Bearer ${HEADER_TOKEN}: This error is likely due to exceeding 'timeoutMs'`;
const PLANTED = [
  ADDRESS,
  '10.42.7.19',
  SANDBOX_ID,
  TOKEN,
  HEADER_TOKEN,
  '/home/user/project/secret',
  'e2b',
  'deadline_exceeded',
  'timeoutMs',
];

const commandsRun = vi.fn();
const gitClone = vi.fn();
const gitAdd = vi.fn();
const gitCommit = vi.fn();
const gitPush = vi.fn();
let sandboxCounter = 0;
function makeSandbox(sandboxId: string) {
  return {
    sandboxId,
    createCodeContext: vi.fn(),
    runCode: vi.fn(),
    files: { write: vi.fn(), remove: vi.fn(), makeDir: vi.fn() },
    commands: { run: commandsRun, list: vi.fn(async () => []), kill: vi.fn() },
    git: { clone: gitClone, add: gitAdd, commit: gitCommit, push: gitPush },
    updateNetwork: vi.fn(async () => undefined),
    kill: vi.fn(async () => true),
  };
}
vi.mock('@e2b/code-interpreter', () => ({
  Sandbox: {
    create: vi.fn(async () => {
      sandboxCounter += 1;
      return makeSandbox(`${SANDBOX_ID}-${sandboxCounter}`);
    }),
    connect: vi.fn(async (sandboxId: string) => makeSandbox(sandboxId)),
    kill: vi.fn(async () => true),
    pause: vi.fn(async () => true),
    getInfo: vi.fn(async () => ({ state: 'running' })),
    list: vi.fn(() => ({ hasNext: false, nextItems: async () => [] })),
  },
}));

const GENERAL = 'The sandbox could not complete this step.';
const TIMED_OUT = 'The sandbox did not answer in time, so this step may not have finished.';
const BUSY = 'The sandbox is not reachable right now. Try again in a moment.';
const STOPPED = 'The command was stopped before it finished.';
const STEP_FAILED_LOG = '[e2b] a sandbox step failed';

type Executor = NonNullable<Awaited<ReturnType<typeof import('../runtime').getE2BExecutor>>>;
type Git = NonNullable<Executor['git']>;
const REPO = '/home/user/project';

const OPERATIONS: Record<
  string,
  {
    thrower: ReturnType<typeof vi.fn>;
    call: (git: Git, executor: Executor) => Promise<CommandExecutionResult>;
  }
> = {
  runCommand: {
    thrower: commandsRun,
    call: (_git, executor) => executor.runCommand!({ command: 'npm test', cwd: REPO }),
  },
  'git.clone': {
    thrower: gitClone,
    call: (git) => git.clone({ url: 'https://github.com/acme/app.git', path: REPO }),
  },
  'git.createBranch': {
    thrower: commandsRun,
    call: (git) => git.createBranch({ path: REPO, branch: 'agi/fix' }),
  },
  'git.add': { thrower: gitAdd, call: (git) => git.add({ path: REPO, all: true }) },
  'git.restore': {
    thrower: commandsRun,
    call: (git) => git.restore({ path: REPO, files: ['a.ts'] }),
  },
  'git.remove': {
    thrower: commandsRun,
    call: (git) => git.remove({ path: REPO, files: ['a.ts'] }),
  },
  'git.clean': { thrower: commandsRun, call: (git) => git.clean({ path: REPO, files: ['a.ts'] }) },
  'git.currentBranch': { thrower: commandsRun, call: (git) => git.currentBranch({ path: REPO }) },
  'git.status': { thrower: commandsRun, call: (git) => git.status({ path: REPO }) },
  'git.diff': { thrower: commandsRun, call: (git) => git.diff({ path: REPO }) },
  'git.commit': { thrower: gitCommit, call: (git) => git.commit({ path: REPO, message: 'fix' }) },
  'git.commitOnly': {
    thrower: commandsRun,
    call: (git) => git.commit({ path: REPO, message: 'fix', only: ['a.ts'] }),
  },
  'git.push': {
    thrower: gitPush,
    call: (git) => git.push({ path: REPO, branch: 'agi/fix', username: 'x', password: 'y' }),
  },
};

const LOGGED_OPERATION: Record<string, string> = { 'git.commitOnly': 'git.commit' };

async function executorFor(conversationId: string): Promise<Executor> {
  const { getE2BExecutor } = await import('../runtime');
  const executor = await getE2BExecutor(scope(conversationId));
  if (!executor) throw new Error('executor was refused');
  return executor;
}

function stepFailureLogs() {
  return logger.warn.mock.calls.filter(([, message]) => message === STEP_FAILED_LOG);
}

describe('a sandbox command that throws for a reason other than its exit code', () => {
  beforeEach(() => {
    sessions.clear();
    sandboxCounter = 0;
    vi.clearAllMocks();
    for (const mock of [commandsRun, gitClone, gitAdd, gitCommit, gitPush]) mock.mockReset();
  });

  it.each(Object.keys(OPERATIONS))(
    '%s returns the general sentence and logs the redacted reason',
    async (operation) => {
      const { thrower, call } = OPERATIONS[operation]!;
      thrower.mockRejectedValue(sdkError('SandboxError', RAW_MESSAGE));
      const executor = await executorFor(`conv-${operation}`);

      const result = await call(executor.git!, executor);

      expect(result).toMatchObject({
        ok: false,
        error: GENERAL,
        exitCode: 1,
        stdout: '',
        stderr: '',
      });
      const serialized = JSON.stringify(result);
      for (const planted of PLANTED) expect(serialized).not.toContain(planted);
      const logged = stepFailureLogs();
      expect(logged).toHaveLength(1);
      expect(logged[0]![0]).toMatchObject({
        operation: LOGGED_OPERATION[operation] ?? operation,
        errorName: 'SandboxError',
        conversationId: `conv-${operation}`,
      });
      const reason = (logged[0]![0] as { reason: string }).reason;
      expect(reason).toContain(ADDRESS);
      expect(JSON.stringify(logged)).not.toContain(TOKEN);
      expect(JSON.stringify(logged)).not.toContain(HEADER_TOKEN);
    },
  );

  it.each([
    ['TimeoutError', 'runCommand', TIMED_OUT],
    ['TimeoutError', 'git.push', TIMED_OUT],
    ['SandboxUnreachableError', 'runCommand', BUSY],
    ['RateLimitError', 'git.clone', BUSY],
    ['AuthenticationError', 'runCommand', GENERAL],
    ['GitAuthError', 'git.push', GENERAL],
  ])('answers a %s from %s with its own fixed sentence', async (name, operation, sentence) => {
    const { thrower, call } = OPERATIONS[operation]!;
    thrower.mockRejectedValue(sdkError(name, RAW_MESSAGE));
    const executor = await executorFor(`conv-${name}-${operation}`);

    const result = await call(executor.git!, executor);

    expect(result).toEqual({
      ok: false,
      output: '(no output)',
      stdout: '',
      stderr: '',
      exitCode: 1,
      error: sentence,
    });
  });

  it('answers an ended sandbox with its sentence and marks the command unavailable', async () => {
    const { SANDBOX_ENDED_MESSAGE } = await import('../sandbox-gone-guard');
    commandsRun.mockRejectedValue(
      sdkError(
        'SandboxNotRunningError',
        `The sandbox ${SANDBOX_ID} was not found: The sandbox was killed or reached its timeout.`,
      ),
    );
    const executor = await executorFor('conv-ended');

    const result = await executor.runCommand!({ command: 'ls' });

    expect(result).toMatchObject({ ok: false, error: SANDBOX_ENDED_MESSAGE, unavailable: true });
    expect(JSON.stringify(result)).not.toContain(SANDBOX_ID);
  });

  it('answers a command the caller stopped as stopped, without the SDK text or a failure log', async () => {
    const controller = new AbortController();
    commandsRun.mockImplementation(async () => {
      controller.abort();
      throw sdkError('TimeoutError', RAW_MESSAGE);
    });
    const executor = await executorFor('conv-stopped');

    const result = await executor.runCommand!({ command: 'sleep 60', signal: controller.signal });

    expect(result).toMatchObject({ ok: false, error: STOPPED, exitCode: 1 });
    for (const planted of PLANTED) expect(JSON.stringify(result)).not.toContain(planted);
    expect(stepFailureLogs()).toHaveLength(0);
  });
});

describe('a sandbox command that exits non-zero on its own', () => {
  beforeEach(() => {
    sessions.clear();
    sandboxCounter = 0;
    vi.clearAllMocks();
    for (const mock of [commandsRun, gitClone, gitAdd, gitCommit, gitPush]) mock.mockReset();
  });

  const OWN_OUTPUT = {
    exitCode: 2,
    stdout: 'ran 14 tests',
    stderr: `FAIL src/a.test.ts at ${REPO}/src/a.test.ts:3`,
    error: 'exit status 2',
  };

  it.each(['runCommand', 'git.status', 'git.push'])(
    '%s returns the command output and exit code unchanged',
    async (operation) => {
      const { thrower, call } = OPERATIONS[operation]!;
      thrower.mockRejectedValue(new CommandExit(OWN_OUTPUT));
      const executor = await executorFor(`conv-exit-${operation}`);

      const result = await call(executor.git!, executor);

      expect(result).toEqual({
        ok: false,
        output: `${OWN_OUTPUT.stdout}\n${OWN_OUTPUT.stderr}`,
        stdout: OWN_OUTPUT.stdout,
        stderr: OWN_OUTPUT.stderr,
        exitCode: 2,
        error: 'exit status 2',
      });
      expect(stepFailureLogs()).toHaveLength(0);
    },
  );

  it('keeps the exit code of a stopped command that did exit', async () => {
    const controller = new AbortController();
    commandsRun.mockImplementation(async () => {
      controller.abort();
      throw new CommandExit({
        exitCode: 137,
        stdout: 'partial',
        stderr: '',
        error: 'signal: killed',
      });
    });
    const executor = await executorFor('conv-killed');

    const result = await executor.runCommand!({ command: 'sleep 60', signal: controller.signal });

    expect(result).toMatchObject({
      ok: false,
      exitCode: 137,
      stdout: 'partial',
      error: 'signal: killed',
    });
  });
});
