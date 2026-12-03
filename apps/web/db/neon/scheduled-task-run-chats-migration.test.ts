import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = fs.readFileSync(
  path.resolve(import.meta.dirname, '0427_scheduled_task_run_chats.sql'),
  'utf8',
);
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down/0427_scheduled_task_run_chats.down.sql'),
  'utf8',
);

describe('scheduled task run chats migration', () => {
  it.each(['scheduled_tasks', 'scheduled_task_runs'])(
    'links %s to a chat that purging leaves the schedule behind',
    (table) => {
      expect(migration).toMatch(
        new RegExp(
          `alter table public\\.${table}\\s+add column if not exists answer_conversation_id uuid\\s+references public\\.web_conversations\\(id\\) on delete set null;`,
        ),
      );
    },
  );

  it('backfills nothing, so every existing task and run keeps working as before', () => {
    expect(migration).not.toMatch(/\bupdate\s+public\./i);
    expect(migration).not.toMatch(/\bset not null\b|\buuid\s+not null\b/i);
  });

  it('indexes both links for the purge that sets them null', () => {
    expect(migration).toContain(
      'create index if not exists idx_scheduled_tasks_answer_conversation_id',
    );
    expect(migration).toContain(
      'create index if not exists idx_scheduled_task_runs_answer_conversation_id',
    );
  });

  it('is reversed by dropping exactly what it added', () => {
    expect(reversal).toMatch(/^begin;$/m);
    expect(reversal).toMatch(/^commit;$/m);
    expect(reversal).toContain(
      'drop index if exists public.idx_scheduled_tasks_answer_conversation_id',
    );
    expect(reversal).toContain(
      'drop index if exists public.idx_scheduled_task_runs_answer_conversation_id',
    );
    expect(reversal).toMatch(
      /alter table public\.scheduled_tasks\s+drop column if exists answer_conversation_id;/,
    );
    expect(reversal).toMatch(
      /alter table public\.scheduled_task_runs\s+drop column if exists answer_conversation_id;/,
    );
    expect(reversal).toContain("where filename = '0427_scheduled_task_run_chats.sql'");
  });
});
