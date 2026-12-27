/**
 * The seam between the conversation service and the support assistant's turn
 * (docs/specs/support-ecosystem/README.md, "Seams between owners").
 *
 * The conversation service calls `runSupportAssistantTurn` only while the
 * conversation's handler is `ai`, persists `body` and `payload` with the
 * handler guard in the insert, and acts on `recommendation`. Pure types: safe
 * to import anywhere.
 */

import type {
  SupportAssistantPayload,
  SupportCaseCategory,
  SupportCaseHandover,
  SupportEscalationReason,
  SupportMessageView,
  TicketPriority,
} from '@agiworkforce/cloud-contracts/support';
import type { SupportToolInvoker, SupportToolRunStatus } from '@/lib/support/tools/types';
import type { SupportModelCallGate } from './types';

/** One stored thread row, as the service reads it. `payload` lets a reply to an offer be read. */
export type SupportTurnThreadMessage = Pick<
  SupportMessageView,
  'seq' | 'author' | 'kind' | 'eventType' | 'body' | 'createdAt'
> & { payload?: unknown };

export interface SupportTurnViewer {
  isSignedIn: boolean;
  userId: string | null;
  organizationId: string | null;
}

export interface SupportAssistantTurnContext {
  /** support_handoff_sessions.id */
  conversationId: string;
  ticketId: string | null;
  /** The whole stored thread in seq order, ending with the customer's new message. */
  thread: readonly SupportTurnThreadMessage[];
  viewer: SupportTurnViewer;
  surface: 'app' | 'marketing';
  /** The pathname the messenger was opened on, if known. */
  page: string | null;
  admitModelCall: SupportModelCallGate;
  /** Bound to this conversation and its verified owner; null when no tool may run. */
  tools: SupportToolInvoker | null;
  signal?: AbortSignal;
  /** When `signal` fires (epoch ms), so a second try starts only when it can finish. */
  deadlineAt?: number;
}

export type SupportTurnIntent =
  | 'human_request'
  | 'account_access'
  | 'billing_charge'
  | 'billing_plan_state'
  | 'payment_failure'
  | 'invoice'
  | 'refund'
  | 'cancel'
  | 'resume'
  | 'plan_change'
  | 'usage_limits'
  | 'model_availability'
  | 'stuck_response'
  | 'tools'
  | 'integrations'
  | 'extension'
  | 'app_crash'
  | 'files'
  | 'missing_conversation'
  | 'account_deletion'
  | 'account_status'
  | 'case_status'
  | 'service_status'
  | 'reported_problem'
  | 'legal'
  | 'security'
  | 'general';

/** What the turn decided to do. `ask` asks the customer for one missing detail. */
export type SupportTurnPath = 'answer' | 'investigate' | 'ask' | 'confirm' | 'escalate' | 'abstain';

export interface SupportTurnToolRun {
  runId: string;
  tool: string;
  status: SupportToolRunStatus;
}

export type SupportTurnRecommendation =
  | { kind: 'none' }
  | {
      kind: 'offer_human';
      reason: SupportEscalationReason;
      category: SupportCaseCategory;
      priority: TicketPriority;
      handover: Partial<SupportCaseHandover>;
    }
  | {
      /**
       * The service opens (or reopens) the case and posts the commitment event
       * before it persists `body`; `handover` goes to support_tickets.handover,
       * never into the thread.
       */
      kind: 'escalate_now';
      reason: SupportEscalationReason;
      category: SupportCaseCategory;
      priority: TicketPriority;
      handover: Partial<SupportCaseHandover>;
    };

export interface SupportAssistantTurnResult {
  body: string;
  /** Customer-safe by construction; the service validates it with SupportAssistantPayloadSchema. */
  payload: SupportAssistantPayload;
  toolRuns: SupportTurnToolRun[];
  recommendation: SupportTurnRecommendation;
  /** Diagnostics for logs and the staff investigation view; never customer-visible. */
  trace: {
    intent: SupportTurnIntent;
    path: SupportTurnPath;
    frustrated: boolean;
    route: { provider: string; modelKey: string } | null;
    rejectedBy: string | null;
    /**
     * The reply found a specialist's general product statement contradicted by
     * a help article: a knowledge-gap signal for the desk's review, never shown.
     */
    knowledgeConflict: boolean;
  };
}
