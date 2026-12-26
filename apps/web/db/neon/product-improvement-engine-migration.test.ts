import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  IMPROVEMENT_APPROVAL_ACTIONS,
  IMPROVEMENT_APPROVAL_STATES,
  IMPROVEMENT_CHECK_STATES,
  IMPROVEMENT_DEPLOYMENT_STATES,
  IMPROVEMENT_FIX_STATES,
  IMPROVEMENT_HISTORY_KINDS,
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_ISSUE_STATUSES,
  IMPROVEMENT_RELEASE_STATES,
  IMPROVEMENT_REPORT_STATES,
  IMPROVEMENT_SEVERITIES,
  IMPROVEMENT_STEP_STATES,
  IMPROVEMENT_SURFACES,
  IMPROVEMENT_TASK_KINDS,
  IMPROVEMENT_TASK_STATES,
  IMPROVEMENT_VERDICTS,
} from '@agiworkforce/cloud-contracts/improvement';

const read = (file: string) => readFileSync(resolve(import.meta.dirname, file), 'utf8');
const migration = read('0490_product_improvement_engine.sql').replace(/--[^\n]*/g, '');

/** The body of one `create table`, so a column is read in its own table. */
function table(name: string): string {
  const start = migration.indexOf(`create table if not exists public.${name} (`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  return migration.slice(start, migration.indexOf('\n);', start));
}

/** The values the first check on `column` admits. */
function admitted(name: string, column: string): string[] {
  const body = table(name);
  const line = body.search(new RegExp(`\\n\\s+${column} `));
  expect(line, `${name}.${column}`).toBeGreaterThanOrEqual(0);
  const open = body.indexOf(' in (', line);
  return [...body.slice(open, body.indexOf(')', open)).matchAll(/'([^']+)'/g)].map((m) => m[1]!);
}

const TABLES = [...migration.matchAll(/create table if not exists public\.(\w+)/g)].map(
  (match) => match[1]!,
);

describe('0490 product improvement engine', () => {
  it.each([
    ['improvement_issues', 'kind', IMPROVEMENT_ISSUE_KINDS],
    ['improvement_issues', 'severity', IMPROVEMENT_SEVERITIES],
    ['improvement_issues', 'status', IMPROVEMENT_ISSUE_STATUSES],
    ['improvement_reports', 'state', IMPROVEMENT_REPORT_STATES],
    ['improvement_reports', 'surface', IMPROVEMENT_SURFACES],
    ['improvement_reports', 'verdict', IMPROVEMENT_VERDICTS],
    ['improvement_tasks', 'kind', IMPROVEMENT_TASK_KINDS],
    ['improvement_tasks', 'state', IMPROVEMENT_TASK_STATES],
    ['improvement_task_steps', 'state', IMPROVEMENT_STEP_STATES],
    ['improvement_fixes', 'state', IMPROVEMENT_FIX_STATES],
    ['improvement_fixes', 'checks', IMPROVEMENT_CHECK_STATES],
    ['improvement_fix_releases', 'surface', IMPROVEMENT_SURFACES],
    ['improvement_fix_releases', 'state', IMPROVEMENT_RELEASE_STATES],
    ['improvement_deployments', 'state', IMPROVEMENT_DEPLOYMENT_STATES],
    ['improvement_approvals', 'action', IMPROVEMENT_APPROVAL_ACTIONS],
    ['improvement_approvals', 'state', IMPROVEMENT_APPROVAL_STATES],
    ['improvement_history', 'kind', IMPROVEMENT_HISTORY_KINDS],
  ] as const)('%s.%s admits exactly what the contract names', (name, column, values) => {
    expect(admitted(name, column).sort()).toEqual([...values].sort());
  });

  it('gives no table to a user session', () => {
    expect(TABLES).toHaveLength(13);
    for (const name of TABLES) {
      expect(migration).toContain(`revoke all on public.${name} from public, app_rls;`);
      expect(migration).toContain(`alter table public.${name} enable row level security;`);
      expect(migration).toContain(`alter table public.${name} force row level security;`);
    }
  });

  it('keeps the words of a person in their own row, which the report goes with', () => {
    const reports = table('improvement_reports');
    expect(reports).toMatch(/feedback_id uuid references public\.feedback\(id\) on delete cascade/);
    expect(reports).toMatch(
      /ticket_id uuid references public\.support_tickets\(id\) on delete cascade/,
    );
    expect(reports).not.toMatch(/\n\s+(user_id|email|message|body) /);
  });
});
