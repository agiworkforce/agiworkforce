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
import { readUsageFunding } from '@/lib/services/usage-funding';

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
 * The list is the history of bought and given credits (owner decision
 * 2026-12-02): spending the plan paid for, and the revocation of a plan's
 * allowance after a refund, are not credits and would state the plan's
 * allowance in them. An account with no plan window spends only credits.
 */
function creditsOnlyFilter(allCredits: boolean): string {
  const deductions = allCredits
    ? ''
    : `and (transaction_type <> 'deduction' or metadata->>'is_overage' = 'true')`;
  return `${deductions}
           and not (transaction_type = 'refund' and metadata->>'plan_refund' = 'true')`;
}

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
const RECONCILIATION_DESCRIPTION = 'Managed usage actual-cost reconciliation';
const USAGE_LABEL_PREFIX = 'Usage: ';
const USAGE_ADJUSTMENT_LABEL = 'Usage adjustment';
const ROUTE_ID_SEPARATOR = '/';

/**
 * The ledger names a debit by the route it reserved against, which is the
 * company's routing detail. A user sees the model they used and its official
 * price in credits, never which host served it or what that host charged.
 */
function labelForRow(row: CreditHistoryRow): string | null {
  const description = row.description;
  if (!description) return null;
  if (description === RECONCILIATION_DESCRIPTION) return USAGE_ADJUSTMENT_LABEL;
  if (!description.startsWith(RESERVATION_DESCRIPTION_PREFIX)) return null;
  const routeId = description.slice(RESERVATION_DESCRIPTION_PREFIX.length);
  const separatorIndex = routeId.indexOf(ROUTE_ID_SEPARATOR);
  const modelId = separatorIndex >= 0 ? routeId.slice(separatorIndex + 1) : routeId;
  return `${USAGE_LABEL_PREFIX}${usageSubjectLabel(modelId)}`;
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

  const funding = await readUsageFunding(db, userId);
  try {
    // One managed request writes a reservation and then its actual-cost
    // reconciliation. They are one charge to the user, so they are listed as
    // one entry, named by the reservation and worth the two together.
    const rows = await db.query<CreditHistoryRow>(
      `with ledger as (
         select id, transaction_type, amount_cents, amount_microusd, description, metadata, created_at,
                coalesce(
                  case when transaction_type = 'deduction'
                       then metadata->>'managed_usage_request_id' end,
                  id::text
                ) as entry_key
         from public.credit_transactions
         where user_id = $1
           and transaction_type in (${TRANSACTION_TYPE_IN_LIST})
           ${creditsOnlyFilter(funding.allCredits)}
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
    const transactions = rows.map((row) => {
      const balanceEffect = balanceEffectCents(row);
      return {
        id: row.id,
        transaction_type: row.transaction_type,
        amount_cents: row.amount_cents,
        balance_effect_cents: balanceEffect,
        description: row.description,
        created_at: row.created_at,
        label: labelForRow(row),
        credits: creditsForRow(row, balanceEffect),
        feature: readMetadataString(row, 'quotaFeature'),
        model: modelLabelForRow(row),
      };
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
