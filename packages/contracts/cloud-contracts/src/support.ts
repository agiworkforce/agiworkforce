import { z } from 'zod';

import type { RefundRequestReason } from './billing-refunds';

export const SUPPORT_ACCOUNT_CONTEXT_PATH = '/api/support/account/context';
export const SUPPORT_ACTIONS_AVAILABLE_PATH = '/api/support/actions/available';
export const SUPPORT_ACTIONS_PROPOSE_PATH = '/api/support/actions/propose';
export const SUPPORT_ACTIONS_CONFIRM_PATH = '/api/support/actions/confirm';
export const SUPPORT_APPEAL_PATH = '/api/support/appeal';
export const SUPPORT_DIAGNOSTICS_PATH = '/api/support/diagnostics';
export const SUPPORT_RECOVERY_PATH = '/api/support/recovery';
export const SUPPORT_ACTIONS_ISSUE_PATH = '/api/support/actions/issue';
export const SUPPORT_TICKETS_PATH = '/api/support/tickets';
export const SUPPORT_STAFF_TICKETS_PATH = '/api/support/staff/tickets';

export function supportTicketPath(ticketId: string): string {
  return `${SUPPORT_TICKETS_PATH}/${encodeURIComponent(ticketId)}`;
}

export function supportStaffTicketPath(ticketId: string): string {
  return `${SUPPORT_STAFF_TICKETS_PATH}/${encodeURIComponent(ticketId)}`;
}

export function supportStaffTicketRecoveryPath(ticketId: string): string {
  return `${supportStaffTicketPath(ticketId)}/recovery`;
}

export interface SupportCitation {
  id: string;
  title: string;
  section?: string;
  url: string;
  snippet?: string;
}

export const SUPPORT_ABSTENTION_REASONS = [
  'no_relevant_source',
  'out_of_scope',
  'hard_abstain_billing',
  'hard_abstain_data_deletion',
  'hard_abstain_security',
  'hard_abstain_legal',
  'unverifiable_citation',
  'malformed_model_output',
  'model_unavailable',
  'corpus_unavailable',
  'no_source',
  'unrecognized_response',
  'transport_error',
  'not_available',
] as const;

export type SupportAbstentionReason = (typeof SUPPORT_ABSTENTION_REASONS)[number];

export interface SupportAnswerView {
  kind: 'answer';
  text: string;
  citations: SupportCitation[];
  proposedActionId: string | null;
}

export interface SupportAbstentionView {
  kind: 'abstention';
  reason: SupportAbstentionReason;
  text: string;
  citations: SupportCitation[];
  escalationOffered: boolean;
}

export type SupportReplyView = SupportAnswerView | SupportAbstentionView;

export interface SupportAccountFact {
  label: string;
  value: string;
}

export type SupportAccountContextView =
  { signedIn: false } | { signedIn: true; planLabel: string | null; facts: SupportAccountFact[] };

export interface SupportAvailableAction {
  id: string;
  title: string;
}

export interface SupportActionProposal {
  proposalId: string;
  actionId: string;
  title: string;
  summary: string;
  effects: string[];
  /** Server-formatted consequences the customer confirms: amount, payment method, effective date. */
  facts?: SupportActionFact[];
  reversible: boolean;
  expiresAt: string | null;
  /**
   * Single-use, minted only for the signed-in owner (propose, or issue for a card
   * already in a conversation). Never stored in a conversation message, the model
   * context or a staff view.
   */
  confirmationToken?: string;
}

export interface SupportActionFact {
  label: string;
  value: string;
}

export interface SupportRefusedAction {
  actionId: string;
  explanation: string;
  control: { label: string; href: string } | null;
}

export type SupportProposeResult =
  | { kind: 'proposal'; proposal: SupportActionProposal }
  | { kind: 'refused'; refusal: SupportRefusedAction }
  | { kind: 'unavailable'; message: string }
  | { kind: 'error'; message: string };

export type SupportActionFollowUp =
  { mode: 'link'; label: string; href: string } | { mode: 'post'; label: string; path: string };

export type SupportActionOutcome =
  | {
      kind: 'ok';
      message: string;
      followUp: SupportActionFollowUp | null;
      secret?: { label: string; value: string };
    }
  | { kind: 'denied'; message: string }
  | { kind: 'failed'; message: string };

export interface SupportUserTurn {
  id: string;
  role: 'user';
  text: string;
}

export interface SupportAssistantTurn {
  id: string;
  role: 'assistant';
  reply: SupportReplyView;
}

export type SupportTurn = SupportUserTurn | SupportAssistantTurn;

export const SUPPORT_MAX_QUESTION_LENGTH = 600;

export const DIAGNOSTIC_SURFACES = [
  'web',
  'desktop',
  'mobile',
  'cli',
  'extension-chrome',
  'extension-vscode',
] as const;

export type DiagnosticSurface = (typeof DIAGNOSTIC_SURFACES)[number];

export const DIAGNOSTIC_DEVICE_CLASSES = ['phone', 'tablet'] as const;
export type DiagnosticDeviceClass = (typeof DIAGNOSTIC_DEVICE_CLASSES)[number];

export const DIAGNOSTIC_APP_MODES = ['local', 'cloud'] as const;
export type DiagnosticAppMode = (typeof DIAGNOSTIC_APP_MODES)[number];

export interface DiagnosticEvent {
  at: string;
  kind: 'error' | 'warning' | 'request_failed';
  message: string;
}

export interface SupportDiagnostics {
  collectedAt: string;
  surface: DiagnosticSurface;
  appVersion: string | null;
  appBuild?: string | null;
  releaseSha: string | null;
  deployEnv: string | null;
  platform: string | null;
  deviceClass?: DiagnosticDeviceClass | null;
  appMode?: DiagnosticAppMode | null;
  locale: string | null;
  timeZone: string | null;
  viewport: { width: number; height: number } | null;
  online: boolean | null;
  pagePath: string | null;
  conversationId: string | null;
  recentEvents: DiagnosticEvent[];
}

export const MAX_DIAGNOSTIC_EVENTS = 10;
export const MAX_DIAGNOSTIC_MESSAGE_CHARS = 500;

export function describeDiagnostics(diagnostics: SupportDiagnostics): string {
  const lines = [
    `surface: ${diagnostics.surface}`,
    `app version: ${diagnostics.appVersion ?? 'unknown'}`,
    ...(diagnostics.appBuild ? [`app build: ${diagnostics.appBuild}`] : []),
    `server release: ${diagnostics.releaseSha ?? 'unknown'}`,
    `environment: ${diagnostics.deployEnv ?? 'unknown'}`,
    `platform: ${diagnostics.platform ?? 'unknown'}`,
    ...(diagnostics.deviceClass ? [`device: ${diagnostics.deviceClass}`] : []),
    ...(diagnostics.appMode ? [`app mode: ${diagnostics.appMode}`] : []),
    `locale: ${diagnostics.locale ?? 'unknown'}`,
    `time zone: ${diagnostics.timeZone ?? 'unknown'}`,
    `viewport: ${
      diagnostics.viewport
        ? `${diagnostics.viewport.width}x${diagnostics.viewport.height}`
        : 'unknown'
    }`,
    `online: ${diagnostics.online === null ? 'unknown' : String(diagnostics.online)}`,
    `page: ${diagnostics.pagePath ?? 'unknown'}`,
  ];
  if (diagnostics.recentEvents.length > 0) {
    lines.push('recent events:');
    for (const event of diagnostics.recentEvents) {
      lines.push(`  ${event.at} [${event.kind}] ${event.message}`);
    }
  }
  return lines.join('\n');
}

const diagnosticEventSchema = z
  .object({
    at: z.string().datetime(),
    kind: z.enum(['error', 'warning', 'request_failed']),
    message: z
      .string()
      .trim()
      .min(1)
      .max(MAX_DIAGNOSTIC_MESSAGE_CHARS * 4),
  })
  .strict();

export const supportDiagnosticsSchema = z
  .object({
    collectedAt: z.string().datetime(),
    surface: z.enum(DIAGNOSTIC_SURFACES),
    appVersion: z.string().max(100).nullable(),
    appBuild: z.string().max(50).nullable().optional(),
    releaseSha: z.string().max(100).nullable(),
    deployEnv: z.string().max(50).nullable(),
    platform: z.string().max(200).nullable(),
    deviceClass: z.enum(DIAGNOSTIC_DEVICE_CLASSES).nullable().optional(),
    appMode: z.enum(DIAGNOSTIC_APP_MODES).nullable().optional(),
    locale: z.string().max(50).nullable(),
    timeZone: z.string().max(100).nullable(),
    viewport: z
      .object({
        width: z.number().int().min(0).max(100_000),
        height: z.number().int().min(0).max(100_000),
      })
      .strict()
      .nullable(),
    online: z.boolean().nullable(),
    pagePath: z.string().max(500).nullable(),
    conversationId: z.string().max(200).nullable(),
    recentEvents: z.array(diagnosticEventSchema).max(MAX_DIAGNOSTIC_EVENTS * 4),
  })
  .strict();

export const MAX_TICKET_SUBJECT_CHARS = 200;
export const MAX_TICKET_MESSAGE_CHARS = 8_000;
export const MAX_TICKETS_LISTED = 50;
export const MAX_TICKET_LIST_OFFSET = 10_000;

export const SupportTicketListQuerySchema = z
  .object({
    offset: z.coerce.number().int().min(0).max(MAX_TICKET_LIST_OFFSET).default(0),
  })
  .strict();

export const APPEAL_TICKET_SUBJECT = 'Account suspension appeal';
export const APPEAL_FOLLOW_PATH = '/login';
export const TICKET_FOLLOW_PATH = '/settings/help';

export const RECOVERY_TICKET_SUBJECT = 'Account recovery request';
export const RECOVERY_FOLLOW_PATH = '/recover';

export function ticketFollowPath(subject: string): string {
  if (subject === APPEAL_TICKET_SUBJECT) return APPEAL_FOLLOW_PATH;
  if (subject === RECOVERY_TICKET_SUBJECT) return RECOVERY_FOLLOW_PATH;
  return TICKET_FOLLOW_PATH;
}

/** Mirrors support_tickets_status_check (migration 0477). */
export const TICKET_STATUSES = [
  'open',
  'in_progress',
  'awaiting_customer',
  'resolved',
  'closed',
] as const;
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUS_LABEL: Readonly<Record<TicketStatus, string>> = {
  open: 'Open',
  in_progress: 'In progress',
  awaiting_customer: 'Awaiting customer',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const TICKET_PRIORITY_LABEL: Readonly<Record<TicketPriority, string>> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const TICKET_STATUS_MEANING: Readonly<Record<TicketStatus, string>> = {
  open: 'Raised. Nobody on the support team has replied yet.',
  in_progress: 'The support team has picked this up.',
  awaiting_customer: 'The support team asked you for something. Replying moves it forward.',
  resolved: 'Answered. Replying here reopens it if it is not actually fixed.',
  closed: 'Finished. Replying here reopens it.',
};

export const OPEN_TICKET_STATUSES: readonly TicketStatus[] = [
  'open',
  'in_progress',
  'awaiting_customer',
  'resolved',
];

export function isTicketStatus(value: unknown): value is TicketStatus {
  return typeof value === 'string' && (TICKET_STATUSES as readonly string[]).includes(value);
}

export interface SupportTicket {
  id: string;
  subject: string;
  message: string;
  status: TicketStatus;
  priority: TicketPriority;
  supportTier: string | null;
  handoffSessionId: string | null;
  diagnostics: SupportDiagnostics | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export const MAX_ESCALATION_SUMMARY_CHARS = 4_000;

export const ESCALATION_SEVERITIES = ['p0', 'p1', 'p2', 'p3'] as const;
export const ESCALATION_TRACKERS = ['on-call', 'support-engineering'] as const;

export type EscalationSeverity = (typeof ESCALATION_SEVERITIES)[number];
export type EscalationTracker = (typeof ESCALATION_TRACKERS)[number];
export type EscalationPageOutcome = 'paged' | 'unconfigured' | 'failed';

const PRIORITY_SEVERITY: Readonly<Record<TicketPriority, EscalationSeverity>> = Object.freeze({
  urgent: 'p0',
  high: 'p1',
  normal: 'p2',
  low: 'p3',
});

export function severityForPriority(priority: TicketPriority): EscalationSeverity {
  return PRIORITY_SEVERITY[priority];
}

export function pagesOnCall(severity: EscalationSeverity): boolean {
  return severity === 'p0' || severity === 'p1';
}

export interface TicketEscalation {
  id: string;
  ticketId: string;
  referenceId: string;
  severity: EscalationSeverity;
  summary: string;
  escalatedByUserId: string;
  tracker: EscalationTracker;
  pagedAt: string | null;
  pageOutcome: EscalationPageOutcome | null;
  responders: readonly string[];
  resolvedAt: string | null;
  createdAt: string;
}

export interface SupportTicketReply {
  id: string;
  ticketId: string;
  message: string;
  isStaff: boolean;
  createdAt: string;
}

export interface SupportTicketThread {
  ticket: SupportTicket;
  replies: SupportTicketReply[];
}

export interface SupportTicketListResponse {
  tickets: SupportTicket[];
  nextOffset: number | null;
}

export interface OpenedSupportTicket {
  ticket: SupportTicket;
  /** True only when the alert to the support inbox was accepted for delivery. */
  staffNotified: boolean;
}

export const STAFF_QUEUE_PAGE_SIZE = 25;
export const STAFF_QUEUE_PATH = '/operator#support';

export const STAFF_QUEUE_STATUSES: readonly TicketStatus[] = [
  'open',
  'in_progress',
  'awaiting_customer',
];

export interface StaffSupportTicket extends SupportTicket {
  userId: string;
  email: string;
}

export interface StaffTicketPage {
  tickets: StaffSupportTicket[];
  nextOffset: number | null;
}

export interface StaffTicketThread {
  ticket: StaffSupportTicket;
  replies: SupportTicketReply[];
}

export interface StaffTicketReplyResult extends StaffTicketThread {
  /** Whether the reply also left as an email to the ticket's contact address. */
  emailed: boolean;
}

export function statusAfterStaffReply(from: TicketStatus, resolve: boolean): TicketStatus {
  if (resolve) return 'resolved';
  return from === 'open' ? 'in_progress' : from;
}

export const CUSTOMER_SETTABLE_STATUSES = ['closed'] as const;

export const FINISHED_TICKET_STATUSES: readonly TicketStatus[] = ['resolved', 'closed'];

/**
 * Where the support desk may move a case: anywhere but where it is. `open` says that nobody has
 * picked the case up, so only a finished case goes back to it. The desk offers what this allows
 * and the case service refuses the rest.
 */
export function canDeskTransition(from: TicketStatus, to: TicketStatus): boolean {
  if (from === to) return false;
  if (to === 'open') return FINISHED_TICKET_STATUSES.includes(from);
  return true;
}

export interface HandoffTranscriptTurn {
  role: 'user' | 'assistant' | 'system';
  content: string;
  at: string;
}

export interface HandoffAttemptedAction {
  action: string;
  outcome: 'succeeded' | 'failed' | 'refused' | 'confirmation_pending';
  detail?: string;
  at: string;
}

export interface HandoffCitation {
  title: string;
  url: string;
}

export interface HandoffAccountContext {
  signedIn: boolean;
  userId: string | null;
  planTier: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  usagePercentage: number | null;
  usageResetAt: string | null;
  hasUsageRemaining: boolean | null;
  degraded?: string;
}

export interface SupportAccountUsage {
  usagePercentage: number;
  sessionUsagePercentage: number;
  weeklyUsagePercentage: number;
  flagshipWeeklyUsagePercentage: number;
  usageResetAt: string | null;
  sessionResetAt: string | null;
  weeklyResetAt: string | null;
  hasUsageRemaining: boolean;
}

export interface SupportAccountPlan {
  tier: string;
  effectiveTier: string;
  displayName: string;
  status: string;
  currentPeriodEnd: string | null;
  subscriptionSource: 'stripe' | 'apple' | 'google' | 'manual' | 'none';
}

export interface SupportAccountConnector {
  id: string;
  connectorId: string;
  source: 'user' | 'github-app' | 'custom';
  connectedAt: string | null;
}

export interface SupportAccountApiKeys {
  activeCount: number;
  atCeiling: boolean;
}

export interface SupportAccountEmail {
  present: boolean;
  verified: 'verified' | 'unverified' | 'unknown';
}

export interface SupportAccountCitation {
  id: string;
  label: string;
  href: string;
}

export interface SupportAccountContext {
  plan: SupportAccountPlan;
  usage: SupportAccountUsage | null;
  connectors: SupportAccountConnector[];
  apiKeys: SupportAccountApiKeys;
  email: SupportAccountEmail;
  resolvedAt: string;
}

export interface ModelSafeAccountFacts {
  plan_tier: string;
  effective_plan_tier: string;
  subscription_status: string;
  subscription_source: string;
  current_period_end: string | null;
  usage_percentage: number | null;
  session_usage_percentage: number | null;
  weekly_usage_percentage: number | null;
  flagship_weekly_usage_percentage: number | null;
  usage_reset_at: string | null;
  has_usage_remaining: boolean | null;
  connector_ids: string[];
  connector_count: number;
  active_api_key_count: number;
  api_key_at_ceiling: boolean;
  email_verification_state: 'verified' | 'unverified' | 'unknown';
}

export interface SupportAvailableActionOption {
  id: string;
  title: string;
  description: string;
}

export interface SupportAvailableActionsResponse {
  actions: SupportAvailableActionOption[];
  unavailable: { id: string; reason: string }[];
  excluded: { id: string; reason: string; control: { label: string; href: string } }[];
}

export interface SupportAccountContextResponse {
  context: SupportAccountContext;
  facts: ModelSafeAccountFacts;
  citations: SupportAccountCitation[];
}

export const RECOVERY_LOSSES = ['password', 'email', 'factor'] as const;

export type RecoveryLoss = (typeof RECOVERY_LOSSES)[number];

export const RECOVERY_ACTIONS = ['remove_second_factor', 'replace_email'] as const;

export type RecoveryAction = (typeof RECOVERY_ACTIONS)[number];

const SUPPORT_ACTION_SURFACES = ['web', 'marketing'] as const;

export const SupportActionProposeRequestSchema = z
  .object({
    actionId: z.string().min(1).max(64),
    params: z.record(z.string(), z.unknown()).optional(),
    surface: z.enum(SUPPORT_ACTION_SURFACES).optional(),
    conversationRef: z.string().max(128).optional(),
  })
  .strip();

export const SupportActionConfirmRequestSchema = z
  .object({
    proposalId: z.string().uuid(),
    confirmationToken: z.string().min(20).max(200),
    surface: z.enum(SUPPORT_ACTION_SURFACES).optional(),
  })
  .strip();

export const SupportAppealRequestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_TICKET_MESSAGE_CHARS),
  email: z.string().trim().email().max(254).optional(),
});

export const SupportDiagnosticsExportRequestSchema = z.object({ diagnostics: z.unknown() });

export const SupportRecoveryRequestSchema = z
  .object({
    accountEmail: z.string().trim().email().max(254),
    contactEmail: z.string().trim().email().max(254),
    lost: z.enum(RECOVERY_LOSSES),
    details: z.string().trim().min(1).max(MAX_TICKET_MESSAGE_CHARS),
  })
  .strict();

export const SupportStaffTicketsQuerySchema = z.object({
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const SupportTicketIdSchema = z.string().uuid();

export const SupportStaffTicketReplyRequestSchema = z
  .object({
    reply: z.string().trim().min(1).max(MAX_TICKET_MESSAGE_CHARS),
    resolve: z.boolean().default(false),
  })
  .strict();

export const SupportStaffTicketRecoveryRequestSchema = z
  .object({
    action: z.enum(RECOVERY_ACTIONS),
    email: z.string().trim().email().max(254).optional(),
  })
  .strict();

export const SupportTicketCreateRequestSchema = z.object({
  subject: z.string().trim().min(1).max(MAX_TICKET_SUBJECT_CHARS),
  message: z.string().trim().min(1).max(MAX_TICKET_MESSAGE_CHARS),
  handoffSessionId: z.string().uuid().optional(),
  diagnostics: z.unknown().optional(),
});

/** support_messages_client_id_check and support_ticket_notes client_note_id. */
export const SUPPORT_CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export const SupportTicketPatchRequestSchema = z.union([
  z.object({ status: z.enum(CUSTOMER_SETTABLE_STATUSES) }).strict(),
  z
    .object({
      reply: z.string().trim().min(1).max(MAX_TICKET_MESSAGE_CHARS),
      /** Makes a retried send one message. Phone builds from before 2026-12-26 send none. */
      clientMessageId: z.string().regex(SUPPORT_CLIENT_ID_PATTERN).optional(),
    })
    .strict(),
]);

export const SupportTicketEscalateRequestSchema = z
  .object({
    summary: z.string().trim().min(1).max(MAX_ESCALATION_SUMMARY_CHARS),
    tracker: z.enum(ESCALATION_TRACKERS).optional(),
  })
  .strict();

export const SupportActionIssueRequestSchema = z
  .object({
    proposalId: z.string().uuid(),
    conversationId: z.string().uuid(),
  })
  .strip();

export interface SupportActionIssueResponse {
  proposal: SupportActionProposal;
}

// =============================================================================
// Support conversation spine (D-2026-12-13-01 to -10, migration 0477).
// One conversation (support_handoff_sessions), one thread
// (support_handoff_messages), the ticket as its case. Every vocabulary below
// mirrors a CHECK constraint in 0477; the migration test pins them.
// =============================================================================

export const SUPPORT_CONVERSATIONS_PATH = '/api/support/conversations';
export const SUPPORT_STAFF_CONVERSATIONS_PATH = '/api/support/staff/conversations';
export const SUPPORT_STAFF_METRICS_PATH = '/api/support/staff/metrics';

/** The URL-fragment key of an emailed access link (`#access=<token>`); never a query parameter. */
export const SUPPORT_CONVERSATION_ACCESS_PARAM = 'access';

export function supportConversationPath(conversationId: string): string {
  return `${SUPPORT_CONVERSATIONS_PATH}/${encodeURIComponent(conversationId)}`;
}

export function supportConversationMessagesPath(conversationId: string): string {
  return `${supportConversationPath(conversationId)}/messages`;
}

export function supportConversationEscalatePath(conversationId: string): string {
  return `${supportConversationPath(conversationId)}/escalate`;
}

export function supportConversationFeedbackPath(conversationId: string): string {
  return `${supportConversationPath(conversationId)}/feedback`;
}

export function supportConversationClosePath(conversationId: string): string {
  return `${supportConversationPath(conversationId)}/close`;
}

/** Conversations this browser started while signed out, not yet in the signed-in account. */
export const SUPPORT_CLAIMABLE_CONVERSATIONS_PATH = `${SUPPORT_CONVERSATIONS_PATH}/claimable`;

/** The signed-in customer adds one of those conversations to their account (explicit, CSRF). */
export function supportConversationClaimPath(conversationId: string): string {
  return `${supportConversationPath(conversationId)}/claim`;
}

/**
 * The header carrying an emailed access link's token. The link puts the token
 * in the URL fragment (`/support?conversation=<id>#access=<token>`), so it never
 * reaches a server log; the messenger reads it and sends it here. A link allows
 * only reading the thread and sending a message.
 */
export const SUPPORT_CONVERSATION_ACCESS_HEADER = 'x-support-access';

export function supportStaffTicketRepliesPath(ticketId: string): string {
  return `${supportStaffTicketPath(ticketId)}/replies`;
}

export function supportStaffTicketNotesPath(ticketId: string): string {
  return `${supportStaffTicketPath(ticketId)}/notes`;
}

export function supportStaffTicketTakeoverPath(ticketId: string): string {
  return `${supportStaffTicketPath(ticketId)}/takeover`;
}

export function supportStaffTicketReturnToAssistantPath(ticketId: string): string {
  return `${supportStaffTicketPath(ticketId)}/return-to-assistant`;
}

// --- Vocabularies (each mirrors a 0477 CHECK) --------------------------------

/** support_conversations_handler_check. Who answers now; decided on the server. */
export const SUPPORT_HANDLERS = ['ai', 'human_requested', 'human'] as const;
export type SupportHandler = (typeof SUPPORT_HANDLERS)[number];

/** support_handoff_sessions_status_check. New conversations use active and closed only. */
export const SUPPORT_CONVERSATION_STORED_STATUSES = [
  'active',
  'waiting',
  'connected',
  'closed',
  'emailed',
  'timed_out_emailed',
  'cancelled',
  'undeliverable',
] as const;
export type SupportConversationStoredStatus = (typeof SUPPORT_CONVERSATION_STORED_STATUSES)[number];

export const SUPPORT_CONVERSATION_STATUSES = ['active', 'closed'] as const;
export type SupportConversationStatus = (typeof SUPPORT_CONVERSATION_STATUSES)[number];

/** A legacy live-wait row that is still waiting or connected is an active conversation. */
export function supportConversationStatus(
  stored: SupportConversationStoredStatus,
): SupportConversationStatus {
  return stored === 'active' || stored === 'waiting' || stored === 'connected'
    ? 'active'
    : 'closed';
}

/** support_conversations_resolution_check. Only ai_confirmed counts as resolved by the assistant. */
export const SUPPORT_CONVERSATION_RESOLUTIONS = [
  'ai_confirmed',
  'ai_unconfirmed',
  'human',
  'abandoned',
  'duplicate',
] as const;
export type SupportConversationResolution = (typeof SUPPORT_CONVERSATION_RESOLUTIONS)[number];

/** support_handoff_messages_author_check. */
export const SUPPORT_MESSAGE_AUTHORS = ['user', 'ai', 'agent', 'system'] as const;
export type SupportMessageAuthor = (typeof SUPPORT_MESSAGE_AUTHORS)[number];

/** support_messages_kind_check. An event is always authored by system. */
export const SUPPORT_MESSAGE_KINDS = ['message', 'event'] as const;
export type SupportMessageKind = (typeof SUPPORT_MESSAGE_KINDS)[number];

/** support_messages_kind_check event_type pattern, also support_ticket_events.event_type. */
export const SUPPORT_EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

export const SUPPORT_CONVERSATION_TITLE_MAX_CHARS = 160;
export const SUPPORT_AUTHOR_DISPLAY_NAME_MAX_CHARS = 80;
/** A customer message. The assistant reads it, so it is held below the ticket length. */
export const SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS = 4_000;
/** A specialist reply and an internal note (support_ticket_notes body check). */
export const SUPPORT_STAFF_MESSAGE_MAX_CHARS = 8_000;
export const SUPPORT_FEEDBACK_COMMENT_MAX_CHARS = 2_000;
export const SUPPORT_ESCALATION_DETAILS_MAX_CHARS = 2_000;

/** support_tickets_category_check. */
export const SUPPORT_CASE_CATEGORIES = [
  'account_access',
  'billing',
  'refund',
  'subscription',
  'usage_limits',
  'technical',
  'models',
  'integrations',
  'privacy',
  'accessibility',
  'feedback',
  'other',
] as const;
export type SupportCaseCategory = (typeof SUPPORT_CASE_CATEGORIES)[number];

export const SUPPORT_CASE_CATEGORY_LABEL: Readonly<Record<SupportCaseCategory, string>> = {
  account_access: 'Account access',
  billing: 'Billing',
  refund: 'Refund',
  subscription: 'Subscription',
  usage_limits: 'Usage and limits',
  technical: 'Technical problem',
  models: 'Models',
  integrations: 'Integrations',
  privacy: 'Privacy',
  accessibility: 'Accessibility barrier',
  feedback: 'Feedback',
  other: 'Something else',
};

/** support_tickets_product_surface_check. */
export const SUPPORT_PRODUCT_SURFACES = [
  'web',
  'ios',
  'android',
  'desktop',
  'chrome',
  'vscode',
  'cli',
] as const;
export type SupportProductSurface = (typeof SUPPORT_PRODUCT_SURFACES)[number];

/** support_tickets_escalation_reason_check. */
export const SUPPORT_ESCALATION_REASONS = [
  'user_requested',
  'ai_recommended',
  'ai_unable',
  'refund_review',
  'account_access',
  'policy_exception',
  'staff_initiated',
  'form',
  'appeal',
  'recovery',
] as const;
export type SupportEscalationReason = (typeof SUPPORT_ESCALATION_REASONS)[number];

/** The reasons a customer may assert. Every other reason is set by the server or staff. */
export const SUPPORT_CUSTOMER_ESCALATION_REASONS = ['user_requested', 'ai_recommended'] as const;
export type SupportCustomerEscalationReason = (typeof SUPPORT_CUSTOMER_ESCALATION_REASONS)[number];

/** support_tickets_waiting_on_check. */
export const SUPPORT_WAITING_ON = ['support', 'customer', 'none'] as const;
export type SupportWaitingOn = (typeof SUPPORT_WAITING_ON)[number];

/** support_feedback kind check. */
export const SUPPORT_FEEDBACK_KINDS = ['answer', 'resolution', 'csat'] as const;
export type SupportFeedbackKind = (typeof SUPPORT_FEEDBACK_KINDS)[number];

/** support_tool_runs checks. */
export const SUPPORT_TOOL_RUN_KINDS = ['read', 'action'] as const;
export const SUPPORT_TOOL_RUN_STATUSES = ['pending', 'succeeded', 'failed', 'refused'] as const;
export const SUPPORT_TOOL_RUN_ACTORS = ['ai', 'staff', 'customer'] as const;
export type SupportToolRunKind = (typeof SUPPORT_TOOL_RUN_KINDS)[number];
export type SupportToolRunStatus = (typeof SUPPORT_TOOL_RUN_STATUSES)[number];
export type SupportToolRunActor = (typeof SUPPORT_TOOL_RUN_ACTORS)[number];

/** support_ticket_events actor_kind check. */
export const SUPPORT_CASE_EVENT_ACTORS = ['customer', 'ai', 'staff', 'system'] as const;
export type SupportCaseEventActor = (typeof SUPPORT_CASE_EVENT_ACTORS)[number];

/** billing_refund_requests_requested_via_check. */
export const SUPPORT_REFUND_REQUESTED_VIA = ['form', 'support_assistant', 'staff'] as const;
export type SupportRefundRequestedVia = (typeof SUPPORT_REFUND_REQUESTED_VIA)[number];

// --- Customer-facing case status (spec table "Case") -------------------------

export const SUPPORT_CASE_CUSTOMER_STATUSES = [
  'submitted',
  'assigned',
  'in_progress',
  'waiting_for_you',
  'resolved',
  'closed',
] as const;
export type SupportCaseCustomerStatus = (typeof SUPPORT_CASE_CUSTOMER_STATUSES)[number];

export const SUPPORT_CASE_CUSTOMER_LABEL: Readonly<
  Record<SupportCaseCustomerStatus, { label: string; detail: string }>
> = {
  submitted: {
    label: 'Submitted, awaiting review',
    detail: 'A specialist will pick this up.',
  },
  assigned: { label: 'Assigned to a specialist', detail: 'A specialist has your case.' },
  in_progress: { label: 'In progress', detail: 'A specialist is working on it.' },
  waiting_for_you: {
    label: 'Waiting for your reply',
    detail: 'The support team needs something from you.',
  },
  resolved: { label: 'Resolved', detail: 'A reply reopens it.' },
  closed: { label: 'Closed', detail: 'A reply reopens it.' },
};

/** `open` has two customer labels, so the label depends on whether the case is assigned. */
export function supportCaseCustomerStatus(
  status: TicketStatus,
  assigned: boolean,
): SupportCaseCustomerStatus {
  switch (status) {
    case 'open':
      return assigned ? 'assigned' : 'submitted';
    case 'in_progress':
      return 'in_progress';
    case 'awaiting_customer':
      return 'waiting_for_you';
    case 'resolved':
      return 'resolved';
    case 'closed':
      return 'closed';
  }
}

// --- Message payloads (customer-visible; validated before insert) ------------

const SUPPORT_SAFE_URL = z
  .string()
  .max(2_000)
  .refine((url) => (url.startsWith('/') && !url.startsWith('//')) || url.startsWith('https://'), {
    message: 'A citation link is a same-site path or an https URL.',
  });

export const SupportCitationSchema = z
  .object({
    id: z.string().min(1).max(200),
    /** The article's title alone. */
    title: z.string().min(1).max(300),
    /** The section heading inside the article, when the passage is under one. */
    section: z.string().min(1).max(300).optional(),
    url: SUPPORT_SAFE_URL,
    snippet: z.string().max(600).optional(),
  })
  .strict();

export const SupportActionFactSchema = z
  .object({ label: z.string().min(1).max(80), value: z.string().min(1).max(200) })
  .strict();

/**
 * An action or refund card as stored in an assistant message. It never carries
 * a confirmation token: the owner obtains one from SUPPORT_ACTIONS_ISSUE_PATH
 * when the card is opened.
 */
export const SupportOfferedActionSchema = z
  .object({
    proposalId: z.string().uuid(),
    actionId: z.string().regex(/^[a-z][a-z0-9_.-]{0,63}$/),
    title: z.string().min(1).max(120),
    summary: z.string().min(1).max(600),
    effects: z.array(z.string().min(1).max(300)).max(8),
    facts: z.array(SupportActionFactSchema).max(8),
    reversible: z.boolean(),
    expiresAt: z.string().datetime().nullable(),
  })
  .strict();
export type SupportOfferedAction = z.infer<typeof SupportOfferedActionSchema>;

export const SUPPORT_ASSISTANT_TURN_KINDS = ['answer', 'ask', 'abstain', 'escalate'] as const;
export type SupportAssistantTurnKind = (typeof SUPPORT_ASSISTANT_TURN_KINDS)[number];

/** The payload of an `ai` message. Never model reasoning, tool input or staff-only findings. */
export const SupportAssistantPayloadSchema = z
  .object({
    citations: z.array(SupportCitationSchema).max(8),
    abstention: z.enum(SUPPORT_ABSTENTION_REASONS).nullable(),
    offeredActions: z.array(SupportOfferedActionSchema).max(4),
    /** The assistant suggests a person; the messenger shows the request control prominently. */
    humanOffered: z.boolean(),
    /** Account facts the answer rests on, read by a tool this turn, already customer-safe. */
    verifiedFacts: z.array(SupportActionFactSchema).max(8),
    /**
     * What the reply is, so the messenger can tell an answer from a question:
     * answer, ask (one missing detail), abstain (withheld or out of scope) or
     * escalate (handed to a person). Rows written before it read as answer.
     */
    turn: z.enum(SUPPORT_ASSISTANT_TURN_KINDS).default('answer'),
  })
  .strict();
export type SupportAssistantPayload = z.infer<typeof SupportAssistantPayloadSchema>;

export const EMPTY_SUPPORT_ASSISTANT_PAYLOAD: SupportAssistantPayload = {
  citations: [],
  abstention: null,
  offeredActions: [],
  humanOffered: false,
  verifiedFacts: [],
  turn: 'abstain',
};

/** The response commitment shown when a case opens, computed by the SLA service from settings. */
export const SupportResponseCommitmentSchema = z
  .object({
    text: z.string().min(1).max(300),
    earliestAt: z.string().datetime().nullable(),
    dueAt: z.string().datetime().nullable(),
  })
  .strict();
export type SupportResponseCommitment = z.infer<typeof SupportResponseCommitmentSchema>;

export const SUPPORT_REFUND_UPDATE_STATES = [
  'filed',
  'in_review',
  'pending',
  'refunded',
  'declined',
  'failed',
] as const;
export type SupportRefundUpdateState = (typeof SUPPORT_REFUND_UPDATE_STATES)[number];

/**
 * Known status events and their payloads. The thread may hold other event
 * types (the column takes any SUPPORT_EVENT_TYPE_PATTERN name); a client
 * renders an unknown one from its body as a plain status line.
 */
export const SupportEventPayloadSchemas = {
  case_opened: z
    .object({
      referenceId: z.string().min(1).max(40),
      commitment: SupportResponseCommitmentSchema.nullable(),
    })
    .strict(),
  case_reopened: z
    .object({
      referenceId: z.string().min(1).max(40),
      commitment: SupportResponseCommitmentSchema.nullable(),
    })
    .strict(),
  case_status_changed: z
    .object({
      from: z.enum(TICKET_STATUSES),
      to: z.enum(TICKET_STATUSES),
      customerStatus: z.enum(SUPPORT_CASE_CUSTOMER_STATUSES),
    })
    .strict(),
  case_assigned: z
    .object({
      assigneeDisplayName: z.string().min(1).max(SUPPORT_AUTHOR_DISPLAY_NAME_MAX_CHARS).nullable(),
    })
    .strict(),
  handler_changed: z
    .object({ from: z.enum(SUPPORT_HANDLERS), to: z.enum(SUPPORT_HANDLERS) })
    .strict(),
  refund_update: z
    .object({
      refundRequestId: z.string().uuid(),
      state: z.enum(SUPPORT_REFUND_UPDATE_STATES),
      amountCents: z.number().int().min(0).nullable(),
      currency: z
        .string()
        .regex(/^[a-z]{3}$/)
        .nullable(),
      facts: z.array(SupportActionFactSchema).max(8),
    })
    .strict(),
  action_completed: z
    .object({
      proposalId: z.string().uuid().nullable(),
      actionId: z.string().regex(/^[a-z][a-z0-9_.-]{0,63}$/),
      title: z.string().min(1).max(120),
      outcome: z.enum(['ok', 'denied', 'failed']),
      facts: z.array(SupportActionFactSchema).max(8),
    })
    .strict(),
  conversation_closed: z.object({ by: z.enum(['customer', 'staff', 'system']) }).strict(),
  conversation_reopened: z.object({ by: z.enum(['customer', 'staff']) }).strict(),
  /** The signed-in customer added a conversation they started signed out to their account. */
  conversation_claimed: z.object({}).strict(),
  /** The assistant could not answer (provider error, timeout); the messenger offers retry and a person. */
  assistant_unavailable: z
    .object({ answeringSeq: z.number().int().min(1), retryable: z.boolean() })
    .strict(),
} as const;

export type SupportKnownEventType = keyof typeof SupportEventPayloadSchemas;
export const SUPPORT_KNOWN_EVENT_TYPES = Object.keys(
  SupportEventPayloadSchemas,
) as readonly SupportKnownEventType[];
export type SupportEventPayload<T extends SupportKnownEventType> = z.infer<
  (typeof SupportEventPayloadSchemas)[T]
>;

export function isSupportKnownEventType(value: string): value is SupportKnownEventType {
  return Object.prototype.hasOwnProperty.call(SupportEventPayloadSchemas, value);
}

/** Narrows an event's payload, or returns null for an unknown type or a payload that does not fit. */
export function parseSupportEventPayload<T extends SupportKnownEventType>(
  eventType: T,
  payload: unknown,
): SupportEventPayload<T> | null {
  const parsed = SupportEventPayloadSchemas[eventType].safeParse(payload);
  return parsed.success ? (parsed.data as SupportEventPayload<T>) : null;
}

// --- Customer views ---------------------------------------------------------

/**
 * How a `user` message arrived when whoever wrote it had not signed in to the account it
 * names: through an emailed link, or on a form anyone can fill in (access recovery, an appeal
 * sent signed out). Written by the server. Such words are never shown as the customer's.
 */
export const SUPPORT_UNPROVEN_VIA = ['access_link', 'signed_out'] as const;
export type SupportUnprovenVia = (typeof SUPPORT_UNPROVEN_VIA)[number];

export function isSupportUnprovenVia(value: unknown): value is SupportUnprovenVia {
  return typeof value === 'string' && (SUPPORT_UNPROVEN_VIA as readonly string[]).includes(value);
}

interface SupportMessageViewBase {
  /** Position in the conversation; the cursor for `after`. */
  seq: number;
  body: string;
  createdAt: string;
}

export interface SupportCustomerMessageView extends SupportMessageViewBase {
  author: 'user';
  kind: 'message';
  eventType: null;
  authorDisplayName: null;
  /** Echoed so a client can match its optimistic send; delivered only once seq is known. */
  clientMessageId: string | null;
  /** `via` marks words nobody signed in wrote: shown as such, never as the account holder's. */
  payload: { via?: SupportUnprovenVia };
}

export interface SupportAssistantMessageView extends SupportMessageViewBase {
  author: 'ai';
  kind: 'message';
  eventType: null;
  authorDisplayName: null;
  clientMessageId: null;
  payload: SupportAssistantPayload;
}

export interface SupportSpecialistMessageView extends SupportMessageViewBase {
  author: 'agent';
  kind: 'message';
  eventType: null;
  /**
   * The specialist's first name, captured when written. Never an email or user
   * id. Null on messages from the retired live handoff, shown as "Support team".
   */
  authorDisplayName: string | null;
  clientMessageId: null;
  payload: Record<string, never>;
}

export interface SupportSystemMessageView extends SupportMessageViewBase {
  author: 'system';
  kind: 'message';
  eventType: null;
  authorDisplayName: null;
  clientMessageId: null;
  payload: Record<string, never>;
}

export interface SupportEventMessageView extends SupportMessageViewBase {
  author: 'system';
  kind: 'event';
  /** A SupportKnownEventType, or another name rendered generically from body. */
  eventType: string;
  authorDisplayName: null;
  clientMessageId: null;
  /** Narrow with parseSupportEventPayload. */
  payload: Record<string, unknown>;
}

export type SupportMessageView =
  | SupportCustomerMessageView
  | SupportAssistantMessageView
  | SupportSpecialistMessageView
  | SupportSystemMessageView
  | SupportEventMessageView;

/** The case as the customer sees it: no assignee id, handover, tags, priority or version. */
export interface SupportCaseView {
  ticketId: string;
  referenceId: string;
  status: TicketStatus;
  customerStatus: SupportCaseCustomerStatus;
  statusLabel: string;
  statusDetail: string;
  assigned: boolean;
  /** First name of the assigned specialist, when one is assigned. */
  assigneeDisplayName: string | null;
  category: SupportCaseCategory;
  waitingOn: SupportWaitingOn;
  /** When support owes the next reply; null while waiting on the customer or once resolved. */
  responseDueAt: string | null;
  openedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
}

export interface SupportConversationView {
  id: string;
  referenceId: string;
  title: string | null;
  status: SupportConversationStatus;
  handler: SupportHandler;
  createdAt: string;
  lastActivityAt: string;
  /** The highest seq allocated; a client holding it has the whole thread. */
  lastSeq: number;
  /**
   * An assistant turn is in flight for this conversation (server state, so a
   * reload during a turn still shows it). A turn past its time bound counts as
   * failed and posts `assistant_unavailable` instead.
   */
  assistantPending: boolean;
  case: SupportCaseView | null;
}

export interface SupportConversationSummary extends SupportConversationView {
  lastMessagePreview: string | null;
  lastMessageAuthor: SupportMessageAuthor | null;
  /** Set when the last message is a `user` one that nobody signed in wrote. */
  lastMessageVia: SupportUnprovenVia | null;
}

export interface SupportConversationListResponse {
  conversations: SupportConversationSummary[];
  nextCursor: string | null;
}

export interface SupportConversationThreadResponse {
  conversation: SupportConversationView;
  /** Messages with seq greater than the request's `after`, ascending. */
  messages: SupportMessageView[];
  /** Pass as `after` on the next poll. */
  nextAfter: number;
  hasMore: boolean;
  /** Server-chosen poll interval (D-2026-12-13-09). */
  pollIntervalMs: number;
}

export interface SupportConversationCreateResponse {
  conversation: SupportConversationView;
  /** True when the clientConversationId was seen before and the existing conversation returned. */
  replayed: boolean;
  /** The result of the first message, when the request carried one. */
  send: SupportSendMessageResponse | null;
}

export interface SupportSendMessageResponse {
  conversation: SupportConversationView;
  /** The stored customer message (the same row on a retried clientMessageId). */
  message: SupportCustomerMessageView;
  /** Thread rows this request already wrote after the customer's (events), ascending. */
  replies: SupportMessageView[];
  nextAfter: number;
  /**
   * The assistant is answering after the response; its reply arrives through
   * the thread poll. False when a person handles the conversation or on replay.
   */
  assistantPending: boolean;
  /** True when this clientMessageId was already stored; nothing new was written. */
  replayed: boolean;
}

export interface SupportEscalateResponse {
  conversation: SupportConversationView;
  case: SupportCaseView;
  commitment: SupportResponseCommitment | null;
  /** `details` as the message they became, or null when the customer added none. */
  message: SupportCustomerMessageView | null;
  /** The events this request posted (case_opened or case_reopened, handler_changed). */
  events: SupportEventMessageView[];
  nextAfter: number;
  /** True when the case was already open and waiting; nothing new was posted. */
  alreadyOpen: boolean;
}

export interface SupportClaimableConversationsResponse {
  conversations: SupportConversationSummary[];
}

export interface SupportClaimConversationResponse {
  conversation: SupportConversationView;
}

export interface SupportFeedbackResponse {
  kind: SupportFeedbackKind;
  recorded: true;
}

export interface SupportCloseResponse {
  conversation: SupportConversationView;
  events: SupportEventMessageView[];
  nextAfter: number;
}

// --- Customer requests -----------------------------------------------------

export const SupportClientIdSchema = z.string().regex(SUPPORT_CLIENT_ID_PATTERN);

export const SupportConversationListQuerySchema = z
  .object({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const SupportConversationThreadQuerySchema = z
  .object({
    after: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .strict();

export const SupportSendMessageRequestSchema = z
  .object({
    clientMessageId: SupportClientIdSchema,
    body: z.string().trim().min(1).max(SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS),
  })
  .strict();
export type SupportSendMessageRequest = z.infer<typeof SupportSendMessageRequestSchema>;

export const SupportConversationCreateRequestSchema = z
  .object({
    /** Makes a retried create return the same conversation. */
    clientConversationId: SupportClientIdSchema,
    surface: z.enum(['app', 'marketing']),
    productSurface: z.enum(SUPPORT_PRODUCT_SURFACES).optional(),
    /** Pathname the messenger was opened on; no query or fragment. */
    pagePath: z
      .string()
      .max(500)
      .regex(/^\/[^?#]*$/)
      .optional(),
    /** The first message, so one request starts the conversation and sends it. */
    message: SupportSendMessageRequestSchema.optional(),
  })
  .strict();
export type SupportConversationCreateRequest = z.infer<
  typeof SupportConversationCreateRequestSchema
>;

export const SupportEscalateRequestSchema = z
  .object({
    reason: z.enum(SUPPORT_CUSTOMER_ESCALATION_REASONS),
    details: z.string().trim().min(1).max(SUPPORT_ESCALATION_DETAILS_MAX_CHARS).optional(),
    /** Names `details` as a message, so a retried request says them once. */
    clientMessageId: SupportClientIdSchema.optional(),
    /** Required by the server for a signed-out customer; ignored when signed in. */
    contactEmail: z.string().trim().email().max(254).optional(),
    category: z.enum(SUPPORT_CASE_CATEGORIES).optional(),
    /** The diagnostics bundle the customer reviewed; validated and re-redacted on the server. */
    diagnostics: z.unknown().optional(),
  })
  .strict();
export type SupportEscalateRequest = z.infer<typeof SupportEscalateRequestSchema>;

const feedbackComment = z.string().trim().min(1).max(SUPPORT_FEEDBACK_COMMENT_MAX_CHARS).optional();

/** Mirrors support_feedback_shape: one row per kind and target; a second submit updates it. */
export const SupportFeedbackRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('answer'),
      messageSeq: z.number().int().min(1),
      helpful: z.boolean(),
      comment: feedbackComment,
    })
    .strict(),
  z
    .object({ kind: z.literal('resolution'), helpful: z.boolean(), comment: feedbackComment })
    .strict(),
  z
    .object({
      kind: z.literal('csat'),
      rating: z.number().int().min(1).max(5),
      comment: feedbackComment,
    })
    .strict(),
]);
export type SupportFeedbackRequest = z.infer<typeof SupportFeedbackRequestSchema>;

export const SupportCloseRequestSchema = z
  .object({ outcome: z.enum(['resolved', 'no_longer_needed']) })
  .strict();
export type SupportCloseRequest = z.infer<typeof SupportCloseRequestSchema>;

// --- Error reasons ---------------------------------------------------------

/**
 * Support-specific reasons, carried as `details.reason` on the canonical error
 * (NOT_FOUND, CONFLICT, VALIDATION_ERROR, FORBIDDEN). Not error codes.
 */
export const SUPPORT_ERROR_REASONS = [
  'conversation_not_found',
  'conversation_closed',
  'case_not_found',
  'case_closed',
  'assistant_not_handling',
  'stale_version',
  'unseen_customer_message',
  'client_id_reused',
  'contact_email_required',
  'access_link_invalid',
  'invalid_cursor',
  'assignee_not_eligible',
  'invalid_transition',
] as const;
export type SupportErrorReason = (typeof SUPPORT_ERROR_REASONS)[number];

export interface SupportErrorDetails {
  reason: SupportErrorReason;
  /** Present with stale_version and unseen_customer_message: the version the server holds now. */
  currentVersion?: number;
}

export function supportErrorReason(details: unknown): SupportErrorReason | null {
  if (typeof details !== 'object' || details === null) return null;
  const reason = (details as { reason?: unknown }).reason;
  return typeof reason === 'string' && (SUPPORT_ERROR_REASONS as readonly string[]).includes(reason)
    ? (reason as SupportErrorReason)
    : null;
}

// --- Staff desk: inbox (shape agreed with desk) ----------------------------

/** Inbox views; each is a predicate over real columns (lib/support/tickets, desk). */
export const SUPPORT_DESK_VIEWS = [
  'all_open',
  'new',
  'unassigned',
  'mine',
  'waiting_support',
  'waiting_customer',
  'escalated',
  'refund_review',
  'overdue',
  'resolved',
  'closed',
] as const;
export type SupportDeskView = (typeof SUPPORT_DESK_VIEWS)[number];

export const SUPPORT_DESK_PAGE_SIZE = 50;
export const SUPPORT_TICKET_TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
export const SUPPORT_TICKET_MAX_TAGS = 12;
export const SUPPORT_DESK_REFUND_REVIEWS_PATH = '/api/support/staff/refund-reviews';

export const SupportDeskInboxQuerySchema = z
  .object({
    view: z.enum(SUPPORT_DESK_VIEWS).default('all_open'),
    /** Reference, email, account id or title. */
    q: z.string().trim().max(200).optional(),
    status: z.enum(TICKET_STATUSES).optional(),
    category: z.enum(SUPPORT_CASE_CATEGORIES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    /** `me`, `none`, or a staff user id. */
    assignee: z.string().min(1).max(255).optional(),
    refund: z.enum(['pending', 'any', 'none']).optional(),
    createdFrom: z.string().datetime().optional(),
    createdTo: z.string().datetime().optional(),
    /** Opaque, server-issued. */
    cursor: z.string().max(200).optional(),
  })
  .strict();
export type SupportDeskInboxQuery = z.infer<typeof SupportDeskInboxQuerySchema>;

export interface SupportDeskPerson {
  userId: string;
  displayName: string;
}

export interface SupportDeskPendingRefund {
  requestId: string;
  amountMinor: number;
  currency: string;
  status: string;
}

/** The account a case or conversation names, and whether that account is who wrote it. */
export interface SupportDeskCustomer {
  userId: string | null;
  displayName: string | null;
  /** Null when the viewer may not see it or the customer gave none. */
  email: string | null;
  plan: string | null;
  /**
   * False when somebody who had not signed in opened it (access recovery, an appeal sent
   * signed out, a visitor who added it to the account later): the account is then only what it
   * is about. True for a visitor without one. Each message says for itself who wrote it.
   */
  isSender: boolean;
  /** The address that somebody gave, when it is not the account's own; null as `email` is. */
  senderEmail: string | null;
}

export interface SupportDeskCaseRow {
  ticketId: string;
  reference: string;
  conversationId: string;
  title: string;
  customer: SupportDeskCustomer;
  productSurface: SupportProductSurface | null;
  category: SupportCaseCategory;
  priority: TicketPriority;
  status: TicketStatus;
  waitingOn: SupportWaitingOn;
  handler: SupportHandler;
  assignee: SupportDeskPerson | null;
  escalationReason: SupportEscalationReason | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  lastCustomerMessageAt: string | null;
  lastStaffMessageAt: string | null;
  /** First 160 characters of the latest customer message. */
  lastCustomerMessagePreview: string | null;
  /** Set when nobody signed in wrote that message. */
  lastCustomerMessageVia: SupportUnprovenVia | null;
  firstResponseDueAt: string | null;
  firstResponseAt: string | null;
  responseDueAt: string | null;
  pendingRefund: SupportDeskPendingRefund | null;
  openEngineeringEscalation: boolean;
  version: number;
}

// --- Staff desk: refund reviews --------------------------------------------

/** A refund request on a support case, as the refund review screens show it. */
export interface SupportRefundReviewView {
  requestId: string;
  ticketId: string;
  conversationId: string | null;
  status: 'pending' | 'refunded' | 'declined';
  reason: RefundRequestReason;
  reasonLabel: string;
  /** What the customer wrote on the refund request itself, for this decision (D-2026-12-13-13). */
  details: string | null;
  chargeKind: 'plan' | 'top_up';
  chargeAmountCents: number;
  chargeCurrency: string;
  chargeCreatedAt: string;
  /** What the refund policy assessed when the request was filed. */
  assessment: 'statutory_withdrawal' | 'unused_within_policy' | 'needs_review';
  assessedRefundCents: number | null;
  /** App Store or Google Play: refunded by the store, recorded here once it has. */
  store: 'App Store' | 'Google Play' | null;
  billingCountry: string | null;
  /** A 14-day withdrawal: the least a reviewer must refund without an override, and the deadline. */
  statutory: { floorCents: number; dueAt: string; daysRemaining: number; overdue: boolean } | null;
  provider: { refundStatus: string | null; failureReason: string | null; checkedAt: string | null };
  requestedVia: string;
  refundAmountCents: number | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

/** One case waiting on a refund decision: the money and a header built from the request, never the customer's conversation. */
export interface SupportRefundReviewEntry {
  case: SupportDeskCaseRow;
  /** One line built from the refund request. */
  issue: string;
  review: SupportRefundReviewView | null;
}

export interface SupportRefundReviewListResponse {
  reviews: SupportRefundReviewEntry[];
}

export const SupportRefundReviewDecisionRequestSchema = z
  .object({
    requestId: z.string().uuid(),
    decision: z.enum(['approve', 'decline']),
    amountCents: z.number().int().positive().nullable(),
    note: z.string().trim().min(1).max(1000),
    statutoryOverride: z.string().trim().min(1).max(1000).nullable(),
    /** Approve of a plan payment only: also end the plan it paid for at once. */
    endPlan: z.boolean().default(false),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  })
  .strict();
export type SupportRefundReviewDecisionRequest = z.infer<
  typeof SupportRefundReviewDecisionRequestSchema
>;

export interface SupportRefundReviewDecisionResponse {
  /** refunded: the provider confirmed it; processing: the provider holds it and has not finished; declined. */
  outcome: 'refunded' | 'processing' | 'declined';
  review: SupportRefundReviewView;
  replayed: boolean;
}

export interface SupportDeskInboxPage {
  cases: SupportDeskCaseRow[];
  nextCursor: string | null;
  counts: Readonly<Record<SupportDeskView, number>>;
  serverTime: string;
}

// --- Staff desk: case detail -------------------------------------------------

/**
 * support_tickets.handover: staff-only structured summary written when the
 * case opens. Validated before write because part of it comes from the
 * assistant's turn.
 */
export const SupportCaseHandoverSchema = z
  .object({
    issue: z.string().max(2_000).default(''),
    findings: z.array(SupportActionFactSchema).max(20).default([]),
    stepsTried: z.array(z.string().min(1).max(300)).max(20).default([]),
    actionsTaken: z.array(z.string().min(1).max(300)).max(20).default([]),
    references: z.record(z.string().max(60), z.string().max(300)).default({}),
  })
  .strict();
export type SupportCaseHandover = z.infer<typeof SupportCaseHandoverSchema>;

export type SupportStaffMessageView = SupportMessageView & {
  /** The specialist who wrote an `agent` message; null for every other author. */
  authorUserId: string | null;
};

export interface SupportCaseNote {
  id: string;
  author: SupportDeskPerson;
  body: string;
  createdAt: string;
}

export interface SupportCaseEvent {
  id: string;
  actorKind: SupportCaseEventActor;
  actor: SupportDeskPerson | null;
  eventType: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface SupportToolRunView {
  id: string;
  tool: string;
  kind: SupportToolRunKind;
  actorKind: SupportToolRunActor;
  status: SupportToolRunStatus;
  summary: string;
  findings: Record<string, unknown>;
  errorCode: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface SupportRefundRequestSummary {
  id: string;
  status: 'pending' | 'refunded' | 'declined';
  chargeKind: 'plan' | 'top_up';
  chargeAmountCents: number;
  currency: string;
  assessment: 'statutory_withdrawal' | 'unused_within_policy' | 'needs_review';
  assessedRefundCents: number | null;
  refundAmountCents: number | null;
  requestedVia: SupportRefundRequestedVia;
  createdAt: string;
  decidedAt: string | null;
}

export interface SupportDeskCustomerContext {
  userId: string;
  email: string | null;
  displayName: string | null;
  plan: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  usagePercentage: number | null;
  usageResetAt: string | null;
  accountCreatedAt: string | null;
  previousCases: {
    ticketId: string;
    reference: string;
    title: string;
    status: TicketStatus;
    createdAt: string;
  }[];
  /** Which parts could not be read, so the panel says so instead of showing blanks as facts. */
  unavailable: string[];
}

export interface SupportDeskConversationView {
  id: string;
  status: SupportConversationStatus;
  handler: SupportHandler;
  handlerChangedAt: string | null;
  resolution: SupportConversationResolution | null;
  /** Nobody signed in started it and no account holds it. */
  visitor: boolean;
  surface: string;
  createdAt: string;
  lastActivityAt: string;
  messageSeq: number;
}

export type SupportDeskCase = SupportDeskCaseRow & {
  handover: SupportCaseHandover;
  assignedAt: string | null;
  reopenedCount: number;
  reopenedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  diagnostics: SupportDiagnostics | null;
};

/**
 * What a report or a rating says about the app it was sent from, as text the reporter's
 * app supplied. `platform` names the system or browser; the app itself is `source`.
 */
export const SUPPORT_REPORT_FIELDS = [
  'source',
  'type',
  'rating',
  'reason',
  'platform',
  'os',
  'os_version',
  'arch',
  'device',
  'version',
  'build',
  'app_mode',
  'component',
  'server_release',
  'feedback_context',
  'finish_reason',
  'conversation_id',
  'message_id',
  'run_id',
] as const;
export type SupportReportField = (typeof SUPPORT_REPORT_FIELDS)[number];
export type SupportReportContext = Partial<Record<SupportReportField, string>>;

export const SUPPORT_REPORT_FIELD_LABEL: Record<SupportReportField, string> = {
  source: 'Source',
  type: 'Kind',
  rating: 'Rating',
  reason: 'Reason',
  platform: 'Platform',
  os: 'System',
  os_version: 'System version',
  arch: 'Processor',
  device: 'Device',
  version: 'Version',
  build: 'Build',
  app_mode: 'App mode',
  component: 'Part of the app',
  server_release: 'Server release',
  feedback_context: 'Report type',
  finish_reason: 'Finish reason',
  conversation_id: 'Conversation',
  message_id: 'Message',
  run_id: 'Run',
};

/** The report a case was opened from, read from the report itself so the two cannot differ. */
export interface SupportDeskCaseReport {
  feedbackId: string;
  sentAt: string;
  /** When it was written, for one that waited in the app before it was sent. */
  writtenAt: string | null;
  pagePath: string | null;
  screenshotKey: string | null;
  context: SupportReportContext;
}

export interface SupportDeskCaseDetail {
  case: SupportDeskCase;
  /** Null for a case that did not start from a report. */
  report: SupportDeskCaseReport | null;
  conversation: SupportDeskConversationView;
  /** Every thread row; all are customer-visible by construction. */
  messages: SupportStaffMessageView[];
  nextAfter: number;
  notes: SupportCaseNote[];
  events: SupportCaseEvent[];
  toolRuns: SupportToolRunView[];
  refundRequests: SupportRefundRequestSummary[];
  engineeringEscalations: TicketEscalation[];
  customer: SupportDeskCustomerContext | null;
  assignableStaff: SupportDeskPerson[];
  serverTime: string;
}

// --- Staff desk: requests ----------------------------------------------------

export const SupportDeskCasePatchSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    category: z.enum(SUPPORT_CASE_CATEGORIES).optional(),
    /** A staff user id, or null to unassign. */
    assigneeUserId: z.string().min(1).max(255).nullable().optional(),
    tags: z
      .array(z.string().regex(SUPPORT_TICKET_TAG_PATTERN))
      .max(SUPPORT_TICKET_MAX_TAGS)
      .optional(),
  })
  .strict()
  .refine(
    (patch) =>
      patch.status !== undefined ||
      patch.priority !== undefined ||
      patch.category !== undefined ||
      patch.assigneeUserId !== undefined ||
      patch.tags !== undefined,
    { message: 'Name at least one change.' },
  );
export type SupportDeskCasePatch = z.infer<typeof SupportDeskCasePatchSchema>;

export const SupportDeskReplySchema = z
  .object({
    clientMessageId: SupportClientIdSchema,
    body: z.string().trim().min(1).max(SUPPORT_STAFF_MESSAGE_MAX_CHARS),
    /** What the case becomes after the reply. */
    then: z.enum(['awaiting_customer', 'in_progress', 'resolved']).default('awaiting_customer'),
    /** The last thread row the desk showed, so a reply cannot finish a case over a newer message. */
    lastSeenSeq: z.number().int().min(0).optional(),
  })
  .strict()
  .refine((reply) => reply.then !== 'resolved' || reply.lastSeenSeq !== undefined, {
    message: 'Name the last message read to resolve the case.',
    path: ['lastSeenSeq'],
  });
export type SupportDeskReply = z.infer<typeof SupportDeskReplySchema>;

export const SupportDeskNoteSchema = z
  .object({
    clientNoteId: SupportClientIdSchema,
    body: z.string().trim().min(1).max(SUPPORT_STAFF_MESSAGE_MAX_CHARS),
  })
  .strict();
export type SupportDeskNote = z.infer<typeof SupportDeskNoteSchema>;

export const SupportDeskHandlerChangeSchema = z
  .object({ expectedVersion: z.number().int().min(1) })
  .strict();
export type SupportDeskHandlerChange = z.infer<typeof SupportDeskHandlerChangeSchema>;

/**
 * A stale write answers 409 CONFLICT with details
 * `{ reason: 'stale_version', currentVersion }` (SupportErrorDetails); the desk
 * reloads the case detail to show what changed.
 */
export interface SupportDeskMutationResponse {
  case: SupportDeskCase;
  conversation: SupportDeskConversationView;
  /** Thread rows this request wrote (a reply, status events). */
  messages: SupportStaffMessageView[];
  nextAfter: number;
  replayed: boolean;
}

export interface SupportDeskNoteResponse {
  note: SupportCaseNote;
  replayed: boolean;
}

// --- Staff: conversations, with or without a case ---------------------------

/** Which conversations staff list: open ones, ones that ended, or every one. */
export const SUPPORT_CONVERSATION_LIST_STATES = ['active', 'finished', 'all'] as const;
export type SupportConversationListState = (typeof SUPPORT_CONVERSATION_LIST_STATES)[number];

export const SupportStaffConversationsQuerySchema = z
  .object({
    state: z.enum(SUPPORT_CONVERSATION_LIST_STATES).default('active'),
    handler: z.enum(SUPPORT_HANDLERS).optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export interface SupportStaffLiveConversationEntry {
  conversationId: string;
  referenceId: string;
  title: string | null;
  handler: SupportHandler;
  status: SupportConversationStatus;
  customer: SupportDeskCustomer;
  ticketId: string | null;
  lastMessagePreview: string | null;
  lastMessageAuthor: SupportMessageAuthor | null;
  /** Set when the last message is a `user` one that nobody signed in wrote. */
  lastMessageVia: SupportUnprovenVia | null;
  lastActivityAt: string;
  lastSeq: number;
}

export function supportStaffConversationPath(conversationId: string): string {
  return `${SUPPORT_STAFF_CONVERSATIONS_PATH}/${encodeURIComponent(conversationId)}`;
}

/** A conversation read by staff without a case (the review queue links here): the thread only, no notes, no customer email. */
export interface SupportStaffConversationDetail {
  conversation: SupportDeskConversationView;
  referenceId: string;
  ticketId: string | null;
  messages: SupportStaffMessageView[];
  nextAfter: number;
  serverTime: string;
}

export interface SupportStaffConversationsResponse {
  conversations: SupportStaffLiveConversationEntry[];
  nextCursor: string | null;
  pollIntervalMs: number;
}

// --- Staff: review queue -----------------------------------------------------

export const SUPPORT_STAFF_REVIEW_PATH = '/api/support/staff/review';

export function supportStaffReviewItemPath(itemId: string): string {
  return `${SUPPORT_STAFF_REVIEW_PATH}/${encodeURIComponent(itemId)}`;
}

/** support_review_items kind check (0481). */
export const SUPPORT_REVIEW_KINDS = [
  'abstention',
  'negative_feedback',
  'ai_unable_escalation',
  'knowledge_conflict',
  'tool_failure',
] as const;
export type SupportReviewKind = (typeof SUPPORT_REVIEW_KINDS)[number];

export const SUPPORT_REVIEW_KIND_LABEL: Readonly<Record<SupportReviewKind, string>> = {
  abstention: 'The assistant could not answer',
  negative_feedback: 'The customer said the answer did not help',
  ai_unable_escalation: 'Handed to a person because the assistant was unable',
  knowledge_conflict: 'A help article contradicts what the team said',
  tool_failure: 'An account check failed',
};

export const SUPPORT_REVIEW_STATUSES = ['open', 'reviewed'] as const;
export type SupportReviewStatus = (typeof SUPPORT_REVIEW_STATUSES)[number];

export const SupportReviewListQuerySchema = z
  .object({
    status: z.enum(SUPPORT_REVIEW_STATUSES).default('open'),
    kind: z.enum(SUPPORT_REVIEW_KINDS).optional(),
    cursor: z.string().min(1).max(200).optional(),
  })
  .strict();
export type SupportReviewListQuery = z.infer<typeof SupportReviewListQuerySchema>;

export interface SupportReviewItem {
  id: string;
  conversationId: string;
  referenceId: string;
  ticketId: string | null;
  kind: SupportReviewKind;
  /** Machine reason: the abstention, the failed tool, the escalation reason. */
  reason: string;
  /** The customer message the assistant was answering, first 500 characters. */
  question: string | null;
  /** Set when nobody signed in wrote that message. */
  questionVia: SupportUnprovenVia | null;
  /** The assistant reply the item is about, when there is one. */
  assistantSeq: number | null;
  createdAt: string;
  status: SupportReviewStatus;
  reviewedBy: SupportDeskPerson | null;
  reviewedAt: string | null;
  note: string | null;
}

export interface SupportReviewListResponse {
  items: SupportReviewItem[];
  nextCursor: string | null;
  /** Open items per kind, for the filter. */
  counts: Readonly<Record<SupportReviewKind, number>>;
}

export const SupportReviewDecisionSchema = z
  .object({
    expectedStatus: z.literal('open'),
    status: z.literal('reviewed'),
    note: z.string().trim().min(1).max(2_000).optional(),
  })
  .strict();
export type SupportReviewDecision = z.infer<typeof SupportReviewDecisionSchema>;

export interface SupportReviewDecisionResponse {
  item: SupportReviewItem;
}

// --- Staff: metrics (P7) ---------------------------------------------------

export const SupportMetricsQuerySchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
  })
  .strict()
  .refine((window) => Date.parse(window.from) < Date.parse(window.to), {
    message: 'from must be before to',
  });

export interface SupportDurationStat {
  count: number;
  medianMinutes: number | null;
  p90Minutes: number | null;
}

/** Every value is counted from rows in the window; none is a constant or an estimate. */
export interface SupportMetricsView {
  window: { from: string; to: string };
  generatedAt: string;
  conversations: number;
  casesOpened: number;
  /** Open now, regardless of window. */
  unassigned: number;
  activeHuman: number;
  overdue: number;
  pendingRefunds: number;
  /** Conversations whose resolution is ai_confirmed (the customer said it resolved it). */
  aiResolved: number;
  escalated: number;
  reopened: number;
  firstResponse: SupportDurationStat;
  resolutionTime: SupportDurationStat;
  sla: { met: number; breached: number; complianceRate: number | null };
  csat: {
    responses: number;
    average: number | null;
    distribution: [number, number, number, number, number];
  };
  topCategories: { category: SupportCaseCategory; count: number }[];
  /** Assistant replies that abstained for lack of a source, the knowledge-gap list. */
  unansweredQuestions: {
    count: number;
    recent: { conversationId: string; referenceId: string; question: string; at: string }[];
  };
}
