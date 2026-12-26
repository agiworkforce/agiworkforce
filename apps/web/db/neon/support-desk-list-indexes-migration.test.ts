import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { FEEDBACK_IS_REPORT_SQL } from '@/lib/support/feedback-report';

const read = (file: string) => readFileSync(resolve(import.meta.dirname, file), 'utf8');
const MIGRATION = '0489_support_desk_list_indexes.sql';
const statements = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ');
const up = statements(read(MIGRATION));
const down = statements(read(`down/${MIGRATION.replace(/\.sql$/, '.down.sql')}`));

const created = [...up.matchAll(/create index if not exists (\w+)/g)].map((match) => match[1]);
const dropped = [...down.matchAll(/drop index if exists public\.(\w+)/g)].map((match) => match[1]);

describe('support desk list indexes migration', () => {
  it('only adds indexes, and the way down removes each one and its record', () => {
    expect(created).toEqual([
      'feedback_reports_recent',
      'feedback_support_ticket',
      'support_conversations_recent',
    ]);
    expect(up).not.toMatch(/\b(alter|update|delete|insert|drop|grant|policy)\b/i);
    expect([...dropped].sort()).toEqual([...created].sort());
    expect(down).toContain(`where filename = '${MIGRATION}'`);
  });

  it('indexes the predicate the reports list is read with, or the planner cannot use it', () => {
    const bare = (sql: string) => sql.replace(/f\./g, '').replace(/\s/g, '');
    const predicate = /feedback_reports_recent .*? where (.*?);/.exec(up)?.[1];
    expect(bare(predicate ?? '')).toBe(bare(FEEDBACK_IS_REPORT_SQL));
  });
});
