import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FILE = '0502_schedule_chat_removal_ends_approval_wait';
const migration = fs.readFileSync(path.resolve(import.meta.dirname, `${FILE}.sql`), 'utf8');
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, `down/${FILE}.down.sql`),
  'utf8',
);

describe('a removed chat pauses a schedule that waits for approval', () => {
  it('replaces the pause reason only for a running schedule or one that waits for approval', () => {
    expect(migration).toContain('where answer_conversation_id = new.id');
    expect(migration).toContain('and user_id = new.user_id');
    expect(migration).toContain(
      "and (status = 'active' or (status = 'paused' and paused_reason = 'approval_required'))",
    );
  });

  it('keeps the function owner-run with a fixed path, and lets nobody call it directly', () => {
    expect(migration).toContain('security definer');
    expect(migration).toContain('set search_path = pg_catalog, public');
    expect(migration).toContain(
      'revoke all on function public.pause_schedules_when_chat_removed() from public, app_rls;',
    );
  });

  it('is reversed to the function 0428 made', () => {
    expect(reversal).toContain("and status = 'active';");
    expect(reversal).not.toContain('approval_required');
    expect(reversal).toContain(`where filename = '${FILE}.sql'`);
  });
});
