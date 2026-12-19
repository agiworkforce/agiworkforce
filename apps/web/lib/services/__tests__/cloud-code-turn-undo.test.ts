import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetE2BExecutor, mockKillE2BSession } = vi.hoisted(() => ({
  mockGetE2BExecutor: vi.fn(),
  mockKillE2BSession: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: mockGetE2BExecutor,
  killE2BSession: mockKillE2BSession,
}));

import {
  CloudCodeConflictError,
  CloudCodeValidationError,
  undoCloudCodeTurnFiles,
} from '../cloud-code-session-service';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const TURN_ID = '22222222-2222-4222-8222-222222222222';
const OWNER = { userId: 'user-1', organizationId: null };

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    user_id: 'user-1',
    organization_id: null,
    request_id: 'request_123456',
    title: 'Fibonacci',
    repository_url: null,
    repository_branch: null,
    network_access: 'none',
    runtime_id: null,
    extra_hosts: [],
    state: 'ready',
    workspace_path: '/home/user',
    working_branch: null,
    pull_request_url: null,
    pull_request_number: null,
    archived_at: null,
    context_input_tokens: 0,
    context_output_tokens: 0,
    last_error: null,
    run_lease_token: null,
    run_lease_expires_at: null,
    created_at: '2026-09-07T12:00:00.000Z',
    updated_at: '2026-09-07T12:00:00.000Z',
    closed_at: null,
    ...overrides,
  };
}

type Checkpoint = Record<string, unknown>;

function stubDb(checkpoints: { step_index: number; checkpoint: Checkpoint }[], row = sessionRow()) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    query: vi.fn(async (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      if (/from cloud_code_agent_steps/.test(sql)) return checkpoints;
      return [row];
    }),
  };
}

function sandbox() {
  const executor = {
    writeFile: vi.fn(async () => ({ ok: true, output: '' })),
    removeFile: vi.fn(async () => ({ ok: true, output: '' })),
    pause: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
  };
  mockGetE2BExecutor.mockResolvedValue(executor);
  return executor;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('undoCloudCodeTurnFiles', () => {
  it('undoes a new file by deleting it', async () => {
    const executor = sandbox();
    const db = stubDb([{ step_index: 1, checkpoint: { path: 'hello.py', existed: false } }]);

    const result = await undoCloudCodeTurnFiles(
      db as never,
      OWNER,
      SESSION_ID,
      'premium',
      TURN_ID,
      ['hello.py'],
    );

    expect(result.restored).toEqual(['hello.py']);
    expect(executor.removeFile).toHaveBeenCalledWith('/home/user/hello.py');
    expect(executor.writeFile).not.toHaveBeenCalled();
    expect(executor.dispose).toHaveBeenCalled();
  });

  it('undoes an overwrite by writing the earlier text back', async () => {
    const executor = sandbox();
    const db = stubDb([
      { step_index: 1, checkpoint: { path: 'a.ts', existed: true, content: 'old\n' } },
    ]);

    await undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', TURN_ID, ['./a.ts']);

    expect(executor.writeFile).toHaveBeenCalledWith({ path: '/home/user/a.ts', content: 'old\n' });
    expect(executor.removeFile).not.toHaveBeenCalled();
  });

  it('puts a file back to how it stood before the turn first wrote it, not to a later step', async () => {
    const executor = sandbox();
    const db = stubDb([
      { step_index: 1, checkpoint: { path: 'a.ts', existed: true, content: 'first' } },
      { step_index: 3, checkpoint: { path: 'a.ts', existed: true, content: 'second' } },
    ]);

    await undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', TURN_ID, ['a.ts']);

    expect(executor.writeFile).toHaveBeenCalledWith({ path: '/home/user/a.ts', content: 'first' });
  });

  it('reads the checkpoints of this turn and this session under the owner filter', async () => {
    sandbox();
    const db = stubDb([{ step_index: 1, checkpoint: { path: 'hello.py', existed: false } }]);

    await undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', TURN_ID, ['hello.py']);

    const read = db.calls.find((call) => /from cloud_code_agent_steps/.test(call.sql));
    expect(read?.sql).toContain('t.user_id = $3');
    expect(read?.params).toEqual([TURN_ID, SESSION_ID, 'user-1', null]);
  });

  it('refuses, and touches nothing, for a file whose earlier state was not kept', async () => {
    const executor = sandbox();
    const db = stubDb([
      { step_index: 1, checkpoint: { path: 'logo.png', skipped: 'binary' } },
      { step_index: 2, checkpoint: { path: 'hello.py', existed: false } },
    ]);

    await expect(
      undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', TURN_ID, [
        'hello.py',
        'logo.png',
      ]),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    expect(executor.removeFile).not.toHaveBeenCalled();
    expect(mockGetE2BExecutor).not.toHaveBeenCalled();
  });

  it('refuses a file the turn never wrote and a path outside the workspace', async () => {
    sandbox();
    const db = stubDb([{ step_index: 1, checkpoint: { path: 'hello.py', existed: false } }]);

    for (const file of ['other.py', '../etc/passwd', '/etc/passwd']) {
      await expect(
        undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', TURN_ID, [file]),
      ).rejects.toBeInstanceOf(CloudCodeValidationError);
    }
  });

  it('refuses a malformed turn id, no files and a session that cannot take work', async () => {
    sandbox();
    const db = stubDb([]);

    await expect(
      undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', 'not-a-turn', ['a.ts']),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    await expect(
      undoCloudCodeTurnFiles(db as never, OWNER, SESSION_ID, 'premium', TURN_ID, []),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    await expect(
      undoCloudCodeTurnFiles(
        stubDb([], sessionRow({ state: 'closed' })) as never,
        OWNER,
        SESSION_ID,
        'premium',
        TURN_ID,
        ['a.ts'],
      ),
    ).rejects.toBeInstanceOf(CloudCodeConflictError);
  });
});
