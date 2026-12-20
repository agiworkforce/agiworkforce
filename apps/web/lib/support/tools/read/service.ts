import 'server-only';

import { z } from 'zod';

import { readServiceNotices } from '@/lib/server/service-notices';
import {
  SUPPORT_TOOL_MAX_ROWS,
  type SupportToolContext,
  type SupportToolDefinition,
  type SupportToolOutcome,
  type SupportToolRow,
} from '../types';
import { requireAccount } from './subject-account';

const NoInputSchema = z.object({}).strict();
type NoInput = z.infer<typeof NoInputSchema>;

function isoOrNull(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const serviceStatusTool: SupportToolDefinition<NoInput> = {
  name: 'service.status',
  kind: 'read',
  description:
    'Open incidents and scheduled maintenance affecting the product or billing, as published on the status notices. Use when something is down, slow or failing for several people. Works without sign-in.',
  input: NoInputSchema,
  needsAccount: false,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const notices = await readServiceNotices(context.now);
    const rows: SupportToolRow[] = notices.slice(0, SUPPORT_TOOL_MAX_ROWS).map((notice) => ({
      kind: notice.kind,
      severity: notice.tone,
      scope: notice.scope,
      message: notice.message,
      link: notice.href,
    }));
    const incidents = notices.filter((notice) => notice.kind === 'incident').length;
    return {
      status: 'succeeded',
      summary:
        notices.length === 0
          ? 'Read the status notices: no incident or maintenance is published.'
          : `Read the status notices: ${incidents} incident${incidents === 1 ? '' : 's'} and ${notices.length - incidents} maintenance notice${notices.length - incidents === 1 ? '' : 's'}.`,
      findings: { open_incidents: incidents, notices: rows },
    };
  },
};

/** Request states that ended without an answer the customer received. */
const UNSUCCESSFUL_REQUEST_STATES = ['released', 'outcome_unknown', 'declined'] as const;

export const diagnosticsRecentErrorsTool: SupportToolDefinition<NoInput> = {
  name: 'diagnostics.recent_errors',
  kind: 'read',
  description:
    "The customer's most recent model requests that did not complete (declined by a limit, released after a provider failure, or ending in an unknown state): when, which model, the state and the error code. Use for 'chat keeps failing' or 'the model stopped answering' questions.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const [counts] = await context.db.query<{ total: string | number; failed: string | number }>(
      `select count(*) as total,
              count(*) filter (where status = any($2::text[]) or final_error_code is not null) as failed
         from (select status, final_error_code from public.managed_usage_requests
                where user_id = $1 order by created_at desc limit 50) recent`,
      [userId, UNSUCCESSFUL_REQUEST_STATES],
    );
    const rows = await context.db.query<{
      created_at: string | Date;
      model: string;
      status: string;
      final_error_code: string | null;
    }>(
      `select created_at, model, status, final_error_code
         from public.managed_usage_requests
        where user_id = $1
          and (status = any($2::text[]) or final_error_code is not null)
        order by created_at desc
        limit ${SUPPORT_TOOL_MAX_ROWS}`,
      [userId, UNSUCCESSFUL_REQUEST_STATES],
    );
    const errors: SupportToolRow[] = rows.map((row) => ({
      at: isoOrNull(row.created_at),
      model: row.model,
      state: row.status,
      error_code: row.final_error_code,
    }));
    const total = Number(counts?.total ?? 0);
    const failed = Number(counts?.failed ?? 0);
    return {
      status: 'succeeded',
      summary: `Read recent model requests: ${failed} of the last ${total} did not complete.`,
      findings: { recent_requests: total, recent_unsuccessful: failed, errors },
    };
  },
};

export const priorConversationsTool: SupportToolDefinition<NoInput> = {
  name: 'support.prior_conversations',
  kind: 'read',
  description:
    "The customer's earlier support conversations (not this one): when, title, the case status and category if a person was involved, and how each ended. Use to avoid asking again for what the customer already told support.",
  input: NoInputSchema,
  needsAccount: true,
  async run(context: SupportToolContext): Promise<SupportToolOutcome> {
    const userId = requireAccount(context);
    const rows = await context.db.query<{
      created_at: string | Date;
      title: string | null;
      handler: string;
      resolution: string | null;
      case_status: string | null;
      category: string | null;
    }>(
      `select session.created_at, session.title, session.handler, session.resolution,
              ticket.status as case_status, ticket.category
         from public.support_handoff_sessions session
         left join public.support_tickets ticket on ticket.handoff_session_id = session.id
        where session.owner_user_id = $1 and session.id <> $2
        order by session.last_activity_at desc
        limit ${SUPPORT_TOOL_MAX_ROWS}`,
      [userId, context.subject.conversationId],
    );
    const conversations: SupportToolRow[] = rows.map((row) => ({
      started_at: isoOrNull(row.created_at),
      title: row.title,
      case_status: row.case_status,
      category: row.category,
      ended: row.resolution,
    }));
    const openCases = rows.filter(
      (row) => row.case_status !== null && !['resolved', 'closed'].includes(row.case_status),
    ).length;
    return {
      status: 'succeeded',
      summary: `Read ${rows.length} earlier support conversation${rows.length === 1 ? '' : 's'}; ${openCases} with an open case.`,
      findings: { earlier_conversations: rows.length, open_cases: openCases, conversations },
    };
  },
};
