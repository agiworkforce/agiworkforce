import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionResult } from '../types';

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
const deleteSession = vi.fn(async (value: Scope) => {
  sessions.delete(scopeKey(value));
});
vi.mock('../session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  getE2BSession: vi.fn(async (value: Scope) => sessions.get(scopeKey(value)) ?? null),
  saveE2BSession: vi.fn(async (value: Scope, session: Record<string, unknown>) => {
    sessions.set(scopeKey(value), session);
  }),
  deleteE2BSession: deleteSession,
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

const SANDBOX_ID = 'sbx-qa7f3k9z2m';
/** The SDK's answer when the proxy reports the sandbox gone (e2b dist, formatSandboxUnavailableError). */
const notRunning = () =>
  sdkError(
    'SandboxNotRunningError',
    `The sandbox ${SANDBOX_ID} was not found: The sandbox was killed or reached its timeout.`,
  );
/** The SDK's answer for a path the filesystem does not have (FILESYSTEM_HTTP_ERROR_MAP 404). */
const missing = (path: string) => sdkError('FileNotFoundError', `path '${path}' does not exist`);

const filesRead = vi.fn();
const filesList = vi.fn();
const filesWrite = vi.fn();
const commandsRun = vi.fn();
const runCode = vi.fn();
const createCodeContext = vi.fn();
let sandboxCounter = 0;
function makeSandbox(sandboxId: string) {
  return {
    sandboxId,
    createCodeContext,
    runCode,
    restartCodeContext: vi.fn(async () => undefined),
    files: {
      read: filesRead,
      list: filesList,
      write: filesWrite,
      remove: vi.fn(),
      makeDir: vi.fn(),
    },
    commands: { run: commandsRun, list: vi.fn(async () => []), kill: vi.fn() },
    git: {},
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

type Executor = NonNullable<Awaited<ReturnType<typeof import('../runtime').getE2BExecutor>>>;

async function executorFor(conversationId: string): Promise<Executor> {
  const { getE2BExecutor } = await import('../runtime');
  const executor = await getE2BExecutor(scope(conversationId));
  if (!executor) throw new Error('executor was refused');
  return executor;
}

async function route(
  executor: Executor,
  name: string,
  args: Record<string, unknown>,
): Promise<ExecutionResult> {
  const { routeExecutionTool } = await import('../execution-tools');
  return routeExecutionTool(executor, name, args);
}

async function ended(): Promise<ExecutionResult> {
  const { SANDBOX_ENDED_MESSAGE } = await import('../sandbox-gone-guard');
  return { ok: false, output: '', error: SANDBOX_ENDED_MESSAGE, unavailable: true };
}

const releaseLogs = () =>
  logger.warn.mock.calls.filter(
    ([, message]) =>
      message ===
      '[e2b] the sandbox ended mid-turn; releasing it so the next turn provisions a fresh one',
  );
/** A lost connection the client could not resolve (e2b dist, formatSandboxUnavailableError). */
const unreachable = () =>
  sdkError(
    'SandboxUnreachableError',
    `The sandbox ${SANDBOX_ID} is unavailable: The sandbox could not be reached and its state is unknown, it may have been killed or reached its timeout, or the connection to it was lost.`,
  );
/** A read that ran past requestTimeoutMs (e2b dist, DEFAULT_ERROR_MAP Code.Canceled). */
const timedOut = () =>
  sdkError(
    'TimeoutError',
    `canceled: This error is likely due to exceeding 'requestTimeoutMs' on ${SANDBOX_ID}.`,
  );

const UNREACHABLE_SENTENCE = 'The sandbox is not reachable right now. Try again in a moment.';
const TIMED_OUT_SENTENCE =
  'The sandbox did not answer in time, so this step may not have finished.';

const stepLogs = () =>
  logger.warn.mock.calls.filter(([, message]) => message === '[e2b] a sandbox step failed');

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const TOOLS = [
  { tool: 'read_file', args: { path: 'report.md' }, operation: 'readFile', sdk: () => filesRead },
  {
    tool: 'edit_file',
    args: { path: 'report.md', old_text: 'draft', new_text: 'final' },
    operation: 'readFile',
    sdk: () => filesRead,
  },
  { tool: 'list_files', args: { path: 'out' }, operation: 'listFiles', sdk: () => filesList },
] as const;

const CAUSES = [
  {
    cause: 'unreachable',
    error: unreachable,
    sentence: UNREACHABLE_SENTENCE,
    errorName: 'SandboxUnreachableError',
  },
  { cause: 'timed out', error: timedOut, sentence: TIMED_OUT_SENTENCE, errorName: 'TimeoutError' },
] as const;

function resetMocks(): void {
  sessions.clear();
  sandboxCounter = 0;
  vi.clearAllMocks();
  for (const mock of [filesRead, filesList, filesWrite, commandsRun, runCode, createCodeContext])
    mock.mockReset();
}

describe('a workspace read that failed for a reason other than a missing path', () => {
  beforeEach(resetMocks);

  for (const { tool, args, operation, sdk } of TOOLS) {
    for (const { cause, error, sentence, errorName } of CAUSES) {
      it(`${tool} on a ${cause} sandbox answers with the step sentence, not as missing, and keeps the sandbox`, async () => {
        sdk().mockRejectedValueOnce(error());
        const conversationId = `conv-${tool}-${cause.replace(' ', '-')}`;
        const executor = await executorFor(conversationId);

        const result = await route(executor, tool, args);

        expect(result).toEqual({ ok: false, output: '', error: sentence });
        expect(JSON.stringify(result)).not.toMatch(/No such|does not exist/);
        expect(filesWrite).not.toHaveBeenCalled();
        expect(releaseLogs()).toHaveLength(0);
        expect(deleteSession).not.toHaveBeenCalled();
        expect(stepLogs()).toEqual([
          [
            expect.objectContaining({
              operation,
              errorName,
              sandboxId: `${SANDBOX_ID}-1`,
              conversationId,
              resourceKind: undefined,
            }),
            '[e2b] a sandbox step failed',
          ],
        ]);
        expect(JSON.stringify(result)).not.toContain(SANDBOX_ID);

        filesRead.mockResolvedValueOnce(new TextEncoder().encode('draft notes'));
        const next = await route(executor, 'read_file', { path: 'report.md' });
        expect(next).toMatchObject({ ok: true, output: 'draft notes' });
      });
    }
  }

  it('the other callers of readFileBytes and listFiles still receive null for an unreachable sandbox', async () => {
    filesRead.mockRejectedValueOnce(unreachable());
    filesList.mockRejectedValueOnce(timedOut());
    const executor = await executorFor('conv-callers');

    expect(await executor.readFileBytes!('/home/user/report.md')).toBeNull();
    expect(await executor.listFiles!('/home/user/out')).toBeNull();
    expect(deleteSession).not.toHaveBeenCalled();
  });
});

describe('a workspace read of a path that is really missing', () => {
  beforeEach(resetMocks);

  it('read_file answers "No such file" and logs no step failure', async () => {
    filesRead.mockRejectedValueOnce(missing('/home/user/report.md'));
    const executor = await executorFor('conv-missing-read');

    const result = await route(executor, 'read_file', { path: 'report.md' });

    expect(result).toEqual({
      ok: false,
      output: '',
      error: 'No such file in the workspace: report.md',
    });
    expect(stepLogs()).toHaveLength(0);
  });

  it('edit_file answers "No such file" and writes nothing', async () => {
    filesRead.mockRejectedValueOnce(missing('/home/user/report.md'));
    const executor = await executorFor('conv-missing-edit');

    const result = await route(executor, 'edit_file', {
      path: 'report.md',
      old_text: 'draft',
      new_text: 'final',
    });

    expect(result).toEqual({
      ok: false,
      output: '',
      error: 'No such file in the workspace: report.md',
    });
    expect(filesWrite).not.toHaveBeenCalled();
  });

  it('list_files answers "No such folder"', async () => {
    filesList.mockRejectedValueOnce(missing('/home/user/out'));
    const executor = await executorFor('conv-missing-list');

    const result = await route(executor, 'list_files', { path: 'out' });

    expect(result).toEqual({
      ok: false,
      output: '',
      error: 'No such folder in the workspace: out',
    });
  });
});

describe('a workspace read on a sandbox that has ended', () => {
  beforeEach(resetMocks);

  for (const { tool, args, sdk } of TOOLS) {
    it(`${tool} answers with the ended sentence and the unavailable mark`, async () => {
      sdk().mockRejectedValueOnce(notRunning());
      const executor = await executorFor(`conv-ended-${tool}`);

      const result = await route(executor, tool, args);

      expect(result).toEqual(await ended());
      expect(filesWrite).not.toHaveBeenCalled();
      expect(releaseLogs()).toHaveLength(1);
    });
  }
});

describe('two reads in flight on one sandbox, one failing and one succeeding', () => {
  beforeEach(resetMocks);

  for (const order of ['failure settles first', 'success settles first'] as const) {
    it(`each answers with its own outcome when the ${order}`, async () => {
      const failing = deferred<Uint8Array>();
      const passing = deferred<Uint8Array>();
      filesRead.mockImplementation((path: string) =>
        path.endsWith('broken.md') ? failing.promise : passing.promise,
      );
      const executor = await executorFor(`conv-pair-${order.split(' ')[0]}`);

      const brokenRead = route(executor, 'read_file', { path: 'broken.md' });
      const goodRead = route(executor, 'read_file', { path: 'good.md' });
      await vi.waitFor(() => expect(filesRead).toHaveBeenCalledTimes(2));
      if (order === 'failure settles first') {
        failing.reject(unreachable());
        await Promise.resolve();
        passing.resolve(new TextEncoder().encode('good text'));
      } else {
        passing.resolve(new TextEncoder().encode('good text'));
        await Promise.resolve();
        failing.reject(unreachable());
      }

      const [broken, good] = await Promise.all([brokenRead, goodRead]);
      expect(broken).toEqual({ ok: false, output: '', error: UNREACHABLE_SENTENCE });
      expect(good).toMatchObject({ ok: true, output: 'good text' });
      expect(good.error).toBeUndefined();
      expect(deleteSession).not.toHaveBeenCalled();
    });
  }

  it('a failing read and a listing in flight together each keep their own outcome', async () => {
    const failing = deferred<Uint8Array>();
    filesRead.mockImplementation(() => failing.promise);
    filesList.mockResolvedValue([
      { path: '/home/user/out/a.txt', name: 'a.txt', type: 'file', size: 3 },
    ]);
    const executor = await executorFor('conv-pair-mixed');

    const read = route(executor, 'read_file', { path: 'report.md' });
    const listed = route(executor, 'list_files', { path: 'out' });
    await vi.waitFor(() => expect(filesRead).toHaveBeenCalledTimes(1));
    failing.reject(timedOut());

    expect(await read).toEqual({ ok: false, output: '', error: TIMED_OUT_SENTENCE });
    expect(await listed).toMatchObject({ ok: true, output: '/home/user/out/a.txt (3 bytes)' });
  });
});
