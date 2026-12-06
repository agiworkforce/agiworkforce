import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/artifact-runtime-service', () => ({
  liveArtifactMissingConnectors: vi.fn(),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { UNATTENDED_RUN_DENIED_STATUSES } from '@/lib/auth/account-lifecycle';
import { MEMBERSHIP_STATUSES_THAT_MAY_ACT } from '@/lib/server/workspace-scope';
import {
  LIVE_ARTIFACT_REFRESH_BATCH,
  LIVE_ARTIFACT_REFRESH_BUDGET_MS,
  LIVE_ARTIFACT_SET_ASIDE_BATCH,
  refreshLiveArtifacts,
} from '../refresh-live-artifacts';

interface Claimed {
  user_id: string;
  artifact_id: string;
  connectors: string[];
  organization_id: string | null;
}

const CLAIMS = 'skip locked';
const SETS_ASIDE = 'and not (';

function fakeDb(claimed: Claimed[], setAside = 0) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) =>
    sql.includes(CLAIMS) ? claimed : [],
  );
  const execute = vi.fn(async (sql: string, _params?: unknown[]) =>
    sql.includes(SETS_ASIDE) ? setAside : 1,
  );
  return { db: { query, execute } as unknown as DatabaseAdapter, query, execute };
}

function claimSql(query: ReturnType<typeof fakeDb>['query']): [string, unknown[]] {
  const call = query.mock.calls.find(([sql]) => String(sql).includes(CLAIMS));
  if (!call) throw new Error('no claim was made');
  return call as unknown as [string, unknown[]];
}

function writes(execute: ReturnType<typeof fakeDb>['execute']) {
  return execute.mock.calls.filter(([sql]) => !String(sql).includes(SETS_ASIDE)) as unknown as [
    string,
    unknown[],
  ][];
}

const ORG_ID = 'c0ffee00-0000-4000-8000-0000000000cc';

const ROWS: Claimed[] = [
  {
    user_id: 'user-1',
    artifact_id: 'a1',
    connectors: ['google_drive'],
    organization_id: null,
  },
  {
    user_id: 'user-2',
    artifact_id: 'a2',
    connectors: ['slack', 'linear'],
    organization_id: ORG_ID,
  },
  {
    user_id: 'user-3',
    artifact_id: 'a3',
    connectors: ['github'],
    organization_id: null,
  },
];

describe('refreshLiveArtifacts', () => {
  let clock: number;
  beforeEach(() => {
    clock = 0;
  });

  it('claims a bounded batch under a lease, skipping rows another run holds', async () => {
    const { db, query } = fakeDb([]);
    await refreshLiveArtifacts(db, { missingConnectors: vi.fn(), now: () => clock });
    const [sql, params] = claimSql(query);
    expect(sql).toContain('for update of candidate skip locked');
    expect(sql).toContain('candidate.next_check_at <= now()');
    expect(params).toEqual([
      LIVE_ARTIFACT_REFRESH_BATCH,
      UNATTENDED_RUN_DENIED_STATUSES,
      MEMBERSHIP_STATUSES_THAT_MAY_ACT,
      '15 minutes',
    ]);
  });

  it('never claims a binding whose owner left the workspace or may not run unattended', async () => {
    const { db, query } = fakeDb([]);
    await refreshLiveArtifacts(db, { missingConnectors: vi.fn(), now: () => clock });
    const [sql] = claimSql(query);
    const due = sql.slice(sql.indexOf('with due as ('), sql.indexOf('for update'));
    const returned = sql.slice(sql.indexOf('returning'));
    for (const gate of [
      'conversations.deleted_at is null',
      'from public.organization_members member',
      'member.user_id = candidate.user_id',
      'member.organization_id = conversations.organization_id',
      'member.status = any($3::text[])',
      'profile.account_status = any($2::text[])',
      'from public.erasure_tombstones tombstone',
    ]) {
      expect(due.slice(due.indexOf('where'))).toContain(gate);
      expect(returned).not.toContain(gate);
    }
    expect(returned).not.toMatch(/organization_members|erasure_tombstones|profiles/);
  });

  it('checks each binding under the workspace its chat belongs to', async () => {
    const { db } = fakeDb([ROWS[1]!]);
    const missingConnectors = vi.fn(async () => []);
    await refreshLiveArtifacts(db, { missingConnectors, now: () => clock });
    expect(missingConnectors).toHaveBeenCalledWith({
      db,
      userId: 'user-2',
      organizationId: ORG_ID,
      connectors: ['slack', 'linear'],
    });
  });

  it('sets aside, without claiming or dialing, bindings whose owner may no longer check them', async () => {
    const { db, query, execute } = fakeDb([], 4);
    const missingConnectors = vi.fn(async () => []);
    const summary = await refreshLiveArtifacts(db, { missingConnectors, now: () => clock });
    expect(missingConnectors).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ claimed: 0, skipped: 4, ready: 0, failed: 0 });
    const [sql, params] = execute.mock.calls[0] as unknown as [string, unknown[]];
    expect(execute.mock.invocationCallOrder[0]!).toBeLessThan(query.mock.invocationCallOrder[0]!);
    expect(sql).not.toContain('missing_connectors');
    expect(sql).not.toContain('skip locked');
    expect(sql).toContain('set next_check_at = now() + $4::interval');
    expect(sql).toContain('and not (conversations.deleted_at is null');
    expect(sql).toContain('member.status = any($3::text[])');
    expect(params).toEqual([
      LIVE_ARTIFACT_SET_ASIDE_BATCH,
      UNATTENDED_RUN_DENIED_STATUSES,
      MEMBERSHIP_STATUSES_THAT_MAY_ACT,
      '24 hours',
    ]);
  });

  it('records which bound apps are missing, and only for the binding it checked', async () => {
    const { db, execute } = fakeDb(ROWS);
    const missingConnectors = vi.fn(async ({ userId }: { userId: string }) =>
      userId === 'user-2' ? ['linear'] : [],
    );
    const failing = vi.fn(async (input: { userId: string; connectors: readonly string[] }) => {
      if (input.userId === 'user-3') throw new Error('directory down');
      return missingConnectors(input);
    });

    const summary = await refreshLiveArtifacts(db, {
      missingConnectors: failing as never,
      now: () => clock,
    });

    expect(summary).toEqual({
      claimed: 3,
      ready: 1,
      needsConnection: 1,
      failed: 1,
      deferred: 0,
      skipped: 0,
    });
    const readiness = writes(execute).filter(([sql]) =>
      String(sql).includes('missing_connectors = $3'),
    );
    expect(readiness).toHaveLength(2);
    expect(readiness[1]?.[1]).toEqual([
      'user-2',
      'a2',
      ['linear'],
      '24 hours',
      '6 hours',
      ['slack', 'linear'],
    ]);
    expect(String(readiness[0]?.[0])).toContain('and connectors = $6::text[]');
  });

  it('backs off a failed check exponentially up to a ceiling', async () => {
    const { db, execute } = fakeDb([ROWS[2]!]);
    await refreshLiveArtifacts(db, {
      missingConnectors: vi.fn(async () => {
        throw new Error('timeout');
      }),
      now: () => clock,
    });
    const [sql, params] = writes(execute)[0]!;
    expect(sql).toContain('check_failures = check_failures + 1');
    expect(sql).toContain('power(2, least(check_failures, $5::integer))');
    expect(params).toEqual(['user-3', 'a3', '24 hours', '15 minutes', 7]);
  });

  it('leaves rows to the next run once its time budget is spent', async () => {
    const { db, execute } = fakeDb(ROWS);
    const missingConnectors = vi.fn(async () => {
      clock += LIVE_ARTIFACT_REFRESH_BUDGET_MS + 1;
      return [];
    });
    const summary = await refreshLiveArtifacts(db, { missingConnectors, now: () => clock });
    expect(summary).toMatchObject({ claimed: 3, ready: 1, deferred: 2 });
    expect(missingConnectors).toHaveBeenCalledTimes(1);
    expect(writes(execute)).toHaveLength(1);
  });
});
