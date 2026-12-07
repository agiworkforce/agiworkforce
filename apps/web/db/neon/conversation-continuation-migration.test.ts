import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(join(__dirname, '0464_conversation_continuation.sql'), 'utf8');
const down = readFileSync(
  join(__dirname, 'down', '0464_conversation_continuation.down.sql'),
  'utf8',
);

describe('0464 conversation continuation', () => {
  it('adds the link, the summary and its trust flag to the conversation row', () => {
    expect(sql).toMatch(
      /add column if not exists continued_from_conversation_id uuid\s+references public\.web_conversations\(id\) on delete set null/,
    );
    expect(sql).toContain('add column if not exists continuation_summary text');
    expect(sql).toContain(
      'add column if not exists continuation_summary_untrusted boolean not null default false',
    );
  });

  it('bounds the summary above the summariser cap and refuses a self link', () => {
    expect(sql).toMatch(/char_length\(continuation_summary\) <= 4000/);
    expect(sql).toMatch(/continued_from_conversation_id is distinct from id/);
  });

  it('can be rerun: each constraint is dropped before it is added', () => {
    for (const name of [
      'web_conversations_continuation_summary_length',
      'web_conversations_continuation_not_self',
    ]) {
      expect(sql.indexOf(`drop constraint if exists ${name}`)).toBeLessThan(
        sql.indexOf(`add constraint ${name}`),
      );
    }
  });

  it('indexes only linked rows so a purge does not scan the table', () => {
    expect(sql).toMatch(
      /create index if not exists web_conversations_continued_from_idx[\s\S]*?where continued_from_conversation_id is not null;/,
    );
  });

  it('changes no grant or policy and backfills nothing', () => {
    const statements = sql.replace(/--.*$/gm, '');
    expect(statements).not.toMatch(/\bgrant\b|\bpolicy\b|^\s*update\b/im);
  });

  it('reverses the index, both constraints and all three columns', () => {
    expect(down).toContain('drop index if exists public.web_conversations_continued_from_idx;');
    expect(down).toContain('drop constraint if exists web_conversations_continuation_not_self');
    expect(down).toContain(
      'drop constraint if exists web_conversations_continuation_summary_length',
    );
    expect(down).toMatch(
      /drop column if exists continuation_summary_untrusted,\s+drop column if exists continuation_summary,\s+drop column if exists continued_from_conversation_id;/,
    );
    expect(down).toContain("filename = '0464_conversation_continuation.sql'");
  });
});
