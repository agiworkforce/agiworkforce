import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import {
  grantFreeVoiceSeconds,
  readFreeVoiceConsumedSeconds,
  settleFreeDictationSeconds,
  settleFreeVoiceSeconds,
} from '../free-voice-allowance';

vi.mock('server-only', () => ({}));

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_VOICE_CLOCK'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

if (live && !/^\/[a-z0-9_]+_test$/.test(new URL(liveDatabaseUrl).pathname)) {
  throw new Error(
    'The live voice tests run only against a local database whose name ends in _test.',
  );
}

const GRANTED = 'free_voice_seconds_granted';
const SETTLED = 'free_voice_seconds_settled';
const HOUR_MS = 60 * 60 * 1_000;

/** The owner connection the checks and the cleanup run on. */
const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
/** Configured as production configures its row-security pool in rls-db.ts. */
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** The user-scoped connection the voice routes hand this module. */
function userDb(userId: string): DatabaseAdapter {
  return rlsPool!.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
}

const seededUsers: string[] = [];

function newUser(): string {
  const userId = `qa-voice-clock-${randomUUID()}`;
  seededUsers.push(userId);
  return userId;
}

async function databaseNow(): Promise<Date> {
  const [row] = await owner!.query<{ now: string }>(
    `select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as now`,
  );
  return new Date(row!.now);
}

/** An application clock one hour into the month after the database's. */
async function appClockAhead(): Promise<Date> {
  const now = await databaseNow();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) + HOUR_MS);
}

/** An application clock one hour before the end of the month before the database's. */
async function appClockBehind(): Promise<Date> {
  const now = await databaseNow();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - HOUR_MS);
}

interface StoredRow {
  eventType: string;
  quantity: number;
  sessionId: string;
  period: string;
  stampedMonth: string;
}

async function storedRows(userId: string): Promise<StoredRow[]> {
  const rows = await owner!.query<{
    event_type: string;
    quantity: number;
    session_id: string;
    period: string;
    stamped_month: string;
  }>(
    `select event_type, quantity, metadata->>'sessionId' as session_id,
            metadata->>'period' as period,
            to_char(created_at at time zone 'UTC', 'YYYY-MM') as stamped_month
       from public.usage_events
      where user_id = $1
      order by created_at, event_type`,
    [userId],
  );
  return rows.map((row) => ({
    eventType: row.event_type,
    quantity: Number(row.quantity),
    sessionId: row.session_id,
    period: row.period,
    stampedMonth: row.stamped_month,
  }));
}

/**
 * A month's total counts a row whose label names that month and whose stamp is
 * on or after its first day, so a row labelled with its own stamp's month is
 * counted in that month and in no other.
 */
async function expectEveryRowLabelledWithItsStamp(userId: string): Promise<StoredRow[]> {
  const rows = await storedRows(userId);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row.period).toBe(row.stampedMonth);
  return rows;
}

/** Granted seconds that the month total's rule (label, then floor) counts in this month. */
async function grantedSecondsCountedIn(userId: string, month: string): Promise<number> {
  const [row] = await owner!.query<{ seconds: number | string | null }>(
    `select coalesce(sum(quantity), 0) as seconds
       from public.usage_events
      where user_id = $1
        and event_type = $3
        and metadata->>'period' = $2
        and created_at >= ($2 || '-01')::timestamp at time zone 'UTC'`,
    [userId, month, GRANTED],
  );
  return Number(row?.seconds ?? -1);
}

/**
 * Checks the month of the row's stamp and the month the application clock
 * named. The grant must be counted in the first, and in one month in all.
 */
async function expectGrantCountedOnceIn(userId: string, appClock: Date): Promise<void> {
  const [row] = await storedRows(userId);
  const months = [...new Set([row!.stampedMonth, appClock.toISOString().slice(0, 7)])];
  const counted = await Promise.all(months.map((month) => grantedSecondsCountedIn(userId, month)));
  expect.soft(counted[0]).toBe(row!.quantity);
  expect.soft(counted.reduce((total, seconds) => total + seconds, 0)).toBe(row!.quantity);
}

function monthAfter(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, monthNumber!, 1)).toISOString();
}

function grantInput(
  userId: string,
  sessionId: string,
  grantKey: string,
  seconds: number,
  limitSeconds: number,
  use: 'live' | 'dictation' = 'live',
) {
  return { db: userDb(userId), userId, sessionId, use, grantKey, seconds, limitSeconds };
}

/**
 * A caller clock passed beside the fields the routes pass. Built outside the
 * call so it type-checks whether or not the function still names `now`.
 */
function withForgedClock<T extends object>(input: T, now: Date): T {
  const forged = { ...input, now };
  return forged;
}

afterEach(async () => {
  vi.useRealTimers();
  if (!live) return;
  const userIds = seededUsers.splice(0);
  try {
    await owner!.execute('delete from public.usage_events where user_id = any($1::text[])', [
      userIds,
    ]);
  } finally {
    const [row] = await owner!.query<{ count: number | string }>(
      'select count(*) as count from public.usage_events where user_id = any($1::text[])',
      [userIds],
    );
    expect(Number(row?.count ?? -1)).toBe(0);
  }
});

afterAll(async () => {
  await rlsPool?.dispose();
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL with the migrated schema, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!live)(
  'the free voice allowance counts each row in the month the database stamps it',
  () => {
    it('counts a grant made with a caller clock a month ahead in the month of its stamp, and refuses past the limit', async () => {
      const userId = newUser();
      const ahead = await appClockAhead();

      await expect(
        grantFreeVoiceSeconds(
          withForgedClock(grantInput(userId, 'first', 'provider:1', 60, 100), ahead),
        ),
      ).resolves.toEqual({ granted: true, grantedSeconds: 60, fresh: true });
      await expectGrantCountedOnceIn(userId, ahead);
      expect.soft(await readFreeVoiceConsumedSeconds(userDb(userId), userId)).toBe(60);

      const second = await grantFreeVoiceSeconds(
        withForgedClock(grantInput(userId, 'second', 'provider:1', 60, 100), ahead),
      );
      const [first] = await storedRows(userId);
      expect.soft(second).toEqual({
        granted: false,
        reason: 'allowance_used',
        resetsAt: monthAfter(first!.stampedMonth),
      });
      expect(await expectEveryRowLabelledWithItsStamp(userId)).toHaveLength(1);
    });

    it('counts a grant made while the system clock is a month ahead in the month of its stamp, and refuses past the limit', async () => {
      const userId = newUser();
      const ahead = await appClockAhead();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(ahead);

      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'first', 'provider:1', 60, 100)),
      ).resolves.toMatchObject({ granted: true, fresh: true });
      const refused = await grantFreeVoiceSeconds(
        grantInput(userId, 'second', 'provider:1', 60, 100),
      );
      vi.useRealTimers();

      await expectGrantCountedOnceIn(userId, ahead);
      expect.soft(await readFreeVoiceConsumedSeconds(userDb(userId), userId)).toBe(60);
      const [first] = await storedRows(userId);
      expect.soft(refused).toEqual({
        granted: false,
        reason: 'allowance_used',
        resetsAt: monthAfter(first!.stampedMonth),
      });
      expect(await expectEveryRowLabelledWithItsStamp(userId)).toHaveLength(1);
    });

    it('counts a grant made while the system clock is still in the month before in the month of its stamp', async () => {
      const userId = newUser();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(await appClockBehind());

      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'first', 'provider:1', 60, 100)),
      ).resolves.toMatchObject({ granted: true });
      vi.useRealTimers();

      await expectEveryRowLabelledWithItsStamp(userId);
      await expect(readFreeVoiceConsumedSeconds(userDb(userId), userId)).resolves.toBe(60);
    });

    it('settles a grant made with the clock ahead in the month of its stamp and returns only the unused rest', async () => {
      const userId = newUser();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(await appClockAhead());

      await grantFreeVoiceSeconds(grantInput(userId, 'call', 'provider:1', 60, 100));
      await expect(
        settleFreeVoiceSeconds({ db: userDb(userId), userId, sessionId: 'call', usedSeconds: 30 }),
      ).resolves.toBe(30);
      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'next', 'provider:1', 70, 100)),
      ).resolves.toMatchObject({ granted: true });
      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'after', 'provider:1', 1, 100)),
      ).resolves.toMatchObject({ granted: false, reason: 'allowance_used' });
      vi.useRealTimers();

      const rows = await expectEveryRowLabelledWithItsStamp(userId);
      expect(rows.filter((row) => row.eventType === SETTLED)).toEqual([
        expect.objectContaining({ sessionId: 'call', quantity: 30 }),
      ]);
      await expect(readFreeVoiceConsumedSeconds(userDb(userId), userId)).resolves.toBe(100);
    });

    it('holds the month for a dictation granted with the clock ahead, gives it all back when released at nothing, and counts a dictation settled past its grant', async () => {
      const userId = newUser();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(await appClockAhead());

      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'dictation', 'recording', 100, 100, 'dictation')),
      ).resolves.toMatchObject({ granted: true });
      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'other', 'recording', 1, 100, 'dictation')),
      ).resolves.toMatchObject({ granted: false, reason: 'allowance_used' });
      await expect(
        settleFreeVoiceSeconds({
          db: userDb(userId),
          userId,
          sessionId: 'dictation',
          usedSeconds: 0,
        }),
      ).resolves.toBe(0);
      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'retry', 'recording', 50, 200, 'dictation')),
      ).resolves.toMatchObject({ granted: true });
      await expect(
        settleFreeDictationSeconds({
          db: userDb(userId),
          userId,
          sessionId: 'retry',
          usedSeconds: 120,
        }),
      ).resolves.toBe(120);
      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'last', 'recording', 81, 200, 'dictation')),
      ).resolves.toMatchObject({ granted: false, reason: 'allowance_used' });
      vi.useRealTimers();

      await expectEveryRowLabelledWithItsStamp(userId);
      await expect(readFreeVoiceConsumedSeconds(userDb(userId), userId)).resolves.toBe(120);
    });

    it('reads the month the database is in while the system clock is a month ahead or a month behind', async () => {
      const userId = newUser();
      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'first', 'provider:1', 60, 100)),
      ).resolves.toMatchObject({ granted: true });
      const ahead = await appClockAhead();
      const behind = await appClockBehind();
      vi.useFakeTimers({ toFake: ['Date'] });

      vi.setSystemTime(ahead);
      const readAhead = await readFreeVoiceConsumedSeconds(userDb(userId), userId);
      vi.setSystemTime(behind);
      const readBehind = await readFreeVoiceConsumedSeconds(userDb(userId), userId);
      vi.useRealTimers();

      expect.soft(readAhead).toBe(60);
      expect(readBehind).toBe(60);
    });

    it('keeps every row of a session that crossed midnight in the month it started, and only there', async () => {
      const userId = newUser();
      const [started] = await owner!.query<{ month: string }>(
        `insert into public.usage_events (user_id, event_type, quantity, metadata, created_at)
       select $1, $2, 60,
              jsonb_build_object('sessionId', 'crossing', 'grantKey', 'provider:1',
                                 'period', to_char(stamp at time zone 'UTC', 'YYYY-MM'), 'use', 'live'),
              stamp
         from (select (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
                      - interval '1 second' as stamp) last_second
       returning metadata->>'period' as month`,
        [userId, GRANTED],
      );
      const startedMonth = started!.month;

      await expect(
        grantFreeVoiceSeconds(grantInput(userId, 'crossing', 'provider:2', 60, 600)),
      ).resolves.toEqual({ granted: true, grantedSeconds: 120, fresh: true });
      await expect(
        settleFreeVoiceSeconds({
          db: userDb(userId),
          userId,
          sessionId: 'crossing',
          usedSeconds: 90,
        }),
      ).resolves.toBe(90);

      const rows = await storedRows(userId);
      expect(rows).toHaveLength(3);
      for (const row of rows) expect(row.period).toBe(startedMonth);
      expect(rows.slice(1).every((row) => row.stampedMonth !== startedMonth)).toBe(true);

      const [inStartedMonth] = await owner!.query<{ settled: number | null }>(
        `select max(quantity) filter (where event_type = $3) as settled
         from public.usage_events
        where user_id = $1
          and metadata->>'period' = $2
          and created_at >= ($2 || '-01')::timestamp at time zone 'UTC'`,
        [userId, startedMonth, SETTLED],
      );
      expect(Number(inStartedMonth?.settled)).toBe(90);
      await expect(readFreeVoiceConsumedSeconds(userDb(userId), userId)).resolves.toBe(0);
    });
  },
);
