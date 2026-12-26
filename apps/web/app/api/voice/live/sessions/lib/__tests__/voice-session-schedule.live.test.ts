// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getModelMetadataById,
  getRoutingSlotModel,
  getVoiceLiveBackendModel,
} from '@agiworkforce/types';
import {
  removeVoiceTestAccounts,
  voiceLiveDatabaseEnabled,
  voiceLiveDatabaseUrl,
} from './voice-live-database';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type ProviderSessionModule = typeof import('@/lib/voice/live-voice-provider-session');
type NextServerModule = typeof import('next/server');
type TimersModule = typeof import('node:timers/promises');

/**
 * The funded-time cut-off against PostgreSQL. `started_at` is written by the
 * database to the microsecond and comes back through the real store as the
 * driver's Date, which is what the deadline used to be built from; every case
 * seeds a start with a sub-second part so a deadline rounded to the whole
 * second cannot pass for the database's.
 */
const state = vi.hoisted(() => ({
  db: undefined as DatabaseAdapter | undefined,
  afterTasks: [] as Array<() => unknown>,
  fundingChecks: 0,
  /** Every timer resolves at once, so the in-process loop meets only its own bound. */
  wakeAtOnce: false,
  /** Run in order, one per timer, in place of waiting: each timer resolves once its action has. */
  wakeActions: [] as Array<() => Promise<void>>,
  /** Every wait the code asked a timer for, in milliseconds, in order. */
  requestedWaits: [] as number[],
}));

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => unknown) => {
    state.afterTasks.push(task);
  },
}));
vi.mock('node:timers/promises', async (importOriginal) => {
  const actual = await importOriginal<TimersModule>();
  return {
    ...actual,
    setTimeout: (ms?: number, value?: unknown) => {
      state.requestedWaits.push(ms ?? 0);
      const action = state.wakeActions.shift();
      if (action) return action().then(() => value);
      let wait = Math.max(0, ms ?? 0);
      if (state.wakeAtOnce) wait = 0;
      return actual.setTimeout(wait, value);
    },
  };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    const db = state.db;
    if (!db) throw new Error('The live voice database is not ready.');
    // Counts the funded-time checks the in-process path makes, so a case can
    // tell a bounded re-arm from a loop of queries.
    return new Proxy(db, {
      get(target, property) {
        if (property === 'query') {
          return (sql: string, params?: unknown[]) => {
            if (sql.includes("close_reason = 'funded_time_ended'")) state.fundingChecks += 1;
            return target.query(sql, params);
          };
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  },
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadServiceModule>()),
  maybeTriggerAutoReload: () => {},
}));
// The provider confirms every close; what it bills is not what these cases test.
vi.mock('@/lib/voice/live-voice-provider-session', async (importOriginal) => ({
  ...(await importOriginal<ProviderSessionModule>()),
  liveVoiceProviderApiKey: () => 'sk-test-voice-clock',
  endProviderLiveSession: async () => ({ result: 'closed' as const, usageSeconds: 1 }),
  watchProviderLiveSession: () => ({ stop: () => {} }),
}));

const {
  scheduleVoiceFundingCheck,
  runVoiceFundingCheckJob,
  VOICE_FUNDING_CHECK_JOB,
  voiceExtensionIsEarly,
} = await import('../voice-session-schedule');
const { LIVE_VOICE_CUTOFF_GRACE_SECONDS } = await import('../voice-session-reconcile');
const { fundVoiceSessionThrough, getVoiceSessionByProviderId } =
  await import('../voice-session-store');
const { voiceReservationIdentity } = await import('../voice-session-budget');
const { completeJob, enqueueJob, failJob } = await import('@/lib/jobs/job-service');
const { markManagedUsageProviderStarted, reserveManagedUsageRequest } =
  await import('@/lib/services/managed-usage-request-service');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const { LIVE_VOICE_SESSION_OPERATION } = await import('@/lib/services/tier-unit-quota-service');
const {
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  LIVE_VOICE_LEASE_SECONDS,
  liveVoiceBlockChargeMicrousd,
} = await import('@/lib/voice/live-voice-billing');

const LIVE_MODEL = getRoutingSlotModel('voice_live');
const PROVIDER = String(getModelMetadataById(LIVE_MODEL)?.provider ?? '');
const PLAN = 'premium';
const BACKEND_MODEL = getVoiceLiveBackendModel(PLAN);
/** A start's sub-second part: the whole-second string form of a Date drops all of it. */
const START_FRACTION_SECONDS = 0.900123;

let control: DatabaseAdapter;
const accounts: string[] = [];

interface Session {
  userId: string;
  voiceSessionId: string;
  providerSessionId: string;
}

/**
 * An account on the plan with one reserved block and a session the database
 * started `ageSeconds` ago, give or take its sub-second part, funded for
 * `fundedSeconds`.
 */
async function openSession(input: { ageSeconds: number; fundedSeconds: number }): Promise<Session> {
  const userId = `voice-clock-${randomUUID()}`;
  accounts.push(userId);
  const conversationId = randomUUID();
  const voiceSessionId = randomUUID();
  const providerSessionId = `sess_${randomUUID().replaceAll('-', '')}`;
  await control.transaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await tx.execute(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', 100000, 1000000000)`,
      [userId],
    );
    await tx.execute(
      `insert into public.web_conversations (id, user_id, server_version) values ($1, $2, 1)`,
      [conversationId, userId],
    );
  });
  const reservation = await reserveManagedUsageRequest({
    db: createClaimedUserScopedDb(control, { userId, organizationId: null }),
    userId,
    ...voiceReservationIdentity(voiceSessionId),
    provider: PROVIDER,
    model: LIVE_MODEL,
    estimatedCostMicrousd: (liveVoiceBlockChargeMicrousd(LIVE_MODEL, BACKEND_MODEL) ?? 0) * 3,
    leaseSeconds: LIVE_VOICE_LEASE_SECONDS,
    planTier: PLAN,
    isFlagship: false,
    quotaFeature: LIVE_VOICE_FEATURE,
    reservedUsage: {
      operation: LIVE_VOICE_SESSION_OPERATION,
      billedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    },
    conversationId,
  });
  await markManagedUsageProviderStarted(reservation);
  await control.execute(
    `insert into public.voice_sessions
       (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
        started_at, last_seen_at, funded_seconds, backend_model_id, backend_price_model_id)
     values ($1, $2, $3, $4, $5, $6, 'web', 'marin',
             date_trunc('second', now()) - make_interval(secs => $7) + make_interval(secs => $8),
             now(), $9, $10, $10)`,
    [
      voiceSessionId,
      userId,
      conversationId,
      PROVIDER,
      providerSessionId,
      LIVE_MODEL,
      input.ageSeconds,
      START_FRACTION_SECONDS,
      input.fundedSeconds,
      BACKEND_MODEL,
    ],
  );
  return { userId, voiceSessionId, providerSessionId };
}

/** The session as every caller gets it: through the real store and driver. */
async function storedRecord(session: Session) {
  const record = await getVoiceSessionByProviderId(
    control,
    session.userId,
    session.providerSessionId,
  );
  if (!record) throw new Error('The seeded voice session could not be read back.');
  return record;
}

async function sessionRow(session: Session) {
  const [row] = await control.query<{
    status: string;
    close_reason: string | null;
    closed_at_funded_end: boolean | null;
    settled: boolean;
  }>(
    `select status, close_reason,
            closed_at = started_at + make_interval(secs => funded_seconds) as closed_at_funded_end,
            settled_at is not null as settled
       from public.voice_sessions where id = $1`,
    [session.voiceSessionId],
  );
  return row!;
}

/**
 * Moves the session's start back until its funded deadline is a millisecond
 * behind the database's now(), the one clock a test cannot move forward.
 */
async function moveDatabaseDeadlineIntoPast(
  session: Session,
  fundedSeconds: number,
): Promise<void> {
  await control.execute(
    `update public.voice_sessions
        set started_at = now() - make_interval(secs => $2::int + $3::int) - interval '1 millisecond'
      where id = $1`,
    [session.voiceSessionId, fundedSeconds, LIVE_VOICE_CUTOFF_GRACE_SECONDS],
  );
}

async function queuedCheck(session: Session, fundedSeconds: number) {
  const [row] = await control.query<{
    id: string;
    on_time: boolean;
    within_a_millisecond: boolean;
  }>(
    `select job.id,
            job.run_after >= session.started_at + make_interval(secs => $3::int + $4::int)
              as on_time,
            job.run_after - (session.started_at + make_interval(secs => $3::int + $4::int))
              < interval '1 millisecond' as within_a_millisecond
       from public.background_jobs job
       join public.voice_sessions session on session.id = $2
      where job.kind = $5 and job.idempotency_key = $1`,
    [
      `voice-funding:${session.voiceSessionId}:${fundedSeconds}`,
      session.voiceSessionId,
      fundedSeconds,
      LIVE_VOICE_CUTOFF_GRACE_SECONDS,
      VOICE_FUNDING_CHECK_JOB,
    ],
  );
  if (!row) throw new Error('No funded-time check was queued.');
  return row;
}

/**
 * Claims this case's own job by id, as a drain claims one, runs the real
 * handler and settles it through the real queue. The shared database holds
 * other suites' jobs, so nothing here claims by queue.
 */
async function runOwnJob(jobId: string): Promise<'succeeded' | 'retry' | 'dead' | 'stale'> {
  const workerId = `voice-clock-worker-${randomUUID()}`;
  const [row] = await control.query<{
    id: string;
    queue: string;
    kind: string;
    user_id: string | null;
    organization_id: string | null;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }>(
    `update public.background_jobs
        set status = 'running', attempts = attempts + 1, worker_id = $2,
            lease_expires_at = now() + interval '1 minute', updated_at = now()
      where id = $1
      returning id, queue, kind, user_id, organization_id, payload, attempts, max_attempts`,
    [jobId, workerId],
  );
  if (!row) throw new Error('The queued check is gone.');
  const job = {
    id: row.id,
    queue: row.queue,
    kind: row.kind,
    userId: row.user_id,
    organizationId: row.organization_id,
    payload: row.payload,
    attempts: Number(row.attempts),
    maxAttempts: Number(row.max_attempts),
    workerId,
  } as Parameters<typeof runVoiceFundingCheckJob>[0]['job'];
  try {
    const result = await runVoiceFundingCheckJob({
      job,
      db: control,
      signal: new AbortController().signal,
      isFinalAttempt: job.attempts >= job.maxAttempts,
    });
    return (await completeJob(control, job, result ?? null)) ? 'succeeded' : 'stale';
  } catch (error) {
    return failJob(control, job, error);
  }
}

async function jobStatus(jobId: string) {
  const [row] = await control.query<{ status: string; due_later: boolean }>(
    `select status, run_after > now() as due_later from public.background_jobs where id = $1`,
    [jobId],
  );
  return row!;
}

/**
 * The deadline these cases seed is about half a minute out on the database
 * clock: the first wait the code asks for must be that remaining time, not a
 * time read from the application clock, less only what seeding and the clock
 * read took.
 */
const DEADLINE_LEAD_SECONDS = 30;

function expectFirstWaitFromDatabaseClock(): void {
  expect(state.requestedWaits[0]).toBeGreaterThan((DEADLINE_LEAD_SECONDS - 3) * 1000);
  expect(state.requestedWaits[0]).toBeLessThanOrEqual((DEADLINE_LEAD_SECONDS + 1) * 1000);
}

async function runInProcessChecks(): Promise<void> {
  const tasks = state.afterTasks.splice(0);
  for (const task of tasks) await task();
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!voiceLiveDatabaseEnabled)('live voice funded-time cut-off clock', () => {
  beforeAll(() => {
    control = createDatabaseClient({
      provider: 'postgres',
      connectionString: voiceLiveDatabaseUrl,
      poolSize: 4,
      statementTimeoutMs: 30_000,
    });
    state.db = control;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    state.afterTasks.length = 0;
    state.fundingChecks = 0;
    state.wakeActions.length = 0;
    state.requestedWaits.length = 0;
    state.wakeAtOnce = false;
  });

  afterAll(async () => {
    if (control) {
      await removeVoiceTestAccounts(control, accounts);
      await control.dispose();
    }
  });

  it('gets a start back from the driver as a Date whose string form drops the sub-second part', async () => {
    const session = await openSession({ ageSeconds: 10, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    const [row] = await control.query<{ started_at: unknown }>(
      `select started_at from public.voice_sessions where id = $1`,
      [session.voiceSessionId],
    );
    const startedAt = row?.started_at;
    expect(startedAt).toBeInstanceOf(Date);
    expect((startedAt as Date).getUTCMilliseconds()).toBe(900);
    expect(Date.parse(startedAt as string) % 1_000).toBe(0);
  });

  it('queues the check no earlier than the database deadline, and no later than its millisecond', async () => {
    const session = await openSession({ ageSeconds: 30, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });

    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });

    const job = await queuedCheck(session, LIVE_VOICE_BLOCK_SECONDS);
    expect(job).toMatchObject({ on_time: true, within_a_millisecond: true });
    expect(state.afterTasks).toHaveLength(1);
  });

  it('ends the session at its funded time on the in-process path when the clocks agree', async () => {
    const session = await openSession({
      ageSeconds:
        LIVE_VOICE_BLOCK_SECONDS + LIVE_VOICE_CUTOFF_GRACE_SECONDS - DEADLINE_LEAD_SECONDS,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    state.wakeActions.push(() => moveDatabaseDeadlineIntoPast(session, LIVE_VOICE_BLOCK_SECONDS));

    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await runInProcessChecks();

    expectFirstWaitFromDatabaseClock();
    expect(await sessionRow(session)).toMatchObject({
      status: 'closed',
      close_reason: 'funded_time_ended',
      closed_at_funded_end: true,
    });
    expect(state.fundingChecks).toBe(1);
    expect(state.wakeActions).toHaveLength(0);
  });

  it('ends the session at its funded time when the application clock runs five seconds ahead, without a loop of checks', async () => {
    const session = await openSession({
      ageSeconds:
        LIVE_VOICE_BLOCK_SECONDS + LIVE_VOICE_CUTOFF_GRACE_SECONDS - DEADLINE_LEAD_SECONDS,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 5_000);
    state.wakeActions.push(() => moveDatabaseDeadlineIntoPast(session, LIVE_VOICE_BLOCK_SECONDS));

    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await runInProcessChecks();

    // Read from the application clock, the wait would be five seconds short.
    expectFirstWaitFromDatabaseClock();
    expect(await sessionRow(session)).toMatchObject({
      status: 'closed',
      close_reason: 'funded_time_ended',
    });
    expect(state.fundingChecks).toBe(1);
    expect(state.wakeActions).toHaveLength(0);
  });

  it('checks again after the time the database still reports when the timer wakes early', async () => {
    // The deadline is half a minute away; the first timer fires at once, well before it, and the
    // second moves the deadline into the past on the database clock before it resolves.
    const session = await openSession({
      ageSeconds: LIVE_VOICE_BLOCK_SECONDS + LIVE_VOICE_CUTOFF_GRACE_SECONDS - 30,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    state.wakeActions.push(
      async () => undefined,
      () => moveDatabaseDeadlineIntoPast(session, LIVE_VOICE_BLOCK_SECONDS),
    );

    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await runInProcessChecks();

    expect(await sessionRow(session)).toMatchObject({
      status: 'closed',
      close_reason: 'funded_time_ended',
    });
    expect(state.fundingChecks).toBe(2);
    expect(state.wakeActions).toHaveLength(0);
  });

  it('stops re-arming after a small bound when every wake comes early', async () => {
    const session = await openSession({
      ageSeconds: LIVE_VOICE_BLOCK_SECONDS + LIVE_VOICE_CUTOFF_GRACE_SECONDS - 5,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    state.wakeAtOnce = true;

    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await runInProcessChecks();

    expect((await sessionRow(session)).status).toBe('active');
    expect(state.fundingChecks).toBeGreaterThan(1);
    expect(state.fundingChecks).toBeLessThanOrEqual(4);
  });

  it('ends quietly in process when an extension raised the funding it was armed for', async () => {
    const session = await openSession({
      ageSeconds:
        LIVE_VOICE_BLOCK_SECONDS + LIVE_VOICE_CUTOFF_GRACE_SECONDS - DEADLINE_LEAD_SECONDS,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await fundVoiceSessionThrough({
      db: control,
      userId: session.userId,
      voiceSessionId: session.voiceSessionId,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS * 2,
    });
    // The funding it was armed for runs out; the extension still has a block to go.
    state.wakeActions.push(() => moveDatabaseDeadlineIntoPast(session, LIVE_VOICE_BLOCK_SECONDS));

    await runInProcessChecks();

    expectFirstWaitFromDatabaseClock();
    expect((await sessionRow(session)).status).toBe('active');
    expect(state.fundingChecks).toBe(1);
    expect(state.wakeActions).toHaveLength(0);
  });

  it('takes the next minute only once an invocation could listen until it ends', async () => {
    const nextMinute = LIVE_VOICE_BLOCK_SECONDS * 2;
    const early = await openSession({ ageSeconds: 5, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    const onTime = await openSession({ ageSeconds: 45, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });

    expect(await voiceExtensionIsEarly(control, await storedRecord(early), nextMinute)).toBe(true);
    expect(await voiceExtensionIsEarly(control, await storedRecord(onTime), nextMinute)).toBe(
      false,
    );
  });

  it('leaves a deadline past the invocation lifetime to the queued check alone', async () => {
    const session = await openSession({
      ageSeconds: 1,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS * 3,
    });

    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS * 3,
    });

    expect(state.afterTasks).toHaveLength(0);
    expect((await queuedCheck(session, LIVE_VOICE_BLOCK_SECONDS * 3)).on_time).toBe(true);
  });

  it('still ends the session in process, and queues a check that reads the deadline itself, when scheduling cannot read it', async () => {
    const session = await openSession({
      ageSeconds:
        LIVE_VOICE_BLOCK_SECONDS + LIVE_VOICE_CUTOFF_GRACE_SECONDS - DEADLINE_LEAD_SECONDS,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    const unreadable = new Proxy(control, {
      get(target, property) {
        if (property === 'query') {
          return (sql: string, params?: unknown[]) =>
            sql.includes('deadline_ms')
              ? Promise.reject(new Error('injected: the deadline read dropped'))
              : target.query(sql, params);
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });

    await scheduleVoiceFundingCheck({
      db: unreadable,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    const queued = await queuedCheck(session, LIVE_VOICE_BLOCK_SECONDS);
    expect(queued.on_time).toBe(false);
    expect(await runOwnJob(queued.id)).toBe('retry');
    state.wakeActions.push(() => moveDatabaseDeadlineIntoPast(session, LIVE_VOICE_BLOCK_SECONDS));

    await runInProcessChecks();

    expectFirstWaitFromDatabaseClock();
    expect(state.wakeActions).toHaveLength(0);
    expect(await sessionRow(session)).toMatchObject({
      status: 'closed',
      close_reason: 'funded_time_ended',
      closed_at_funded_end: true,
    });
  });

  it('completes a check that names no funding, as a finishing job and one queued before checks named it do', async () => {
    const session = await openSession({ ageSeconds: 10, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    const job = await enqueueJob(control, {
      kind: VOICE_FUNDING_CHECK_JOB,
      userId: session.userId,
      payload: { voiceSessionId: session.voiceSessionId },
      idempotencyKey: `voice-funding:${session.voiceSessionId}:legacy`,
    });

    expect(await runOwnJob(job.id)).toBe('succeeded');
    expect((await sessionRow(session)).status).toBe('active');
  });

  it('finishes the check an extension superseded quietly, retries the current one claimed early, and ends the session once it is due', async () => {
    // Funded for one block, extended to two; the second deadline is half a minute away, so a
    // slow runner still claims its check early.
    const session = await openSession({
      ageSeconds: LIVE_VOICE_BLOCK_SECONDS * 2 + LIVE_VOICE_CUTOFF_GRACE_SECONDS - 30,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    await scheduleVoiceFundingCheck({
      db: control,
      record: await storedRecord(session),
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    const extended = await fundVoiceSessionThrough({
      db: control,
      userId: session.userId,
      voiceSessionId: session.voiceSessionId,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS * 2,
    });
    await scheduleVoiceFundingCheck({
      db: control,
      record: extended!,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS * 2,
    });
    state.afterTasks.length = 0;
    const first = await queuedCheck(session, LIVE_VOICE_BLOCK_SECONDS);
    const second = await queuedCheck(session, LIVE_VOICE_BLOCK_SECONDS * 2);
    expect(await runOwnJob(first.id)).toBe('succeeded');
    expect((await sessionRow(session)).status).toBe('active');

    expect(await runOwnJob(second.id)).toBe('retry');
    expect(await jobStatus(second.id)).toEqual({ status: 'queued', due_later: true });
    expect((await sessionRow(session)).status).toBe('active');

    await moveDatabaseDeadlineIntoPast(session, LIVE_VOICE_BLOCK_SECONDS * 2);
    expect(await runOwnJob(second.id)).toBe('succeeded');
    expect(await sessionRow(session)).toMatchObject({
      status: 'closed',
      close_reason: 'funded_time_ended',
      closed_at_funded_end: true,
      settled: true,
    });
    expect(second.on_time).toBe(true);
  });
});
