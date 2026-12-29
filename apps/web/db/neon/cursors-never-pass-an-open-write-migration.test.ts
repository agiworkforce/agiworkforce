import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  join(process.cwd(), 'db/neon/0512_cursors_never_pass_an_open_write.sql'),
  'utf8',
)
  .replace(/--[^\n]*/g, ' ')
  .replace(/\s+/g, ' ');

const body = (name: string) => {
  const from = sql.indexOf(`create or replace function public.${name}(`);
  expect(from).toBeGreaterThan(-1);
  return sql.slice(from, sql.indexOf('$$;', from));
};

describe('0512 cursors never pass an open write', () => {
  it('takes the lock before it draws the number, in every numbered stream', () => {
    for (const name of ['assign_cloud_sync_version', 'assign_enterprise_audit_stream_position']) {
      const trigger = body(name);
      expect(trigger.lastIndexOf('enter_commit_order')).toBeLessThan(trigger.indexOf('nextval('));
    }
  });

  it('only ever tries the exclusive lock, and never holds one past its transaction', () => {
    expect(sql).not.toMatch(/pg_advisory_xact_lock\(/);
    expect(sql).not.toMatch(/pg_(?:try_)?advisory_lock\(/);
    expect(body('commit_order_ceiling')).toContain('pg_try_advisory_xact_lock(');
  });

  it('adds columns a large table takes without a rewrite', () => {
    const added = [...sql.matchAll(/add column if not exists ([^;]+);/g)].map((match) => match[1]);
    expect(added).toEqual(['stream_position bigint', 'last_delivered_position bigint']);
    expect(sql).not.toMatch(/\bupdate public\.enterprise_audit_events\b/);
  });

  it('keeps the backup queue out of reach of a signed-in person', () => {
    for (const table of ['object_backup_queue', 'object_backup_backfills']) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
      expect(sql).toContain(`revoke all on public.${table} from app_rls;`);
    }
  });
});
