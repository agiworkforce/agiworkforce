import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MCP_BACKGROUND_TASK_STATUSES } from '@agiworkforce/cloud-contracts';

import { JOB_KINDS } from '@/lib/jobs/job-queues';

const migration = fs.readFileSync(
  path.resolve(import.meta.dirname, '0486_mcp_background_tasks.sql'),
  'utf8',
);
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down/0486_mcp_background_tasks.down.sql'),
  'utf8',
);

describe('MCP background tasks migration', () => {
  it('accepts exactly the statuses the shared contract names', () => {
    const allowed = /status in \(([^)]+)\)/.exec(migration)?.[1];
    const listed = allowed?.match(/'([a-z_]+)'/g)?.map((value) => value.slice(1, -1));
    expect(listed?.sort()).toEqual([...MCP_BACKGROUND_TASK_STATUSES].sort());
  });

  it('keeps one row per account, connector and server task handle', () => {
    expect(migration).toContain('unique (user_id, connector_id, task_id)');
  });

  it('reaches app_rls only through row-level security scoped to the owner and workspace', () => {
    expect(migration).toContain('revoke all on public.mcp_background_tasks from public, app_rls;');
    expect(migration).toContain(
      'grant select, insert, update on public.mcp_background_tasks to app_rls;',
    );
    expect(migration).toContain(
      'alter table public.mcp_background_tasks enable row level security;',
    );
    for (const policy of ['read', 'insert', 'update']) {
      expect(migration).toContain(`create policy mcp_background_tasks_${policy}`);
    }
    expect(migration.match(/ user_id = \(select public\.current_app_user_id\(\)\)/g)?.length).toBe(
      4,
    );
    expect(migration).not.toMatch(/grant [^;]*delete[^;]*mcp_background_tasks/);
  });

  it('forces row-level security and lets a row name only the writer’s own conversation', () => {
    expect(migration).toContain(
      'alter table public.mcp_background_tasks force row level security;',
    );
    expect(reversal).toContain(
      'alter table if exists public.mcp_background_tasks no force row level security;',
    );
    const ownConversation =
      /conversation_id is null\s+or exists \(\s+select 1\s+from public\.web_conversations conversation\s+where conversation\.id = mcp_background_tasks\.conversation_id\s+and conversation\.user_id = \(select public\.current_app_user_id\(\)\)/g;
    expect(migration.match(ownConversation)?.length).toBe(2);
  });

  it('removes a deleted chat’s tasks with it', () => {
    expect(migration).toMatch(
      /conversation_id uuid references public\.web_conversations\(id\) on delete cascade/,
    );
  });

  it('has a poll job kind on the queue', () => {
    expect(JOB_KINDS['mcp-tasks.poll']).toBe('mcp-tasks');
  });

  it('is reversed table, policies and indexes', () => {
    expect(reversal).toContain('drop table if exists public.mcp_background_tasks;');
    for (const policy of ['read', 'insert', 'update']) {
      expect(reversal).toContain(`drop policy if exists mcp_background_tasks_${policy}`);
    }
    expect(reversal).toContain("where filename = '0486_mcp_background_tasks.sql'");
  });
});
