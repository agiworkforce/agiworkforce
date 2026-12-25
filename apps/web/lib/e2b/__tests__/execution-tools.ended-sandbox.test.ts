import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

// The first load of these modules can take longer than one test may run on a busy machine.
beforeAll(async () => {
  await Promise.all([import('../runtime'), import('../execution-tools')]);
}, 60_000);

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

describe('an execution tool on a chat sandbox that has ended', () => {
  beforeEach(() => {
    sessions.clear();
    sandboxCounter = 0;
    vi.clearAllMocks();
    for (const mock of [filesRead, filesList, filesWrite, commandsRun, runCode, createCodeContext])
      mock.mockReset();
  });

  it('read_file answers with the ended sentence and the unavailable mark on the first call that finds it gone', async () => {
    filesRead.mockRejectedValue(notRunning());
    const executor = await executorFor('conv-read');

    const result = await route(executor, 'read_file', { path: 'report.md' });

    expect(result).toEqual(await ended());
    expect(JSON.stringify(result)).not.toContain('No such file');
    expect(releaseLogs()).toHaveLength(1);
    expect(deleteSession).toHaveBeenCalledTimes(1);
  });

  it('edit_file answers with the ended sentence and writes nothing', async () => {
    filesRead.mockRejectedValue(notRunning());
    const executor = await executorFor('conv-edit');

    const result = await route(executor, 'edit_file', {
      path: 'report.md',
      old_text: 'draft',
      new_text: 'final',
    });

    expect(result).toEqual(await ended());
    expect(filesWrite).not.toHaveBeenCalled();
  });

  it('list_files answers with the ended sentence, not "No such folder"', async () => {
    filesList.mockRejectedValue(notRunning());
    const executor = await executorFor('conv-list');

    const result = await route(executor, 'list_files', { path: 'out' });

    expect(result).toEqual(await ended());
  });

  it('render_pages answers with the ended sentence, not "Rendering failed"', async () => {
    commandsRun.mockRejectedValue(notRunning());
    const executor = await executorFor('conv-render');

    const result = await route(executor, 'render_pages', { path: 'deck.pptx' });

    expect(result).toEqual(await ended());
  });

  it('every later read answers the same way without asking the sandbox again, and it is released once', async () => {
    filesList.mockRejectedValue(notRunning());
    const executor = await executorFor('conv-later');
    await route(executor, 'list_files', {});
    filesRead.mockResolvedValue(new TextEncoder().encode('never read'));

    const read = await route(executor, 'read_file', { path: 'report.md' });
    const listed = await route(executor, 'list_files', {});

    expect(read).toEqual(await ended());
    expect(listed).toEqual(await ended());
    expect(filesRead).not.toHaveBeenCalled();
    expect(releaseLogs()).toHaveLength(1);
  });

  it('execute_code after a listing found the sandbox gone (the document-turn baseline) keeps the unavailable mark', async () => {
    filesList.mockRejectedValue(notRunning());
    const executor = await executorFor('conv-baseline');
    expect(await executor.listFiles!('/home/user')).toBeNull();

    const result = await route(executor, 'execute_code', { language: 'python', code: 'print(1)' });

    expect(result).toEqual(await ended());
    expect(runCode).not.toHaveBeenCalled();
  });
});

describe('an execution tool on a live chat sandbox', () => {
  beforeEach(() => {
    sessions.clear();
    sandboxCounter = 0;
    vi.clearAllMocks();
    for (const mock of [filesRead, filesList, filesWrite, commandsRun, runCode, createCodeContext])
      mock.mockReset();
  });

  it('read_file still answers a missing file as missing, without the unavailable mark', async () => {
    filesRead.mockRejectedValue(missing('/home/user/report.md'));
    const executor = await executorFor('conv-missing');

    const result = await route(executor, 'read_file', { path: 'report.md' });

    expect(result).toEqual({
      ok: false,
      output: '',
      error: 'No such file in the workspace: report.md',
    });
    expect(releaseLogs()).toHaveLength(0);
  });

  it('edit_file still answers a missing file as missing', async () => {
    filesRead.mockRejectedValue(missing('/home/user/report.md'));
    const executor = await executorFor('conv-edit-missing');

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
  });

  it('list_files still answers a missing folder as missing', async () => {
    filesList.mockRejectedValue(missing('/home/user/out'));
    const executor = await executorFor('conv-list-missing');

    const result = await route(executor, 'list_files', { path: 'out' });

    expect(result).toEqual({
      ok: false,
      output: '',
      error: 'No such folder in the workspace: out',
    });
  });

  it('read_file still returns the text of a file that is there', async () => {
    filesRead.mockResolvedValue(new TextEncoder().encode('hello'));
    const executor = await executorFor('conv-present');

    const result = await route(executor, 'read_file', { path: 'report.md' });

    expect(result).toMatchObject({ ok: true, output: 'hello' });
    expect(result.unavailable).toBeUndefined();
  });
});
