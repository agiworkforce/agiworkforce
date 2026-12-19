import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getPlanMaxScheduledTasks } from '@agiworkforce/types';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { scheduleRunOverPlanAllowance } from './schedule-service-plan-allowance';
import { countSchedules } from './schedule-service';

// WEB-SCHEDULE-RESUME-PLAN-QUOTA-01, WEB-INACTIVE-SCHEDULES-COUNT-TOWARD-CAP-01:
// the run-time allowance and the resume count, executed by Postgres over real
// rows. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated
// database (CI's test job sets one); every case rolls its transaction back.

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
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

class RollBack extends Error {}

const PLAN = 'premium';
const limit = getPlanMaxScheduledTasks(PLAN) ?? 0;

type Status = 'active' | 'paused' | 'completed' | 'expired';

async function inRolledBackTransaction(work: (db: DatabaseAdapter) => Promise<void>) {
  await database!
    .transaction(async (db) => {
      await work(db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

async function insertSchedule(
  db: DatabaseAdapter,
  userId: string,
  minute: number,
  status: Status,
  pausedReason: string | null = null,
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.scheduled_tasks
       (user_id, name, schedule_type, action_type, status, paused_reason, is_enabled, created_at)
     values ($1, $2, 'once', 'agent', $3, $4, $5, $6)
     returning id`,
    [
      userId,
      `allowance ${minute}`,
      status,
      pausedReason,
      status === 'active',
      new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
    ],
  );
  return row!.id;
}

const inactiveStates: Array<[Status, string | null]> = [
  ['paused', null],
  ['paused', 'credit_cap_reached'],
  ['completed', null],
  ['expired', null],
];

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres; every case runs in a transaction it rolls back.
describe.skipIf(!live)('the plan allowance in Postgres', () => {
  it('has an allowance to count against', () => {
    expect(limit).toBeGreaterThan(1);
  });

  it('runs an active schedule made after schedules that hold no place, as resume allows', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = `live-allowance-${randomUUID()}`;
      for (let index = 0; index < limit; index += 1) {
        const [status, reason] = inactiveStates[index % inactiveStates.length]!;
        await insertSchedule(db, userId, index + 1, status, reason);
      }
      const newest = await insertSchedule(db, userId, limit + 1, 'active');

      await expect(countSchedules(db, userId, newest)).resolves.toBe(0);
      await expect(
        scheduleRunOverPlanAllowance(db, { id: newest, userId }, PLAN),
      ).resolves.toBeNull();
    });
  });

  it('refuses the newer active schedule past older active ones, as resume does', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = `live-allowance-${randomUUID()}`;
      const older: string[] = [];
      for (let index = 0; index < limit; index += 1) {
        older.push(await insertSchedule(db, userId, index + 1, 'active'));
      }
      const newest = await insertSchedule(db, userId, limit + 1, 'active');

      await expect(countSchedules(db, userId, newest)).resolves.toBe(limit);
      await expect(
        scheduleRunOverPlanAllowance(db, { id: newest, userId }, PLAN),
      ).resolves.toMatchObject({ reason: 'plan_schedule_limit' });
      await expect(
        scheduleRunOverPlanAllowance(db, { id: older[limit - 1]!, userId }, PLAN),
      ).resolves.toBeNull();
    });
  });

  it('counts an earlier run waiting for approval, which keeps its place', async () => {
    await inRolledBackTransaction(async (db) => {
      const userId = `live-allowance-${randomUUID()}`;
      for (let index = 0; index < limit; index += 1) {
        await insertSchedule(db, userId, index + 1, 'paused', 'approval_required');
      }
      const newest = await insertSchedule(db, userId, limit + 1, 'active');

      await expect(
        scheduleRunOverPlanAllowance(db, { id: newest, userId }, PLAN),
      ).resolves.toMatchObject({ reason: 'plan_schedule_limit' });
    });
  });
});
