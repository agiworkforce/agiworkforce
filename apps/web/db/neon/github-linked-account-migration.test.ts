import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const name = '0498_github_linked_account';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');
const executable = sql
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n');

const COLUMNS = [
  ['github_installations', 'linked_github_user_id bigint'],
  ['github_installations', 'linked_github_login text'],
  ['github_install_authorizations', 'verified_github_user_id bigint'],
  ['github_install_authorizations', 'verified_github_login text'],
] as const;

describe('0498 the GitHub account a link was made with', () => {
  it('adds nullable columns with no default, so no row is rewritten or backfilled', () => {
    for (const [table, column] of COLUMNS) {
      expect(executable).toMatch(
        new RegExp(`alter table public\\.${table}\\s[^;]*add column if not exists ${column}[,;]`),
      );
    }
    expect(executable).not.toMatch(/\bnot null\b|\bdefault\b|^\s*update\s/im);
    expect(executable).toMatch(/set local lock_timeout/);
  });

  it('is undone by its down file, which also forgets the applied row', () => {
    for (const [, column] of COLUMNS) {
      expect(down).toContain(`drop column if exists ${column.split(' ')[0]}`);
    }
    expect(down).toContain(`'${name}.sql'`);
  });
});
