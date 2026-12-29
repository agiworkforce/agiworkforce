import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

const timestampSchema = z
  .union([z.string().min(1), z.date()])
  .transform((value) => (value instanceof Date ? value.toISOString() : value));
const nullableTimestampSchema = timestampSchema.nullable();

const productAnalyticsEventExportSchema = z.object({
  event_name: z.string(),
  surface: z.string(),
  outcome: z.string().nullable(),
  properties: z.unknown(),
  client_device_class: z.string().nullable(),
  client_os: z.string().nullable(),
  occurred_at: timestampSchema,
});

const supportHandoffSessionExportSchema = z.object({
  id: z.string(),
  reference_id: z.string(),
  surface: z.string(),
  // Null for a conversation started after 0477 that never asked for a person.
  reason: z.string().nullable(),
  status: z.string(),
  handler: z.string(),
  title: z.string().nullable(),
  resolution: z.string().nullable(),
  contact_email: z.string().nullable(),
  summary: z.string(),
  transcript: z.unknown(),
  attempted_actions: z.unknown(),
  citations: z.unknown(),
  account_context: z.unknown(),
  page_path: z.string().nullable(),
  locale: z.string().nullable(),
  wait_expires_at: nullableTimestampSchema,
  connected_at: nullableTimestampSchema,
  last_activity_at: timestampSchema,
  closed_at: nullableTimestampSchema,
  email_sent_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

/** The thread as the customer saw it; a specialist appears by first name only. */
const supportConversationMessageExportSchema = z.object({
  conversation_id: z.string(),
  seq: z.coerce.number(),
  author: z.string(),
  kind: z.string(),
  event_type: z.string().nullable(),
  author_display_name: z.string().nullable(),
  body: z.string(),
  payload: z.unknown(),
  created_at: timestampSchema,
});

const supportFeedbackExportSchema = z.object({
  conversation_id: z.string(),
  kind: z.string(),
  message_seq: z.coerce.number().nullable(),
  helpful: z.boolean().nullable(),
  rating: z.coerce.number().nullable(),
  comment: z.string().nullable(),
  created_at: timestampSchema,
});

const authenticationAttemptExportSchema = z.object({
  id: z.string(),
  surface: z.string(),
  outcome: z.string(),
  failure_reason: z.string().nullable(),
  provider: z.string().nullable(),
  region: z.string().nullable(),
  occurred_at: timestampSchema,
});

const mobileIapTransactionExportSchema = z.object({
  id: z.string(),
  platform: z.string(),
  product_key: z.string(),
  product_id: z.string(),
  product_kind: z.string(),
  store_transaction_id: z.string(),
  original_transaction_id: z.string().nullable(),
  plan_tier: z.string().nullable(),
  units_granted: z.number().int(),
  intended_amount_cents: z.number().int(),
  refunded_amount_cents: z.number().int(),
  status: z.string(),
  environment: z.string().nullable(),
  purchased_at: nullableTimestampSchema,
  expires_at: nullableTimestampSchema,
  processed_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const mobileIapAccountExportSchema = z.object({
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const mobileAppTransactionExportSchema = z.object({
  app_transaction_id: z.string(),
  environment: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const earlyAccessMembershipExportSchema = z.object({
  source: z.string(),
  enrolled_at: timestampSchema,
  expires_at: timestampSchema,
  revoked_at: nullableTimestampSchema,
});

const RESTRICTED_USER_EXPORT_SPECS = [
  {
    section: 'product_analytics_events',
    sql: `select event_name, surface, outcome, properties, client_device_class, client_os,
                 occurred_at
          from public.product_analytics_events
          where user_id = $1
          order by occurred_at desc
          limit 1000`,
    schema: productAnalyticsEventExportSchema,
    rowLimit: 1000,
  },
  {
    section: 'support_handoff_sessions',
    sql: `select id, reference_id, surface, reason, status, handler, title, resolution,
                 contact_email, summary,
                 transcript, attempted_actions, citations, account_context, page_path,
                 locale, wait_expires_at, connected_at, last_activity_at, closed_at,
                 email_sent_at, created_at, updated_at
          from public.support_handoff_sessions
          where owner_user_id = $1
          order by created_at asc`,
    schema: supportHandoffSessionExportSchema,
  },
  // Internal notes, case history, the assistant's tool runs and outbound
  // notifications are staff records about the case, not exported.
  {
    section: 'support_conversation_messages',
    sql: `select m.session_id as conversation_id, m.seq, m.author, m.kind, m.event_type,
                 m.author_display_name, m.body, m.payload, m.created_at
          from public.support_handoff_messages m
          join public.support_handoff_sessions s on s.id = m.session_id
          where s.owner_user_id = $1
          order by m.session_id, m.seq asc`,
    schema: supportConversationMessageExportSchema,
  },
  {
    section: 'support_feedback',
    sql: `select f.session_id as conversation_id, f.kind, f.message_seq, f.helpful, f.rating,
                 f.comment, f.created_at
          from public.support_feedback f
          join public.support_handoff_sessions s on s.id = f.session_id
          where s.owner_user_id = $1
          order by f.created_at asc`,
    schema: supportFeedbackExportSchema,
  },
  {
    section: 'authentication_attempts',
    sql: `select id, surface, outcome, failure_reason, provider, region, occurred_at
          from public.authentication_attempts
          where user_id = $1
          order by occurred_at desc
          limit 1000`,
    schema: authenticationAttemptExportSchema,
    rowLimit: 1000,
  },
  // purchase_token_hash and app_account_token are withheld: one proves a store
  // purchase and the other binds new purchases to this account.
  {
    section: 'mobile_iap_transactions',
    sql: `select id, platform, product_key, product_id, product_kind, store_transaction_id,
                 original_transaction_id, plan_tier, units_granted, intended_amount_cents,
                 refunded_amount_cents, status, environment, purchased_at, expires_at,
                 processed_at, created_at, updated_at
          from public.mobile_iap_transactions
          where user_id = $1
          order by created_at asc`,
    schema: mobileIapTransactionExportSchema,
  },
  {
    section: 'mobile_iap_accounts',
    sql: `select created_at, updated_at
          from public.mobile_iap_accounts
          where user_id = $1`,
    schema: mobileIapAccountExportSchema,
  },
  {
    section: 'mobile_app_transactions',
    sql: `select app_transaction_id, environment, created_at, updated_at
          from public.mobile_app_transactions
          where user_id = $1
          order by created_at asc`,
    schema: mobileAppTransactionExportSchema,
  },
  // code_id is withheld: it names an invite code the operator issued, not
  // anything the subject supplied.
  {
    section: 'early_access_membership',
    sql: `select source, enrolled_at, expires_at, revoked_at
          from public.early_access_cohort_members
          where user_id = $1`,
    schema: earlyAccessMembershipExportSchema,
  },
] as const;

export const RESTRICTED_USER_EXPORT_SECTIONS = RESTRICTED_USER_EXPORT_SPECS.map(
  ({ section }) => section,
);

export interface RestrictedUserExportResult {
  section: (typeof RESTRICTED_USER_EXPORT_SECTIONS)[number];
  rows: unknown[];
  skippedRows: number;
  rowLimit?: number;
  truncated: boolean;
  error?: unknown;
}

export async function readRestrictedUserExportSections(
  db: DatabaseAdapter,
  userId: string,
): Promise<RestrictedUserExportResult[]> {
  const results: RestrictedUserExportResult[] = [];

  // These tables deny app_rls by design. Keep their service-role access fixed to
  // reviewed columns and the authenticated owner's identifier.
  for (const spec of RESTRICTED_USER_EXPORT_SPECS) {
    try {
      const rawRows = await db.query(spec.sql, [userId]);
      const rows: unknown[] = [];
      let skippedRows = 0;

      for (const row of rawRows) {
        const parsed = spec.schema.safeParse(row);
        if (parsed.success) rows.push(parsed.data);
        else skippedRows += 1;
      }

      results.push({
        section: spec.section,
        rows,
        skippedRows,
        ...('rowLimit' in spec ? { rowLimit: spec.rowLimit } : {}),
        truncated: 'rowLimit' in spec && rawRows.length >= spec.rowLimit,
      });
    } catch (error) {
      results.push({
        section: spec.section,
        rows: [],
        skippedRows: 0,
        ...('rowLimit' in spec ? { rowLimit: spec.rowLimit } : {}),
        truncated: false,
        error,
      });
    }
  }

  return results;
}
