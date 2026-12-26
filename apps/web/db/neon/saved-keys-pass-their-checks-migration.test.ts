import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FILE = '0505_saved_keys_pass_their_checks';
const neonDir = path.resolve(import.meta.dirname);
const read = (file: string) => fs.readFileSync(path.join(neonDir, file), 'utf8');
const migration = read(`${FILE}.sql`);
const reversal = read(`down/${FILE}.down.sql`);

const POSTGRES_MAX_REPETITION = 255;

function repeatsTooOften(sql: string): boolean {
  return [...sql.matchAll(/\{(\d+)(?:,(\d*))?\}/g)].some((match) =>
    [match[1], match[2]].some((count) => Number(count ?? 0) > POSTGRES_MAX_REPETITION),
  );
}

describe('saved keys pass the checks of their tables', () => {
  it('replaces every check whose pattern Postgres cannot evaluate, under the same name', () => {
    for (const [table, column] of [
      ['organization_encryption_keys', 'wrapped_data_key'],
      ['account_security_credentials', 'credential_id'],
      ['account_security_credentials', 'public_key'],
    ]) {
      expect(migration).toContain(`alter table public.${table}`);
      expect(migration).toContain(`drop constraint ${table}_${column}_check`);
      expect(migration).toContain(`add constraint ${table}_${column}_check`);
      expect(reversal).toContain(`add constraint ${table}_${column}_check`);
    }
  });

  it('leaves access as it was', () => {
    expect(migration).not.toMatch(/^\s*(grant|revoke|create|alter policy|drop policy)\b/im);
  });

  it('is not reversed while a key or a passkey is saved', () => {
    expect(reversal).toContain('if exists (select 1 from public.organization_encryption_keys)');
    expect(reversal).toContain('or exists (select 1 from public.account_security_credentials)');
    expect(reversal).toContain(`where filename = '${FILE}.sql'`);
  });

  it('is the last word on them: no other migration repeats a pattern past what Postgres allows', () => {
    const offenders = fs
      .readdirSync(neonDir)
      .filter((file) => file.endsWith('.sql') && repeatsTooOften(read(file)));
    expect(offenders).toEqual([
      '0220_customer_managed_keys_and_data_region.sql',
      '0338_account_security.sql',
    ]);
  });
});
