import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { NOTIFICATION_TARGET_KINDS, TOOL_APPROVAL_POLICIES } from '@agiworkforce/types';
import {
  AGENT_ENVIRONMENTS,
  AGENT_KINDS,
  AGENT_NOTIFY_LEVELS,
} from '@agiworkforce/cloud-contracts';

vi.mock('server-only', () => ({}));

const migration = fs.readFileSync(path.resolve(import.meta.dirname, '0454_agi_agents.sql'), 'utf8');
const down = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down/0454_agi_agents.down.sql'),
  'utf8',
);

// The values a check constraint admits, read from the SQL so the contract
// lists and the database cannot drift apart without this failing.
function constraintValues(name: string): string[] {
  const body = new RegExp(`constraint ${name}\\s+check \\(([\\s\\S]*?)\\)(?:,\\n|;)`).exec(
    migration,
  )?.[1];
  expect(body, `${name} is not declared in 0454`).toBeDefined();
  return [...(body ?? '').matchAll(/'([a-z_-]+)'/g)].map((match) => match[1] ?? '');
}

describe('0454 constraints match the contract lists', () => {
  it('admits exactly the agent kinds', () => {
    expect(constraintValues('user_agents_kind_check')).toEqual([...AGENT_KINDS]);
  });

  it('admits exactly the agent environments', () => {
    expect(constraintValues('user_agents_environment_check')).toEqual([...AGENT_ENVIRONMENTS]);
  });

  it('admits exactly the tool approval policies', () => {
    expect(constraintValues('user_agents_approval_policy_check')).toEqual([
      ...TOOL_APPROVAL_POLICIES,
    ]);
  });

  it('admits exactly the notify levels', () => {
    expect(constraintValues('user_agent_threads_notify_level_check')).toEqual([
      ...AGENT_NOTIFY_LEVELS,
    ]);
  });

  it('admits every notification target kind the contract lists, and no other', () => {
    const body = /add constraint notifications_target_check\s+check \(([\s\S]*?)\);/.exec(
      migration,
    )?.[1];
    const kinds = [
      ...(/target_kind in \(([\s\S]*?)\)/.exec(body ?? '')?.[1] ?? '').matchAll(/'([a-z-]+)'/g),
    ].map((match) => match[1]);
    expect([...kinds].sort()).toEqual([...NOTIFICATION_TARGET_KINDS].sort());
  });

  it('uses the same template identifier pattern as the contract', () => {
    expect(migration).toContain("template_id ~ '^[a-z][a-z0-9-]{0,39}$'");
  });
});

describe('0454 shape', () => {
  it('keeps the thread row private to its person under forced row-level security', () => {
    expect(migration).toMatch(/alter table public\.user_agent_threads enable row level security/);
    expect(migration).toMatch(/alter table public\.user_agent_threads force row level security/);
    expect(migration).toMatch(/revoke all on public\.user_agent_threads from public, app_rls/);
  });

  it('never cascades an agent delete into memory, runs or notices', () => {
    for (const table of ['cloud_agent_runs', 'user_memories', 'notifications']) {
      expect(migration).toMatch(
        new RegExp(
          `alter table public\\.${table}\\s+add column if not exists agent_id uuid references public\\.user_agents\\(id\\) on delete set null`,
        ),
      );
    }
  });

  it('is reversed by a down file that tombstones agent memory before dropping its column', () => {
    const tombstone = down.indexOf('update public.user_memories');
    const dropColumn = down.indexOf(
      'alter table public.user_memories\n  drop column if exists agent_id',
    );
    expect(tombstone).toBeGreaterThan(-1);
    expect(dropColumn).toBeGreaterThan(tombstone);
    expect(down).toContain("filename = '0454_agi_agents.sql'");
  });
});

describe('0454 agent memory tombstone', () => {
  const collapse = (sql: string) => sql.replace(/\s+/g, ' ').trim();
  const assignments = (sql: string) =>
    collapse(/update public\.user_memories\s+set ([\s\S]*?)\s+where agent_id/.exec(sql)?.[1] ?? '');

  it('clears exactly what a deleted memory clears everywhere else', async () => {
    const { DELETED_MEMORY_ASSIGNMENTS } =
      await import('@/lib/services/managed-memory-context-service');
    expect(assignments(migration)).toBe(collapse(DELETED_MEMORY_ASSIGNMENTS));
    expect(assignments(down)).toBe(collapse(DELETED_MEMORY_ASSIGNMENTS));
  });

  it('also deletes the agent’s schedules and moves every thread conversation to Recently deleted, as the product does', () => {
    const body =
      /function public\.clean_up_deleted_agent\(\)[\s\S]*?\$\$;/.exec(migration)?.[0] ?? '';
    expect(body).toContain('delete from public.scheduled_tasks');
    expect(body).toContain('update public.scheduled_task_shares');
    expect(body).toContain('delete from public.shared_sessions');
    expect(body).toContain('delete from public.published_artifacts');
    const soft = collapse(
      /update public\.web_conversations\s+set ([\s\S]*?)\s+where id in/.exec(body)?.[1] ?? '',
    );
    // The product's soft delete: DELETE_CONVERSATION_SQL in /api/chat/conversations/[id].
    expect(soft).toBe(
      'deleted_at = now(), updated_at = now(), compaction_summary = null, compaction_summary_through_message_id = null, compaction_summary_digest = null',
    );
  });

  it('asks every active run of the agent to stop, for exactly the states that are not ended', async () => {
    const { EXECUTOR_HELD_TASK_STATES, HUMAN_HELD_TASK_STATES } =
      await import('@/lib/services/cloud-agent-run-service');
    const body =
      /function public\.clean_up_deleted_agent\(\)[\s\S]*?\$\$;/.exec(migration)?.[0] ?? '';
    const update = /update public\.cloud_agent_runs([\s\S]*?);/.exec(body)?.[1] ?? '';
    expect(collapse(update)).toContain(
      'set cancellation_requested_at = coalesce(cancellation_requested_at, now()), updated_at = now() where agent_id = old.id',
    );
    const states = [
      ...(/state in \(([^)]*)\)/.exec(update)?.[1] ?? '').matchAll(/'([a-z_]+)'/g),
    ].map((match) => match[1]);
    expect([...states].sort()).toEqual(
      [...EXECUTOR_HELD_TASK_STATES, ...HUMAN_HELD_TASK_STATES].sort(),
    );
  });

  it('runs before the delete, for every row of the agent, as the definer with a fixed search path', () => {
    expect(migration).toMatch(
      /create or replace function public\.clean_up_deleted_agent\(\)\s+returns trigger[\s\S]*?security definer\s+set search_path = public, pg_temp/,
    );
    expect(migration).toMatch(
      /create trigger user_agents_clean_up\s+before delete on public\.user_agents\s+for each row execute function public\.clean_up_deleted_agent\(\)/,
    );
    expect(migration).toMatch(
      /revoke all on function public\.clean_up_deleted_agent\(\) from public/,
    );
    expect(down).toContain('drop trigger if exists user_agents_clean_up');
    expect(down).toContain('drop function if exists public.clean_up_deleted_agent()');
  });
});

describe('0454 table registrations', () => {
  it('registers the thread table with account erasure ahead of the conversations it names', async () => {
    const { USER_SCOPED_TABLES } = await import('@/lib/server/account-erasure');
    const tables = USER_SCOPED_TABLES.map(({ table }) => table);
    const thread = tables.indexOf('user_agent_threads');
    expect(thread).toBeGreaterThan(-1);
    expect(USER_SCOPED_TABLES[thread]).toEqual({ table: 'user_agent_threads', column: 'user_id' });
    expect(thread).toBeLessThan(tables.indexOf('web_conversations'));
    expect(thread).toBeLessThan(tables.indexOf('user_agents'));
  });
});
