import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { createMemoryObjectStore } from '@agiworkforce/object-storage';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CronAuthModule = typeof import('@/lib/server/cron-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type MediaStorageModule = typeof import('@/lib/server/media-storage');
type ObjectBackupModule = typeof import('@/lib/server/object-backup');
type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');
type WorkspaceModule = typeof import('@/lib/services/active-workspace-service');

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: '',
  organizationId: '',
}));
const doubles = vi.hoisted(() => ({
  deleteObjects: vi.fn(),
  backup: null as unknown,
  cancelSubscriptions: vi.fn(async () => [] as string[]),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.db),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: scope.organizationId,
  })),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<WorkspaceModule>()),
  resolveActiveOrganizationId: vi.fn(async () => scope.organizationId),
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: vi.fn(() => true),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
// The audit trail is append-only, so rows written here could not be cleaned up.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<MediaStorageModule>()),
  deleteStoredMediaObjects: doubles.deleteObjects,
}));
vi.mock('@/lib/server/object-backup', async (importOriginal) => ({
  ...(await importOriginal<ObjectBackupModule>()),
  resolveObjectBackupTarget: () => doubles.backup,
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  cancelLiveStripeSubscriptionsNow: doubles.cancelSubscriptions,
}));

import { POST as cancelDeletion } from '@/app/api/settings/organization/deletion/cancel/route';
import { isTenantLockedDown } from '@/lib/feature-flags/tenant-lockdown';
import { eraseOrganizationData } from '@/lib/server/organization-erasure';
import { GET } from './route';

// A workspace whose deletion came due, erased by the real cron route against the real foreign keys,
// triggers and constraints. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated
// database (CI's test job sets one); every case removes the rows it made under ids of its own.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
scope.db = db;

const BACKUP_BUCKET = 'backup';
const workspaces: { organizationId: string; people: string[] }[] = [];

function backupHolding(...keys: string[]) {
  const store = createMemoryObjectStore();
  for (const key of keys) {
    void store.put({ bucket: BACKUP_BUCKET, key, body: new Uint8Array([1]), contentType: 'x/y' });
  }
  doubles.backup = { store, bucket: BACKUP_BUCKET, region: 'eu', endpoint: 'https://b.test' };
  return store;
}

async function workspace(dueInHours: number) {
  const organizationId = randomUUID();
  const owner = `workspace-owner-${organizationId}`;
  const member = `workspace-member-${organizationId}`;
  workspaces.push({ organizationId, people: [owner, member] });
  for (const id of [owner, member]) {
    await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
      id,
      `${id}@example.test`,
    ]);
  }
  await db.execute(
    `insert into public.organizations
       (id, name, slug, created_by, owner_user_id, licensed_seats, deletion_requested_at,
        deletion_scheduled_for, deletion_requested_by)
     values ($1, 'Leaving', $2, $3, $3, 5, now() - interval '3 days',
             now() + make_interval(hours => $4::int), $3)`,
    [organizationId, `leaving-${organizationId}`, owner, dueInHours],
  );
  for (const [id, role] of [
    [owner, 'owner'],
    [member, 'member'],
  ]) {
    await db.execute(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1, $2, $3) on conflict (organization_id, user_id) do nothing`,
      [organizationId, id, role],
    );
  }
  const file = `media/${organizationId}/photo.png`;
  await db.execute(
    `insert into public.web_conversations (user_id, organization_id, title)
     values ($1, $2, 'Team chat'), ($1, null, 'My own chat')`,
    [member, organizationId],
  );
  await db.execute(
    `insert into public.media_assets
       (user_id, organization_id, kind, mime_type, storage_url, storage_pathname)
     values ($1, $2, 'image', 'image/png', 'https://files.example.test/photo', $3)`,
    [member, organizationId, file],
  );
  await db.execute(
    `insert into public.user_projects (user_id, organization_id, name) values ($1, $2, 'Plan')`,
    [member, organizationId],
  );
  scope.userId = owner;
  scope.organizationId = organizationId;
  return { organizationId, owner, member, file };
}

/** A video the provider refused: it has no file, so nothing removes its row with the media. */
async function failedVideo(owner: { organizationId: string; member: string }): Promise<string> {
  const key = `video-${randomUUID()}`;
  await db.execute(
    `insert into public.managed_usage_requests
       (user_id, organization_id, idempotency_key, request_hash, provider, model,
        estimated_cost_cents, status, lease_token, lease_expires_at)
     values ($1, $2, $3, $4, 'google', 'fixture-video', 0, 'released', $3, now())`,
    [owner.member, owner.organizationId, key, 'a'.repeat(64)],
  );
  await db.execute(
    `insert into public.video_generation_jobs
       (user_id, organization_id, idempotency_key, request_hash, billing_lease_token, provider,
        model, prompt, duration_secs, estimated_duration_secs, aspect_ratio, resolution,
        generate_audio, estimated_cost_cents, source_surface, status, public_error, terminal_at)
     values ($1, $2, $3, $4, $3, 'google', 'fixture-video', 'Our secret launch film', 8, 60, '16:9',
             '720p', false, 0, 'web', 'failed', 'The provider refused this.', now())`,
    [owner.member, owner.organizationId, key, 'a'.repeat(64)],
  );
  return key;
}

async function left(organizationId: string, member: string) {
  const [row] = await db.query<Record<string, number>>(
    `select (select count(*)::int from public.organizations where id = $1) as workspace,
            (select count(*)::int from public.organization_members where organization_id = $1) as members,
            (select count(*)::int from public.web_conversations where organization_id = $1) as chats,
            (select count(*)::int from public.media_assets where organization_id = $1) as files,
            (select count(*)::int from public.web_conversations
              where user_id = $2 and organization_id is null) as "ownChats",
            (select count(*)::int from public.profiles where id = $2) as profile`,
    [organizationId, member],
  );
  return row!;
}

const ERASED = { workspace: 0, members: 0, chats: 0, files: 0, ownChats: 1, profile: 1 };
const KEPT = { workspace: 1, members: 2, chats: 1, files: 1, ownChats: 1, profile: 1 };

async function run(): Promise<Record<string, number>> {
  const response = await GET(
    new NextRequest('https://agiworkforce.com/api/cron/purge-deleted-organizations'),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, number>;
}

function cancel(): Promise<Response> {
  return cancelDeletion(
    new NextRequest('https://agiworkforce.com/api/settings/organization/deletion/cancel', {
      method: 'POST',
    }),
  );
}

beforeEach(() => {
  doubles.backup = null;
  doubles.cancelSubscriptions.mockReset().mockResolvedValue([]);
  doubles.deleteObjects.mockReset().mockImplementation(async (keys: (string | null)[]) => ({
    deleted: keys.length,
    failedPathnames: [],
  }));
});

afterEach(async () => {
  for (const { organizationId, people } of workspaces.splice(0)) {
    await db.execute(`delete from public.video_generation_jobs where user_id = any($1)`, [people]);
    await db.execute(`delete from public.organizations where id = $1`, [organizationId]);
    for (const table of ['web_conversations', 'media_assets', 'managed_usage_requests']) {
      await db.execute(`delete from public.${table} where user_id = any($1)`, [people]);
    }
    await db.execute(`delete from public.profiles where id = any($1)`, [people]);
  }
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('a workspace whose deletion came due', () => {
  it('goes with its chats, files and backup copies, and leaves its members their own', async () => {
    const due = await workspace(-1);
    const backup = backupHolding(due.file);

    expect(await run()).toMatchObject({ purged: 1, failed: 0 });

    expect(await left(due.organizationId, due.member)).toEqual(ERASED);
    expect(doubles.deleteObjects).toHaveBeenCalledWith([due.file]);
    expect(await backup.head(BACKUP_BUCKET, due.file)).toBeNull();
    const [project] = await db.query<{ organization_id: string | null }>(
      `select organization_id from public.user_projects where user_id = $1`,
      [due.member],
    );
    expect(project).toEqual({ organization_id: null });
  });

  it('goes even when a video its members asked for had failed', async () => {
    const due = await workspace(-1);
    await failedVideo(due);

    expect(await run()).toMatchObject({ purged: 1, failed: 0 });

    expect(await left(due.organizationId, due.member)).toEqual(ERASED);
  });

  it('waits for a video that is still being made', async () => {
    const due = await workspace(-1);
    const key = await failedVideo(due);
    await db.execute(
      `update public.video_generation_jobs
          set status = 'processing', public_error = null, terminal_at = null
        where idempotency_key = $1`,
      [key],
    );

    expect(await run()).toMatchObject({ purged: 0, failed: 1 });
    expect(await left(due.organizationId, due.member)).toMatchObject({ workspace: 1 });

    await db.execute(
      `update public.video_generation_jobs
          set status = 'failed', public_error = 'The provider refused this.', terminal_at = now()
        where idempotency_key = $1`,
      [key],
    );
    expect(await run()).toMatchObject({ purged: 1, failed: 0 });
    expect(await left(due.organizationId, due.member)).toEqual(ERASED);
  });

  it('is locked while a file is left, and finished by the next run', async () => {
    const due = await workspace(-1);
    const backup = backupHolding(due.file);
    vi.spyOn(backup, 'delete').mockRejectedValueOnce(new Error('storage unavailable'));

    expect(await run()).toMatchObject({ purged: 0, failed: 1 });
    expect(await left(due.organizationId, due.member)).toMatchObject({ workspace: 1, files: 1 });
    expect(await isTenantLockedDown(due.organizationId)).toBe(true);

    expect(await run()).toMatchObject({ purged: 1, failed: 0 });
    expect(await left(due.organizationId, due.member)).toEqual(ERASED);
    expect(await backup.head(BACKUP_BUCKET, due.file)).toBeNull();
  });

  it('keeps everything while its subscription cannot be ended', async () => {
    const due = await workspace(-1);
    await db.execute(`update public.organizations set stripe_subscription_id = $2 where id = $1`, [
      due.organizationId,
      `sub_${due.organizationId}`,
    ]);
    doubles.cancelSubscriptions.mockRejectedValueOnce(new Error('Stripe is unavailable'));

    expect(await run()).toMatchObject({ purged: 0, failed: 1 });
    expect(await left(due.organizationId, due.member)).toEqual(KEPT);

    expect(await run()).toMatchObject({ purged: 1, failed: 0 });
    expect(await left(due.organizationId, due.member)).toEqual(ERASED);
  });

  it('is erased once when two runs meet', async () => {
    const due = await workspace(-1);

    const [first, second] = await Promise.all([run(), run()]);

    expect((first['purged'] ?? 0) + (second['purged'] ?? 0)).toBeGreaterThanOrEqual(1);
    expect(await left(due.organizationId, due.member)).toEqual(ERASED);
  });

  it('can be kept until the deadline, and not after it', async () => {
    const early = await workspace(1);
    expect((await cancel()).status).toBe(200);
    expect(await run()).toMatchObject({ purged: 0 });
    expect(await left(early.organizationId, early.member)).toEqual(KEPT);

    await workspace(-1);
    expect((await cancel()).status).toBe(409);
  });

  it('stands down when the schedule it was selected by is gone', async () => {
    const kept = await workspace(1);
    const [selected] = await db.query<{ at: string }>(
      `select deletion_scheduled_for::text as at from public.organizations where id = $1`,
      [kept.organizationId],
    );
    expect((await cancel()).status).toBe(200);

    const report = await eraseOrganizationData(kept.organizationId, {
      expectedDeletionScheduledFor: selected!.at,
    });

    expect(report.scheduleChanged).toBe(true);
    expect(await left(kept.organizationId, kept.member)).toEqual(KEPT);
  });
});
