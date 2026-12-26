import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { FEEDBACK_IS_REPORT_SQL } from '@/lib/support/feedback-report';

const read = (file: string) => readFileSync(resolve(import.meta.dirname, file), 'utf8');
const statements = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ');
const FEEDBACK = '0489_support_desk_list_indexes.sql';
const CONVERSATIONS = '0490_support_conversation_list_index.sql';

describe('support desk list indexes migrations', () => {
  it.each([
    [FEEDBACK, 'feedback', ['feedback_reports_recent', 'feedback_support_ticket']],
    [CONVERSATIONS, 'support_handoff_sessions', ['support_conversations_recent']],
  ])('%s only adds indexes on %s, and its way down removes them', (file, table, indexes) => {
    const up = statements(read(file));
    const down = statements(read(`down/${file.replace(/\.sql$/, '.down.sql')}`));
    const created = [...up.matchAll(/create index if not exists (\w+) on public\.(\w+)/g)];
    const dropped = [...down.matchAll(/drop index if exists public\.(\w+)/g)];
    expect(created.map((match) => match[1])).toEqual(indexes);
    // One table a file: a build holds that table's writes back until its file commits.
    expect(new Set(created.map((match) => match[2]))).toEqual(new Set([table]));
    expect(up).not.toMatch(/\b(alter|update|delete|insert|drop|grant|policy)\b/i);
    expect(dropped.map((match) => match[1]).sort()).toEqual([...indexes].sort());
    expect(down).toContain(`where filename = '${file}'`);
  });

  it('indexes the predicate the reports list is read with, or the planner cannot use it', () => {
    const bare = (sql: string) => sql.replace(/f\./g, '').replace(/\s/g, '');
    const predicate = /feedback_reports_recent .*? where (.*?);/.exec(
      statements(read(FEEDBACK)),
    )?.[1];
    expect(bare(predicate ?? '')).toBe(bare(FEEDBACK_IS_REPORT_SQL));
  });
});
