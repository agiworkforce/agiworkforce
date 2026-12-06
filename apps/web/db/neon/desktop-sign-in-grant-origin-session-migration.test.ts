import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const name = '0464_desktop_sign_in_grant_origin_session_started_at';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');
const executable = sql
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n');

describe('0464 desktop sign-in grant origin session start', () => {
  it('adds one nullable timestamp column so existing grants stay null', () => {
    expect(executable).toMatch(
      /alter table public\.desktop_sign_in_grants\s+add column if not exists origin_session_started_at timestamptz;/,
    );
    expect(executable).not.toMatch(/origin_session_started_at timestamptz\s+(not null|default)/);
  });

  it('changes nothing else: no row rewrite, policy, grant or index', () => {
    const verbs = executable
      .split(';')
      .map((statement) => statement.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase())
      .filter(Boolean);
    expect(verbs).toEqual(['begin', 'alter table', 'comment on', 'commit']);
  });

  it('keeps the table behind the user isolation policy that 0334 forces', () => {
    const grants = readFileSync(join(__dirname, '0334_desktop_sign_in_grants.sql'), 'utf8');
    expect(grants).toContain('force row level security');
    expect(grants).toMatch(
      /for all to app_rls\s+using \(user_id = public\.current_app_user_id\(\)\)/,
    );
  });

  it('reverses by dropping the column and retracting its ledger row in one transaction', () => {
    expect(down).toMatch(/^begin;/m);
    expect(down).toMatch(
      /alter table public\.desktop_sign_in_grants\s+drop column if exists origin_session_started_at;/,
    );
    expect(down).toContain(`filename = '${name}.sql'`);
    expect(down).toMatch(/commit;\s*$/);
  });
});
