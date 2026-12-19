import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(__dirname, '0476_free_usage_admission_preview.sql'), 'utf8');
const down = readFileSync(
  join(__dirname, 'down', '0476_free_usage_admission_preview.down.sql'),
  'utf8',
);
const admit = (() => {
  const source = readFileSync(join(__dirname, '0462_free_plan_open_to_every_account.sql'), 'utf8');
  return (
    /create or replace function public\.free_usage_admit\([\s\S]*?\n\$\$;/.exec(source)?.[0] ?? ''
  );
})();
const preview =
  /create or replace function public\.free_usage_admission_preview\([\s\S]*?\n\$\$;/.exec(
    sql,
  )?.[0] ?? '';

describe('0476 Free admission preview', () => {
  it('only reads: stable, with no counter lock, enrolment or write', () => {
    expect(preview).toMatch(/\bstable\b/);
    expect(preview).not.toMatch(/free_usage_lock_counters/);
    expect(preview).not.toMatch(/early_access_enroll/);
    expect(preview).not.toMatch(/\b(insert|update|delete)\b\s/i);
    expect(preview).not.toMatch(/\bperform\b/);
  });

  it('answers for the signed-in account only, as admission does', () => {
    expect(preview).toContain('p_user_id is distinct from public.current_app_user_id()');
    expect(preview).toContain("errcode = '42501'");
  });

  it('reaches every refusal admission can give a metered turn, in admission order', () => {
    const reasons = (body: string) =>
      [
        ...body.matchAll(
          /'(controls_unavailable|provider_paused|feature_paused|member_revoked|cohort_paused|cohort_ended|member_expired|budget_unconfigured|budget_exhausted|waitlist|provisional_unconfigured|public_budget_exhausted)'/g,
        ),
      ].map((match) => match[1]);
    expect(reasons(preview)).toEqual(reasons(admit));
  });

  it('reads the same budget room as admission for both funding classes', () => {
    for (const fundingClass of ['early_access', 'public_free']) {
      const room = `public.free_usage_class_room('${fundingClass}', p_provider)`;
      expect(admit).toContain(room);
      expect(preview).toContain(room);
    }
  });

  it('lets the application role call it, and nobody else', () => {
    expect(sql).toMatch(
      /revoke all on function public\.free_usage_admission_preview\(text, text, text, text\) from public;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.free_usage_admission_preview\(text, text, text, text\) to app_rls;/,
    );
  });

  it('leaves admission itself untouched', () => {
    expect(sql).not.toMatch(/function public\.free_usage_admit\b/);
  });

  it('is reversed by dropping the preview and its ledger row', () => {
    expect(down).toContain(
      'drop function if exists public.free_usage_admission_preview(text, text, text, text);',
    );
    expect(down).toContain(
      "delete from public.schema_migrations where filename = '0476_free_usage_admission_preview.sql';",
    );
  });
});
