import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = fs.readFileSync(
  path.resolve(import.meta.dirname, '0428_schedule_pauses_when_chat_removed.sql'),
  'utf8',
);
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down/0428_schedule_pauses_when_chat_removed.down.sql'),
  'utf8',
);

describe('schedule pauses when its chat is removed migration', () => {
  it('keeps the two existing pause reasons and adds the removed chat', () => {
    expect(migration).toContain("'credit_cap_reached', 'approval_required', 'chat_removed'");
  });

  it('pauses only on the move to deleted or to archived, never on a restore', () => {
    expect(migration).toContain('old.deleted_at is null and new.deleted_at is not null');
    expect(migration).toContain('old.archived = false and new.archived = true');
    expect(migration).toContain('after update of deleted_at, archived on public.web_conversations');
  });

  it('touches only active tasks of the chat owner that name this chat', () => {
    expect(migration).toContain('where answer_conversation_id = new.id');
    expect(migration).toContain('and user_id = new.user_id');
    expect(migration).toContain("and status = 'active'");
    expect(migration).toContain("paused_reason = 'chat_removed'");
  });

  it('runs its function as owner but lets nobody call it directly', () => {
    expect(migration).toContain('security definer');
    expect(migration).toContain('set search_path = pg_catalog, public');
    expect(migration).toContain(
      'revoke all on function public.pause_schedules_when_chat_removed() from public, app_rls;',
    );
  });

  it('is reversed by dropping the trigger, the function and the new reason', () => {
    expect(reversal).toContain(
      'drop trigger if exists trg_web_conversations_pause_schedules on public.web_conversations;',
    );
    expect(reversal).toContain(
      'drop function if exists public.pause_schedules_when_chat_removed();',
    );
    expect(reversal).toContain("where paused_reason = 'chat_removed'");
    expect(reversal).toContain("'credit_cap_reached', 'approval_required'\n    ]));");
    expect(reversal).toContain("where filename = '0428_schedule_pauses_when_chat_removed.sql'");
  });
});
