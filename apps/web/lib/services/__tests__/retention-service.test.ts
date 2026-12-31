import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockResolvePlan } = vi.hoisted(() => ({
  mockResolvePlan: vi.fn(async () => 'premium' as string),
}));
vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveOrganizationEntitlementPlan: mockResolvePlan,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { BILLING_PLAN_CAPABILITY_TIERS } from '@agiworkforce/types';
import { listLegalHolds } from '../legal-hold-gate';
import {
  createLegalHold,
  isSwept,
  listOrganizationsWithRetentionEnforced,
  readRetentionBacklog,
  releaseLegalHold,
  sweepOrganizationRetention,
  RETENTION_SWEEP_BATCH,
  RETENTION_SWEEP_MAX_BATCHES,
} from '../retention-service';

const ORG = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-08-23T00:00:00.000Z');

interface Fixture {
  policy?: { retention_days: number; retention_enforced: boolean } | null;
  holds?: Record<string, unknown>[];
  holdsThrow?: boolean;
  deleted?: { id: string }[];
  deleteThrows?: boolean;
  heldCount?: number;
  dueCount?: number;
}

function hold(over: Record<string, unknown> = {}) {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    organization_id: ORG,
    name: 'Matter 41',
    reason: null,
    scope: 'member',
    subject_user_id: 'user-held',
    created_by_user_id: 'user-admin',
    released_at: null,
    released_by_user_id: null,
    created_at: '2026-08-01T00:00:00.000Z',
    ...over,
  };
}

function harness(fixture: Fixture = {}) {
  const sweepInserts: unknown[][] = [];
  const deletes: string[] = [];
  const custodianInserts: unknown[][] = [];
  const holdInserts: unknown[][] = [];

  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    const text = String(sql);

    if (/from public\.organization_admin_policies/i.test(text)) {
      return fixture.policy === undefined
        ? [{ retention_days: 90, retention_enforced: true }]
        : fixture.policy
          ? [fixture.policy]
          : [];
    }
    if (/count\(\*\)/i.test(text) && /from public\.web_conversations candidate/i.test(text)) {
      return [
        { count: /and not exists/.test(text) ? (fixture.dueCount ?? 3) : (fixture.heldCount ?? 0) },
      ];
    }
    if (/^\s*select count/i.test(text) && /from public\.legal_holds/i.test(text)) {
      if (fixture.holdsThrow) throw new Error('connection reset');
      const holds = fixture.holds ?? [];
      const covering = holds.filter(
        (entry) =>
          entry['resource_types'] == null ||
          (entry['resource_types'] as string[]).includes('conversation'),
      );
      // The sweep asks twice: every active hold, then the organization-wide
      // ones that cover conversations.
      return [
        {
          count: /h\.scope = \$3/.test(text)
            ? covering.filter((entry) => entry['scope'] === 'organization').length
            : holds.length,
        },
      ];
    }
    if (/custodian_user_ids/.test(text)) {
      if (fixture.holdsThrow) throw new Error('connection reset');
      return fixture.holds ?? [];
    }
    if (/insert into public\.organization_retention_sweeps/i.test(text)) {
      sweepInserts.push(params ?? []);
      return [];
    }
    if (/delete from public\.web_conversations/i.test(text)) {
      if (fixture.deleteThrows) throw new Error('deadlock detected');
      deletes.push(text);
      return fixture.deleted ?? [{ id: 'c1' }, { id: 'c2' }];
    }
    return [];
  });

  const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;
  db.transaction = vi.fn(async (operation) => operation(db));

  return {
    db,
    query,
    sweepInserts,
    deletes,
    custodianInserts,
    holdInserts,
  };
}

function sweepRow(inserts: unknown[][]) {
  const row = inserts.at(-1);
  if (!row) throw new Error('no sweep recorded');
  return {
    organizationId: row[0],
    retentionDays: row[1],
    cutoff: row[2],
    outcome: row[3],
    deleted: row[4],
    held: row[5],
    activeHolds: row[6],
    dryRun: row[7],
    error: row[8],
  };
}

const ENTERPRISE_PLAN = BILLING_PLAN_CAPABILITY_TIERS.enterprise_controls[0]!;

describe('sweepOrganizationRetention', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolvePlan.mockResolvedValue('premium');
  });

  it('does not sweep a workspace with no policy row', async () => {
    // No policy means ungoverned, not governed-by-column-defaults. Sweeping
    // here would delete data on the strength of a default nobody chose.
    const h = harness({ policy: null });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('not_enforced');
    expect(h.deletes).toEqual([]);
    expect(h.sweepInserts).toEqual([]);
  });

  it('does not sweep a workspace that has not turned enforcement on', async () => {
    const h = harness({ policy: { retention_days: 30, retention_enforced: false } });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('not_enforced');
    expect(h.deletes).toEqual([]);
  });

  it('sweeps nothing for an enterprise workspace with a window and enforcement off', async () => {
    mockResolvePlan.mockResolvedValue(ENTERPRISE_PLAN);
    const h = harness({ policy: { retention_days: 30, retention_enforced: false } });

    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('not_enforced');
    expect(h.deletes).toEqual([]);
    expect(h.sweepInserts).toEqual([]);
    expect(mockResolvePlan).not.toHaveBeenCalled();
  });

  it('sweeps an enterprise workspace with a window once enforcement is on', async () => {
    mockResolvePlan.mockResolvedValue(ENTERPRISE_PLAN);
    const h = harness({ policy: { retention_days: 30, retention_enforced: true } });

    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('deleted');
    expect(h.deletes.length).toBeGreaterThan(0);
    expect(sweepRow(h.sweepInserts).retentionDays).toBe(30);
  });

  it('sweeps nothing for an enterprise workspace that recorded no window', async () => {
    mockResolvePlan.mockResolvedValue(ENTERPRISE_PLAN);
    const h = harness({ policy: null });

    expect((await sweepOrganizationRetention(h.db, ORG, { now: NOW })).outcome).toBe(
      'not_enforced',
    );
    expect(h.deletes).toEqual([]);
  });

  it('DELETES NOTHING when the legal holds cannot be read', async () => {
    // The single most important behaviour in this file. A missed sweep costs a
    // day of retention drift; a sweep that deletes records under legal hold
    // destroys evidence and cannot be undone.
    const h = harness({ holdsThrow: true });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('aborted');
    expect(h.deletes).toEqual([]);
    expect(sweepRow(h.sweepInserts).outcome).toBe('aborted');
    expect(String(sweepRow(h.sweepInserts).error)).toMatch(/nothing was deleted/i);
  });

  it('deletes finished workspace routine runs on the conversation window', async () => {
    const h = harness({});
    h.query.mockImplementation(
      ((original) => async (sql: string, params?: unknown[]) =>
        /delete from public\.scheduled_task_runs/i.test(String(sql))
          ? [{ id: 'r1' }]
          : original(sql, params))(h.query.getMockImplementation()!),
    );
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(isSwept(result) && result.routineRunsDeleted).toBe(1);
    const runDelete = h.query.mock.calls.find(([sql]) =>
      /delete from public\.scheduled_task_runs/i.test(String(sql)),
    );
    expect(String(runDelete?.[0])).toMatch(/task\.organization_id = \$1/);
    expect(String(runDelete?.[0])).toMatch(/run\.status = any \(\$4::text\[\]\)/);
    expect(runDelete?.[1]?.[3]).toEqual(['success', 'failed', 'timeout', 'cancelled']);
    expect(runDelete?.[1]?.[3]).not.toContain('awaiting_approval');
    expect(runDelete?.[1]?.[3]).not.toContain('running');
    expect(runDelete?.[1]?.[0]).toBe(ORG);
    expect(runDelete?.[1]?.[1]).toBe(isSwept(result) && result.cutoff);
  });

  it('keeps every routine run while any legal hold is active in the workspace', async () => {
    const h = harness({ holds: [hold()] });
    await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(
      h.query.mock.calls.some(([sql]) =>
        /delete from public\.scheduled_task_runs/i.test(String(sql)),
      ),
    ).toBe(false);
  });

  it('deletes nothing while an organization-wide hold is active', async () => {
    const h = harness({
      holds: [hold({ scope: 'organization', subject_user_id: null })],
    });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('held');
    expect(h.deletes).toEqual([]);
    expect(sweepRow(h.sweepInserts).outcome).toBe('held');
  });

  it('excludes a held member from the delete, and counts what it withheld', async () => {
    const h = harness({ holds: [hold()], heldCount: 4 });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(isSwept(result) && result.outcome).toBe('deleted');
    expect(isSwept(result) && result.conversationsHeld).toBe(4);
    expect(h.deletes[0]).toContain(
      'not public.legal_hold_preserves(candidate.organization_id::uuid, candidate.user_id::text, $3::text)',
    );

    const deleteParams = h.query.mock.calls
      .filter(([sql]) => /delete from public\.web_conversations/i.test(String(sql)))
      .map((call) => call[1] as unknown[]);
    expect(deleteParams[0]?.[2]).toBe('conversation');
  });

  it('holds every custodian a custodian-scoped hold names', async () => {
    const h = harness({
      holds: [
        hold({ scope: 'custodian', subject_user_id: null, custodian_user_ids: ['ann', 'bo'] }),
      ],
    });
    await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    // No list of people to get wrong: the statement asks the database, which
    // reads the custodian table itself.
    expect(h.deletes[0]).toMatch(/public\.legal_hold_preserves\(candidate\.organization_id/);
    expect(h.deletes[0]).not.toMatch(/'ann'|'bo'/);
    expect(h.query.mock.calls.flatMap(([, params]) => (params as unknown[]) ?? [])).not.toEqual(
      expect.arrayContaining(['ann']),
    );
  });

  it('does not suspend the conversation sweep for a hold narrowed to files', async () => {
    const h = harness({
      holds: [hold({ scope: 'organization', subject_user_id: null, resource_types: ['file'] })],
    });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    // The store is bound, so the database decides that a file-only hold does
    // not cover conversations.
    expect(isSwept(result) && result.outcome).toBe('deleted');
    expect(h.deletes[0]).toMatch(/public\.legal_hold_preserves\([^)]*, \$3::text\)/);
  });

  it('suspends the conversation sweep for a hold that names conversations', async () => {
    const h = harness({
      holds: [
        hold({
          scope: 'organization',
          subject_user_id: null,
          resource_types: ['conversation', 'file'],
        }),
      ],
    });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('held');
    expect(h.deletes).toEqual([]);
  });

  it('measures retention from last activity, not from creation', async () => {
    // An old conversation someone is still working in has not been dormant for
    // the retention window; deleting it reads as data loss, not as policy.
    const h = harness();
    await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(h.deletes[0]).toMatch(/updated_at </);
    expect(h.deletes[0]).not.toMatch(/created_at </);
  });

  it('revokes the shared links and published artifacts of the chats it deletes, in the same statement', async () => {
    const h = harness();
    await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(h.deletes[0]).toMatch(/delete from public\.web_conversations/);
    expect(h.deletes[0]).toMatch(/delete from public\.shared_sessions share\s+using swept/);
    expect(h.deletes[0]).toMatch(/delete from public\.published_artifacts artifact\s+using swept/);
  });

  it('computes the cutoff from the workspace retention window', async () => {
    const h = harness({ policy: { retention_days: 90, retention_enforced: true } });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(isSwept(result) && result.cutoff).toBe('2026-05-25T00:00:00.000Z');
  });

  it('drains a backlog across batches instead of 500 rows a night', async () => {
    // A workspace switching on a 90-day window with a year of history has tens
    // of thousands of rows past the cutoff. One batch per run would outlive the
    // compliance promise the setting was made to keep.
    const full = Array.from({ length: RETENTION_SWEEP_BATCH }, (_, i) => ({ id: `c${i}` }));
    let calls = 0;
    const h = harness();
    const original = (h.db as unknown as { query: typeof vi.fn }).query;
    void original;

    const query = vi.fn(async (sql: string, params?: unknown[]) => {
      if (/delete from public\.web_conversations/i.test(String(sql))) {
        calls += 1;
        return calls < 3 ? full : [{ id: 'last' }];
      }
      if (/from public\.organization_admin_policies/i.test(String(sql))) {
        return [{ retention_days: 90, retention_enforced: true }];
      }
      if (/from public\.legal_holds/i.test(String(sql))) return [];
      if (/insert into public\.organization_retention_sweeps/i.test(String(sql))) return [];
      if (/count\(\*\)/i.test(String(sql))) return [{ count: 0 }];
      void params;
      return [];
    });
    const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;

    const result = await sweepOrganizationRetention(db, ORG, { now: NOW });

    expect(calls).toBe(3);
    expect(isSwept(result) && result.conversationsDeleted).toBe(RETENTION_SWEEP_BATCH * 2 + 1);
  });

  it('stops at the per-run ceiling and says more remain', async () => {
    const full = Array.from({ length: RETENTION_SWEEP_BATCH }, (_, i) => ({ id: `c${i}` }));
    const query = vi.fn(async (sql: string) => {
      if (/delete from public\.web_conversations/i.test(String(sql))) return full;
      if (/from public\.organization_admin_policies/i.test(String(sql))) {
        return [{ retention_days: 90, retention_enforced: true }];
      }
      if (/from public\.legal_holds/i.test(String(sql))) return [];
      if (/insert into public\.organization_retention_sweeps/i.test(String(sql))) return [];
      if (/count\(\*\)/i.test(String(sql))) return [{ count: 0 }];
      return [];
    });
    const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;

    const result = await sweepOrganizationRetention(db, ORG, { now: NOW });
    const deletes = query.mock.calls.filter((c) =>
      /delete from public\.web_conversations/i.test(String(c[0])),
    );

    expect(deletes).toHaveLength(RETENTION_SWEEP_MAX_BATCHES);
    expect(isSwept(result) && result.error).toMatch(/The rest are deleted on the next run\./i);
  });

  it('bounds each statement so one delete cannot pin the connection', async () => {
    const h = harness();
    await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    const deleteParams = h.query.mock.calls.find((call) =>
      /delete from public\.web_conversations/i.test(String(call[0])),
    )?.[1] as unknown[];
    const limitPlaceholder = /limit \$(\d+)/.exec(h.deletes[0] ?? '')?.[1];
    expect(deleteParams?.[Number(limitPlaceholder) - 1]).toBe(RETENTION_SWEEP_BATCH);
    expect(deleteParams?.at(-1)).toBe(RETENTION_SWEEP_BATCH);
  });

  it('does not delete a conversation whose messages a narrowed hold preserves', async () => {
    const h = harness({
      holds: [hold({ scope: 'organization', subject_user_id: null, resource_types: ['message'] })],
    });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(isSwept(result) && result.outcome).toBe('deleted');
    expect(h.deletes[0]).toMatch(/from public\.web_messages hold_cascade_1/);
    const deleteParams = h.query.mock.calls.find((call) =>
      /delete from public\.web_conversations/i.test(String(call[0])),
    )?.[1] as unknown[];
    expect(deleteParams?.slice(2, 4)).toEqual(['conversation', 'message']);
  });

  it('a dry run deletes nothing and records nothing as deleted', async () => {
    const h = harness({ dueCount: 7 });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW, dryRun: true });

    expect(h.deletes).toEqual([]);
    expect(isSwept(result) && result.conversationsDeleted).toBe(0);
    expect(sweepRow(h.sweepInserts).dryRun).toBe(true);
    expect(sweepRow(h.sweepInserts).deleted).toBe(0);
    expect(String(sweepRow(h.sweepInserts).error)).toContain('7 conversation(s) would be deleted');
  });

  it('records a failure rather than reporting a clean run', async () => {
    const h = harness({ deleteThrows: true });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('failed');
    expect(isSwept(result) && result.error).toContain('deadlock');
    expect(sweepRow(h.sweepInserts).outcome).toBe('failed');
  });

  it('distinguishes an empty window from a sweep that did work', async () => {
    const h = harness({ deleted: [] });
    const result = await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    expect(result.outcome).toBe('nothing_due');
    expect(isSwept(result) && result.conversationsDeleted).toBe(0);
  });

  it('always binds the organization as the first parameter of every read', async () => {
    const h = harness();
    await sweepOrganizationRetention(h.db, ORG, { now: NOW });

    for (const [sql, params] of h.query.mock.calls) {
      if (/insert into/i.test(String(sql))) continue;
      expect((params as unknown[])[0]).toBe(ORG);
    }
  });
});

describe('legal holds', () => {
  beforeEach(() => vi.clearAllMocks());

  it('hides released holds unless they are asked for', async () => {
    const h = harness();
    await listLegalHolds(h.db, ORG);
    expect(String(h.query.mock.calls[0]?.[0])).toContain('released_at is null');

    h.query.mockClear();
    await listLegalHolds(h.db, ORG, { includeReleased: true });
    expect(String(h.query.mock.calls[0]?.[0])).not.toContain('released_at is null');
  });

  it('will not release a hold belonging to another organization', async () => {
    const h = harness();
    const released = await releaseLegalHold(h.db, ORG, 'some-id', 'user-admin');

    expect(released).toBeNull();
    expect(String(h.query.mock.calls[0]?.[0])).toContain('organization_id = $1');
  });

  it('will not re-release an already released hold', async () => {
    const h = harness();
    await releaseLegalHold(h.db, ORG, 'some-id', 'user-admin');
    expect(String(h.query.mock.calls[0]?.[0])).toContain('released_at is null');
  });

  it('reads custodians with the hold rather than in a second round trip', async () => {
    const h = harness();
    await listLegalHolds(h.db, ORG);
    expect(String(h.query.mock.calls[0]?.[0])).toContain('legal_hold_custodians');
  });

  it('refuses a custodian hold that names nobody', async () => {
    const h = harness();
    await expect(
      createLegalHold(h.db, {
        organizationId: ORG,
        name: 'Matter 41',
        reason: null,
        scope: 'custodian',
        subjectUserId: null,
        custodianUserIds: [],
        createdByUserId: 'user-admin',
      }),
    ).rejects.toThrow(/at least one custodian/i);
    expect(h.query).not.toHaveBeenCalled();
  });

  it('writes one custodian row per named person and drops duplicates', async () => {
    const h = harness({
      holds: [hold({ scope: 'custodian', subject_user_id: null, custodian_user_ids: ['a', 'b'] })],
    });
    h.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      const text = String(sql);
      if (/from public\.organization_members/i.test(text)) {
        return [{ user_id: 'a' }, { user_id: 'b' }];
      }
      if (/insert into public\.legal_hold_custodians/i.test(text)) {
        h.custodianInserts.push(params ?? []);
        return [];
      }
      if (/insert into public\.legal_holds/i.test(text)) {
        h.holdInserts.push(params ?? []);
        return [{ id: 'hold-1' }];
      }
      return [hold({ scope: 'custodian', subject_user_id: null, custodian_user_ids: ['a', 'b'] })];
    });

    const created = await createLegalHold(h.db, {
      organizationId: ORG,
      name: 'Matter 41',
      reason: null,
      scope: 'custodian',
      subjectUserId: null,
      custodianUserIds: ['a', 'b', 'a'],
      resourceTypes: ['conversation', 'file'],
      createdByUserId: 'user-admin',
    });

    expect(h.custodianInserts.map((params) => params[1])).toEqual(['a', 'b']);
    expect(h.holdInserts[0]?.[5]).toEqual(['conversation', 'file']);
    expect(created.custodianUserIds).toEqual(['a', 'b']);
    expect(h.db.transaction).toHaveBeenCalledTimes(1);
  });

  it('takes the workspace hold-placement lock before the hold becomes visible', async () => {
    const h = harness({ holds: [hold()] });
    const statements: string[] = [];
    h.query.mockImplementation(async (sql: string) => {
      const text = String(sql);
      statements.push(text);
      if (/from public\.organization_members/i.test(text)) return [{ user_id: 'user-held' }];
      if (/insert into public\.legal_holds/i.test(text)) return [{ id: 'hold-1' }];
      return [hold()];
    });

    await createLegalHold(h.db, {
      organizationId: ORG,
      name: 'Matter 41',
      reason: null,
      scope: 'member',
      subjectUserId: 'user-held',
      createdByUserId: 'user-admin',
    });

    expect(statements[0]).toMatch(/pg_advisory_xact_lock\(/);
    expect(statements[1]).toMatch(/from public\.organization_members/i);
    expect(statements[2]).toMatch(/insert into public\.legal_holds/i);
  });

  function membershipHarness(members: string[]) {
    const h = harness({ holds: [hold()] });
    h.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      const text = String(sql);
      if (/from public\.organization_members/i.test(text)) {
        const [organizationId, userIds, statuses] = (params ?? []) as [string, string[], string[]];
        expect(statuses).toEqual(['active', 'suspended', 'deprovisioned']);
        return organizationId === ORG
          ? userIds.filter((id) => members.includes(id)).map((user_id) => ({ user_id }))
          : [];
      }
      if (/insert into public\.legal_hold_custodians/i.test(text)) {
        h.custodianInserts.push(params ?? []);
        return [];
      }
      if (/insert into public\.legal_holds/i.test(text)) {
        h.holdInserts.push(params ?? []);
        return [{ id: 'hold-1' }];
      }
      return [hold()];
    });
    return h;
  }

  it('refuses a member hold whose subject has no membership row in this workspace', async () => {
    const h = membershipHarness([]);
    await expect(
      createLegalHold(h.db, {
        organizationId: ORG,
        name: 'Matter 41',
        reason: null,
        scope: 'member',
        subjectUserId: 'user-elsewhere',
        createdByUserId: 'user-admin',
      }),
    ).rejects.toThrow(/members of this workspace/i);
    expect(h.holdInserts).toEqual([]);
  });

  it('refuses a custodian hold when any custodian is not a member, writing nothing', async () => {
    const h = membershipHarness(['user-member']);
    await expect(
      createLegalHold(h.db, {
        organizationId: ORG,
        name: 'Matter 41',
        reason: null,
        scope: 'custodian',
        subjectUserId: null,
        custodianUserIds: ['user-member', 'user-elsewhere'],
        createdByUserId: 'user-admin',
      }),
    ).rejects.toThrow(/members of this workspace/i);
    expect(h.holdInserts).toEqual([]);
    expect(h.custodianInserts).toEqual([]);
  });

  it('accepts a former member whose membership was deprovisioned', async () => {
    const h = membershipHarness(['user-former']);
    await createLegalHold(h.db, {
      organizationId: ORG,
      name: 'Matter 41',
      reason: null,
      scope: 'member',
      subjectUserId: 'user-former',
      createdByUserId: 'user-admin',
    });
    expect(h.holdInserts[0]?.[4]).toBe('user-former');
  });
});

interface BacklogFixture {
  policy?: { retention_days: number; retention_enforced: boolean } | null;
  holds?: Record<string, unknown>[];
  pending?: number;
  held?: number;
  sweeps?: { created_at: string }[];
}

function backlogHarness(fixture: BacklogFixture = {}) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    const text = String(sql);
    if (/from public\.organization_admin_policies/i.test(text)) {
      return fixture.policy === undefined
        ? [{ retention_days: 90, retention_enforced: true }]
        : fixture.policy
          ? [fixture.policy]
          : [];
    }
    // Two counts through the same predicate: the pending one excludes holds,
    // the held one selects them.
    if (/from public\.web_conversations candidate/i.test(text)) {
      const organizationHold = (fixture.holds ?? []).some(
        (entry) => entry['scope'] === 'organization',
      );
      const pending = organizationHold ? 0 : (fixture.pending ?? 0);
      const held = organizationHold
        ? (fixture.pending ?? 0) + (fixture.held ?? 0)
        : (fixture.held ?? 0);
      return [{ count: /and not exists/.test(text) ? pending : held }];
    }
    if (/custodian_user_ids/.test(text)) return fixture.holds ?? [];
    if (/from public\.organization_retention_sweeps/i.test(text)) return fixture.sweeps ?? [];
    return [];
  });
  return { db: { query, execute: vi.fn() } as unknown as DatabaseAdapter, query };
}

describe('listOrganizationsWithRetentionEnforced', () => {
  it('lists only workspaces with a window and enforcement on, in the order read', async () => {
    const query = vi.fn(async () => [
      { organization_id: 'org-stale', retention_days: 30, retention_enforced: false },
      { organization_id: 'org-on', retention_days: '90', retention_enforced: true },
      { organization_id: 'org-on-too', retention_days: 7, retention_enforced: true },
    ]);

    const ids = await listOrganizationsWithRetentionEnforced({
      query,
    } as unknown as DatabaseAdapter);

    expect(ids).toEqual(['org-on', 'org-on-too']);
    expect(mockResolvePlan).not.toHaveBeenCalled();
  });
});

describe('readRetentionBacklog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reports nothing pending for a workspace that never opted in', async () => {
    const h = backlogHarness({ policy: null });

    const backlog = await readRetentionBacklog(h.db, ORG, { now: NOW });

    expect(backlog.enforced).toBe(false);
    expect(backlog.pendingDeletions).toBe(0);
    expect(backlog.estimatedCompletionAt).toBeNull();
  });

  it('reports the backlog the sweep will need more than one run to clear', async () => {
    const ceiling = RETENTION_SWEEP_BATCH * RETENTION_SWEEP_MAX_BATCHES;
    const h = backlogHarness({
      pending: ceiling * 2 + 1,
      sweeps: [
        { created_at: '2026-08-22T04:20:00.000Z' },
        { created_at: '2026-08-21T04:20:00.000Z' },
      ],
    });

    const backlog = await readRetentionBacklog(h.db, ORG, { now: NOW });

    expect(backlog.perRunCeiling).toBe(ceiling);
    expect(backlog.pendingDeletions).toBe(ceiling * 2 + 1);
    expect(backlog.runsRemaining).toBe(3);
    expect(backlog.lastSweptAt).toBe('2026-08-22T04:20:00.000Z');
    expect(backlog.estimatedCompletionAt).toBe('2026-08-25T04:20:00.000Z');
  });

  it('gives no completion estimate from a single sweep, rather than inventing a cadence', async () => {
    const h = backlogHarness({ pending: 10, sweeps: [{ created_at: '2026-08-22T04:20:00.000Z' }] });

    const backlog = await readRetentionBacklog(h.db, ORG, { now: NOW });

    expect(backlog.runsRemaining).toBe(1);
    expect(backlog.estimatedCompletionAt).toBeNull();
  });

  it('counts everything as held while an organization-wide hold is active', async () => {
    const h = backlogHarness({
      holds: [hold({ scope: 'organization', subject_user_id: null })],
      pending: 40,
      held: 2,
    });

    const backlog = await readRetentionBacklog(h.db, ORG, { now: NOW });

    expect(backlog.pendingDeletions).toBe(0);
    expect(backlog.heldFromDeletion).toBe(42);
    expect(backlog.runsRemaining).toBe(0);
  });

  it('measures the backlog against the same cutoff the sweep deletes by', async () => {
    const h = backlogHarness({ pending: 1 });

    const backlog = await readRetentionBacklog(h.db, ORG, { now: NOW });

    expect(backlog.cutoff).toBe(new Date(NOW.getTime() - 90 * 86_400_000).toISOString());
    const call = h.query.mock.calls.find(([sql]) =>
      /from public\.web_conversations/i.test(String(sql)),
    )!;
    expect(call[1]?.[1]).toBe(backlog.cutoff);
  });
});
