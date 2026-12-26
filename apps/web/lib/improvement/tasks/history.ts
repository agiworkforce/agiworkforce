import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { HISTORY_ENTRIES_MAX, HISTORY_ENTRY_CHARS } from './limits';
import { safeText } from './safe-text';

interface AttemptRow {
  kind: string;
  state: string;
  attempt: number;
  failure_reason: string | null;
  result: Record<string, unknown> | null;
}

interface RefusalRow {
  action: string;
  note: string | null;
}

function textOf(result: Record<string, unknown> | null, key: string): string {
  const value = result?.[key];
  return typeof value === 'string' ? value : '';
}

function describeAttempt(row: AttemptRow): string {
  const parts = [`${row.kind === 'fix' ? 'Fix' : 'Investigation'} ${row.attempt} ${row.state}.`];
  if (row.failure_reason) parts.push(row.failure_reason);
  const cause = textOf(row.result, 'rootCause');
  if (cause) parts.push(`Cause: ${cause}`);
  const change = textOf(row.result, 'proposedChange') || textOf(row.result, 'summary');
  if (change) parts.push(`Change: ${change}`);
  const plan = textOf(row.result, 'testPlan');
  if (plan) parts.push(`Test plan: ${plan}`);
  return safeText(parts.join(' '), HISTORY_ENTRY_CHARS);
}

/**
 * What earlier work on a problem found and why it stopped, newest first, so a new attempt
 * does not repeat it. It holds engineering text only: agents never see what a customer
 * wrote.
 */
export async function attemptHistory(tx: DatabaseAdapter, issueId: string): Promise<string[]> {
  const attempts = await tx.query<AttemptRow>(
    `select kind, state, attempt, failure_reason, result from public.improvement_tasks
      where issue_id = $1::uuid and state in ('succeeded', 'failed', 'blocked', 'cancelled')
      order by finished_at desc, id limit $2`,
    [issueId, HISTORY_ENTRIES_MAX],
  );
  const refusals = await tx.query<RefusalRow>(
    `select action, note from public.improvement_approvals
      where issue_id = $1::uuid and state = 'rejected' and note is not null
      order by decided_at desc, id limit 3`,
    [issueId],
  );
  return [
    ...refusals.map((row) =>
      safeText(
        `A person refused the ${row.action === 'merge' ? 'change' : 'start of the fix'}: ${row.note}`,
        HISTORY_ENTRY_CHARS,
      ),
    ),
    ...attempts.map(describeAttempt),
  ].slice(0, HISTORY_ENTRIES_MAX);
}
