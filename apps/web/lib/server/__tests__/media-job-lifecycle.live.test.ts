import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { closeAbandonedImageGenerationJob } from '../image-generation-jobs';
import { listMediaJobHistory } from '../media-job-history';

// What is left of an image or video request once its chat, its images or its account are gone,
// executed by Postgres with the real foreign keys and triggers. Runs only against a loopback
// AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one); every case commits rows
// under ids it makes up, since erasure opens its own transactions, and deletes them after.

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
if (live) {
  process.env['AGI_DATABASE_URL'] = liveDatabaseUrl;
  process.env['DATABASE_URL'] = liveDatabaseUrl;
  process.env['AGI_DATABASE_PROVIDER'] = process.env['AGI_LIVE_DATABASE_PROVIDER'] ?? 'postgres';
  process.env['AGI_KV_PROVIDER'] = 'none';
}
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;

const PRIVATE_PROMPT = 'a portrait of my late grandmother';
const people: string[] = [];

async function seedPerson(): Promise<string> {
  const userId = `media-jobs-${randomUUID()}`;
  people.push(userId);
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function seedChat(userId: string): Promise<string> {
  const [chat] = await db.query<{ id: string }>(
    `insert into public.web_conversations (user_id, title) values ($1, 'Chat') returning id`,
    [userId],
  );
  return chat!.id;
}

async function reserve(userId: string, kind: 'image' | 'video'): Promise<string> {
  const key = `agi.media.web.${kind}.${randomUUID()}`;
  await db.execute(
    `insert into public.managed_usage_requests
       (user_id, idempotency_key, request_hash, provider, model, estimated_cost_cents,
        lease_token, lease_expires_at, status)
     values ($1, $2, $3, 'fixture', 'fixture', 0, 'lease', now() + interval '1 hour', 'released')`,
    [userId, key, 'a'.repeat(64)],
  );
  return key;
}

interface ImageJobState {
  conversationId?: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  retryable?: boolean;
  /** Seconds from now at which the attempt's claim ends; none when no attempt holds the job. */
  claimEndsIn?: number;
  updatedSecondsAgo?: number;
}

async function seedImageJob(userId: string, state: ImageJobState): Promise<string> {
  const key = await reserve(userId, 'image');
  const retryable = state.retryable === true;
  const terminal = state.status === 'completed' || (state.status === 'failed' && !retryable);
  const [job] = await db.query<{ id: string }>(
    `insert into public.image_generation_jobs
       (user_id, conversation_id, idempotency_key, request_hash, billing_lease_token, provider,
        model, operation, prompt, plan, image_count, source_surface, estimated_cost_microusd,
        actual_cost_microusd, status, attempts, retryable, public_error, claim_token,
        claim_expires_at, terminal_at, updated_at)
     values ($1, $2::uuid, $3, $4, 'lease', 'openai', 'fixture', 'generate', $5,
             jsonb_build_object('negativePrompt', $5::text), 1, 'web', 0,
             case when $6 = 'completed' then 0 end, $6, 1, $7,
             case when $6 = 'failed' then 'The image service is busy.' end,
             case when $8::int is not null then 'claim-fixture' end,
             now() + make_interval(secs => $8::int),
             case when $9::boolean then now() end,
             now() - make_interval(secs => $10::int))
     returning id`,
    [
      userId,
      state.conversationId ?? null,
      key,
      'a'.repeat(64),
      PRIVATE_PROMPT,
      state.status,
      retryable,
      state.claimEndsIn ?? null,
      terminal,
      state.updatedSecondsAgo ?? 0,
    ],
  );
  return job!.id;
}

async function seedVideoJob(userId: string, conversationId: string): Promise<string> {
  const key = await reserve(userId, 'video');
  const [job] = await db.query<{ id: string }>(
    `insert into public.video_generation_jobs
       (user_id, conversation_id, idempotency_key, request_hash, billing_lease_token, provider,
        model, prompt, duration_secs, resolution, aspect_ratio, generate_audio, source_surface,
        estimated_cost_cents, estimated_duration_secs, status, public_error, terminal_at)
     values ($1, $2::uuid, $3, $4, 'lease', 'google', 'fixture', $5, 4, '720p', '16:9', false,
             'web', 0, 60, 'failed', 'The video could not be made.', now())
     returning id`,
    [userId, conversationId, key, 'a'.repeat(64), PRIVATE_PROMPT],
  );
  return job!.id;
}

async function deliver(userId: string, jobId: string, index: number): Promise<string> {
  const [asset] = await db.query<{ id: string }>(
    `insert into public.media_assets
       (user_id, kind, mime_type, byte_size, storage_url, storage_pathname, prompt, source_surface)
     values ($1, 'image', 'image/png', 4, $2, $2, $3, 'web') returning id`,
    [userId, `media/${userId}/${randomUUID()}.png`, PRIVATE_PROMPT],
  );
  await db.execute(
    `insert into public.image_generation_job_assets (job_id, candidate_index, asset_id, user_id)
     values ($1, $2, $3, $4)`,
    [jobId, index, asset!.id, userId],
  );
  return asset!.id;
}

/** The hold of a job whose attempt reached the provider, as the submitting request left it. */
async function hold(jobId: string, leaseEndsIn: number): Promise<void> {
  await db.execute(
    `update public.managed_usage_requests request
        set status = 'provider_started', provider_started_at = now() - interval '1 hour',
            estimated_cost_microusd = 40000, estimated_cost_cents = 4,
            lease_expires_at = now() + make_interval(secs => $2::int)
       from public.image_generation_jobs job
      where job.id = $1 and request.user_id = job.user_id
        and request.idempotency_key = job.idempotency_key`,
    [jobId, leaseEndsIn],
  );
}

async function holdStatus(jobId: string): Promise<string> {
  const [row] = await db.query<{ status: string }>(
    `select request.status from public.managed_usage_requests request
       join public.image_generation_jobs job
         on job.user_id = request.user_id and job.idempotency_key = request.idempotency_key
      where job.id = $1`,
    [jobId],
  );
  return row!.status;
}

async function imageJob(jobId: string) {
  const [row] = await db.query<{
    status: string;
    prompt: string;
    plan: Record<string, unknown>;
    terminal_at: Date | null;
    billing_outcome: string | null;
    public_error: string | null;
  }>(
    `select status, prompt, plan, terminal_at, billing_outcome, public_error
       from public.image_generation_jobs where id = $1`,
    [jobId],
  );
  return row;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('media jobs once what they belonged to is gone, live PostgreSQL', () => {
  beforeAll(async () => {
    await import('../account-erasure');
  }, 60_000);

  afterEach(async () => {
    for (const userId of people.splice(0)) {
      await db.execute(`delete from public.image_generation_jobs where user_id = $1`, [userId]);
      await db.execute(`delete from public.video_generation_jobs where user_id = $1`, [userId]);
      await db.execute(`delete from public.media_assets where user_id = $1`, [userId]);
      await db.execute(`delete from public.managed_usage_requests where user_id = $1`, [userId]);
      await db.execute(`delete from public.web_conversations where user_id = $1`, [userId]);
      await db.execute(`delete from public.erasure_tombstones where user_id = $1`, [userId]);
      await db.execute(`delete from public.profiles where id = $1`, [userId]);
    }
  });

  afterAll(async () => {
    await db?.dispose();
  });

  it('keeps no prompt of a permanently deleted chat, and lists none in the Library', async () => {
    const userId = await seedPerson();
    const chat = await seedChat(userId);
    const outside = await seedImageJob(userId, { status: 'failed' });
    const failed = await seedImageJob(userId, { status: 'failed', conversationId: chat });
    const awaiting = await seedImageJob(userId, {
      status: 'failed',
      retryable: true,
      conversationId: chat,
    });
    const running = await seedImageJob(userId, {
      status: 'processing',
      claimEndsIn: 120,
      conversationId: chat,
    });
    const video = await seedVideoJob(userId, chat);

    await db.execute(`delete from public.web_conversations where id = $1`, [chat]);

    const listed = await listMediaJobHistory(db, userId, null);
    expect(listed.map((job) => job.id)).toEqual([outside]);
    for (const jobId of [failed, awaiting]) {
      const job = await imageJob(jobId);
      expect(job!.prompt).not.toContain('grandmother');
      expect(JSON.stringify(job!.plan)).not.toContain('grandmother');
      expect(job!.terminal_at).not.toBeNull();
    }
    const [videoRow] = await db.query<{ prompt: string }>(
      `select prompt from public.video_generation_jobs where id = $1`,
      [video],
    );
    expect(videoRow!.prompt).not.toContain('grandmother');
    // Still being made and paid for: it keeps its prompt until it settles.
    expect((await imageJob(running))!.prompt).toBe(PRIVATE_PROMPT);
  });

  it('drops the prompt of a job with the last image it made, not before', async () => {
    const userId = await seedPerson();
    const jobId = await seedImageJob(userId, { status: 'completed' });
    const first = await deliver(userId, jobId, 0);
    const second = await deliver(userId, jobId, 1);

    await db.execute(`delete from public.media_assets where id = $1`, [first]);
    expect((await imageJob(jobId))!.prompt).toBe(PRIVATE_PROMPT);

    await db.execute(`delete from public.media_assets where id = $1`, [second]);
    const job = await imageJob(jobId);
    expect(job!.prompt).not.toContain('grandmother');
    expect(JSON.stringify(job!.plan)).not.toContain('grandmother');
    expect(job!.status).toBe('completed');
  });

  it('closes only a job no attempt can still hold', async () => {
    const userId = await seedPerson();
    const close = (jobId: string) =>
      closeAbandonedImageGenerationJob({
        db,
        jobId,
        userId,
        publicError: 'Interrupted.',
        billingOutcome: 'released',
        billingSettlementStatus: 'succeeded',
      });
    const held = await seedImageJob(userId, { status: 'processing', claimEndsIn: 120 });
    const justQueued = await seedImageJob(userId, { status: 'queued' });
    const lapsed = await seedImageJob(userId, { status: 'processing', claimEndsIn: -60 });
    const neverStarted = await seedImageJob(userId, { status: 'queued', updatedSecondsAgo: 600 });

    expect(await close(held)).toBeNull();
    expect(await close(justQueued)).toBeNull();
    expect(await close(lapsed)).toMatchObject({ status: 'failed', retryable: false });
    expect(await close(neverStarted)).toMatchObject({ status: 'failed', retryable: false });
  });

  it('releases the hold of a failed image nobody tried again, instead of losing it to lease recovery', async () => {
    const { releaseUnresumedImageFailures } =
      await import('../../../app/api/media/image/lib/image-job-executor');
    const userId = await seedPerson();
    const failed = { status: 'failed', retryable: true } as const;
    const givenUp = await seedImageJob(userId, failed);
    const canStillBeTried = await seedImageJob(userId, failed);
    const triedAgain = await seedImageJob(userId, { status: 'processing', claimEndsIn: 120 });
    await hold(givenUp, -60);
    await hold(canStillBeTried, 1_800);
    await hold(triedAgain, -60);

    expect(await releaseUnresumedImageFailures(db, 500)).toBeGreaterThanOrEqual(1);

    expect(await holdStatus(givenUp)).toBe('released');
    expect(await imageJob(givenUp)).toMatchObject({
      status: 'failed',
      terminal_at: expect.anything(),
      billing_outcome: 'released',
      public_error: 'The image service is busy.',
    });
    expect(await holdStatus(canStillBeTried)).toBe('provider_started');
    expect((await imageJob(canStillBeTried))!.terminal_at).toBeNull();
    expect(await holdStatus(triedAgain)).toBe('provider_started');
    expect((await imageJob(triedAgain))!.status).toBe('processing');
  });

  it('lets an account go when an interrupted image job is all that is left open', async () => {
    const { eraseUserAccountData } = await import('../account-erasure');
    const interrupted = await seedPerson();
    await seedImageJob(interrupted, { status: 'processing', claimEndsIn: -60 });
    await seedImageJob(interrupted, { status: 'queued', updatedSecondsAgo: 600 });
    expect(await eraseUserAccountData(interrupted)).toMatchObject({ complete: true });

    const busy = await seedPerson();
    const running = await seedImageJob(busy, { status: 'processing', claimEndsIn: 120 });
    expect(await eraseUserAccountData(busy)).toMatchObject({ complete: false });
    expect((await imageJob(running))!.status).toBe('processing');
  });
});
