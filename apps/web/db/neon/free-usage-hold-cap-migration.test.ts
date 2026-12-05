import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(__dirname, '0463_free_usage_hold_cap_and_account_share.sql'), 'utf8');
const down = readFileSync(
  join(__dirname, 'down', '0463_free_usage_hold_cap_and_account_share.down.sql'),
  'utf8',
);

describe('0463 Free hold cap and account share', () => {
  it('caps one public Free hold at a tenth of the shared stop and no other line', () => {
    expect(sql).toMatch(
      /update public\.free_usage_budget_lines\s+set max_hold_pct = 10,[\s\S]*?where id = 'public_free_all_day';/,
    );
    expect(sql).toMatch(/check \(max_hold_pct is null or max_hold_pct between 1 and 100\)/);
  });

  it('names an account above a quarter of a line unless an operator changes the row', () => {
    expect(sql).toMatch(/add column account_alert_pct integer not null default 25/);
    expect(sql).toMatch(/check \(account_alert_pct between 1 and 100\)/);
  });

  it('measures the cap against the line limit for the period, the one limit reader', () => {
    const body = /create function public\.free_usage_hold_cap[\s\S]*?\$\$;/.exec(sql)?.[0] ?? '';
    expect(body).toContain('public.free_usage_line_limit(');
    expect(body).toContain('public.current_app_user_id()');
    expect(body).toContain('line.active');
    expect(body).toContain('public.free_usage_line_covers(line, p_provider)');
  });

  it('lets the application role read the cap but never the accounts behind a line', () => {
    expect(sql).toMatch(
      /grant execute on function public\.free_usage_hold_cap\(text, text\) to app_rls;/,
    );
    expect(sql).toMatch(
      /revoke all on function public\.free_usage_account_shares\(text, date, integer\) from public;/,
    );
    expect(sql).not.toMatch(/grant[^;]*free_usage_account_shares[^;]*app_rls/);
  });

  it('counts open holds, settled spend, absorbed cost and external spend as the counters do', () => {
    const body =
      /create function public\.free_usage_account_shares[\s\S]*?\$\$;/.exec(sql)?.[0] ?? '';
    expect(body).toContain('reservation.reserved_microusd');
    expect(body).toContain('reservation.absorbed_cost_microusd');
    expect(body).toContain("public.free_usage_line_covers(limited.line, 'web_tools')");
    expect(body).toContain('public.free_usage_external_spend');
    expect(body).toMatch(
      /totals\.committed::numeric \* 100 > totals\.line_limit::numeric \* totals\.alert_pct/,
    );
  });

  it('returns the largest committers beside the accounts over the share, so a holds-only trip still names someone', () => {
    const body =
      /create function public\.free_usage_account_shares[\s\S]*?\$\$;/.exec(sql)?.[0] ?? '';
    expect(body).toContain('p_top integer');
    expect(body).toContain('over_share boolean');
    expect(body).toMatch(
      /where ranked\.is_over or ranked\.place <= greatest\(coalesce\(p_top, 0\), 0\)/,
    );
  });

  it('reverses both functions and both columns', () => {
    expect(down).toContain('drop function public.free_usage_account_shares(text, date, integer);');
    expect(down).toContain('drop function public.free_usage_hold_cap(text, text);');
    expect(down).toMatch(/drop column account_alert_pct,\s+drop column max_hold_pct;/);
  });
});
