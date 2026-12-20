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

/** Stands in for an SDK error class: the runtime tells them apart by `name` alone. */
function sdkError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

const SANDBOX_ID = 'sbx-qa7f3k9z2m';
const ADDRESS = '10.42.7.19:49983';
const TOKEN = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const HEADER_TOKEN = 'ghp_' + 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2';
const RAW_MESSAGE = `connect ECONNREFUSED ${ADDRESS} while asking https://x-access-token:${TOKEN}@49983-${SANDBOX_ID}.e2b.app/files?path=/home/user/project/secret.txt with Authorization: Bearer ${HEADER_TOKEN}`;
const PLANTED = [
  ADDRESS,
  '10.42.7.19',
  SANDBOX_ID,
  TOKEN,
  HEADER_TOKEN,
  '/home/user/project/secret.txt',
  'e2b',
];

const filesWrite = vi.fn();
const filesRemove = vi.fn();
const filesMakeDir = vi.fn();
const sandboxRunCode = vi.fn();
const createCodeContext = vi.fn();
let sandboxCounter = 0;
function makeSandbox(sandboxId: string) {
  return {
    sandboxId,
    createCodeContext,
    runCode: sandboxRunCode,
    files: { write: filesWrite, remove: filesRemove, makeDir: filesMakeDir },
    commands: { run: vi.fn(), list: vi.fn(async () => []), kill: vi.fn() },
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
const NOT_FOUND = 'That file or folder does not exist in the workspace.';
const TIMED_OUT = 'The sandbox did not answer in time, so this step may not have finished.';
const NO_SPACE =
  'The workspace is out of disk space. Remove files that are no longer needed, then try again.';
const BUSY = 'The sandbox is not reachable right now. Try again in a moment.';

type Executor = NonNullable<Awaited<ReturnType<typeof import('../runtime').getE2BExecutor>>>;

const STEPS: Record<string, (executor: Executor) => Promise<ExecutionResult>> = {
  runCode: (executor) => executor.runCode({ language: 'javascript', code: 'go()' }),
  writeFile: (executor) =>
    executor.writeFile({ path: '/home/user/project/secret.txt', content: 'x' }),
  writeFileStream: (executor) =>
    executor.writeFileStream!({
      path: '/home/user/project/secret.txt',
      content: new ReadableStream<Uint8Array>({ start: (c) => c.close() }),
      signal: new AbortController().signal,
    }),
  removeFile: (executor) => executor.removeFile!('/home/user/project/secret.txt'),
  createFolder: (executor) => executor.createFolder({ path: '/home/user/project' }),
};

const THROWERS: Record<string, ReturnType<typeof vi.fn>> = {
  runCode: sandboxRunCode,
  writeFile: filesWrite,
  writeFileStream: filesWrite,
  removeFile: filesRemove,
  createFolder: filesMakeDir,
};

function throwFrom(step: string, error: Error) {
  THROWERS[step]!.mockRejectedValue(error);
}

async function executorFor(conversationId: string): Promise<Executor> {
  const { getE2BExecutor } = await import('../runtime');
  const executor = await getE2BExecutor(scope(conversationId));
  if (!executor) throw new Error('executor was refused');
  return executor;
}

describe('a sandbox step that throws keeps the SDK text out of the result', () => {
  beforeEach(() => {
    sessions.clear();
    sandboxCounter = 0;
    vi.clearAllMocks();
    for (const mock of [filesWrite, filesRemove, filesMakeDir, sandboxRunCode, createCodeContext]) {
      mock.mockReset();
    }
    createCodeContext.mockImplementation(async ({ language }: { language: string }) => ({
      id: `ctx-${language}`,
      language,
      cwd: '/home/user',
    }));
  });

  it.each(Object.keys(STEPS))(
    '%s answers an unknown SDK failure with the general sentence and logs the redacted reason',
    async (step) => {
      throwFrom(step, sdkError('SandboxError', RAW_MESSAGE));
      const executor = await executorFor(`conv-${step}`);

      const result = await STEPS[step]!(executor);

      expect(result.error).toBe(GENERAL);
      for (const planted of PLANTED) expect(result.error).not.toContain(planted);
      const logged = logger.warn.mock.calls.find(
        ([, message]) => message === '[e2b] a sandbox step failed',
      );
      expect(logged?.[0]).toMatchObject({ operation: step, errorName: 'SandboxError' });
      const reason = (logged?.[0] as { reason: string }).reason;
      expect(reason).toContain(ADDRESS);
      expect(reason).not.toContain(TOKEN);
      expect(reason).not.toContain(HEADER_TOKEN);
      expect(JSON.stringify(logged)).not.toContain(TOKEN);
      expect(JSON.stringify(logged)).not.toContain(HEADER_TOKEN);
    },
  );

  it('answers a code context that could not be opened with the general sentence', async () => {
    createCodeContext.mockRejectedValue(sdkError('NotFoundError', RAW_MESSAGE));
    const executor = await executorFor('conv-context');

    const result = await executor.runCode({ language: 'python', code: 'x = 1' });

    expect(result).toEqual({ ok: false, output: '', error: GENERAL });
  });

  it.each([
    ['FileNotFoundError', 'removeFile', NOT_FOUND],
    ['FileNotFoundError', 'writeFile', NOT_FOUND],
    ['TimeoutError', 'runCode', TIMED_OUT],
    ['TimeoutError', 'writeFile', TIMED_OUT],
    ['NotEnoughSpaceError', 'writeFile', NO_SPACE],
    ['NotEnoughSpaceError', 'createFolder', NO_SPACE],
    ['SandboxUnreachableError', 'runCode', BUSY],
    ['ServiceBusyError', 'writeFile', BUSY],
    ['RateLimitError', 'createFolder', BUSY],
    ['NotFoundError', 'runCode', GENERAL],
    ['InvalidArgumentError', 'writeFile', GENERAL],
    ['AuthenticationError', 'runCode', GENERAL],
    ['Error', 'removeFile', GENERAL],
  ])('answers a %s from %s with its own fixed sentence', async (name, step, sentence) => {
    throwFrom(step, sdkError(name, RAW_MESSAGE));
    const executor = await executorFor(`conv-${name}-${step}`);

    const result = await STEPS[step]!(executor);

    expect(result).toEqual({ ok: false, output: '', error: sentence });
  });

  it('leaves no secret in the line the logger writes, for shapes its own pass lets through', async () => {
    const { redactLogRecord } = await import('@/lib/redaction');
    const secret = 'Zq7Lk2Vx9Tn4Rb6Wd1Hs8Yp3';
    throwFrom(
      'writeFile',
      sdkError(
        'SandboxError',
        `stream wss://runner:${secret}@envd.internal:49983/files closed; ` +
          `retry https://envd.internal/files?access_token=${secret}&path=notes.txt was refused`,
      ),
    );
    const executor = await executorFor('conv-logged-secret-shapes');

    await STEPS['writeFile']!(executor);

    const logged = logger.warn.mock.calls.find(
      ([, message]) => message === '[e2b] a sandbox step failed',
    );
    const record = logged?.[0] as Record<string, unknown>;
    expect(String(record['reason'])).toContain('envd.internal');
    expect(JSON.stringify(redactLogRecord(record))).not.toContain(secret);
  });

  it('keeps the sandbox-ended sentence and marks the step unavailable', async () => {
    const { SANDBOX_ENDED_MESSAGE } = await import('../sandbox-gone-guard');
    filesWrite.mockRejectedValue(
      sdkError(
        'SandboxNotRunningError',
        `The sandbox ${SANDBOX_ID} was not found: The sandbox was killed or reached its timeout.`,
      ),
    );
    const executor = await executorFor('conv-ended');

    const result = await STEPS['writeFile']!(executor);

    expect(result).toEqual({
      ok: false,
      output: '',
      error: SANDBOX_ENDED_MESSAGE,
      unavailable: true,
    });
  });

  it('keeps an old sandbox image unavailable for a streamed write without its text', async () => {
    filesWrite.mockRejectedValue(
      sdkError('TemplateError', `Uploading stream data requires envd 0.5.7 on ${SANDBOX_ID}`),
    );
    const executor = await executorFor('conv-old-image');

    const result = await STEPS['writeFileStream']!(executor);

    expect(result).toEqual({ ok: false, output: '', error: GENERAL, unavailable: true });
  });
});
