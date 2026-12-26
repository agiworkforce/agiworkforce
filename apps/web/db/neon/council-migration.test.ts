import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COUNCIL_FUNCTIONS,
  COUNCIL_HOLD_REASONS,
  COUNCIL_MESSAGE_KINDS,
  COUNCIL_OUTCOMES,
  COUNCIL_STAGES,
  COUNCIL_TASK_KINDS,
  COUNCIL_TASK_STATUSES,
} from '@agiworkforce/cloud-contracts';

const migration = fs.readFileSync(path.resolve(import.meta.dirname, '0489_council.sql'), 'utf8');
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down/0489_council.down.sql'),
  'utf8',
);

const RUN_TABLES = [
  'councils',
  'council_agents',
  'council_tasks',
  'council_messages',
  'council_artifacts',
];
const TABLES = [...RUN_TABLES, 'council_presets'];

function definition(table: string): string {
  const start = migration.indexOf(`create table public.${table} (`);
  expect(start, `${table} is not created`).toBeGreaterThan(-1);
  return migration.slice(start, migration.indexOf('\n);', start));
}

function accepted(table: string, column: string): string[] {
  const list = new RegExp(`\\b${column} in \\(([^)]+)\\)`).exec(definition(table))?.[1] ?? '';
  return [...list.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]!);
}

describe('council migration', () => {
  it.each([
    ['councils', 'stage', COUNCIL_STAGES],
    ['councils', 'hold_reason', COUNCIL_HOLD_REASONS],
    ['councils', 'outcome', COUNCIL_OUTCOMES],
    ['council_agents', 'function', COUNCIL_FUNCTIONS],
    ['council_tasks', 'kind', COUNCIL_TASK_KINDS],
    ['council_tasks', 'stage', COUNCIL_STAGES],
    ['council_tasks', 'status', COUNCIL_TASK_STATUSES],
    ['council_messages', 'kind', COUNCIL_MESSAGE_KINDS],
  ] as const)('%s.%s accepts exactly what the shared contract names', (table, column, values) => {
    expect(accepted(table, column).sort()).toEqual([...values].sort());
  });

  it('removes a council with its run, and everything in it with the council', () => {
    expect(definition('councils')).toMatch(
      /foreign key \(run_id, user_id\)\s+references public\.cloud_agent_runs\(id, user_id\) on delete cascade/,
    );
    for (const table of RUN_TABLES.slice(1)) {
      expect(definition(table), table).toMatch(
        /foreign key \(run_id, user_id\)\s+references public\.councils\(run_id, user_id\) on delete cascade/,
      );
    }
  });

  it('lets a row name only an agent or a task of its own council', () => {
    expect(migration).not.toMatch(/references public\.council_(?:agents|tasks)\(id\)/);
    const named = [
      ['council_agents', 'parent_id', 'council_agents'],
      ['council_tasks', 'agent_id', 'council_agents'],
      ['council_messages', 'from_agent_id', 'council_agents'],
      ['council_messages', 'to_agent_id', 'council_agents'],
      ['council_messages', 'task_id', 'council_tasks'],
      ['council_artifacts', 'agent_id', 'council_agents'],
      ['council_artifacts', 'task_id', 'council_tasks'],
    ] as const;
    for (const [table, column, target] of named) {
      expect(definition(table), `${table}.${column}`).toMatch(
        new RegExp(
          `foreign key \\(run_id, ${column}\\)\\s+references public\\.${target}\\(run_id, id\\) on delete cascade`,
        ),
      );
    }
  });

  it('keeps one task per key and one row per version of shared work', () => {
    expect(definition('council_tasks')).toContain('unique (run_id, task_key)');
    expect(definition('council_artifacts')).toContain('unique (run_id, name, version)');
  });

  it('reaches app_rls only through forced row-level security', () => {
    for (const table of TABLES) {
      expect(migration).toContain(`revoke all on public.${table} from public, app_rls;`);
      expect(migration).toContain(`alter table public.${table} enable row level security;`);
      expect(migration).toContain(`alter table public.${table} force row level security;`);
    }
    for (const table of ['councils', 'council_agents', 'council_tasks', 'council_messages']) {
      expect(migration).toContain(`grant select, insert, update on public.${table} to app_rls;`);
    }
    expect(migration).toContain('grant select, insert on public.council_artifacts to app_rls;');
  });

  it('reads through the run and writes as its owner only', () => {
    for (const table of RUN_TABLES) {
      const run = `exists (select 1 from public.cloud_agent_runs run where run.id = ${table}.run_id)`;
      expect(migration).toContain(
        `create policy ${table}_read on public.${table} for select to app_rls\n  using (${run});`,
      );
      expect(migration).toContain(
        `create policy ${table}_insert on public.${table} for insert to app_rls\n  with check (\n    user_id = (select public.current_app_user_id())\n    and ${run}\n  );`,
      );
    }
    expect(migration).toMatch(
      /council_presets_tenant_isolation[\s\S]*?using \(public\.app_row_is_writable\(user_id, organization_id\)\)\s+with check \(public\.app_row_is_writable\(user_id, organization_id\)\)/,
    );
  });

  it('gives council costs their own workload and keeps the ones before it', () => {
    const workloads = (sql: string) =>
      [...(/workload = any \(array\[([^\]]+)\]/.exec(sql)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map(
        (match) => match[1],
      );
    const before = ['chat', 'work', 'research', 'code', 'browser'];
    expect(workloads(migration)).toEqual([...before, 'council']);
    expect(workloads(reversal)).toEqual(before);
    expect(reversal.indexOf("set workload = 'chat' where workload = 'council'")).toBeLessThan(
      reversal.indexOf('add constraint provider_cost_events_workload_check'),
    );
  });

  it('is reversed table by table', () => {
    for (const table of TABLES) {
      expect(reversal).toContain(`drop table if exists public.${table};`);
    }
    expect(reversal).toContain("where filename = '0489_council.sql'");
  });
});
