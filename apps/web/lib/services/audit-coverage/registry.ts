import type { AuditEventType } from '@/lib/security-audit';

/**
 * Why a mutating route emits no audit event. Only `gap` is a defect; the rest
 * are decisions, and each one has to stay true for the route it is claimed for.
 */
export type UnauditedReason =
  | 'own_content'
  | 'dedicated_record'
  | 'no_governed_state'
  | 'inbound_callback'
  | 'pre_account'
  | 'gap';

export interface UnauditedRoute {
  route: string;
  reason: UnauditedReason;
  /** Only for `gap`: the event the route must emit once its owner adds it. */
  expectedEvent?: string;
}

/**
 * Every mutating route that records nothing, with the reason it does not.
 *
 * The test beside this file fails when a route leaves the list without being
 * audited, when a listed route starts emitting, and when a new mutating route
 * lands without a decision, which is the only way this stays true.
 */
export const UNAUDITED_MUTATING_ROUTES: readonly UnauditedRoute[] = [
  { route: 'ads/controls/data/route.ts', reason: 'own_content' },
  { route: 'ads/controls/route.ts', reason: 'own_content' },
  { route: 'ads/decision/route.ts', reason: 'dedicated_record' },
  { route: 'ads/events/route.ts', reason: 'dedicated_record' },
  { route: 'analytics/events/route.ts', reason: 'own_content' },
  { route: 'artifacts/publish/[token]/data/route.ts', reason: 'own_content' },
  { route: 'artifacts/runtime/[token]/storage/route.ts', reason: 'own_content' },
  { route: 'auth/device/code/route.ts', reason: 'no_governed_state' },
  { route: 'beta/apply/route.ts', reason: 'pre_account' },
  { route: 'chat/conversations/[id]/branches/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/[id]/keep/route.ts', reason: 'own_content' },
  {
    route: 'chat/conversations/[id]/messages/[messageId]/follow-ups/route.ts',
    reason: 'own_content',
  },
  { route: 'chat/conversations/[id]/messages/[messageId]/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/[id]/messages/bulk/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/[id]/messages/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/[id]/restore/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/[id]/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/bulk/route.ts', reason: 'own_content' },
  { route: 'chat/conversations/route.ts', reason: 'own_content' },
  { route: 'code/local-sessions/activity/route.ts', reason: 'no_governed_state' },
  { route: 'consent/route.ts', reason: 'dedicated_record' },
  { route: 'council/estimate/route.ts', reason: 'no_governed_state' },
  { route: 'council/presets/[id]/route.ts', reason: 'own_content' },
  { route: 'council/presets/route.ts', reason: 'own_content' },
  { route: 'eligibility/route.ts', reason: 'dedicated_record' },
  { route: 'email/unsubscribe/route.ts', reason: 'dedicated_record' },
  { route: 'devices/heartbeat/route.ts', reason: 'no_governed_state' },
  { route: 'feedback/route.ts', reason: 'own_content' },
  { route: 'feedback/reports/[reportId]/still-happens/route.ts', reason: 'dedicated_record' },
  { route: 'files/intakes/[intakeId]/route.ts', reason: 'own_content' },
  { route: 'files/uploads/[uploadId]/parts/route.ts', reason: 'own_content' },
  { route: 'files/uploads/[uploadId]/route.ts', reason: 'own_content' },
  { route: 'files/uploads/route.ts', reason: 'own_content' },
  { route: 'github/issues/route.ts', reason: 'own_content' },
  { route: 'health-space/route.ts', reason: 'own_content' },
  { route: 'interactive-cards/respond/route.ts', reason: 'own_content' },
  { route: 'library/route.ts', reason: 'own_content' },
  {
    route: 'llm/v1/chat/completions/runs/[runId]/resume/stream/route.ts',
    reason: 'no_governed_state',
  },
  { route: 'llm/v1/route/preview/route.ts', reason: 'no_governed_state' },
  { route: 'me/routing-preferences/route.ts', reason: 'own_content' },
  { route: 'me/session-heartbeat/route.ts', reason: 'no_governed_state' },
  { route: 'media/route.ts', reason: 'own_content' },
  { route: 'media/image/cancel/route.ts', reason: 'own_content' },
  { route: 'media/keep/route.ts', reason: 'own_content' },
  { route: 'media/video/cancel/route.ts', reason: 'own_content' },
  { route: 'improvement/runner/claim/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/deployments/[deploymentId]/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/history/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/observations/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/tasks/[taskId]/finish/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/tasks/[taskId]/heartbeat/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/tasks/[taskId]/steps/route.ts', reason: 'dedicated_record' },
  { route: 'improvement/runner/watch/route.ts', reason: 'dedicated_record' },
  { route: 'media/video/openrouter-webhook/route.ts', reason: 'inbound_callback' },
  { route: 'memory/[id]/restore/route.ts', reason: 'own_content' },
  { route: 'memory/[id]/route.ts', reason: 'own_content' },
  { route: 'memory/commands/route.ts', reason: 'own_content' },
  { route: 'memory/import/route.ts', reason: 'own_content' },
  { route: 'memory/route.ts', reason: 'own_content' },
  { route: 'memory/sync/route.ts', reason: 'no_governed_state' },
  { route: 'mobile/content-report/route.ts', reason: 'dedicated_record' },
  { route: 'mobile/feedback/route.ts', reason: 'own_content' },
  { route: 'mobile/push-token/route.ts', reason: 'no_governed_state' },
  { route: 'notifications/route.ts', reason: 'own_content' },
  { route: 'page-context/read/route.ts', reason: 'no_governed_state' },
  { route: 'pair/standing/route.ts', reason: 'no_governed_state' },
  { route: 'projects/[id]/duplicate/route.ts', reason: 'own_content' },
  { route: 'projects/[id]/knowledge-files/[fileId]/reindex/route.ts', reason: 'own_content' },
  { route: 'projects/[id]/knowledge-files/google-drive/route.ts', reason: 'own_content' },
  { route: 'projects/[id]/knowledge-files/route.ts', reason: 'own_content' },
  { route: 'referrals/code/route.ts', reason: 'own_content' },
  { route: 'settings/organization/active/route.ts', reason: 'no_governed_state' },
  // Only starts Sign in with Slack: it sets the short-lived state cookie and returns the authorize URL.
  // The link itself is written, and audited as slack_account_linked, by slack/oauth/callback/link.
  { route: 'slack/link/route.ts', reason: 'no_governed_state' },
  { route: 'settings/preferences/route.ts', reason: 'own_content' },
  { route: 'settings/sync/route.ts', reason: 'no_governed_state' },
  { route: 'settings/workspaces/route.ts', reason: 'no_governed_state' },
  { route: 'stripe-webhook/route.ts', reason: 'inbound_callback' },
  { route: 'study/sessions/route.ts', reason: 'own_content' },
  { route: 'support/actions/issue/route.ts', reason: 'no_governed_state' },
  { route: 'support/conversations/[conversationId]/claim/route.ts', reason: 'dedicated_record' },
  { route: 'support/conversations/[conversationId]/close/route.ts', reason: 'dedicated_record' },
  { route: 'support/conversations/[conversationId]/escalate/route.ts', reason: 'dedicated_record' },
  { route: 'support/conversations/[conversationId]/feedback/route.ts', reason: 'own_content' },
  { route: 'support/conversations/[conversationId]/messages/route.ts', reason: 'own_content' },
  { route: 'support/conversations/route.ts', reason: 'own_content' },
  { route: 'support/diagnostics/route.ts', reason: 'dedicated_record' },
  { route: 'support/tickets/[ticketId]/escalate/route.ts', reason: 'dedicated_record' },
  { route: 'support/tickets/[ticketId]/route.ts', reason: 'dedicated_record' },
  { route: 'support/tickets/route.ts', reason: 'dedicated_record' },
  { route: 'telemetry/client/route.ts', reason: 'no_governed_state' },
  { route: 'terms/accept/route.ts', reason: 'dedicated_record' },
  { route: 'upgrade/preview/route.ts', reason: 'no_governed_state' },
  { route: 'uploads/chat-attachment/complete/route.ts', reason: 'own_content' },
  { route: 'uploads/chat-attachment/from-library/route.ts', reason: 'own_content' },
  { route: 'uploads/chat-attachment/put/route.ts', reason: 'own_content' },
  { route: 'uploads/chat-attachment/staged/route.ts', reason: 'own_content' },
  { route: 'uploads/knowledge-file/put/route.ts', reason: 'own_content' },
  { route: 'uploads/local-project-knowledge/route.ts', reason: 'own_content' },
  { route: 'uploads/presign/route.ts', reason: 'own_content' },
  { route: 'usage/discrepancy/route.ts', reason: 'dedicated_record' },
  { route: 'voice/transcribe/route.ts', reason: 'dedicated_record' },
  { route: 'voice/live/sessions/[sessionId]/settings/route.ts', reason: 'own_content' },
  // Moves the person's own live call to another model; the session row keeps every backend it
  // used, and the call is priced from that record.
  { route: 'voice/live/sessions/[sessionId]/backend/route.ts', reason: 'own_content' },
  // Closing settles the session and writes the managed usage request and cost
  // ledger rows that record it.
  { route: 'voice/live/sessions/[sessionId]/close/route.ts', reason: 'dedicated_record' },
  { route: 'waitlist/public/route.ts', reason: 'pre_account' },
  { route: 'waitlist/route.ts', reason: 'pre_account' },
  { route: 'web-push/route.ts', reason: 'no_governed_state' },
  { route: 'webhooks/connectors/[triggerId]/route.ts', reason: 'inbound_callback' },
  { route: 'webhooks/gmail/route.ts', reason: 'inbound_callback' },
  { route: 'webhooks/google-calendar/route.ts', reason: 'inbound_callback' },
  { route: 'webhooks/slack/route.ts', reason: 'inbound_callback' },
  {
    route: 'developers/webhooks/[endpointId]/deliveries/[deliveryId]/redeliver/route.ts',
    reason: 'dedicated_record',
  },
  { route: 'developers/webhooks/[endpointId]/test/route.ts', reason: 'dedicated_record' },
  { route: 'llm/v1/chat/completions/guest/route.ts', reason: 'pre_account' },
  { route: 'llm/v1/chat/completions/runs/[runId]/steer/route.ts', reason: 'own_content' },
  {
    route: 'llm/v1/chat/completions/runs/[runId]/steer/[steerId]/route.ts',
    reason: 'own_content',
  },
  { route: 'agents/collaboration/route.ts', reason: 'no_governed_state' },
  { route: 'agents/communication/[id]/route.ts', reason: 'no_governed_state' },
  { route: 'agents/communication/route.ts', reason: 'no_governed_state' },
  { route: 'agents/log-message/route.ts', reason: 'no_governed_state' },
  { route: 'agents/session/route.ts', reason: 'no_governed_state' },
  { route: 'agents/tool-executions/route.ts', reason: 'no_governed_state' },
  { route: 'agents/tools/route.ts', reason: 'no_governed_state' },
  { route: 'artifacts/runtime/[token]/connectors/route.ts', reason: 'no_governed_state' },
  { route: 'github/install/pending/route.ts', reason: 'no_governed_state' },
  // Answers whether the user's own authorization finished and spends its one-time nonce; the grant
  // is written, and audited as connector_added, by lib/connectors/finish-authorization.
  { route: 'connectors/oauth/intent/route.ts', reason: 'no_governed_state' },
  { route: 'usage/deduct/route.ts', reason: 'no_governed_state' },
  { route: 'usage/estimate/route.ts', reason: 'no_governed_state' },
  { route: 'artifacts/[artifactId]/comments/[commentId]/route.ts', reason: 'own_content' },
  { route: 'artifacts/[artifactId]/comments/route.ts', reason: 'own_content' },
  { route: 'artifacts/export/google-docs/route.ts', reason: 'own_content' },
  { route: 'artifacts/save-to-drive/route.ts', reason: 'own_content' },
  { route: 'artifacts/save-to-onedrive/route.ts', reason: 'own_content' },
  { route: 'artifacts/library/[itemId]/route.ts', reason: 'own_content' },
  { route: 'artifacts/library/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/conversations/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/files/[fileId]/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/files/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/memory/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/publish/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/restore/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/status/route.ts', reason: 'own_content' },
  { route: 'custom-agents/[id]/thread/route.ts', reason: 'own_content' },
  { route: 'custom-agents/assistant/route.ts', reason: 'own_content' },
  { route: 'custom-agents/import/route.ts', reason: 'own_content' },
  { route: 'custom-agents/route.ts', reason: 'own_content' },
  { route: 'developers/prompts/[promptId]/cases/[caseId]/route.ts', reason: 'own_content' },
  { route: 'developers/prompts/[promptId]/cases/route.ts', reason: 'own_content' },
  { route: 'developers/prompts/[promptId]/route.ts', reason: 'own_content' },
  {
    route: 'developers/prompts/[promptId]/runs/[runId]/results/[resultId]/route.ts',
    reason: 'own_content',
  },
  { route: 'developers/prompts/[promptId]/runs/[runId]/results/route.ts', reason: 'own_content' },
  { route: 'developers/prompts/[promptId]/runs/route.ts', reason: 'own_content' },
  { route: 'developers/prompts/[promptId]/versions/route.ts', reason: 'own_content' },
  { route: 'developers/prompts/route.ts', reason: 'own_content' },
  { route: 'memory/summary/route.ts', reason: 'own_content' },
  { route: 'projects/[id]/knowledge-files/[fileId]/refresh/route.ts', reason: 'own_content' },
  { route: 'partners/apply/route.ts', reason: 'pre_account' },
  { route: 'usage/reset-reminder/route.ts', reason: 'no_governed_state' },
] as const;

export interface RequiredRouteAuditEvents {
  route: string;
  eventTypes: readonly AuditEventType[];
}

export interface RouteHandlerDelegate {
  route: string;
  /** The service the route hands its whole request to, relative to the app root. */
  handler: string;
}

/**
 * Routes whose handler lives in a service that other callers share. The modules
 * that record their events are one import beyond that service, so the sweep
 * follows these declared handlers one hop further and no others.
 */
export const ROUTE_HANDLER_DELEGATES: readonly RouteHandlerDelegate[] = [
  {
    route: 'artifacts/runtime/[token]/complete/route.ts',
    handler: 'app/api/artifacts/runtime/artifact-completion.ts',
  },
  {
    route: 'artifacts/runtime/live/[artifactId]/complete/route.ts',
    handler: 'app/api/artifacts/runtime/artifact-completion.ts',
  },
  {
    route: 'llm/v1/chat/completions/resume-caller/route.ts',
    handler: 'app/api/llm/v1/chat/completions/lib/tool-result-resume.ts',
  },
  {
    route: 'llm/v1/chat/completions/resume-device/route.ts',
    handler: 'app/api/llm/v1/chat/completions/lib/tool-result-resume.ts',
  },
  { route: 'models/free-quota/completions/route.ts', handler: 'lib/server/free-quota-turn.ts' },
];

export const REQUIRED_ROUTE_AUDIT_EVENTS: readonly RequiredRouteAuditEvents[] = [
  { route: 'billing/refund-requests/route.ts', eventTypes: ['refund_requested'] },
  {
    route: 'chat/conversations/[id]/code-runs/route.ts',
    eventTypes: ['tool_executed'],
  },
  {
    route: 'chat/conversations/[id]/mail/route.ts',
    eventTypes: ['tool_approval_decided', 'tool_executed'],
  },
  {
    route: 'chat/conversations/[id]/tool-grants/[grantId]/route.ts',
    eventTypes: ['connector_setting_changed'],
  },
  {
    route: 'code/sessions/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  {
    route: 'code/sessions/handoff/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  {
    route: 'code/environments/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  {
    route: 'code/environments/[environmentId]/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  { route: 'github/install/complete/route.ts', eventTypes: ['connector_added'] },
  {
    route: 'share/route.ts',
    eventTypes: ['share_link_created', 'share_link_updated', 'share_link_revoked'],
  },
  {
    route: 'share/[token]/route.ts',
    eventTypes: ['organization_share_granted', 'organization_share_revoked', 'share_link_revoked'],
  },
  {
    route: 'code/sessions/[sessionId]/agent/cancel/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  {
    route: 'code/sessions/[sessionId]/close/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  {
    route: 'code/sessions/[sessionId]/route.ts',
    eventTypes: ['code_session_lifecycle_changed'],
  },
  {
    route: 'connectors/[connectorId]/mcp/route.ts',
    eventTypes: ['data_accessed', 'tool_executed'],
  },
  {
    route: 'connectors/permissions/route.ts',
    eventTypes: ['connector_setting_changed'],
  },
  {
    route: 'llm/v1/chat/completions/approve/route.ts',
    eventTypes: ['tool_approval_decided'],
  },
  {
    route: 'llm/v1/chat/completions/runs/[runId]/archive/route.ts',
    eventTypes: ['agent_run_lifecycle_changed'],
  },
  {
    route: 'voice/live/sessions/[sessionId]/tools/route.ts',
    eventTypes: ['tool_approval_decided'],
  },
  {
    route: 'llm/v1/chat/completions/runs/[runId]/pause/route.ts',
    eventTypes: ['agent_run_lifecycle_changed'],
  },
  {
    route: 'llm/v1/chat/completions/runs/[runId]/resume/route.ts',
    eventTypes: ['agent_run_lifecycle_changed'],
  },
  { route: 'council/runs/route.ts', eventTypes: ['agent_run_lifecycle_changed'] },
  { route: 'council/runs/[id]/actions/route.ts', eventTypes: ['agent_run_lifecycle_changed'] },
  { route: 'custom-agents/[id]/computer/route.ts', eventTypes: ['agent_computer_changed'] },
  {
    route: 'custom-agents/[id]/computer/control/route.ts',
    eventTypes: ['agent_computer_changed'],
  },
  {
    route: 'custom-agents/[id]/computer/credential/route.ts',
    eventTypes: ['agent_computer_changed'],
  },
  {
    route: 'custom-agents/[id]/computer/rules/route.ts',
    eventTypes: ['agent_computer_changed'],
  },
  { route: 'custom-agents/[id]/computer/view/route.ts', eventTypes: ['agent_computer_changed'] },
  {
    route: 'llm/v1/chat/completions/runs/[runId]/route.ts',
    eventTypes: ['agent_run_lifecycle_changed'],
  },
  { route: 'mobile/iap/verify/route.ts', eventTypes: ['mobile_purchase_verified'] },
  { route: 'plugins/[id]/settings/route.ts', eventTypes: ['plugin_setting_changed'] },
  {
    route: 'plugins/authored/route.ts',
    eventTypes: ['plugin_marketplace_changed'],
  },
  {
    route: 'plugins/marketplace-installations/[id]/settings/route.ts',
    eventTypes: ['plugin_setting_changed'],
  },
  {
    route: 'plugins/marketplaces/[id]/refresh/route.ts',
    eventTypes: ['plugin_marketplace_changed'],
  },
  {
    route: 'plugins/marketplaces/[id]/route.ts',
    eventTypes: ['plugin_marketplace_changed'],
  },
  {
    route: 'plugins/marketplaces/route.ts',
    eventTypes: ['plugin_marketplace_changed'],
  },
  { route: 'plugins/uploads/route.ts', eventTypes: ['plugin_marketplace_changed'] },
  { route: 'privacy/requests/route.ts', eventTypes: ['privacy_request_submitted'] },
  {
    route: 'settings/organization/shared/artifacts/[artifactId]/route.ts',
    eventTypes: ['organization_share_revoked'],
  },
  {
    route: 'settings/organization/shared/connectors/[connectorId]/route.ts',
    eventTypes: ['organization_share_granted', 'organization_share_revoked'],
  },
  {
    route: 'settings/organization/shared/conversations/[sharedSessionId]/route.ts',
    eventTypes: ['organization_share_revoked'],
  },
  {
    route: 'settings/team/invitations/accept/route.ts',
    eventTypes: ['member_joined', 'member_invitation_declined'],
  },
  {
    route: 'support/actions/confirm/route.ts',
    eventTypes: ['support_action_confirmed'],
  },
  {
    route: 'support/actions/propose/route.ts',
    eventTypes: ['support_action_proposed'],
  },
  {
    route: 'models/free-quota/completions/route.ts',
    eventTypes: ['provider_egress_refused'],
  },
  { route: 'webhooks/slack-interactions/route.ts', eventTypes: ['tool_approval_decided'] },
  {
    route: 'code/sessions/[sessionId]/agent/approvals/route.ts',
    eventTypes: ['tool_approval_decided'],
  },
  {
    route: 'code/sessions/[sessionId]/provider-proxy/[...path]/route.ts',
    eventTypes: ['provider_egress_refused'],
  },
  { route: 'settings/spend-limit/route.ts', eventTypes: ['spend_limit_changed'] },
  { route: 'artifacts/publish/[token]/viewers/route.ts', eventTypes: ['share_link_updated'] },
  { route: 'artifacts/publish/route.ts', eventTypes: ['share_link_updated'] },
  {
    route: 'artifacts/publish/[token]/versions/[version]/route.ts',
    eventTypes: ['share_link_updated'],
  },
] as const;

export type AuditedSurface = 'chrome' | 'vscode' | 'cli' | 'desktop' | 'mobile';

export interface SurfaceAuditCoverage {
  surface: AuditedSurface;
  action: string;
  /** The web route the surface calls; the audit record is written there. */
  route: string;
  /** The module that calls recordAuditEvent, which is rarely the route itself. */
  emitter: string;
  eventType: AuditEventType;
  /** The path the surface's own source must contain, proving it reaches the route. */
  endpoint: string;
}

/**
 * The governed actions each non-web surface performs, and the web route whose
 * audit record covers it. No surface writes the enterprise trail itself: they
 * all act through the same API, which is what makes one trail complete.
 */
export const SURFACE_AUDIT_COVERAGE: readonly SurfaceAuditCoverage[] = [
  {
    surface: 'cli',
    action: 'run a tool the workspace governs',
    route: 'llm/v1/chat/completions/route.ts',
    emitter: 'app/api/llm/v1/chat/completions/lib/tool-loop.ts',
    eventType: 'tool_executed',
    endpoint: '/api/llm/v1/chat/completions',
  },
  {
    surface: 'cli',
    action: 'sign in from a terminal through the device flow',
    route: 'auth/device/approve/route.ts',
    emitter: 'app/api/auth/device/approve/route.ts',
    eventType: 'device_authorization_approved',
    endpoint: '/api/auth/device/code',
  },
  {
    surface: 'cli',
    action: 'change the workspace connector policy',
    route: 'settings/organization/connector-policy/route.ts',
    emitter: 'app/api/settings/organization/connector-policy/route.ts',
    eventType: 'admin_policy_changed',
    endpoint: '/api/settings/organization/connector-policy',
  },
  {
    surface: 'chrome',
    action: 'act on a page under browser automation',
    route: 'llm/v1/chat/completions/route.ts',
    emitter: 'app/api/llm/v1/chat/completions/lib/tool-loop.ts',
    eventType: 'browser_action',
    endpoint: '/api/llm/v1/chat/completions',
  },
  {
    surface: 'chrome',
    action: 'revoke a browser session from the extension',
    route: 'settings/sessions/route.ts',
    emitter: 'app/api/settings/sessions/route.ts',
    eventType: 'session_revoked',
    endpoint: '/api/settings/sessions/',
  },
  {
    surface: 'vscode',
    action: 'run a tool the workspace governs',
    route: 'llm/v1/chat/completions/route.ts',
    emitter: 'app/api/llm/v1/chat/completions/lib/tool-loop.ts',
    eventType: 'tool_executed',
    endpoint: '/api/llm/v1',
  },
  {
    surface: 'vscode',
    action: 'sign in from the editor through the device flow',
    route: 'auth/device/approve/route.ts',
    emitter: 'app/api/auth/device/approve/route.ts',
    eventType: 'device_authorization_approved',
    endpoint: '/api/auth/device/code',
  },
] as const;
