import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { creditsFromCents, creditsFromMicrousd } from '@agiworkforce/types';
import { usageSubjectLabel } from '@/lib/billing/usage-labels';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function parsePositiveInt(raw: string | null, fallback: number, max?: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return max !== undefined ? Math.min(parsed, max) : parsed;
}

// `allocation` and `reset` are bookkeeping written by every renewal and reset
// tick, not something the user did or paid for, so the ledger leaves them out.
const USER_FACING_TRANSACTION_TYPES = ['purchase', 'adjustment', 'refund', 'bonus', 'deduction'];
const TRANSACTION_TYPE_IN_LIST = USER_FACING_TRANSACTION_TYPES.map((t) => `'${t}'`).join(', ');

/**
 * An `adjustment` row is also how a plan's allowance is corrected (an upgrade's
 * extra allocation, an operator's reconcile), and a `refund` row is also how a
 * refunded plan's allowance is revoked, and the plan's allowance is never stated
 * in credits (D-2026-12-01-09). Only the postings that move bought or given
 * credits carry one of these keys, so a row without one stays out.
 */
const BOUGHT_OR_GIVEN_ADJUSTMENT_KEYS = [
  'bonus_credit_event',
  'purchased_credit_event',
  'dispute_id',
] as const;
const BOUGHT_OR_GIVEN_ADJUSTMENT = `(${BOUGHT_OR_GIVEN_ADJUSTMENT_KEYS.map(
  (key) => `metadata->>'${key}' is not null`,
).join(' or ')})`;

/**
 * A restoration records no purchased share of its own, so a restoration row is
 * given the share its dispute's revocation recorded, and the two entries net.
 */
const REVOKED_SHARE_PATCH = `jsonb_build_object('revoked_top_up_microusd', (
                    select revoked.metadata->>'top_up_microusd'
                      from public.credit_transactions revoked
                     where revoked.user_id = credit_transactions.user_id
                       and revoked.transaction_type = 'adjustment'
                       and revoked.description like 'Dispute revocation %'
                       and revoked.metadata->>'dispute_id' = credit_transactions.metadata->>'dispute_id'
                     limit 1))`;
const DISPUTE_SHARE_METADATA = `case
                  when transaction_type = 'adjustment' and description like 'Dispute restoration %'
                  then ${mergeJsonbObjectSql('metadata', REVOKED_SHARE_PATCH)}
                  else metadata
                end`;

/**
 * The list is the history of bought and given credits (owner decision
 * 2026-12-02): spending the plan paid for, and the revocation of a plan's
 * allowance after a refund, are not credits and would state the plan's
 * allowance in them. Admission marks every request that credits paid for,
 * an account with no plan allowance included.
 */
const CREDITS_ONLY = `and (transaction_type <> 'deduction' or metadata->>'is_overage' = 'true')
           and (transaction_type <> 'refund' or metadata->>'top_up_refund' = 'true')
           and (transaction_type <> 'adjustment' or ${BOUGHT_OR_GIVEN_ADJUSTMENT})`;

interface CreditHistoryRow {
  id: string;
  transaction_type: string;
  amount_cents: number;
  /** Exact amount, when every grouped row carries one; pg returns bigint as text. */
  amount_microusd?: number | string | null;
  description: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

const RESERVATION_DESCRIPTION_PREFIX = 'Managed usage reservation: ';
const RELEASE_DESCRIPTION = 'Managed usage reservation release';
const RECONCILIATION_DESCRIPTION = 'Managed usage actual-cost reconciliation';
const USAGE_LABEL_PREFIX = 'Usage: ';
const USAGE_ADJUSTMENT_LABEL = 'Usage adjustment';
const USAGE_LABEL = 'Usage';
const USAGE_RETURNED_LABEL = 'Usage credits returned';
const CREDIT_CHANGE_LABEL = 'Credit balance change';
const ROUTE_ID_SEPARATOR = '/';

/**
 * The ledger names a debit by the route it reserved against, which is the
 * company's routing detail. A user sees the model they used and its official
 * price in credits, never which host served it or what that host charged.
 */
function usageLabelForRow(row: CreditHistoryRow): string {
  const description = row.description;
  if (description === RECONCILIATION_DESCRIPTION) return USAGE_ADJUSTMENT_LABEL;
  if (description === RELEASE_DESCRIPTION) return USAGE_RETURNED_LABEL;
  if (!description?.startsWith(RESERVATION_DESCRIPTION_PREFIX)) return USAGE_LABEL;
  const routeId = description.slice(RESERVATION_DESCRIPTION_PREFIX.length);
  const separatorIndex = routeId.indexOf(ROUTE_ID_SEPARATOR);
  const modelId = separatorIndex >= 0 ? routeId.slice(separatorIndex + 1) : routeId;
  return `${USAGE_LABEL_PREFIX}${usageSubjectLabel(modelId)}`;
}

const BONUS_SOURCE_LINES: ReadonlyArray<readonly [string, string]> = [
  ['Referral bonus credits for joining', 'Bonus credits for joining through a referral'],
  ['Referral bonus credits for inviting', 'Bonus credits for inviting a friend'],
];

/**
 * The posting's direction, from the exact micro-dollar amount when the row has
 * one: the cents mirror rounds a sub-cent posting to zero.
 */
function signedAmount(row: CreditHistoryRow): number {
  const exact =
    row.amount_microusd === null || row.amount_microusd === undefined
      ? Number.NaN
      : Number(row.amount_microusd);
  return Number.isFinite(exact) ? exact : row.amount_cents;
}

function startsWithEvent(event: string | null, prefix: string): boolean {
  return event !== null && event.startsWith(prefix);
}

/**
 * One plain line for what happened. `description` is the ledger's own text:
 * it can carry a store receipt, a dispute id or an operator's note, so it is
 * never what the user reads.
 */
function adjustmentLine(row: CreditHistoryRow): string {
  const bonusEvent = readMetadataString(row, 'bonus_credit_event');
  const purchasedEvent = readMetadataString(row, 'purchased_credit_event');
  if (readMetadataString(row, 'dispute_id')) {
    return signedAmount(row) < 0
      ? 'Credits removed after a payment dispute'
      : 'Credits restored after a payment dispute';
  }
  if (startsWithEvent(bonusEvent, 'revoke:')) return 'Bonus credits removed';
  if (startsWithEvent(bonusEvent, 'expire:')) return 'Bonus credits expired';
  if (startsWithEvent(purchasedEvent, 'expire:')) return 'Purchased credits expired';
  if (purchasedEvent) {
    return signedAmount(row) < 0
      ? 'Purchased credits moved to the next billing period'
      : 'Purchased credits carried over from the previous billing period';
  }
  return CREDIT_CHANGE_LABEL;
}

function labelForRow(row: CreditHistoryRow): string {
  switch (row.transaction_type) {
    case 'deduction':
      return usageLabelForRow(row);
    case 'purchase':
      return /refund reversed/i.test(row.description ?? '')
        ? 'Credits restored after a store refund was reversed'
        : 'Credits purchased';
    case 'refund':
      return 'Credits removed after a refund';
    case 'bonus':
      return (
        BONUS_SOURCE_LINES.find(([source]) => row.description?.startsWith(source))?.[1] ??
        'Bonus credits added'
      );
    case 'adjustment':
      return adjustmentLine(row);
    default:
      return CREDIT_CHANGE_LABEL;
  }
}

/**
 * A deduction's stored amount is the change to used credit, so a positive one
 * is spending and a negative one is a release that gives credit back. Every
 * other type already stores the change to the balance.
 */
function balanceEffectCents(row: CreditHistoryRow): number {
  return row.transaction_type === 'deduction' ? -row.amount_cents : row.amount_cents;
}

/**
 * A turn's metered usage settles in micro-dollars, often a fraction of a cent,
 * so its credits come from the exact amount when the row has one.
 */
function creditsForRow(row: CreditHistoryRow, balanceEffectCents: number): number {
  const exact =
    row.amount_microusd === null || row.amount_microusd === undefined
      ? Number.NaN
      : Number(row.amount_microusd);
  if (!Number.isFinite(exact)) return creditsFromCents(balanceEffectCents);
  return creditsFromMicrousd(row.transaction_type === 'deduction' ? -exact : exact);
}

/**
 * A dispute revokes whatever balance the account held, the plan's allowance
 * included, so its own amount would state that allowance in credits. A
 * revocation records the purchased share (`top_up_microusd`), which is what is
 * listed. A restoration lists the same share, capped at what it put back: one
 * into a later billing period (`same_period` false) put back only purchased
 * credits, so its own amount is listed. An entry with no such share is left
 * out of the list.
 */
function visibleAmountRow(row: CreditHistoryRow): CreditHistoryRow | null {
  if (readMetadataString(row, 'dispute_id') === null) return row;
  const amount = signedAmount(row);
  const share = Number(
    amount < 0 ? row.metadata?.['top_up_microusd'] : row.metadata?.['revoked_top_up_microusd'],
  );
  const purchased =
    amount > 0 && row.metadata?.['same_period'] === false
      ? amount
      : Math.min(Math.abs(amount), share);
  if (!Number.isFinite(purchased) || purchased <= 0) return null;
  const signed = amount < 0 ? -purchased : purchased;
  return {
    ...row,
    amount_microusd: signed,
    amount_cents: Math.floor((signed + MICROUSD_PER_LEDGER_CENT / 2) / MICROUSD_PER_LEDGER_CENT),
  };
}

function readMetadataString(row: CreditHistoryRow, key: string): string | null {
  const value = row.metadata?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * What the row was spent on, as the user would name it. `reservedModel` is the
 * model they picked; `servedModel` and `servedProvider` are the company's
 * routing detail and never surface here.
 */
function modelLabelForRow(row: CreditHistoryRow): string | null {
  const reserved = readMetadataString(row, 'reservedModel');
  if (!reserved) return null;
  return usageSubjectLabel(reserved);
}

async function handleGetCreditHistory(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'billing-invoices');
  if (rateLimitResponse) return rateLimitResponse;

  let db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  let userId: string;
  try {
    ({ db, userId } = await getUserScopedDb(request));
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    throw createError.unauthorized('Authentication required');
  }

  const url = new URL(request.url);
  const limit =
    parsePositiveInt(url.searchParams.get('limit'), DEFAULT_LIMIT, MAX_LIMIT) || DEFAULT_LIMIT;
  const offset = parsePositiveInt(url.searchParams.get('offset'), 0);

  try {
    // One managed request writes a reservation and then its actual-cost
    // reconciliation. They are one charge to the user, so they are listed as
    // one entry, named by the reservation and worth the two together.
    const rows = await db.query<CreditHistoryRow>(
      `with ledger as (
         select id, transaction_type, amount_cents, amount_microusd, description,
                ${DISPUTE_SHARE_METADATA} as metadata, created_at,
                coalesce(
                  case when transaction_type = 'deduction'
                       then metadata->>'managed_usage_request_id' end,
                  id::text
                ) as entry_key
         from public.credit_transactions
         where user_id = $1
           and transaction_type in (${TRANSACTION_TYPE_IN_LIST})
           ${CREDITS_ONLY}
       )
       select (array_agg(id order by created_at, id))[1] as id,
              (array_agg(transaction_type order by created_at, id))[1] as transaction_type,
              sum(amount_cents)::integer as amount_cents,
              case when bool_and(amount_microusd is not null)
                   then sum(amount_microusd) end as amount_microusd,
              (array_agg(description order by created_at, id))[1] as description,
              (array_agg(metadata order by created_at, id))[1] as metadata,
              min(created_at)::text as created_at
       from ledger
       group by entry_key
       order by min(created_at) desc
       limit $2 offset $3`,
      [userId, limit, offset],
    );
    // A projection, never a spread of the row. `metadata` is the settlement
    // blob: it carries the served provider, the served route and the operands
    // the company was charged, none of which is the user's ledger.
    const transactions = rows.flatMap((row) => {
      const shown = visibleAmountRow(row);
      // A dispute with no purchased share moved only plan allowance, which this
      // list never states, so the entry is left out like a plan refund.
      if (!shown) return [];
      const balanceEffect = balanceEffectCents(shown);
      return [
        {
          id: row.id,
          transaction_type: row.transaction_type,
          amount_cents: shown.amount_cents,
          balance_effect_cents: balanceEffect,
          created_at: row.created_at,
          label: labelForRow(row),
          credits: creditsForRow(shown, balanceEffect),
          feature: readMetadataString(row, 'quotaFeature'),
          model: modelLabelForRow(row),
        },
      ];
    });
    return NextResponse.json({ transactions, has_more: rows.length === limit });
  } catch (error) {
    logger.error({ error, userId }, 'Failed to fetch credit history');
    throw createError.internal('Failed to fetch credit history');
  }
}

export const GET = withErrorHandler(handleGetCreditHistory);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
