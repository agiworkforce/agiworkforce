import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { REMOVED_PLAN_KEYS, isRemovedPlanKey, requireBillingPlanTier } from '@agiworkforce/types';

const read = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, file), 'utf8');

const migration = read('0487_invite_plan_defaults_to_free.sql');
const reversal = read('down/0487_invite_plan_defaults_to_free.down.sql');
const previous = read('0442_canonical_plan_keys.sql');

function claimFunction(sql: string): string {
  const start = sql.indexOf('create or replace function public.claim_beta_invite(');
  return sql.slice(start, sql.indexOf('$$;', start) + 3);
}

describe('invites that name no plan give Free', () => {
  it('defaults the stored plan and the claimed plan to a plan that grants nothing paid', () => {
    const column = /alter column plan_tier set default '([a-z_]+)'/.exec(migration)?.[1];
    const parameter = /p_plan_tier text default '([a-z_]+)'/.exec(migration)?.[1];
    const fallback = /p_plan_tier, '([a-z_]+)'\)/.exec(migration)?.[1];
    expect([column, parameter, fallback]).toEqual(['free', 'free', 'free']);
  });

  it('claims an invite stored with a removed plan key as the plan that key is read as', () => {
    const folded = [
      ...migration.matchAll(/if v_plan_tier = '([a-z_]+)' then\s+v_plan_tier := '([a-z_]+)';/g),
    ];
    expect(folded.map(([, from, to]) => [from, to])).toEqual(Object.entries(REMOVED_PLAN_KEYS));
    for (const [, from, to] of folded) {
      expect(isRemovedPlanKey(from!)).toBe(true);
      expect(requireBillingPlanTier(from)).toBe(to);
    }
  });

  it('changes nothing else in the function', () => {
    const restored = claimFunction(migration)
      .replace("p_plan_tier text default 'free'", "p_plan_tier text default 'basic'")
      .replace("p_plan_tier, 'free')", "p_plan_tier, 'basic')")
      .replace(/\n {2}if v_plan_tier = 'basic' then\n {4}v_plan_tier := 'free';\n {2}end if;/, '');
    expect(restored).toBe(claimFunction(previous));
  });

  it('rewrites no row and leaves the subscriptions constraint alone', () => {
    const statements = migration.replace(/^--.*$/gm, '').replace(claimFunction(migration), '');
    expect(statements).not.toMatch(/\b(update|delete|insert|drop|constraint)\b/i);
  });

  it('restores the earlier function and default on the way down', () => {
    expect(claimFunction(reversal)).toBe(claimFunction(previous));
    expect(reversal).toContain("alter column plan_tier set default 'basic'");
    expect(reversal).toContain("where filename = '0487_invite_plan_defaults_to_free.sql'");
  });
});
