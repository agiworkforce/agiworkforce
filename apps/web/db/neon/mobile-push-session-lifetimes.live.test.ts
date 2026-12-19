// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  registerMobilePushDevice,
  releaseMobilePushDevice,
  type MobilePushRegistration,
} from '@/lib/server/mobile-push-registration';

/**
 * 0475 against PostgreSQL: MOBILE-PUSH-REVOCATION-ORDER-01. A registration
 * runs over the schema owner, as the route's getNeonDb() does; a release runs
 * as app_rls under the account's own subject, as the route's user-scoped
 * connection does. Each side has its own connection, so commit order is real.
 * Rows are committed under fresh accounts and removed afterwards.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const PHONE_TOKEN = 'ExponentPushToken[shared-phone]';

let control: DatabaseAdapter;
let registrar: DatabaseAdapter;
let blocker: DatabaseAdapter;
let rlsBase: DatabaseAdapter;
const accounts: string[] = [];

function unsignedJwtFor(subject: string): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: subject })}.signature`;
}

/** The release side: app_rls under the account's own subject. */
function asAccount(userId: string): DatabaseAdapter {
  return rlsBase.withUser(unsignedJwtFor(userId));
}

async function openAccount(label: string): Promise<string> {
  const userId = `push-lifetime-${label}-${randomUUID()}`;
  await control.execute(`insert into public.profiles (id) values ($1)`, [userId]);
  accounts.push(userId);
  return userId;
}

function registration(
  deviceId: string,
  userId: string,
  identitySessionId: string,
): MobilePushRegistration {
  return {
    deviceId,
    userId,
    identitySessionId,
    pushToken: PHONE_TOKEN,
    platform: 'ios',
    name: null,
    preferencesJson: null,
  };
}

async function deviceRow(deviceId: string) {
  const [row] = await control.query<{
    user_id: string;
    push_token: string | null;
    registration_session_id: string | null;
  }>(
    `select user_id, push_token, registration_session_id from public.mobile_devices where id = $1`,
    [deviceId],
  );
  return row ?? null;
}

async function endedAt(deviceId: string, userId: string, sessionId: string) {
  const [row] = await control.query<{ ended_at: Date | null }>(
    `select ended_at from public.mobile_push_session_lifetimes
      where device_id = $1 and user_id = $2 and identity_session_id = $3`,
    [deviceId, userId, sessionId],
  );
  return row?.ended_at ?? null;
}

async function backendPid(tx: DatabaseAdapter): Promise<number> {
  const [row] = await tx.query<{ pid: number }>(`select pg_backend_pid() as pid`);
  return Number(row!.pid);
}

async function waitUntilBlocked(pid: number, by: number): Promise<void> {
  for (let poll = 0; poll < 400; poll += 1) {
    const [row] = await control.query<{ blocked: boolean }>(
      `select $2::int = any(pg_blocking_pids($1::int)) as blocked`,
      [pid, by],
    );
    if (row?.blocked) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`backend ${pid} never waited on backend ${by}`);
}

/** The backend, other than control, that is running a statement containing `fragment`. */
async function pidRunningEventually(fragment: string): Promise<number> {
  for (let poll = 0; poll < 400; poll += 1) {
    const [row] = await control.query<{ pid: number }>(
      `select pid from pg_stat_activity
        where state = 'active' and query like $1 and pid <> pg_backend_pid()
        order by query_start limit 1`,
      [`%${fragment}%`],
    );
    if (row?.pid) return Number(row.pid);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`no backend ran a statement containing ${fragment}`);
}

// llm-guardrail-allow: requires a local disposable _test database holding the chain through 0475; commits rows under fresh accounts and deletes them after.
describe.skipIf(!connectionString)('mobile push session lifetimes (0475)', () => {
  beforeAll(() => {
    const open = (extra: Record<string, unknown> = {}) =>
      createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString!,
        poolSize: 1,
        statementTimeoutMs: 30_000,
        ...extra,
      });
    control = open();
    registrar = open();
    blocker = open();
    rlsBase = open({ unsafeAllowUnverifiedJwtSubject: true });
  });

  afterAll(async () => {
    if (control && accounts.length > 0) {
      await control.execute(`delete from public.mobile_devices where user_id = any($1)`, [
        accounts,
      ]);
      await control.execute(`delete from public.profiles where id = any($1)`, [accounts]);
    }
    await Promise.all([control, registrar, blocker, rlsBase].map((db) => db?.dispose()));
  });

  it('refuses a registration that lands after its session signed out, and writes nothing', async () => {
    const alice = await openAccount('late');
    const deviceId = randomUUID();
    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'))).toBe(
      'registered',
    );

    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });
    expect(await deviceRow(deviceId)).toBeNull();

    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'))).toBe(
      'ended',
    );
    expect(await deviceRow(deviceId)).toBeNull();
  });

  it('applies a sign-out that arrives before the session ever registered', async () => {
    const alice = await openAccount('first');
    const deviceId = randomUUID();

    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });

    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'))).toBe(
      'ended',
    );
    expect(await deviceRow(deviceId)).toBeNull();
  });

  it('makes a sign-out wait for a registration in flight and then deletes what it committed', async () => {
    const alice = await openAccount('inflight');
    const deviceId = randomUUID();
    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'))).toBe(
      'registered',
    );

    // The blocker holds the phone's row, so the registration stops after it
    // has taken its session's lifetime and before it writes.
    let releaseBlocker!: () => void;
    const released = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });
    let blockerReady!: () => void;
    const holding = new Promise<void>((resolve) => {
      blockerReady = resolve;
    });
    let blockerPid = 0;
    const blocking = blocker.transaction(async (tx) => {
      blockerPid = await backendPid(tx);
      await tx.query(`select 1 from public.mobile_devices where id = $1 for update`, [deviceId]);
      blockerReady();
      await released;
    });
    await holding;

    const lateRegistration = registerMobilePushDevice(
      registrar,
      registration(deviceId, alice, 's1'),
    );
    const registrarPid = await pidRunningEventually('limit 1 for update');
    await waitUntilBlocked(registrarPid, blockerPid);

    const signOut = releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });
    const releasePid = await pidRunningEventually('ended_at');
    await waitUntilBlocked(releasePid, registrarPid);

    releaseBlocker();
    await blocking;
    expect(await lateRegistration).toBe('registered');
    await signOut;

    expect(await deviceRow(deviceId)).toBeNull();
    expect(await endedAt(deviceId, alice, 's1')).not.toBeNull();
  });

  it('lets a new session of the same account register, and a stale sign-out leave it', async () => {
    const alice = await openAccount('replacement');
    const deviceId = randomUUID();
    await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'));
    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });
    const firstEnd = await endedAt(deviceId, alice, 's1');

    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's2'))).toBe(
      'registered',
    );
    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });

    expect(await deviceRow(deviceId)).toEqual({
      user_id: alice,
      push_token: PHONE_TOKEN,
      registration_session_id: 's2',
    });
    expect(await endedAt(deviceId, alice, 's1')).toEqual(firstEnd);
    expect(await endedAt(deviceId, alice, 's2')).toBeNull();
  });

  it("keeps a signed-out session's late registration from taking the phone back from the next account", async () => {
    const alice = await openAccount('handover-a');
    const bob = await openAccount('handover-b');
    const deviceId = randomUUID();
    await registerMobilePushDevice(registrar, registration(deviceId, alice, 'a1'));
    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 'a1',
    });
    expect(await registerMobilePushDevice(registrar, registration(deviceId, bob, 'b1'))).toBe(
      'registered',
    );

    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 'a1'))).toBe(
      'ended',
    );
    expect(await deviceRow(deviceId)).toEqual({
      user_id: bob,
      push_token: PHONE_TOKEN,
      registration_session_id: 'b1',
    });
  });

  it('keeps the session open when an account only leaves the phone for another one', async () => {
    const alice = await openAccount('switch');
    const deviceId = randomUUID();
    await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'));
    await releaseMobilePushDevice(asAccount(alice), { kind: 'device', deviceId, userId: alice });
    expect(await deviceRow(deviceId)).toBeNull();

    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'))).toBe(
      'registered',
    );
    expect(await endedAt(deviceId, alice, 's1')).toBeNull();
  });

  it("never lets one account end another account's session lifetime", async () => {
    const alice = await openAccount('isolation-a');
    const bob = await openAccount('isolation-b');
    const deviceId = randomUUID();
    await registerMobilePushDevice(registrar, registration(deviceId, alice, 'a1'));

    await expect(
      releaseMobilePushDevice(asAccount(bob), {
        kind: 'session',
        deviceId,
        userId: alice,
        identitySessionId: 'a1',
      }),
    ).rejects.toThrow(/row-level security/);
    expect(await endedAt(deviceId, alice, 'a1')).toBeNull();
    expect((await deviceRow(deviceId))?.user_id).toBe(alice);
  });
  it('deletes on sign-out a row an older session of the same account left behind', async () => {
    const alice = await openAccount('older');
    const deviceId = randomUUID();
    // s0 registered and ended without a release reaching the server; s1 never
    // registered (Local Mode) and now signs out.
    await registerMobilePushDevice(registrar, registration(deviceId, alice, 's0'));

    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });

    expect(await deviceRow(deviceId)).toBeNull();
  });

  it('still fences a session whose sign-out release follows a switch-style release', async () => {
    const alice = await openAccount('retry');
    const deviceId = randomUUID();
    await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'));
    await releaseMobilePushDevice(asAccount(alice), { kind: 'device', deviceId, userId: alice });
    expect(await endedAt(deviceId, alice, 's1')).toBeNull();

    await releaseMobilePushDevice(asAccount(alice), {
      kind: 'session',
      deviceId,
      userId: alice,
      identitySessionId: 's1',
    });

    expect(await registerMobilePushDevice(registrar, registration(deviceId, alice, 's1'))).toBe(
      'ended',
    );
    expect(await deviceRow(deviceId)).toBeNull();
  });

  it("prunes an account's lifetimes past the session lifetime and keeps the rest", async () => {
    const alice = await openAccount('prune');
    const [oldDevice, idleDevice, recentDevice, openDevice] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    // The default absolute session lifetime is 30 days.
    await control.execute(
      `insert into public.mobile_push_session_lifetimes
         (device_id, user_id, identity_session_id, ended_at, created_at, updated_at)
       values ($1, $5, 'old', now() - interval '31 days', now() - interval '40 days', now() - interval '31 days'),
              ($2, $5, 'idle', null, now() - interval '40 days', now() - interval '31 days'),
              ($3, $5, 'recent', now() - interval '2 days', now() - interval '3 days', now() - interval '2 days'),
              ($4, $5, 'open', null, now() - interval '20 days', now() - interval '20 days')`,
      [oldDevice, idleDevice, recentDevice, openDevice, alice],
    );

    await registerMobilePushDevice(registrar, registration(randomUUID(), alice, 'current'));

    const rows = await control.query<{ identity_session_id: string }>(
      `select identity_session_id from public.mobile_push_session_lifetimes
        where user_id = $1 order by identity_session_id`,
      [alice],
    );
    expect(rows.map((row) => row.identity_session_id)).toEqual(['current', 'open', 'recent']);
  });
});
