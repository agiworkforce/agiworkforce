import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const name = '0466_github_installation_authority_and_verified_snapshot';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');
const executable = sql
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n');

describe('0466 GitHub installation authority and verified install snapshot', () => {
  it('adds installation_authority as a nullable text column so legacy links read as none', () => {
    expect(executable).toMatch(
      /alter table public\.github_installations\s+add column if not exists installation_authority text;/,
    );
    expect(executable).not.toMatch(/installation_authority text\s+(not null|default)/);
  });

  it('limits both authority columns to the three values the application writes', () => {
    const values = /in \('account_owner', 'org_admin', 'none'\)/g;
    expect(executable.match(values)).toHaveLength(2);
    expect(executable).toMatch(
      /github_installations_installation_authority_check\s+check \(\s*installation_authority is null\s+or installation_authority in/,
    );
    expect(executable).toMatch(
      /github_install_authorizations_verified_authority_check\s+check \(\s*verified_installation_authority is null\s+or verified_installation_authority in/,
    );
  });

  it('adds the verified snapshot as nullable columns with no default and no backfill', () => {
    for (const column of [
      'verified_account_login text',
      'verified_account_type text',
      'verified_repositories text[]',
      'verified_writable_repositories text[]',
      'verified_installation_authority text',
      'verified_at timestamptz',
    ]) {
      expect(executable).toContain(`add column if not exists ${column}`);
    }
    expect(executable).not.toMatch(
      /add column if not exists (verified_\w+|installation_authority) [\w[\]]+\s+(not null|default)/,
    );
    expect(executable).not.toMatch(/^\s*update\s/im);
  });

  it('refuses a verified_at that does not carry the whole snapshot and its installation', () => {
    const complete =
      /github_install_authorizations_verified_snapshot_complete\s+check \(([\s\S]*?)\);/.exec(
        executable,
      );
    expect(complete?.[1]).toBeDefined();
    const body = complete![1]!;
    expect(body).toMatch(/verified_at is null\s+or \(/);
    for (const part of [
      'installation_id',
      'verified_account_login',
      'verified_account_type',
      'verified_repositories',
      'verified_writable_repositories',
      'verified_installation_authority',
    ]) {
      expect(body).toContain(`${part} is not null`);
    }
  });

  it('limits the verified account type to the two GitHub account kinds', () => {
    expect(executable).toMatch(
      /verified_account_type is null or verified_account_type in \('User', 'Organization'\)/,
    );
  });

  it('changes only columns, constraints and comments: no grant, policy, index or trigger', () => {
    const verbs = executable
      .split(';')
      .map((statement) => statement.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase())
      .filter(Boolean);
    expect(verbs).toEqual([
      'begin',
      'alter table',
      'alter table',
      'comment on',
      'alter table',
      'alter table',
      'comment on',
      'commit',
    ]);
    expect(executable).not.toMatch(/\b(grant|revoke|create (unique )?index|create trigger)\b/i);
    expect(executable).not.toMatch(/\bdrop\b/i);
  });

  it('keeps both tables behind the forced user isolation policies and names no column grant', () => {
    const installations = readFileSync(
      join(__dirname, '0171_github_installations_row_level_security.sql'),
      'utf8',
    );
    expect(installations).toContain('force row level security');
    expect(installations).toMatch(
      /for all\s+to app_rls\s+using \(user_id = \(select public\.current_app_user_id\(\)\)\)/,
    );
    const authorizations = readFileSync(
      join(__dirname, '0343_github_install_app_return.sql'),
      'utf8',
    );
    expect(authorizations).toContain('force row level security');
    expect(authorizations).toMatch(
      /for all to app_rls\s+using \(user_id = public\.current_app_user_id\(\)\)/,
    );
    expect(sql).toContain('table-wide SELECT, INSERT, UPDATE and DELETE');
  });

  it('reverses by dropping the constraints, then the columns, and retracting its ledger row in one transaction', () => {
    expect(down).toMatch(/^begin;/m);
    const dropped = [
      'github_install_authorizations_verified_snapshot_complete',
      'github_install_authorizations_verified_authority_check',
      'github_install_authorizations_verified_account_type_check',
      'github_installations_installation_authority_check',
    ];
    for (const constraint of dropped) {
      expect(down).toContain(`drop constraint if exists ${constraint}`);
    }
    for (const column of [
      'verified_at',
      'verified_installation_authority',
      'verified_writable_repositories',
      'verified_repositories',
      'verified_account_type',
      'verified_account_login',
      'installation_authority',
    ]) {
      expect(down).toContain(`drop column if exists ${column}`);
    }
    expect(down.indexOf('verified_snapshot_complete')).toBeLessThan(
      down.indexOf('drop column if exists verified_at'),
    );
    expect(down).toContain(`filename = '${name}.sql'`);
    expect(down).toMatch(/commit;\s*$/);
  });
});
