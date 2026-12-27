// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

const { readTierUnitUsage } = await import('./tier-unit-quota-service');

const connectionString = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live =
  process.env['AGI_TEST_LIVE_BILLING_LEDGER'] === '1' &&
  URL.canParse(connectionString) &&
  LOOPBACK_HOSTS.has(new URL(connectionString).hostname);

class RolledBack extends Error {}

interface Job {
  status: 'failed' | 'processing';
  provider?: 'openrouter' | 'runway';
  submitted?: boolean;
  cancelRequested?: boolean;
  cancelAcknowledged?: boolean;
}

const SECONDS = 30;

let database: DatabaseAdapter;

/** The month's video seconds an account with only this job has used. Nothing stays behind. */
async function secondsUsedBy(job: Job): Promise<number> {
  let used = -1;
  await database
    .transaction(async (tx) => {
      const userId = `video-seconds-${randomUUID()}`;
      const key = `video-${randomUUID()}`;
      await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
      await tx.execute(
        `insert into public.managed_usage_requests
           (user_id, idempotency_key, request_hash, provider, model, estimated_cost_cents,
            lease_token, lease_expires_at)
         values ($1, $2, $3, 'openrouter', 'video', 0, 'lease', now() + interval '1 hour')`,
        [userId, key, 'a'.repeat(64)],
      );
      await tx.execute(
        `insert into public.video_generation_jobs
           (user_id, idempotency_key, request_hash, billing_lease_token, provider, model, prompt,
            duration_secs, resolution, aspect_ratio, generate_audio, source_surface,
            estimated_cost_cents, estimated_duration_secs, status, provider_task_id,
            cancel_requested_at, provider_cancel_acknowledged_at, public_error, terminal_at)
         values ($1, $2, $3, 'lease', $4, 'video', 'a lake', $5, '720p', '16:9', false, 'web',
                 0, 60, $6, $7,
                 case when $8::boolean then now() end, case when $9::boolean then now() end,
                 case when $6 = 'failed' then 'ended' end, case when $6 = 'failed' then now() end)`,
        [
          userId,
          key,
          'a'.repeat(64),
          job.provider ?? 'openrouter',
          SECONDS,
          job.status,
          job.submitted ? `task-${randomUUID()}` : null,
          job.cancelRequested ?? false,
          job.cancelAcknowledged ?? false,
        ],
      );
      const { units } = await readTierUnitUsage(tx, userId, 'ultra');
      used = units.find(({ unit }) => unit === 'video_seconds')!.consumed;
      throw new RolledBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RolledBack)) throw error;
    });
  return used;
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_BILLING_LEDGER=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres; every case rolls back.
describe.skipIf(!live)('the monthly video seconds a job uses', () => {
  beforeAll(() => {
    database = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 2 });
  });
  afterAll(async () => {
    await database?.dispose();
  });

  it('keeps the seconds of a video cancelled after its provider started it', async () => {
    expect(await secondsUsedBy({ status: 'failed', submitted: true, cancelRequested: true })).toBe(
      SECONDS,
    );
  });

  it.each<[string, Job]>([
    ['the provider failed', { status: 'failed', submitted: true }],
    ['was cancelled before the provider got it', { status: 'failed', cancelRequested: true }],
    [
      'the provider agreed to stop',
      {
        status: 'failed',
        provider: 'runway',
        submitted: true,
        cancelRequested: true,
        cancelAcknowledged: true,
      },
    ],
  ])('gives back the seconds of a video that %s', async (_label, job) => {
    expect(await secondsUsedBy(job)).toBe(0);
  });

  it('counts a video still being made', async () => {
    expect(await secondsUsedBy({ status: 'processing', submitted: true })).toBe(SECONDS);
  });
});
