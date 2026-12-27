import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  SupportDeskCaseDetail,
  SupportDeskCustomerContext,
  SupportDeskInboxPage,
  SupportDeskInboxQuery,
  SupportStaffConversationDetail,
} from '@agiworkforce/cloud-contracts/support';

import { buildHandoffAccountContext } from '@/lib/support/handoff/account-context';

import { listConversationMessages } from '@/lib/support/conversation';
import {
  listAssignableStaff,
  listDeskEngineeringEscalations,
  listDeskEvents,
  listDeskInbox,
  listDeskNotes,
  listDeskRefundRequests,
  listDeskToolRuns,
  listPreviousCases,
  readDeskCase,
  readDeskConversation,
} from './desk-store';
import { readCaseReport } from './case-report';
import { CaseNotFoundError } from './case-service';
import type { DeskCasePoll } from './desk-poll';

/** What the viewing staff member may see beyond the case itself. */
export interface DeskViewer {
  userId: string;
  /** Contact email and account metadata (account.lookup_full, or the CEO). */
  canSeeAccount: boolean;
}

export const DESK_THREAD_PAGE = 500;

export async function readDeskInbox(
  db: DatabaseAdapter,
  viewer: DeskViewer,
  query: SupportDeskInboxQuery,
): Promise<SupportDeskInboxPage> {
  const page = await listDeskInbox(db, {
    viewerId: viewer.userId,
    canSeeEmail: viewer.canSeeAccount,
    query,
  });
  return { ...page, serverTime: new Date().toISOString() };
}

async function customerContext(
  db: DatabaseAdapter,
  input: {
    userId: string | null;
    ticketId: string;
    email: string | null;
    displayName: string | null;
    plan: string | null;
  },
  viewer: DeskViewer,
): Promise<SupportDeskCustomerContext | null> {
  if (!input.userId) return null;
  const unavailable: string[] = [];
  const [account, previousCases, profile] = await Promise.all([
    viewer.canSeeAccount ? buildHandoffAccountContext(db, input.userId) : Promise.resolve(null),
    listPreviousCases(db, { userId: input.userId, excludeTicketId: input.ticketId }),
    viewer.canSeeAccount
      ? db
          .query<{ created_at: string }>('select created_at from public.profiles where id = $1', [
            input.userId,
          ])
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);
  if (!viewer.canSeeAccount) unavailable.push('account details need account lookup access');
  if (account?.degraded) unavailable.push(account.degraded);
  return {
    userId: input.userId,
    email: viewer.canSeeAccount ? input.email : null,
    displayName: input.displayName,
    plan: input.plan,
    subscriptionStatus: account?.subscriptionStatus ?? null,
    currentPeriodEnd: account?.currentPeriodEnd ?? null,
    usagePercentage: account?.usagePercentage ?? null,
    usageResetAt: account?.usageResetAt ?? null,
    accountCreatedAt: profile ? new Date(profile.created_at).toISOString() : null,
    previousCases,
    unavailable,
  };
}

/**
 * Everything the ticket view shows, in one read. `after` returns only thread rows
 * past that seq (the desk's poll); notes, history and the investigation are small and
 * always returned whole.
 */
export async function readDeskCaseDetail(
  db: DatabaseAdapter,
  ticketId: string,
  viewer: DeskViewer,
  after = 0,
): Promise<SupportDeskCaseDetail> {
  const deskCase = await readDeskCase(db, ticketId, viewer.canSeeAccount);
  if (!deskCase) throw new CaseNotFoundError();
  const conversationId = deskCase.conversationId;

  const [
    conversation,
    thread,
    notes,
    events,
    toolRuns,
    refundRequests,
    escalations,
    staff,
    report,
    customer,
  ] = await Promise.all([
    readDeskConversation(db, conversationId),
    listConversationMessages(db, conversationId, { after, limit: DESK_THREAD_PAGE }),
    listDeskNotes(db, ticketId),
    listDeskEvents(db, ticketId),
    listDeskToolRuns(db, conversationId),
    listDeskRefundRequests(db, { ticketId, conversationId }),
    listDeskEngineeringEscalations(db, ticketId),
    listAssignableStaff(db),
    readCaseReport(db, ticketId),
    customerContext(
      db,
      {
        userId: deskCase.customer.userId,
        ticketId,
        email: deskCase.customer.email,
        displayName: deskCase.customer.displayName,
        plan: deskCase.customer.plan,
      },
      viewer,
    ),
  ]);
  if (!conversation) throw new CaseNotFoundError();

  return {
    case: deskCase,
    report,
    conversation,
    messages: thread,
    nextAfter: thread.reduce((max, message) => Math.max(max, message.seq), after),
    notes,
    events,
    toolRuns,
    refundRequests,
    engineeringEscalations: escalations,
    customer,
    assignableStaff: staff,
    serverTime: new Date().toISOString(),
  };
}

export async function readDeskCasePoll(
  db: DatabaseAdapter,
  ticketId: string,
  after: number,
): Promise<DeskCasePoll> {
  const rows = await db.query<{ version: number; updated_at: string; handoff_session_id: string }>(
    'select version, updated_at, handoff_session_id from public.support_tickets where id = $1',
    [ticketId],
  );
  const row = rows[0];
  if (!row) throw new CaseNotFoundError();
  const [conversation, messages] = await Promise.all([
    readDeskConversation(db, row.handoff_session_id),
    listConversationMessages(db, row.handoff_session_id, { after, limit: DESK_THREAD_PAGE }),
  ]);
  if (!conversation) throw new CaseNotFoundError();
  return {
    ticketId,
    version: row.version,
    updatedAt: new Date(row.updated_at).toISOString(),
    conversation,
    messages,
    nextAfter: messages.reduce((max, message) => Math.max(max, message.seq), after),
  };
}

/**
 * A conversation read on its own, for items the review queue raises on conversations
 * that never became a case. Thread rows only: customer-visible by construction, no
 * notes, no account details.
 */
export async function readStaffConversationDetail(
  db: DatabaseAdapter,
  conversationId: string,
  after = 0,
): Promise<{ detail: SupportStaffConversationDetail; ownerUserId: string | null } | null> {
  const [conversation, reference, thread] = await Promise.all([
    readDeskConversation(db, conversationId),
    db.query<{
      reference_id: string | null;
      ticket_id: string | null;
      owner_user_id: string | null;
    }>(
      `select s.reference_id, t.id as ticket_id, s.owner_user_id
         from public.support_handoff_sessions s
         left join public.support_tickets t on t.handoff_session_id = s.id
        where s.id = $1`,
      [conversationId],
    ),
    listConversationMessages(db, conversationId, { after, limit: DESK_THREAD_PAGE }),
  ]);
  if (!conversation) return null;
  const row = reference[0];
  return {
    detail: {
      conversation,
      referenceId: row?.reference_id ?? conversationId,
      ticketId: row?.ticket_id ?? null,
      messages: thread,
      nextAfter: thread.reduce((max, message) => Math.max(max, message.seq), after),
      serverTime: new Date().toISOString(),
    },
    ownerUserId: row?.owner_user_id ?? null,
  };
}
