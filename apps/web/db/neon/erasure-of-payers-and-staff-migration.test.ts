import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) =>
  readFileSync(join(process.cwd(), 'db/neon', path), 'utf8')
    .replace(/--[^\n]*/g, ' ')
    .replace(/\s+/g, ' ');
const NAME = '0514_erasure_of_payers_and_staff';
const up = read(`${NAME}.sql`);
const down = read(`down/${NAME}.down.sql`);

// What the change does to an erasure is run in account-erasure-blocked-links.live.test.ts.
describe('0514 erasure of payers and staff', () => {
  it('keeps the subscription a period was used under', () => {
    expect(up).toContain('drop constraint if exists token_credits_subscription_id_fkey');
    expect(up).not.toMatch(/update public\.token_credits|on delete set null/);
  });

  it('lets no role call the functions that see and end the periods of others', () => {
    for (const name of ['require_funding_subscription', 'end_periods_of_deleted_subscription']) {
      expect(up).toContain(`revoke all on function public.${name}() from public, app_rls`);
      expect(down).toContain(`drop function if exists public.${name}()`);
    }
  });

  it('never clears the date of a revocation, which would give the access back', () => {
    expect(up).not.toMatch(/revoked_at\s*(:=|=)\s*null/);
    expect(up).toContain('check (revoked_by_user_id is null or revoked_at is not null)');
  });

  it('can be reversed over the rows an erasure left', () => {
    expect(down.match(/not valid;/g)).toHaveLength(2);
  });
});
