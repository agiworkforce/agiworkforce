import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import {
  registerMobilePushDevice,
  releaseMobilePushDevice,
  type MobilePushRegistration,
} from '../mobile-push-registration';

const DEVICE_ID = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'ExponentPushToken[abc]';

interface Statement {
  sql: string;
  params: unknown[];
  inTransaction: boolean;
}

/**
 * Records every statement and whether it ran inside the adapter's transaction.
 * `answers` gives the rows each query returns, in order; the ordering against a
 * real database is proven by db/neon/mobile-push-session-lifetimes.live.test.ts.
 */
function recordingDb(answers: unknown[][] = []) {
  const statements: Statement[] = [];
  const make = (inTransaction: boolean): DatabaseAdapter => {
    const run = async (sql: string, params: unknown[] = []) => {
      statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), params, inTransaction });
      return answers.shift() ?? [];
    };
    return {
      query: run,
      execute: async (sql: string, params?: unknown[]) => {
        await run(sql, params);
      },
      transaction: async <T>(fn: (tx: DatabaseAdapter) => Promise<T>) => fn(make(true)),
    } as unknown as DatabaseAdapter;
  };
  return { db: make(false), statements };
}

function registration(overrides: Partial<MobilePushRegistration> = {}): MobilePushRegistration {
  return {
    deviceId: DEVICE_ID,
    userId: 'user-1',
    identitySessionId: 'sess_1',
    pushToken: TOKEN,
    platform: 'ios',
    name: null,
    preferencesJson: null,
    ...overrides,
  };
}

describe('registerMobilePushDevice', () => {
  it('takes the session lifetime first and writes nothing once it has ended', async () => {
    const { db, statements } = recordingDb([[]]);

    expect(await registerMobilePushDevice(db, registration())).toBe('ended');

    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatchObject({
      sql: expect.stringMatching(/^insert into public\.mobile_push_session_lifetimes/),
      params: [DEVICE_ID, 'user-1', 'sess_1'],
      inTransaction: true,
    });
    expect(statements[0]!.sql).toContain(
      'where public.mobile_push_session_lifetimes.ended_at is null',
    );
  });

  it('refuses a row another account holds with a different phone token', async () => {
    const { db, statements } = recordingDb([
      [{ device_id: DEVICE_ID }],
      [{ user_id: 'someone-else', push_token: 'ExponentPushToken[theirs]' }],
    ]);

    expect(await registerMobilePushDevice(db, registration())).toBe('foreign');
    expect(statements).toHaveLength(2);
  });

  it.each([
    ['signed out and its token was cleared', null],
    ['never released its row and still holds this phone token', TOKEN],
  ])(
    'takes over the row of an earlier account on this phone that %s, in one transaction',
    async (_label, heldToken) => {
      const { db, statements } = recordingDb([
        [{ device_id: DEVICE_ID }],
        [{ user_id: 'earlier-account', push_token: heldToken }],
      ]);

      expect(await registerMobilePushDevice(db, registration())).toBe('registered');

      expect(statements.every((statement) => statement.inTransaction)).toBe(true);
      expect(statements[1]!.sql).toMatch(/for update$/);
      expect(statements[2]).toMatchObject({
        sql: expect.stringMatching(
          /^delete from public\.mobile_devices where id = \$1 and user_id = \$2/,
        ),
        params: [DEVICE_ID, 'earlier-account', TOKEN],
      });
      expect(statements[3]).toMatchObject({
        sql: expect.stringMatching(
          /set push_token = null.*where push_token = \$1 and user_id <> \$2/,
        ),
        params: [TOKEN, 'user-1'],
      });
      expect(statements[4]!.sql).toMatch(/^insert into public\.mobile_devices/);
      expect(statements[4]!.params).toEqual([
        DEVICE_ID,
        'user-1',
        'ios',
        null,
        TOKEN,
        null,
        'sess_1',
      ]);
    },
  );
});

describe('releaseMobilePushDevice', () => {
  it('ends the lifetime, deletes the row unless a newer session wrote it, and prunes, in one transaction', async () => {
    const { db, statements } = recordingDb();

    await releaseMobilePushDevice(db, {
      kind: 'session',
      deviceId: DEVICE_ID,
      userId: 'user-1',
      identitySessionId: 'sess_1',
    });

    expect(statements).toHaveLength(3);
    expect(statements[0]).toMatchObject({
      sql: expect.stringMatching(/^insert into public\.mobile_push_session_lifetimes/),
      params: [DEVICE_ID, 'user-1', 'sess_1'],
      inTransaction: true,
    });
    expect(statements[0]!.sql).toContain(
      'coalesce(public.mobile_push_session_lifetimes.ended_at, now())',
    );
    expect(statements[1]).toMatchObject({
      sql: expect.stringMatching(/^delete from public\.mobile_devices as device/),
      params: [DEVICE_ID, 'user-1', 'sess_1'],
      inTransaction: true,
    });
    expect(statements[1]!.sql).toContain('writer.created_at > releasing.created_at');
    expect(statements[2]).toMatchObject({
      sql: expect.stringMatching(
        /^delete from public\.mobile_push_session_lifetimes where user_id = \$1/,
      ),
      params: ['user-1', 'sess_1', 30 * 24 * 60 * 60],
      inTransaction: true,
    });
  });

  it('gives the phone back on a switch without touching any lifetime', async () => {
    const { db, statements } = recordingDb();

    await releaseMobilePushDevice(db, { kind: 'device', deviceId: DEVICE_ID, userId: 'user-1' });

    expect(statements).toEqual([
      {
        sql: 'delete from public.mobile_devices where id = $1 and user_id = $2',
        params: [DEVICE_ID, 'user-1'],
        inTransaction: false,
      },
    ]);
  });

  it('only clears the token when asked to', async () => {
    const { db, statements } = recordingDb();

    await releaseMobilePushDevice(db, { kind: 'token', deviceId: DEVICE_ID, userId: 'user-1' });

    expect(statements).toHaveLength(1);
    expect(statements[0]!.sql).toMatch(/^update public\.mobile_devices set push_token = null/);
  });
});
