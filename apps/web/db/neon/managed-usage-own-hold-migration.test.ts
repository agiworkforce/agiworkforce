import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION_DIR = import.meta.dirname;
const MIGRATION =
  fs
    .readdirSync(MIGRATION_DIR)
    .find((name) => name.endsWith('_managed_usage_own_hold_never_refuses_own_step.sql')) ?? '';
const SOURCE = MIGRATION ? fs.readFileSync(path.join(MIGRATION_DIR, MIGRATION), 'utf8') : '';
const DOWN = MIGRATION
  ? fs.readFileSync(
      path.join(MIGRATION_DIR, 'down', MIGRATION.replace(/\.sql$/, '.down.sql')),
      'utf8',
    )
  : '';
const CROSSING_TURN = '0420_managed_usage_plan_finishes_crossing_turn.sql';
const CROSSING_SOURCE = fs.readFileSync(path.join(MIGRATION_DIR, CROSSING_TURN), 'utf8');

function functionBody(source: string, name: string): string {
  const start = source.search(new RegExp(`create (?:or replace )?function public\\.${name}\\(`));
  const end = source.indexOf('$$;', start);
  return start === -1 || end === -1 ? '' : source.slice(start, end);
}

function rollingSum(body: string): string {
  const start = body.indexOf('into v_session_used, v_weekly_used, v_flagship_weekly_used');
  const end = body.indexOf('if p_session_cap_microusd is not null', start);
  return start === -1 || end === -1 ? '' : body.slice(start, end);
}

const RESERVE = 'reserve_managed_usage_request_with_limits_microusd';
const EXTEND = 'extend_managed_usage_request_provider_step_microusd';

describe("a turn's own hold never refuses its own next step", () => {
  it('follows the crossing-turn migration and replaces both admission functions', () => {
    expect(MIGRATION).not.toBe('');
    expect(Number(MIGRATION.slice(0, 4))).toBeGreaterThan(Number(CROSSING_TURN.slice(0, 4)));
    expect(functionBody(SOURCE, RESERVE)).not.toBe('');
    expect(functionBody(SOURCE, EXTEND)).not.toBe('');
  });

  it("leaves the extended request's own deductions out of every rolling window", () => {
    const sum = rollingSum(functionBody(SOURCE, EXTEND));
    expect(sum).toContain(
      "and transaction_row.metadata->>'managed_usage_request_id' is distinct from v_request.id::text",
    );
    expect(rollingSum(functionBody(CROSSING_SOURCE, EXTEND))).not.toContain(
      'managed_usage_request_id',
    );
  });

  it('changes nothing else in the extend function, so the period edge and the caps still apply', () => {
    const withoutOwnHold = functionBody(SOURCE, EXTEND).replace(
      "    and transaction_row.metadata->>'managed_usage_request_id' is distinct from v_request.id::text\n",
      '',
    );
    expect(withoutOwnHold).toBe(functionBody(CROSSING_SOURCE, EXTEND));
    expect(withoutOwnHold).toMatch(/p_estimated_cost_microusd > v_plan_period_remaining/);
    expect(withoutOwnHold).toMatch(/v_session_used >= p_session_cap_microusd/);
  });

  it("leaves only an in-flight parent request's deductions out when admitting a request inside it", () => {
    const body = functionBody(SOURCE, RESERVE);
    expect(body).toMatch(/p_parent_idempotency_key text default null\s*\)/);
    expect(body).toMatch(
      /request_row\.idempotency_key = p_parent_idempotency_key\s+and request_row\.status in \('reserving', 'reserved', 'provider_started'\)/,
    );
    expect(rollingSum(body)).toMatch(
      /v_parent_request_id is null\s+or transaction_row\.metadata->>'managed_usage_request_id' is distinct from v_parent_request_id::text/,
    );
  });

  it('drops the old signature and grants the new one to the application role only', () => {
    expect(SOURCE).toMatch(
      /drop function public\.reserve_managed_usage_request_with_limits_microusd\(\s*text, text, text, text, text, bigint, text, integer, bigint, bigint, bigint, boolean, bigint\s*\);/,
    );
    const signature =
      'text, text, text, text, text, bigint, text, integer, bigint, bigint, bigint, boolean, bigint, text';
    expect(SOURCE).toContain(
      `revoke all on function public.${RESERVE}(\n  ${signature}\n) from public;`,
    );
    expect(SOURCE).toContain(
      `grant execute on function public.${RESERVE}(\n  ${signature}\n) to app_rls;`,
    );
  });

  it('restores the 0420 bodies on the way down and forgets its own ledger row', () => {
    expect(functionBody(DOWN, EXTEND)).toBe(functionBody(CROSSING_SOURCE, EXTEND));
    expect(functionBody(DOWN, RESERVE)).toBe(functionBody(CROSSING_SOURCE, RESERVE));
    expect(DOWN).toContain(`where filename = '${MIGRATION}'`);
  });
});
