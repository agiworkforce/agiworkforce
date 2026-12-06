import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const name = '0467_plugin_marketplace_install_pinned_commit';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');
const executable = sql
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n');

describe('0467 plugin marketplace install pinned to a commit', () => {
  it('adds a nullable commit SHA limited to a full lowercase 40-character hex SHA', () => {
    expect(executable).toMatch(
      /alter table public\.plugin_marketplace_installations\s+add column if not exists source_commit_sha text\s+check \(source_commit_sha is null or source_commit_sha ~ '\^\[0-9a-f\]\{40\}\$'\);/,
    );
  });

  it('adds a nullable skills hash limited to a lowercase 64-character SHA-256 hex digest', () => {
    expect(executable).toMatch(
      /alter table public\.plugin_marketplace_installations\s+add column if not exists skills_content_hash text\s+check \(skills_content_hash is null or skills_content_hash ~ '\^\[0-9a-f\]\{64\}\$'\);/,
    );
  });

  it('adds no default, no backfill and no policy, grant or index', () => {
    expect(executable).not.toMatch(
      /(source_commit_sha|skills_content_hash) text\s+(not null|default)/,
    );
    const verbs = executable
      .split(';')
      .map((statement) => statement.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase())
      .filter(Boolean);
    expect(verbs).toEqual([
      'begin',
      'alter table',
      'alter table',
      'comment on',
      'comment on',
      'commit',
    ]);
  });

  it('keeps the table behind the per-user policy and table-wide grant that 0159 created', () => {
    const sources = readFileSync(join(__dirname, '0159_plugin_marketplace_sources.sql'), 'utf8');
    expect(sources).toContain(
      'grant select, insert, update, delete on public.plugin_marketplace_installations to app_rls;',
    );
    expect(sources).toContain(
      'alter table public.plugin_marketplace_installations force row level security;',
    );
    expect(sources).toMatch(
      /on public\.plugin_marketplace_installations for all to app_rls\s+using \(user_id = public\.current_app_user_id\(\)\)\s+with check \(user_id = public\.current_app_user_id\(\)\);/,
    );
  });

  it('reverses by dropping both columns and retracting its ledger row in one transaction', () => {
    expect(down).toMatch(/^begin;/m);
    expect(down).toMatch(
      /alter table public\.plugin_marketplace_installations\s+drop column if exists skills_content_hash,\s+drop column if exists source_commit_sha;/,
    );
    expect(down).toContain(`filename = '${name}.sql'`);
    expect(down).toMatch(/commit;\s*$/);
  });
});
