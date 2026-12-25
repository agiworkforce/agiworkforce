import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, file), 'utf8');

const migration = read('0488_usage_credits_without_a_plan.sql');
const reversal = read('down/0488_usage_credits_without_a_plan.down.sql');

function body(sql: string, name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const open = /as (\$\w*\$)/i.exec(sql.slice(start))!;
  const from = start + open.index + open[0].length;
  return sql.slice(from, sql.indexOf(`${open[1]};`, from));
}

const READERS_OF_THE_SWITCH = [
  'prepaid_credit_balances_microusd',
  'reserve_managed_usage_request_on_extra_usage_microusd',
];

// The behaviour is proved on PostgreSQL by credits-without-a-plan.live.test.ts;
// these hold the parts a later edit could lose without a database in the room.
describe('bought credits without a plan', () => {
  it('asks one function whether credits may pay, and that function honours the hold', () => {
    const answer = body(migration, 'usage_credits_enabled');
    expect(answer).toContain('usage_credits_enabled and profile_row.usage_credits_held_at is null');
    for (const reader of READERS_OF_THE_SWITCH) {
      expect(body(migration, reader), reader).toContain('public.usage_credits_enabled(p_user_id)');
    }
    const code = migration.replace(/--.*$/gm, '');
    expect(code).not.toMatch(/from public\.subscriptions(?![^;]*overage_enabled\s+and not)/);
  });

  it('opens a period with no allowance, under the lock admission takes', () => {
    const open = body(migration, 'open_prepaid_credit_period');
    expect(body(migration, 'lock_credit_account')).toContain(
      "hashtextextended('managed-usage:' || p_user_id, 0)",
    );
    const lock = open.indexOf('public.lock_credit_account(p_user_id)');
    expect(lock).toBeGreaterThan(-1);
    expect(open.indexOf('from public.token_credits')).toBeGreaterThan(lock);
    expect(open.replace(/\s+/g, ' ')).toContain(
      "p_user_id, null, now(), now() + interval '100 years', 0, 0, 0, 0, 0, 0",
    );
    expect(body(migration, 'reserve_managed_usage_request_on_extra_usage_microusd')).toContain(
      "hashtextextended('managed-usage:' || p_user_id, 0)",
    );
  });

  it('empties only plan-free periods, because an ended plan period keeps figures already carried', () => {
    const absorb = body(migration, 'absorb_plan_free_credits');
    expect(absorb.match(/plan_free_row\.subscription_id is null/g)).toHaveLength(2);
    for (const opener of [
      'carry_prepaid_credits_into_new_account',
      'get_or_create_credit_account_microusd',
      'reset_credits_for_period_microusd',
    ]) {
      expect(body(migration, opener), opener).toContain('public.absorb_plan_free_credits(');
    }
  });

  it('makes every way of opening a period take the lock first', () => {
    for (const opener of [
      'open_prepaid_credit_period',
      'get_or_create_credit_account_microusd',
      'reset_credits_for_period_microusd',
    ]) {
      const sql = body(migration, opener);
      expect(sql.indexOf('public.lock_credit_account('), opener).toBeGreaterThan(-1);
      expect(sql.indexOf('public.lock_credit_account('), opener).toBeLessThan(
        sql.indexOf('public.token_credits', sql.indexOf('begin')),
      );
    }
  });

  it('takes no bought credit when a dispute opens', () => {
    expect(body(migration, 'revoke_disputed_credits_microusd')).toContain('v_top_up := 0;');
  });

  it('starts off for everyone who had not switched credits on, and holds nobody', () => {
    expect(migration).toContain(
      'add column if not exists usage_credits_enabled boolean not null default false',
    );
    expect(migration).toMatch(/set usage_credits_enabled = true\s+from public\.subscriptions/);
    expect(migration).toMatch(/and subscription_row\.overage_enabled\s/);
  });

  it('removes everything it added on the way down', () => {
    for (const column of [
      'usage_credits_enabled',
      'usage_credits_held_at',
      'usage_credits_hold_references',
      'credit_checkout_key',
      'credit_checkout_usd',
      'credit_checkout_session_id',
      'credit_checkout_started_at',
    ]) {
      expect(migration).toContain(`add column if not exists ${column}`);
      expect(reversal).toContain(`drop column if exists ${column}`);
    }
    for (const name of [
      'copy_overage_switch_to_profile()',
      'open_prepaid_credit_period(text)',
      'usage_credits_enabled(text)',
      'absorb_plan_free_credits(text, uuid)',
      'retire_credit_purchase_microusd(text, text, text)',
      'lock_credit_account(text)',
    ]) {
      expect(reversal).toContain(`drop function if exists public.${name}`);
    }
    for (const reader of READERS_OF_THE_SWITCH) {
      expect(body(reversal, reader), reader).not.toContain('usage_credits_enabled(');
    }
    expect(reversal).toContain("where filename = '0488_usage_credits_without_a_plan.sql'");
  });
});
