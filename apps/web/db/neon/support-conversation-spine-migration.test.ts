import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  SUPPORT_CASE_CATEGORIES,
  SUPPORT_CLIENT_ID_PATTERN,
  SUPPORT_CONVERSATION_RESOLUTIONS,
  SUPPORT_CONVERSATION_STORED_STATUSES,
  SUPPORT_ESCALATION_REASONS,
  SUPPORT_EVENT_TYPE_PATTERN,
  SUPPORT_FEEDBACK_KINDS,
  SUPPORT_HANDLERS,
  SUPPORT_MESSAGE_AUTHORS,
  SUPPORT_PRODUCT_SURFACES,
  SUPPORT_REFUND_REQUESTED_VIA,
  SUPPORT_REVIEW_KINDS,
  SUPPORT_TOOL_RUN_ACTORS,
  SUPPORT_TOOL_RUN_KINDS,
  SUPPORT_TOOL_RUN_STATUSES,
  SUPPORT_WAITING_ON,
  TICKET_STATUSES,
} from '@agiworkforce/cloud-contracts/support';

const read = (file: string) => readFileSync(resolve(import.meta.dirname, file), 'utf8');
const MIGRATION = '0476_support_conversation_spine.sql';
const migration = read(MIGRATION);
const reversal = read(`down/${MIGRATION.replace(/\.sql$/, '.down.sql')}`);
const code = (sql: string) => sql.replace(/--[^\n]*/g, '');
const up = code(migration);
const down = code(reversal);

/** The quoted values of the `in (...)` list that follows `anchor`. */
function checkList(sql: string, anchor: string): string[] {
  const at = sql.indexOf(anchor);
  expect(at, `anchor ${anchor}`).toBeGreaterThanOrEqual(0);
  const open = sql.indexOf(' in (', at);
  const close = sql.indexOf(')', open);
  return [...sql.slice(open, close).matchAll(/'([^']+)'/g)].map((m) => m[1]!);
}

describe('support conversation spine migration (D-2026-12-13-01 to -03)', () => {
  it('is marked as not yet applied outside the local clone', () => {
    expect(migration).toContain('NOT YET APPLIED');
  });

  it('keeps the contract vocabularies equal to the check constraints', () => {
    const pairs: [string, readonly string[]][] = [
      ['add constraint support_conversations_handler_check', SUPPORT_HANDLERS],
      [
        'add constraint support_handoff_sessions_status_check',
        SUPPORT_CONVERSATION_STORED_STATUSES,
      ],
      ['add constraint support_handoff_messages_author_check', SUPPORT_MESSAGE_AUTHORS],
      ['add constraint support_tickets_status_check', TICKET_STATUSES],
      [
        'add constraint support_tickets_category_check',
        SUPPORT_CASE_CATEGORIES.filter((category) => category !== 'accessibility'),
      ],
      ['add constraint support_tickets_product_surface_check', SUPPORT_PRODUCT_SURFACES],
      ['add constraint support_tickets_escalation_reason_check', SUPPORT_ESCALATION_REASONS],
      ['add constraint support_tickets_waiting_on_check', SUPPORT_WAITING_ON],
      ['add constraint billing_refund_requests_requested_via_check', SUPPORT_REFUND_REQUESTED_VIA],
      ["kind text not null check (kind in ('answer'", SUPPORT_FEEDBACK_KINDS],
      ["actor_kind text not null check (actor_kind in ('ai'", SUPPORT_TOOL_RUN_ACTORS],
      ["kind text not null check (kind in ('read'", SUPPORT_TOOL_RUN_KINDS],
      ["status text not null check (status in ('pending', 'succeeded'", SUPPORT_TOOL_RUN_STATUSES],
    ];
    for (const [anchor, vocabulary] of pairs) {
      expect(new Set(checkList(up, anchor)), anchor).toEqual(new Set(vocabulary));
    }
    const resolutionAt = up.indexOf('add constraint support_conversations_resolution_check');
    expect(new Set(checkList(up.slice(resolutionAt), 'resolution in'))).toEqual(
      new Set(SUPPORT_CONVERSATION_RESOLUTIONS),
    );
  });

  it('uses the same id and event patterns as the contract', () => {
    expect(up).toContain(`client_message_id ~ '${SUPPORT_CLIENT_ID_PATTERN.source}'`);
    expect(up).toContain(`event_type ~ '${SUPPORT_EVENT_TYPE_PATTERN.source}'`);
  });

  it('allocates seq from the conversation row and makes a retried send one message', () => {
    expect(up).toContain('add column if not exists message_seq bigint not null default 0');
    expect(up).toMatch(
      /create unique index if not exists support_messages_one_per_client_id\s+on public\.support_handoff_messages \(session_id, client_message_id\)\s+where client_message_id is not null/,
    );
  });

  it('holds one case per conversation and keeps the conversation while a case holds it', () => {
    expect(up).toMatch(
      /create unique index if not exists support_tickets_one_per_conversation\s+on public\.support_tickets \(handoff_session_id\)/,
    );
    expect(up).toMatch(
      /foreign key \(handoff_session_id\) references public\.support_handoff_sessions\(id\)\s+on delete restrict/,
    );
  });

  it('attributes every specialist message and keeps events system-authored', () => {
    expect(up).toContain("check (author <> 'agent' or author_user_id is not null)");
    expect(up).toContain("(kind = 'event' and author = 'system'");
  });

  it('keeps internal notes and staff records out of the customer thread by construction', () => {
    for (const table of [
      'support_ticket_notes',
      'support_ticket_events',
      'support_tool_runs',
      'support_feedback',
      'support_notifications',
    ]) {
      expect(up).toContain(`create table if not exists public.${table} (`);
      expect(up).toContain(`revoke all on public.${table} from public, app_rls;`);
      expect(up).toContain(`alter table public.${table} force row level security;`);
    }
    const thread = up.slice(up.indexOf('-- 2. The thread'), up.indexOf('-- 3. The case'));
    expect(thread).not.toMatch(/note/i);
  });

  it('is reversed table by table and retracts its ledger row in the same transaction', () => {
    expect(down.trim().startsWith('begin;')).toBe(true);
    expect(down.trim().endsWith('commit;')).toBe(true);
    expect(down).toContain(
      "delete from public.schema_migrations where filename = '0476_support_conversation_spine.sql';",
    );
    for (const table of [
      'support_notifications',
      'support_feedback',
      'support_tool_runs',
      'support_ticket_events',
      'support_ticket_notes',
    ]) {
      expect(down).toContain(`drop table if exists public.${table};`);
    }
    expect(down).toContain("check (author in ('user', 'agent', 'system'))");
    expect(down).toContain("check (status in ('open', 'in_progress', 'resolved', 'closed'))");
    expect(down).toMatch(/foreign key \(handoff_session_id\)[^;]+on delete set null/);
    expect(down).toContain('create index if not exists idx_support_tickets_handoff');
  });

  it('undoes the legacy backfill by the reference id 0476 derived, not by guesswork', () => {
    const derived = "'AGI-' || to_char(t.created_at at time zone 'UTC', 'YYYYMMDD') || '-'";
    expect(up).toContain(derived);
    expect(down.replace(/\s+/g, ' ')).toContain(derived.replace(/\s+/g, ' '));
    expect(down).toContain('upper(substr(md5(t.id::text), 1, 8))');
  });

  it('states what the reversal destroys', () => {
    expect(reversal).toContain('WHAT THIS COSTS');
    expect(reversal).toMatch(/assistant \('ai'\) message is deleted/);
  });
});

describe('support conversation follow-up migrations (0477 to 0479)', () => {
  const turns = code(read('0477_support_conversation_turns.sql'));
  const retention = code(read('0478_support_notification_preference_and_retention.sql'));
  const epoch = code(read('0479_support_conversation_access_epoch.sql'));

  it('makes a conversation start idempotent per owner', () => {
    expect(turns).toMatch(
      /create unique index if not exists support_conversations_one_per_client_id\s+on public\.support_handoff_sessions \(owner_session_key, client_conversation_id\)/,
    );
    expect(turns).toContain(`client_conversation_id ~ '${SUPPORT_CLIENT_ID_PATTERN.source}'`);
  });

  it('keeps the assistant turn lease all-or-nothing', () => {
    expect(turns).toContain('(ai_turn_token is null) = (ai_turn_started_at is null)');
    expect(turns).toContain('(ai_turn_token is null) = (ai_turn_through_seq is null)');
  });

  it('indexes only signed-out rows for the retention sweeps', () => {
    expect(retention).toMatch(
      /on public\.support_handoff_sessions \(last_activity_at\)\s+where owner_user_id is null/,
    );
    expect(retention).toMatch(
      /on public\.support_tickets \(closed_at\)\s+where user_id is null and closed_at is not null/,
    );
  });

  it('gives every conversation a revocable link epoch', () => {
    expect(epoch).toContain('add column if not exists access_epoch integer not null default 0');
    expect(epoch).toContain('check (access_epoch >= 0)');
    for (const file of [
      '0477_support_conversation_turns',
      '0478_support_notification_preference_and_retention',
      '0479_support_conversation_access_epoch',
    ]) {
      expect(read(`down/${file}.down.sql`)).toContain(`delete from public.schema_migrations`);
    }
  });
});

describe('support review queue migration (0480)', () => {
  const review = code(read('0480_support_review_items.sql'));

  it('keeps the queue staff-only and its kinds equal to the contract', () => {
    expect(review).toContain('revoke all on public.support_review_items from public, app_rls;');
    expect(review).toContain('alter table public.support_review_items force row level security;');
    expect(new Set(checkList(review, 'kind text not null check (kind in'))).toEqual(
      new Set(SUPPORT_REVIEW_KINDS),
    );
  });

  it('records each signal once and goes with its conversation', () => {
    expect(review).toMatch(
      /support_review_items_one_per_signal\s+on public\.support_review_items \(session_id, kind, coalesce\(message_seq, -1\), reason\)/,
    );
    expect(review).toMatch(/references public\.support_handoff_sessions\(id\) on delete cascade/);
    expect(read('down/0480_support_review_items.down.sql')).toContain(
      'drop table if exists public.support_review_items;',
    );
  });
});

describe('accessibility case category migration (0482)', () => {
  const file = '0482_support_accessibility_category.sql';
  const widened = code(read(file));
  const reverted = code(read(`down/${file.replace(/\.sql$/, '.down.sql')}`));

  it('is marked as not yet applied outside the local clone', () => {
    expect(read(file)).toContain('NOT YET APPLIED');
  });

  it('makes the newest category check equal to the contract, accessibility included', () => {
    expect(new Set(checkList(widened, 'add constraint support_tickets_category_check'))).toEqual(
      new Set(SUPPORT_CASE_CATEGORIES),
    );
    expect(SUPPORT_CASE_CATEGORIES).toContain('accessibility');
  });

  it('reverses to the 0476 list and moves accessibility cases to other first', () => {
    const updateAt = reverted.indexOf(
      "update public.support_tickets set category = 'other' where category = 'accessibility';",
    );
    const constraintAt = reverted.indexOf('add constraint support_tickets_category_check');
    expect(updateAt).toBeGreaterThanOrEqual(0);
    expect(updateAt).toBeLessThan(constraintAt);
    expect(new Set(checkList(reverted, 'add constraint support_tickets_category_check'))).toEqual(
      new Set(checkList(up, 'add constraint support_tickets_category_check')),
    );
    expect(reverted).toContain(`delete from public.schema_migrations where filename = '${file}';`);
  });
});

describe('support notifications update time migration (0483)', () => {
  const file = '0483_support_notifications_updated_at.sql';
  const added = code(read(file));
  const removed = code(read(`down/${file.replace(/\.sql$/, '.down.sql')}`));

  it('adds updated_at, fills it from what each row already records, and keeps it by trigger', () => {
    expect(read(file)).toContain('NOT YET APPLIED');
    expect(added).toContain('add column if not exists updated_at timestamptz');
    expect(added).toContain('set updated_at = coalesce(sent_at, created_at)');
    expect(added).toMatch(
      /create trigger set_support_notifications_updated_at\s+before update on public\.support_notifications\s+for each row execute function public\.set_row_updated_at\(\);/,
    );
  });

  it('reverses by dropping the trigger and the column and forgetting itself', () => {
    expect(removed).toContain(
      'drop trigger if exists set_support_notifications_updated_at on public.support_notifications;',
    );
    expect(removed).toContain('drop column if exists updated_at;');
    expect(removed).toContain(`delete from public.schema_migrations where filename = '${file}';`);
  });
});
