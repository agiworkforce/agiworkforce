import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/e2b/runtime', () => ({ getE2BExecutor: vi.fn(), killE2BSession: vi.fn() }));

import {
  isProvisionalCloudCodeTitle,
  replaceProvisionalCloudCodeSessionTitle,
} from '../cloud-code-session-service';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const OWNER = { userId: 'user-1', organizationId: null };
const GOAL = 'Create a file hello.py that prints the first 10 Fibonacci numbers, run it';

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    user_id: 'user-1',
    organization_id: null,
    request_id: 'request_123456',
    title: 'Create a file hello.py that prints',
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

let queries: { sql: string; params: unknown[] }[] = [];

function db(session: Record<string, unknown>, updated = true) {
  return {
    query: vi.fn(async (sql: string, params: unknown[]) => {
      queries.push({ sql, params });
      if (/^\s*update/.test(sql)) return updated ? [{ id: SESSION_ID }] : [];
      return [session];
    }),
  };
}

beforeEach(() => {
  queries = [];
});

describe('isProvisionalCloudCodeTitle', () => {
  it('is true for the opening words of the task and false for anything the reader chose', () => {
    expect(isProvisionalCloudCodeTitle('Create a file hello.py that prints', GOAL)).toBe(true);
    expect(isProvisionalCloudCodeTitle('  create a  FILE hello.py', GOAL)).toBe(true);
    expect(isProvisionalCloudCodeTitle('Fibonacci numbers script', GOAL)).toBe(false);
    expect(isProvisionalCloudCodeTitle('', GOAL)).toBe(false);
  });
});

describe('replaceProvisionalCloudCodeSessionTitle', () => {
  it('writes the generated title under the owner filter, only against the placeholder it read', async () => {
    const replaced = await replaceProvisionalCloudCodeSessionTitle(
      db(sessionRow()) as never,
      OWNER,
      SESSION_ID,
      GOAL,
      'Fibonacci numbers script',
    );

    expect(replaced).toBe(true);
    const update = queries.find((call) => /^\s*update/.test(call.sql));
    expect(update?.sql).toContain('title = $3');
    expect(update?.sql).toContain('user_id = $4');
    expect(update?.sql).not.toContain('updated_at');
    expect(update?.params).toEqual([
      SESSION_ID,
      'Fibonacci numbers script',
      'Create a file hello.py that prints',
      'user-1',
      null,
    ]);
  });

  it('leaves a title the reader chose, a closed or archived session and a lost race alone', async () => {
    const title = 'Fibonacci numbers script';
    for (const row of [
      sessionRow({ title: 'My own name' }),
      sessionRow({ state: 'closed' }),
      sessionRow({ archived_at: '2026-09-07T13:00:00.000Z' }),
    ]) {
      expect(
        await replaceProvisionalCloudCodeSessionTitle(
          db(row) as never,
          OWNER,
          SESSION_ID,
          GOAL,
          title,
        ),
      ).toBe(false);
    }
    expect(queries.some((call) => /^\s*update/.test(call.sql))).toBe(false);
    expect(
      await replaceProvisionalCloudCodeSessionTitle(
        db(sessionRow(), false) as never,
        OWNER,
        SESSION_ID,
        GOAL,
        title,
      ),
    ).toBe(false);
  });

  it('refuses an empty title or one past the ceiling', async () => {
    for (const title of ['', '  ', 'x'.repeat(121)]) {
      expect(
        await replaceProvisionalCloudCodeSessionTitle(
          db(sessionRow()) as never,
          OWNER,
          SESSION_ID,
          GOAL,
          title,
        ),
      ).toBe(false);
    }
  });
});
