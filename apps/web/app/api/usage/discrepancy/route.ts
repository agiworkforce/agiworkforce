import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { formatCreditAmount, getBillingPlanPricing, isBillingPlanTier } from '@agiworkforce/types';

import { getClerkAuthUser } from '@/lib/api-auth';
import { requireReplyEmail } from '@/lib/auth/email-confirmation';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { readJsonBody } from '@/lib/read-json-body';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { MAX_TICKET_MESSAGE_CHARS, openTicket } from '@/lib/support/tickets/service';
import { readUsageFunding } from '@/lib/services/usage-funding';
import {
  readAccountUsageHistory,
  readAccountUsageRecords,
  type AccountUsageRecord,
} from '@/lib/services/account-usage-history-service';
import type { AccountUsageBreakdownRow, AccountUsageHistoryResponse } from '@agiworkforce/types';
import {
  getManagedUsageSummary,
  type AccountUsageSummary,
} from '@/lib/services/managed-usage-summary-service';
import { resolveUsageWindow } from '@/lib/services/usage-aggregation';

export const runtime = 'nodejs';

const NOTE_MAX_CHARS = MAX_TICKET_MESSAGE_CHARS / 2;
const REFERENCE_MAX_CHARS = 200;
const RECORD_ROW_LIMIT = 12;
const EARLIEST_REQUEST_LOOKUP = new Date(0).toISOString();

const ReportSchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  requestId: z.string().uuid().optional(),
  reference: z.string().trim().min(1).max(REFERENCE_MAX_CHARS).optional(),
  message: z.string().trim().min(1).max(NOTE_MAX_CHARS),
});

function credits(value: number): string {
  return formatCreditAmount(value);
}

function day(iso: string): string {
  return iso.slice(0, 10);
}

function planLabel(tier: string): string {
  const normalized = tier.trim().toLowerCase();
  return isBillingPlanTier(normalized) ? getBillingPlanPricing(normalized).label : tier;
}

function windowLine(label: string, usedPercent: number, resetAt: string | null) {
  const resets = resetAt ? `, resets ${resetAt}` : '';
  return [`${label}: ${usedPercent}% used${resets}`];
}

interface RecordLine {
  name: string;
  requests: number;
  credits: number;
}

function breakdownLines(caption: string, rows: readonly RecordLine[]): string[] {
  if (rows.length === 0) return [];
  return [
    caption,
    ...rows
      .slice(0, RECORD_ROW_LIMIT)
      .map(
        (row) =>
          `  ${row.name}: ${row.requests} requests, ${credits(row.credits)} from bought or given credits`,
      ),
  ];
}

function named(rows: readonly AccountUsageBreakdownRow[]): RecordLine[] {
  return rows.map((row) => ({ name: row.label ?? row.key, ...row }));
}

function requestLines(record: AccountUsageRecord | null): string[] {
  if (!record) return [];
  return [
    `Disputed request ${record.requestId}`,
    `  created ${record.createdAt}, settled ${record.finalizedAt ?? 'unknown'}`,
    `  model ${record.model}, product area ${record.workload ?? record.operation ?? 'unattributed'}`,
    `  ${record.inputTokens} input tokens, ${record.outputTokens} output tokens, ${
      record.funding === 'plan'
        ? 'paid by the plan'
        : `${credits(record.credits)} from bought or given credits`
    }`,
  ];
}

/**
 * The plan's windows as percentages (a plan is never stated in credits, owner
 * decision 2026-12-02) and the bought and given credits. A plan with no
 * managed allowance, such as a contract, sends no prepaid block and is named
 * alone.
 */
function balanceLines(summary: AccountUsageSummary): string[] {
  const balances = summary.prepaid_credits;
  if (!balances) return [`Plan: ${planLabel(summary.plan_tier)}`];
  const bonus = balances.bonus;
  return [
    `Plan: ${planLabel(summary.plan_tier)}`,
    ...(summary.session_reset_at === null
      ? []
      : windowLine('5-hour window', summary.session_usage_percentage, summary.session_reset_at)),
    ...windowLine('Week', summary.weekly_usage_percentage, summary.weekly_reset_at),
    ...windowLine('Month', summary.usage_percentage, summary.usage_reset_at),
    bonus === null
      ? 'Bonus credits: could not be read'
      : `Bonus credits: ${credits(bonus.remaining)}${
          bonus.next_expiry_at ? `, next expiry ${bonus.next_expiry_at}` : ''
        }`,
    balances.purchased.remaining === null
      ? 'Purchased credits: could not be read'
      : `Purchased credits: ${credits(balances.purchased.remaining)}`,
  ];
}

function usageRecord(input: {
  history: AccountUsageHistoryResponse;
  summary: AccountUsageSummary;
  request: AccountUsageRecord | null;
}): string {
  const { history, summary, request } = input;
  return [
    'Usage record attached by the server when this report was filed.',
    `Window: ${day(history.from)} to ${day(history.to)} (UTC)`,
    `Settled: ${history.totals.requests} requests, ${credits(history.totals.credits)} from bought or given credits`,
    `Still settling: ${history.freshness.unsettledRequests} requests`,
    ...requestLines(request),
    ...breakdownLines(
      'By day',
      history.periods
        .slice(-RECORD_ROW_LIMIT)
        .reverse()
        .map((period) => ({ name: day(period.start), ...period })),
    ),
    ...breakdownLines('By model', named(history.byModel)),
    ...breakdownLines('By product area', named(history.byWorkload)),
    'Balances at filing',
    ...balanceLines(summary).map((line) => `  ${line}`),
  ].join('\n');
}

async function handleCreate(request: NextRequest) {
  const { userId, email: claimedEmail } = await getClerkAuthUser(request);

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const limited = await withRateLimit(request, 'support-tickets-write', `user:${userId}`);
  if (limited) return limited;

  const parsed = ReportSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Invalid discrepancy report', parsed.error);
  }
  const email = await requireReplyEmail(userId, claimedEmail);

  const { db } = await getUserScopedDb(request);
  const window = resolveUsageWindow(parsed.data.from, parsed.data.to);

  const funding = await readUsageFunding(db, userId);
  const [history, summary, disputed] = await Promise.all([
    readAccountUsageHistory(db, userId, window, 'day', { workload: null }, funding),
    getManagedUsageSummary(db, userId),
    parsed.data.requestId
      ? readAccountUsageRecords(
          db,
          userId,
          resolveUsageWindow(EARLIEST_REQUEST_LOOKUP, null),
          {
            requestId: parsed.data.requestId,
            limit: 1,
          },
          funding,
        )
      : Promise.resolve([]),
  ]);

  if (parsed.data.requestId && disputed.length === 0) {
    throw createError.validation('That request ID is not a settled request on this account.');
  }

  const { ticket, staffNotified } = await openTicket({
    userId,
    name: email,
    email,
    subject: `Billing discrepancy: usage from ${day(window.from)} to ${day(window.to)}`,
    message: [
      parsed.data.message,
      ...(parsed.data.reference ? [`Charge or invoice reference: ${parsed.data.reference}`] : []),
      usageRecord({ history, summary, request: disputed[0] ?? null }),
    ].join('\n\n'),
  });

  logger.info({ userId, ticketId: ticket.id }, '[usage-discrepancy] reported');

  return NextResponse.json(
    { ticket, staffNotified },
    { status: 201, headers: { 'cache-control': 'no-store' } },
  );
}

export const POST = withErrorHandler(handleCreate);
