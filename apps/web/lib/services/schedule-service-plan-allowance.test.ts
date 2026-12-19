import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getPlanMaxScheduledTasks } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  scheduleHoldsPlanPlaceSql,
  scheduleRunOverPlanAllowance,
} from './schedule-service-plan-allowance';

// WEB-SCHEDULE-RESUME-PLAN-QUOTA-01, WEB-INACTIVE-SCHEDULES-COUNT-TOWARD-CAP-01:
// the run-time check must count the schedules the add and resume checks count.
// The fake answers from stored rows and reads the status filter out of the SQL
// it is sent, so a query that filters nothing counts every row, as Postgres
// would. A filter it cannot read fails the test instead of being ignored.

const USER_ID = '00000000-0000-4000-8000-000000000001';
const PLAN = 'premium';
const limit = getPlanMaxScheduledTasks(PLAN) ?? 0;

interface Row {
  id: string;
  user_id: string;
  created_at: string;
  status: 'active' | 'paused' | 'completed' | 'expired';
  paused_reason: string | null;
}

function holdsPlace(row: Row): boolean {
  return (
    row.status === 'active' ||
    (row.status === 'paused' && row.paused_reason === 'approval_required')
  );
}

function statusFilter(sql: string, alias: string): (row: Row) => boolean {
  const normalized = sql.replace(/\s+/g, ' ');
  if (!new RegExp(`\\b${alias}\\.(status|paused_reason)\\b`).test(normalized)) return () => true;
  // Written out, not taken from scheduleHoldsPlanPlaceSql, so the fake checks
  // the predicate's meaning rather than echoing it.
  const placeHeld =
    `(${alias}.status = 'active' or ` +
    `(${alias}.status = 'paused' and ${alias}.paused_reason = 'approval_required'))`;
  if (!normalized.includes(placeHeld)) {
    throw new Error(`The fake cannot read this status filter: ${normalized}`);
  }
  return holdsPlace;
}

function tuple(row: Row): [string, string] {
  return [row.created_at, row.id];
}

function before(left: Row, right: Row): boolean {
  const [leftAt, leftId] = tuple(left);
  const [rightAt, rightId] = tuple(right);
  return leftAt < rightAt || (leftAt === rightAt && leftId < rightId);
}

function rowsDatabase(rows: Row[]): DatabaseAdapter {
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (!/from scheduled_tasks earlier\b/.test(sql)) {
      throw new Error(`Unexpected query: ${sql}`);
    }
    const [userId, taskId] = params as [string, string];
    const target = rows.find((row) => row.id === taskId && row.user_id === userId);
    if (!target) return [{ count: '0' }];
    const counts = statusFilter(sql, 'earlier');
    const count = rows.filter(
      (row) => row.user_id === userId && before(row, target) && counts(row),
    ).length;
    return [{ count: String(count) }];
  });
  return { query } as unknown as DatabaseAdapter;
}

function row(index: number, status: Row['status'], pausedReason: string | null = null): Row {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    user_id: USER_ID,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    status,
    paused_reason: pausedReason,
  };
}

const inactiveStates: Array<[Row['status'], string | null]> = [
  ['paused', null],
  ['paused', 'credit_cap_reached'],
  ['completed', null],
  ['expired', null],
];

describe('scheduleRunOverPlanAllowance', () => {
  it('has an allowance to count against', () => {
    expect(limit).toBeGreaterThan(1);
  });

  it('counts earlier schedules by the predicate the add and resume checks use', async () => {
    const newest = row(1, 'active');
    const db = rowsDatabase([newest]);

    await scheduleRunOverPlanAllowance(db, { id: newest.id, userId: USER_ID }, PLAN);

    const [sql] = vi.mocked(db.query).mock.calls[0] as unknown as [string];
    expect(sql).toContain(`and ${scheduleHoldsPlanPlaceSql('earlier')}`);
    expect(sql.replace(/\s+/g, ' ')).toContain(
      '(earlier.created_at, earlier.id) < ( select this_task.created_at, this_task.id',
    );
  });

  it('runs an active schedule made after the allowance of schedules that hold no place', async () => {
    const older = Array.from({ length: limit }, (_, index) => {
      const [status, reason] = inactiveStates[index % inactiveStates.length]!;
      return row(index + 1, status, reason);
    });
    const newest = row(limit + 1, 'active');

    const refusal = await scheduleRunOverPlanAllowance(
      rowsDatabase([...older, newest]),
      { id: newest.id, userId: USER_ID },
      PLAN,
    );

    expect(refusal).toBeNull();
  });

  it('counts an earlier run waiting for approval, which keeps its place', async () => {
    const older = Array.from({ length: limit }, (_, index) =>
      row(index + 1, 'paused', 'approval_required'),
    );
    const newest = row(limit + 1, 'active');

    const refusal = await scheduleRunOverPlanAllowance(
      rowsDatabase([...older, newest]),
      { id: newest.id, userId: USER_ID },
      PLAN,
    );

    expect(refusal).toMatchObject({ reason: 'plan_schedule_limit' });
  });

  it('refuses the newer active schedule past an allowance of older active schedules', async () => {
    const older = Array.from({ length: limit }, (_, index) => row(index + 1, 'active'));
    const newest = row(limit + 1, 'active');
    const db = rowsDatabase([...older, newest]);

    const refusal = await scheduleRunOverPlanAllowance(
      db,
      { id: newest.id, userId: USER_ID },
      PLAN,
    );

    expect(refusal).toEqual({
      reason: 'plan_schedule_limit',
      code: 'schedule_limit_reached',
      message: expect.stringContaining(`up to ${limit} active scheduled tasks`),
    });
    expect(refusal?.message).toContain('Pause or delete another schedule');
    // The oldest ones, inside the allowance, keep running.
    await expect(
      scheduleRunOverPlanAllowance(db, { id: older[limit - 1]!.id, userId: USER_ID }, PLAN),
    ).resolves.toBeNull();
  });
});
