import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXECUTE_CODE_TOOL,
  LIST_FILES_TOOL,
  WRITE_FILE_TOOL,
  routeExecutionTool,
} from '../execution-tools';
import type { E2BExecutor } from '../types';

type LoggerModule = typeof import('@/lib/logger');

const logger = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger,
}));

function sdkError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

const SANDBOX_ID = 'sbx-qa7f3k9z2m';
const TOKEN = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const RAW_MESSAGE = `connect ECONNREFUSED 10.42.7.19:49983 while asking https://x-access-token:${TOKEN}@49983-${SANDBOX_ID}.e2b.app/files?path=/home/user/secret.txt`;
const PLANTED = ['10.42.7.19', SANDBOX_ID, TOKEN, '/home/user/secret.txt', 'Execution failed'];
const GENERAL = 'The sandbox could not complete this step.';
const TIMED_OUT = 'The sandbox did not answer in time, so this step may not have finished.';

function executorWith(overrides: Partial<E2BExecutor>): E2BExecutor {
  return {
    runCode: vi.fn(async () => ({ ok: true, output: 'ran' })),
    writeFile: vi.fn(async () => ({ ok: true, output: 'wrote' })),
    createFolder: vi.fn(async () => ({ ok: true, output: 'mkdir' })),
    dispose: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('routeExecutionTool when the executor throws', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the general sentence, not the thrown text, and logs the redacted reason', async () => {
    const executor = executorWith({
      listFiles: vi.fn(async () => {
        throw sdkError('SandboxError', RAW_MESSAGE);
      }),
    });

    const result = await routeExecutionTool(executor, LIST_FILES_TOOL, { path: '.' });

    expect(result).toEqual({ ok: false, output: '', error: GENERAL });
    for (const planted of PLANTED) expect(JSON.stringify(result)).not.toContain(planted);
    const logged = logger.warn.mock.calls.filter(
      ([, message]) => message === '[e2b] a sandbox step failed',
    );
    expect(logged).toHaveLength(1);
    expect(logged[0]![0]).toMatchObject({ operation: LIST_FILES_TOOL, errorName: 'SandboxError' });
    expect(String((logged[0]![0] as { reason: string }).reason)).toContain('10.42.7.19');
    expect(JSON.stringify(logged)).not.toContain(TOKEN);
  });

  it('chooses the sentence by the error class', async () => {
    const executor = executorWith({
      runCode: vi.fn(async () => {
        throw sdkError('TimeoutError', RAW_MESSAGE);
      }),
    });

    const result = await routeExecutionTool(executor, EXECUTE_CODE_TOOL, {
      language: 'python',
      code: 'x = 1',
    });

    expect(result).toEqual({ ok: false, output: '', error: TIMED_OUT });
  });

  it('answers a wrong-typed argument at admission, before the catch, and logs nothing', async () => {
    const executor = executorWith({});

    const result = await routeExecutionTool(executor, EXECUTE_CODE_TOOL, {
      language: 'python',
      code: 42,
    });

    expect(result.ok).toBe(false);
    expect(result.error).not.toBe(GENERAL);
    expect(result.error).toContain('code');
    expect(executor.runCode).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('answers a thrown value that is not an Error with the general sentence', async () => {
    const executor = executorWith({
      writeFile: vi.fn(async () => {
        throw `ECONNRESET ${SANDBOX_ID}`;
      }),
    });

    const result = await routeExecutionTool(executor, WRITE_FILE_TOOL, {
      path: 'a.txt',
      content: 'x',
    });

    expect(result).toEqual({ ok: false, output: '', error: GENERAL });
  });
});
