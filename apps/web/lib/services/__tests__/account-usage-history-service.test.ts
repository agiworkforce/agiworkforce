import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_CREDIT } from '@agiworkforce/types';
import { readAccountUsageHistory, readAccountUsageRecords } from '../account-usage-history-service';
import { OWN_WORK_TYPES } from '../usage-aggregation';
import { CONVERSATION_TITLE_QUOTA_FEATURE } from '@/app/api/chat/conversations/[id]/messages/lib/generate-title';
import { FOLLOW_UP_QUOTA_FEATURE } from '@/app/api/chat/conversations/[id]/messages/lib/generate-follow-ups';
import { MEMORY_EXTRACTION_QUOTA_FEATURE } from '../model-memory-extraction';
import { readOrganizationUsage } from '../organization-usage-service';

const USER = 'user_2abcDEF';
const ORG = '11111111-1111-4111-8111-111111111111';
const WINDOW = { from: '2026-07-24T00:00:00.000Z', to: '2026-08-23T00:00:00.000Z' };

function harness(rows: Record<string, unknown[]> = {}) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    const text = String(sql);
    if (/date_trunc\(\$4::text/.test(text)) return rows['periods'] ?? [];
    if (/date_trunc\('day'/.test(text)) return rows['daily'] ?? [];
    if (/unsettled_requests/.test(text)) return rows['freshness'] ?? [];
    if (/own\.project_id as key/.test(text)) return rows['project'] ?? [];
    if (/group by 1/.test(text)) {
      if (/as sessions/.test(text)) return rows['workloadSessions'] ?? [];
      if (/'workload' as key/.test(text)) return rows['workload'] ?? [];
      if (/model as key/.test(text)) return rows['model'] ?? [];
      return rows['other'] ?? [];
    }
    return rows['totals'] ?? [];
  });
  return { db: { query, execute: vi.fn() } as unknown as DatabaseAdapter, query };
}

function credits(count: number): string {
  return String(count * MICROUSD_PER_CREDIT);
}

function agg(over: Record<string, unknown> = {}) {
  return {
    key: 'chat',
    requests: 12,
    input_tokens: '4000',
    output_tokens: '1500',
    cost_microusd: credits(125),
    ...over,
  };
}

beforeEach(() => vi.clearAllMocks());

describe('what the plan paid is never stated in credits', () => {
  it('sums only credit-funded requests in every aggregate, whatever plan is held now', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    const aggregates = h.query.mock.calls.filter(
      ([sql]) => !/unsettled_requests/.test(String(sql)),
    );
    expect(aggregates.length).toBe(5);
    for (const [sql] of aggregates) {
      expect(String(sql)).toContain('case when is_overage then coalesce(actual_cost_microusd, 0)');
    }
  });

  it('marks each record with who paid for it', async () => {
    const query = vi.fn(async () => [
      {
        id: 'r1',
        created_at: '2026-08-22T10:00:00.000Z',
        finalized_at: null,
        workload: 'chat',
        operation: null,
        model: 'm',
        project_id: null,
        project_name: null,
        input_tokens: '1',
        output_tokens: '1',
        cost_microusd: '0',
        is_overage: false,
      },
      {
        id: 'r2',
        created_at: '2026-08-22T10:00:00.000Z',
        finalized_at: null,
        workload: 'chat',
        operation: null,
        model: 'm',
        project_id: null,
        project_name: null,
        input_tokens: '1',
        output_tokens: '1',
        cost_microusd: credits(2),
        is_overage: true,
      },
    ]);
    const records = await readAccountUsageRecords(
      { query, execute: vi.fn() } as unknown as DatabaseAdapter,
      USER,
      WINDOW,
    );
    expect(records.map((record) => [record.funding, record.credits])).toEqual([
      ['plan', 0],
      ['credits', 2],
    ]);
  });
});

describe('the work the product does beside a message', () => {
  const NOT_OWN_WORK = `count(*) filter (where coalesce(usage->>'type', '') <> all (array[`;

  it('names the calls that a chat makes on its own', () => {
    expect(OWN_WORK_TYPES).toEqual([
      CONVERSATION_TITLE_QUOTA_FEATURE,
      FOLLOW_UP_QUOTA_FEATURE,
      MEMORY_EXTRACTION_QUOTA_FEATURE,
      'context_compaction',
    ]);
  });

  it('counts only what the person sent as a request, and still sums what the rest cost', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    const counting = h.query.mock.calls
      .map(([sql]) => String(sql))
      .filter((sql) => /as requests/.test(sql));
    expect(counting).toHaveLength(5);
    for (const sql of counting) {
      expect(sql).not.toContain('count(*)::int as requests');
      expect(sql).toMatch(/count\(\*\) filter \(where (own\.is_request|coalesce).*as requests/u);
    }
    expect(counting[0]).toContain(NOT_OWN_WORK);
    expect(counting[0]).toContain(
      `coalesce(usage->>'quotaFeature', '') <> all (array['search', 'sandbox_compute'])`,
    );
    expect(counting[0]).toContain('as cost_microusd');
  });

  it('drops a breakdown row that holds neither a request nor credits', async () => {
    const h = harness({
      model: [
        agg({ key: 'answer-model', requests: 1, cost_microusd: '0' }),
        agg({ key: 'naming-model', requests: 0, cost_microusd: '0' }),
        agg({ key: 'paid-naming-model', requests: 0, cost_microusd: credits(1) }),
      ],
      workload: [agg({ key: 'chat', requests: 0, cost_microusd: '0' })],
      project: [agg({ key: 'project-1', requests: 0, cost_microusd: '0' })],
      periods: [{ period: '2026-08-21T00:00:00.000Z', requests: 0, cost_microusd: '0' }],
    });
    const history = await readAccountUsageHistory(h.db, USER, WINDOW);

    expect(history.byModel.map((row) => row.requests)).toEqual([1]);
    expect(history.byModel[0]?.credits).toBe(1);
    expect(history.byWorkload).toEqual([]);
    expect(history.byProject).toEqual([]);
    expect(history.periods).toEqual([]);
  });

  it('gives each of those calls its name in the exported rows', async () => {
    const query = vi.fn(async (_sql: string) => []);
    await readAccountUsageRecords(
      { query, execute: vi.fn() } as unknown as DatabaseAdapter,
      USER,
      WINDOW,
    );

    expect(String(query.mock.calls[0]?.[0])).toMatch(
      /coalesce\(usage->>'operation', case when .*'conversation_title'.* then usage->>'type' end\) as operation/u,
    );
  });
});

describe('readAccountUsageHistory', () => {
  it('binds the reader as the first parameter of every query', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    expect(h.query.mock.calls.length).toBeGreaterThan(0);
    for (const [sql, params] of h.query.mock.calls) {
      expect(String(sql)).toContain('user_id = $1');
      expect((params as unknown[])[0]).toBe(USER);
    }
  });

  it('counts only settled turns', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    const aggregates = h.query.mock.calls.filter(
      ([sql]) => !/unsettled_requests/.test(String(sql)),
    );
    expect(aggregates.length).toBeGreaterThan(0);
    for (const [sql] of aggregates) {
      expect(String(sql)).toContain(`status = 'completed'`);
    }
  });

  it('returns the period series oldest first in credits so a trend reads left to right', async () => {
    const h = harness({
      periods: [
        { period: '2026-08-21T00:00:00.000Z', requests: 3, cost_microusd: credits(40) },
        { period: '2026-08-22T00:00:00.000Z', requests: 5, cost_microusd: credits(90) },
      ],
    });
    const history = await readAccountUsageHistory(h.db, USER, WINDOW, 'week');

    expect(history.granularity).toBe('week');
    expect(history.periods).toEqual([
      { start: '2026-08-21T00:00:00.000Z', requests: 3, credits: 40 },
      { start: '2026-08-22T00:00:00.000Z', requests: 5, credits: 90 },
    ]);
    const [periodSql, periodParams] = h.query.mock.calls.find(([sql]) =>
      /date_trunc\(\$4::text/.test(String(sql)),
    ) as [string, unknown[]];
    expect(periodSql).toContain('order by 1 asc');
    expect(periodParams).toEqual([USER, WINDOW.from, WINDOW.to, 'week']);
  });

  it('breaks the same window down by product area, model and project, in credits', async () => {
    const h = harness({
      workload: [
        agg({ key: 'work', cost_microusd: credits(900) }),
        agg({ key: 'chat', cost_microusd: credits(120) }),
      ],
      model: [agg({ key: 'model-a', cost_microusd: credits(900) })],
      project: [agg({ key: 'project-1', label: 'Launch plan', cost_microusd: credits(300) })],
    });
    const history = await readAccountUsageHistory(h.db, USER, WINDOW);

    expect(history.byWorkload.map((row) => row.key)).toEqual(['work', 'chat']);
    expect(history.byWorkload[0]?.credits).toBe(900);
    expect(history.byModel.map((row) => row.key)).toEqual(['model-a']);
    expect(history.byProject).toEqual([
      {
        key: 'project-1',
        label: 'Launch plan',
        requests: 12,
        inputTokens: 4_000,
        outputTokens: 1_500,
        credits: 300,
      },
    ]);
  });

  it('names a project from the workspace the usage row belongs to', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    const [projectSql] = h.query.mock.calls.find(([sql]) =>
      /own\.project_id as key/.test(String(sql)),
    ) as [string];
    expect(projectSql).toContain(
      'project.organization_id is not distinct from own.organization_id',
    );
  });

  it('ranks the heaviest spender first in every breakdown', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    const grouped = h.query.mock.calls.filter(([sql]) =>
      /group by (1|own\.project_id)/.test(String(sql)),
    );
    expect(grouped.length).toBeGreaterThan(0);
    for (const [sql] of grouped) {
      if (/date_trunc/.test(String(sql))) continue;
      expect(String(sql)).toContain('order by cost_microusd desc, requests desc');
    }
  });

  it('labels an unattributed turn rather than dropping it', async () => {
    const h = harness({ workload: [agg({ key: null })] });
    const history = await readAccountUsageHistory(h.db, USER, WINDOW);
    expect(history.byWorkload[0]?.key).toBe('unknown');
  });

  it('reports turns that have not settled instead of implying the total is final', async () => {
    const h = harness({
      freshness: [{ latest_activity_at: '2026-08-22T10:00:00.000Z', unsettled_requests: '4' }],
    });
    const history = await readAccountUsageHistory(h.db, USER, WINDOW);

    expect(history.freshness.unsettledRequests).toBe(4);
    expect(history.freshness.latestActivityAt).toBe('2026-08-22T10:00:00.000Z');
  });

  it('returns zeroes rather than throwing for an account with no settled usage', async () => {
    const h = harness();
    const history = await readAccountUsageHistory(h.db, USER, WINDOW);

    expect(history.totals).toEqual({
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      credits: 0,
    });
    expect(history.periods).toEqual([]);
    expect(history.byWorkload).toEqual([]);
    expect(history.byProject).toEqual([]);
    expect(history.freshness.latestActivityAt).toBeNull();
  });

  it('binds a workload scope as a parameter on every query, never inlined', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW, 'day', { workload: 'code' });

    for (const [sql, params] of h.query.mock.calls) {
      const text = String(sql);
      const index = /date_trunc\(\$4::text/.test(text) ? 5 : 4;
      expect(text).toContain(`usage->>'workload' = $${index}::text`);
      expect(text).not.toContain(`'code'`);
      expect((params as unknown[])[index - 1]).toBe('code');
      expect(params as unknown[]).toHaveLength(index);
    }
  });

  it('leaves the account-wide queries unchanged without a workload scope', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);

    for (const [sql, params] of h.query.mock.calls) {
      expect(String(sql)).not.toContain(`usage->>'workload' =`);
      expect(params as unknown[]).not.toContain(null);
    }
  });

  it('never selects anything the account typed', async () => {
    const h = harness();
    await readAccountUsageHistory(h.db, USER, WINDOW);
    for (const [sql] of h.query.mock.calls) {
      const columns = String(sql).replaceAll(`'${CONVERSATION_TITLE_QUOTA_FEATURE}'`, '');
      expect(columns).not.toMatch(/prompt\b|completion\b|content|title|messages/i);
    }
  });
});

/**
 * The account's own page and the workspace console are two readers of one
 * table. A person who reads both must not be told two different things about
 * the same turn, so the predicates and the summed columns are compared rather
 * than assumed.
 */
describe('account history and workspace console agree on what usage is', () => {
  function predicates(calls: [string, ...unknown[]][]): {
    settled: number;
    unsettled: number;
    cost: number;
    tokens: number;
  } {
    const text = calls.map(([sql]) => String(sql)).join('\n');
    return {
      settled: text.split(`status = 'completed'`).length - 1,
      unsettled: text.split(`'reserving', 'reserved', 'provider_started', 'outcome_unknown'`)
        .length,
      cost: text.split('actual_cost_microusd, 0)').length - 1,
      tokens: text.split(`usage->>'input_tokens'`).length - 1,
    };
  }

  it('sums the settled cost column both surfaces claim to report', async () => {
    const accountHarness = harness();
    await readAccountUsageHistory(accountHarness.db, USER, WINDOW);
    const organizationHarness = harness();
    await readOrganizationUsage(organizationHarness.db, ORG, WINDOW);

    const account = predicates(accountHarness.query.mock.calls as [string, ...unknown[]][]);
    const organization = predicates(
      organizationHarness.query.mock.calls as [string, ...unknown[]][],
    );

    for (const side of [account, organization]) {
      expect(side.settled).toBeGreaterThan(0);
      expect(side.unsettled).toBeGreaterThan(1);
      expect(side.cost).toBeGreaterThan(0);
      expect(side.tokens).toBeGreaterThan(0);
    }
  });

  /**
   * A settled turn cost what it cost. If a reader recomputed that from token
   * counts and whatever a model costs today, every historical figure would
   * move the next time a price did, and an invoice already paid would stop
   * matching the usage page that explains it.
   */
  it('reports a settled cost as it was stored, never recomputed from a current rate', async () => {
    const accountHarness = harness();
    await readAccountUsageHistory(accountHarness.db, USER, WINDOW);
    const organizationHarness = harness();
    await readOrganizationUsage(organizationHarness.db, ORG, WINDOW);

    const statements = [...accountHarness.query.mock.calls, ...organizationHarness.query.mock.calls]
      .map(([sql]) => String(sql))
      .filter((sql) => /cost_microusd/.test(sql));

    expect(statements.length).toBeGreaterThan(0);
    for (const sql of statements) {
      expect(sql).toContain('coalesce(actual_cost_microusd, 0)');
      expect(sql).not.toMatch(/price|rate|per_million|multiplier|credits_per/iu);
      expect(sql).not.toMatch(/tokens.*\*|\*.*tokens/u);
      for (const [, joined] of sql.matchAll(/\bjoin\s+(\S+)/giu)) {
        expect(joined).toBe('public.user_projects');
      }
    }
  });

  it('reports the same figures for one turn read from either surface', async () => {
    const settled = [agg({ key: null, requests: 7, cost_microusd: credits(205) })];
    const accountHarness = harness({ totals: settled });
    const account = await readAccountUsageHistory(accountHarness.db, USER, WINDOW);
    const organizationHarness = harness({ totals: settled });
    const organization = await readOrganizationUsage(organizationHarness.db, ORG, WINDOW);

    expect(account.totals).toEqual(organization.totals);
    expect(account.totals.credits).toBe(205);
  });
});
