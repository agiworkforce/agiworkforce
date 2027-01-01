import { NextRequest, NextResponse } from 'next/server';
import { KEY_VALUE_PROVIDER_ENV, selectKeyValueProvider } from '@agiworkforce/key-value';
import {
  BILLING_PLAN_PRODUCT_LIMITS,
  getPlanMaxConcurrentTurns,
  type ManagedTurnSlotReading,
} from '@agiworkforce/types';
import { logger } from './logger';
import { recordAdmittedRateLimit } from './rate-limit-headers';
import {
  hasSharedStoreCredentials,
  isRateLimitProductionRuntime,
  resolveRedisOutagePolicy,
} from './redis-outage-policy';
import { GUEST_CHAT_CONFIG } from './guest-chat/config';
import type { KeyValueBatch, KeyValueProvider, KeyValueStore } from '@agiworkforce/key-value';
import { MANAGED_TURN_SLOT_TTL_SECONDS, managedTurnSlotKey } from './managed-turn-slots';
import { getKeyValueProvider, getKeyValueRateLimiter, getKeyValueStore } from './server/key-value';
import { BLOCK_APPEAL_PATH, logRateLimitExceeded } from './security-audit';

export { REDIS_OUTAGE_POLICY_ENV, resolveRedisOutagePolicy } from './redis-outage-policy';

const hasRedisEnv = hasSharedStoreCredentials();
const isProductionRuntime = isRateLimitProductionRuntime();

if (isProductionRuntime && !hasRedisEnv) {
  throw new Error(
    'SEV-WEB-13: a shared Redis is required in production, set ' +
      'UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or the Vercel KV ' +
      'integration names KV_REST_API_URL + KV_REST_API_TOKEN), or on a server of ' +
      'your own AGI_KV_PROVIDER=redis + AGI_KV_REDIS_URL. In-memory rate ' +
      'limiting is ineffective across instances. Set them for this deployment ' +
      'and redeploy.',
  );
}

// The check above reads the credentials, but the limiter is built from the
// provider the key-value factory selects, and an explicit AGI_KV_PROVIDER wins
// over the credentials. A production process with the credentials present and
// AGI_KV_PROVIDER=memory would otherwise pass that check and count every
// ceiling, fail-closed ones included, in this process alone.
if (isProductionRuntime && selectKeyValueProvider() === 'memory') {
  throw new Error(
    `SEV-WEB-13: ${KEY_VALUE_PROVIDER_ENV}=memory keeps rate-limit counters in this process ` +
      'only, so each function instance enforces its own ceilings. A production runtime ' +
      `needs a shared store: unset ${KEY_VALUE_PROVIDER_ENV} to use the Redis REST ` +
      'credentials, or set it to upstash or redis.',
  );
}

const RATE_LIMIT_SCALE_ENV = 'AGI_RATE_LIMIT_SCALE';
const SHARED_STORE_QUOTA_MARKER = 'max requests limit exceeded';
const DEGRADED_HEADER = 'X-RateLimit-Degraded';
const DEGRADED_SHARED_STORE_QUOTA = 'shared-store-quota';

export function isSharedStoreQuotaExhausted(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes(SHARED_STORE_QUOTA_MARKER);
}

const UNSCALED_RATE_LIMIT_MULTIPLIER = 1;

/**
 * Widens every ceiling for a non-production run.
 *
 * An end-to-end batch drives one account through dozens of specs back to back,
 * which measures the limiter rather than the product. Honoured only outside a
 * production runtime: the sole thing this env could do to a deployment is uncap
 * it, so a production process resolves to the configured ceilings and says so.
 */
function resolveRateLimitScale(): number {
  const configured = process.env[RATE_LIMIT_SCALE_ENV]?.trim();
  if (!configured) return UNSCALED_RATE_LIMIT_MULTIPLIER;

  if (isProductionRuntime) {
    logger.error(
      { [RATE_LIMIT_SCALE_ENV]: configured },
      'Rate-limit scale is a non-production affordance; enforcing the configured ceilings',
    );
    return UNSCALED_RATE_LIMIT_MULTIPLIER;
  }

  const scale = Number(configured);
  if (!Number.isInteger(scale) || scale < UNSCALED_RATE_LIMIT_MULTIPLIER) {
    logger.error(
      { [RATE_LIMIT_SCALE_ENV]: configured },
      'Unrecognised rate-limit scale; leaving the configured ceilings unscaled',
    );
    return UNSCALED_RATE_LIMIT_MULTIPLIER;
  }

  return scale;
}

const rateLimitScale = resolveRateLimitScale();

const STATED_TO_THE_CALLER_KEYS: ReadonlySet<string> = new Set(['guest-chat-device']);

export const rateLimitConfigs = {
  checkout: {
    limit: 15,
    window: '1 m', // 15 requests per minute (allows retries and page refreshes)
    failClosed: false, // Allow checkout even if Redis fails - business critical
  },
  'billing-refund-request': {
    limit: 10,
    window: '1 h',
    failClosed: true,
  },
  'device-link': {
    limit: 10,
    window: '1 m', // 10 device codes per minute (prevents abuse)
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  'device-poll': {
    limit: 10,
    window: '1 s', // 10 requests per second
    failClosed: false,
  },
  // Reading a code back is a guess at a live one, so it is throttled apart from
  // issuing codes, which a client does once per sign-in.
  'device-code-lookup': {
    limit: 20,
    window: '1 m',
    failClosed: true,
  },
  'mobile-intent-token': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'mobile-intent-ask': {
    limit: 6,
    window: '1 m',
    failClosed: true,
  },
  'mobile-push-token': {
    limit: 30,
    window: '1 m', // 30 push-token updates per minute (mirrors api-gateway limiter)
    failClosed: false,
  },
  'device-heartbeat': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'code-session-activity': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'web-push': {
    limit: 10,
    window: '1 m', // 10 browser registrations per minute, one browser only ever needs a few
    failClosed: true, // Writes a row keyed on an attacker-suppliable endpoint
  },
  notifications: {
    limit: 120,
    window: '1 m', // feed polling from every open tab plus mark-read clicks
    failClosed: false,
  },
  'mobile-feedback': {
    limit: 10,
    window: '1 h', // 10 feedback submissions per hour, generous for real use, blocks spam
    failClosed: false, // Don't block a user's feedback submission if Redis fails
  },
  feedback: {
    limit: 120,
    window: '1 h',
    failClosed: false,
  },
  // A bug report is stored even when the limiter is down; the email to the
  // support inbox is not, so an outage cannot spend the mail provider's quota.
  'bug-report-email': {
    limit: 10,
    window: '1 h',
    failClosed: true,
  },
  // One bucket every reporter shares, so many accounts together cannot flood
  // the support inbox or spend the mail provider's quota. Its caller sends only
  // on an answer the shared store counted (see `countedBySharedStore`).
  'bug-report-email-global': {
    limit: 60,
    window: '1 h',
    failClosed: true,
  },
  'mobile-content-report': {
    limit: 20,
    window: '1 h', // 20 GenAI content reports per hour, generous for real triage use, blocks spam
    failClosed: false, // Don't block a trust-and-safety report if Redis fails
  },
  // The report is stored either way; this shared bucket caps only its email to
  // the reviewers, because the intake takes signed-out reports.
  'content-report-email-global': {
    limit: 60,
    window: '1 h',
    failClosed: true,
  },
  'mobile-iap-catalog': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'mobile-iap-verify': {
    limit: 15,
    window: '1 m',
    failClosed: false,
  },
  'mobile-app-transaction': {
    limit: 5,
    window: '1 m',
    failClosed: false,
  },
  'claim-offer': {
    limit: 3,
    window: '1 h', // 3 requests per hour
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  me: {
    limit: 60,
    window: '1 m', // 60 requests per minute
    failClosed: false,
  },
  'credits-balance': {
    limit: 60,
    window: '1 m', // 60 requests per minute (same as /me endpoint)
    failClosed: false,
  },
  'usage-deduct': {
    limit: 120,
    window: '1 m', // 120 deductions per minute per user (high-frequency post-LLM calls)
    failClosed: false, // Allow deduction even if Redis fails - billing not blocked by rate limiter
  },
  portal: {
    limit: 10,
    window: '1 m', // 10 portal requests per minute
    failClosed: false,
  },
  upgrade: {
    limit: 5,
    window: '1 m', // 5 mid-cycle upgrade requests per minute
    failClosed: false,
  },
  'health-check': {
    limit: 30,
    window: '1 m', // 30 requests per minute to prevent enumeration
    failClosed: false,
  },
  download: {
    limit: 30,
    window: '1 m', // 30 download requests per minute per IP
    failClosed: false,
  },
  'download-beta': {
    limit: 10,
    window: '1 m', // 10 beta download requests per minute per IP
    failClosed: false,
  },
  'release-latest': {
    limit: 60,
    window: '1 m', // 60 manifest fetches per minute per IP
    failClosed: false,
  },
  '2fa-verify': {
    limit: 5,
    window: '15 m', // 5 verify/validate attempts per 15 minutes per user
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  '2fa-setup': {
    limit: 10,
    window: '1 h', // 10 setup attempts per hour (re-enroll scenarios)
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  'auth-password-reset': {
    limit: 3,
    window: '1 h', // 3 password reset attempts per hour
    failClosed: true,
  },
  'auth-verify': {
    limit: 10,
    window: '1 m', // 10 verification attempts per minute
    failClosed: true,
  },
  'api-key-create': {
    limit: 5,
    window: '1 h', // 5 API key creations per hour
    failClosed: true,
  },
  'sso-domain-verify': {
    limit: 30,
    window: '1 h', // a DNS record can take many checks before it is seen
    failClosed: true,
  },
  'api-key-revoke': {
    limit: 10,
    window: '1 m', // 10 revocations per minute (allow cleanup)
    failClosed: true,
  },
  'user-data-delete': {
    limit: 3,
    window: '1 h', // 3 deletion requests per hour - irreversible operation
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  'account-deletion-status': {
    limit: 30,
    window: '1 m', // read-only status check, polled on settings load
    failClosed: false,
  },
  'account-deletion-cancel': {
    limit: 10,
    window: '1 h', // account-lifecycle mutation, generous enough for retries
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  'user-data-export': {
    limit: 5,
    window: '1 h', // 5 export requests per hour - data portability
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  'page-read': {
    limit: 30,
    window: '1 m',
    failClosed: true,
  },
  'page-read-account-day': {
    limit: 500,
    window: '1 d',
    failClosed: true,
  },
  'chat-conversation': {
    limit: 60,
    window: '1 m', // 60 conversation operations per minute
    failClosed: false,
  },
  'connector-mail-send': {
    limit: 10,
    window: '1 m', // Each one sends an email the person cannot recall.
    failClosed: true,
  },
  'memory-summary': {
    limit: 10,
    window: '1 h',
    failClosed: false,
  },
  'usage-reset-reminder': {
    limit: 10,
    window: '1 h',
    failClosed: false,
  },
  'chat-conversation-read': {
    limit: 120,
    window: '1 m',
    failClosed: false,
  },
  'chat-conversation-list': {
    // The sidebar reads this list on every page load, on every navigation, and
    // again whenever a conversation changes, while `chat-conversation` is a
    // shared bucket a dozen other reads also spend from. A read is cheap and
    // refusing it empties the sidebar, so it gets its own generous budget.
    limit: 600,
    window: '1 m',
    failClosed: false,
  },
  'skills-catalog-read': {
    // The skills page and every CLI or desktop skills mirror read the catalogue,
    // each skill's body, its file list and its files. Spending that from
    // `chat-conversation` let one mirror's first sync refuse /api/chat/sync.
    limit: 300,
    window: '1 m',
    failClosed: false,
  },
  'connector-directory-icon': {
    limit: 600,
    window: '1 m',
    failClosed: false,
  },
  'source-favicon': {
    limit: 600,
    window: '1 m',
    failClosed: false,
  },
  'source-favicon-probe': {
    limit: 60,
    window: '1 m', // charged only on a cache miss, just before an outbound fetch to the named site
    failClosed: true,
  },
  'code-provider-proxy': {
    limit: 120,
    window: '1 m', // one managed sandbox's coding-agent LLM calls, generous for an active turn
    failClosed: true, // Security-sensitive: this route injects a managed provider credential
  },
  'chat-message': {
    limit: 20,
    window: '1 m', // 20 messages per minute (to prevent API abuse)
    failClosed: false,
  },
  'uploads-presign': {
    limit: 30,
    window: '1 m', // 30 presigned-upload requests per minute per user
    failClosed: false,
  },
  'uploads-resumable-part': {
    limit: 600,
    window: '1 m', // one 256 MiB upload is 32 parts; several concurrent uploads must still fit
    failClosed: false,
  },
  'uploads-intake-status': {
    limit: 120,
    window: '1 m', // a large file's status polls and cancels; several files are checked at once
    failClosed: false,
  },
  'files-serve': {
    limit: 120,
    window: '1 m', // generated-file byte serving; a transcript can render many inline files
    failClosed: false,
  },
  'llm-completion-ip': {
    limit: 1500,
    window: '1 m', // Broad pre-auth abuse ceiling; shared networks must not share the user quota
    failClosed: true,
  },
  'llm-completion': {
    limit: 30,
    window: '1 m', // 30 LLM requests per minute per user
    failClosed: true, // Security-sensitive: LLM API calls are expensive
  },
  'quick-write': {
    // Its own bucket, so dictating into other apps never spends the chat-send budget.
    limit: 30,
    window: '1 m',
    failClosed: true, // Security-sensitive: every call reaches a paid model
  },
  'guest-chat-device': {
    limit: GUEST_CHAT_CONFIG.deviceMessagesPerDay,
    window: '1 d',
    failClosed: true,
  },
  'guest-chat-ip': {
    limit: GUEST_CHAT_CONFIG.ipMessagesPerDay,
    window: '1 d',
    failClosed: true,
  },
  'agent-run-follow': {
    // Reading a run's journal costs one indexed read, not a provider call, and
    // it MUST NOT share the chat-send bucket: run-following polls once a second
    // against a 30/min send limit, so one dropped stream refused the reconnect
    // AND the user's next message. Sized above the client's poll rate with room
    // for a second surface following the same run.
    limit: 120,
    window: '1 m',
    failClosed: false, // Refusing a reconnect strands a run that is still going
  },
  // Each start holds and spends on many model calls, so a limiter that cannot
  // answer refuses it.
  'council-start': {
    limit: 6,
    window: '1 m',
    failClosed: true,
  },
  'council-estimate': {
    limit: 60,
    window: '1 m', // recalculated while a person edits a council
    failClosed: false,
  },
  'council-action': {
    limit: 60,
    window: '1 m',
    failClosed: false, // Refusing a stop would keep a council spending
  },
  'image-generation': {
    limit: 10,
    window: '1 m', // 10 image generation requests per minute (expensive operation)
    failClosed: true, // Security-sensitive: AI image generation is costly
  },
  'video-generation': {
    limit: 5,
    window: '1 m', // 5 video generation requests per minute (very expensive)
    failClosed: true, // Security-sensitive: AI video generation is very costly
  },
  'video-status': {
    limit: 30,
    window: '1 m', // 30 status poll requests per minute (allow frequent polling)
    failClosed: false, // Not sensitive: just querying status
  },
  'image-status': {
    // Not 'image-generation': a phone polls this every 2 s and would exhaust that budget.
    limit: 120,
    window: '1 m',
    failClosed: false,
  },
  'audio-transcription': {
    limit: 20,
    window: '1 m', // 20 transcription requests per minute (audio processing is resource-intensive)
    failClosed: true, // Security-sensitive: transcription involves external API billing
  },
  'voice-speech': {
    limit: 30,
    window: '1 m',
    failClosed: true,
  },
  'voice-live-session': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'admin-security': {
    limit: 10,
    window: '1 m', // 10 admin security actions per minute
    failClosed: true, // Security-sensitive: block if Redis fails
  },
  'admin-feedback': {
    limit: 120,
    window: '1 m', // One reader: a page of 50 reports with their screenshots, more pages, and a read per change.
    failClosed: true, // Staff surface over customer data: block if the limiter cannot count.
  },
  'admin-operator': {
    limit: 120,
    window: '1 m', // One tab reads about ten views, and one change is three requests with its proof
    failClosed: true, // Reads the whole customer base and can reset usage
  },
  'share-create': {
    limit: 5,
    window: '1 m', // 5 share creations per minute (prevents share spam)
    failClosed: false,
  },
  'share-create-account-day': {
    limit: 50,
    window: '1 d',
    failClosed: true,
  },
  'share-view': {
    limit: 60,
    window: '1 m', // 60 share views per minute (public read endpoint)
    failClosed: false,
  },
  'artifact-storage': {
    limit: 120,
    window: '1 m',
    failClosed: false,
  },
  'stock-chart': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'finance-overview': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'health-space': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'map-tile': {
    limit: 600,
    window: '1 m',
    failClosed: false,
  },
  'place-photo': {
    limit: 500,
    window: '1 d', // Each fetch is a billed Places photo request on the deployment's key
    failClosed: true,
  },
  'model-catalog': {
    limit: 120,
    window: '1 m', // 120 catalog fetches per minute per IP (cached on client anyway)
    failClosed: false, // Public endpoint: allow through if Redis fails
  },
  'github-webhook': {
    limit: 200,
    window: '1 m', // 200 webhook events per minute per IP (generous for real GitHub traffic)
    failClosed: false, // Allow webhooks through if Redis fails - business critical
  },
  'stripe-webhook': {
    limit: 100,
    window: '1 m', // 100 webhook events per minute per IP (generous for real Stripe traffic)
    failClosed: false, // Allow webhooks through if Redis fails - business critical
  },
  'trigger-webhook': {
    limit: 300,
    window: '1 m', // 300 provider events per minute per IP across Slack, Gmail, Calendar and connectors
    failClosed: false, // A dead Redis must not stop a provider's push; the signature check still gates it
  },
  'slack-assistant-team': {
    limit: 120,
    window: '1 m',
    failClosed: false,
  },
  'slack-assistant-user': {
    limit: 12,
    window: '1 m',
    failClosed: false,
  },
  'slack-settings': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'slack-link': {
    limit: 20,
    window: '1 m',
    failClosed: true,
  },
  'settings-org': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-org-patch': {
    limit: 20,
    window: '1 m',
    failClosed: false,
  },
  'settings-spend-limit-write': {
    limit: 20,
    window: '1 m',
    failClosed: false,
  },
  'usage-limit-reset-apply': {
    limit: 10,
    window: '1 m',
    failClosed: true, // Spends a banked reset; refuse rather than run unmetered
  },
  'plugin-installation-write': {
    limit: 20,
    window: '1 m',
    failClosed: true,
  },
  'settings-team-list': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-team-invite': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'settings-team-delete': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'settings-team-patch': {
    limit: 20,
    window: '1 m',
    failClosed: false,
  },
  'settings-team-invitations-list': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-team-invitations-write': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'settings-team-invitations-accept': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'settings-org-transfer-ownership': {
    limit: 5,
    window: '1 m',
    failClosed: true,
  },
  'settings-org-delete': {
    limit: 5,
    window: '1 h', // irreversible once the grace window passes
    failClosed: true,
  },
  'settings-org-keys-write': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'settings-org-keys-revoke': {
    limit: 3,
    window: '1 h', // everything the workspace sealed stops opening
    failClosed: true,
  },
  'settings-org-keys-rewrap': {
    limit: 5,
    window: '1 h', // each run walks every sealed store
    failClosed: true,
  },
  'settings-org-delete-cancel': {
    limit: 10,
    window: '1 h',
    failClosed: true,
  },
  'settings-activity': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  // Unauthenticated public form: fail closed, so a limiter outage cannot turn
  // the intake table into an open write endpoint.
  'beta-apply': {
    limit: 5,
    window: '10 m',
    failClosed: true,
  },
  'settings-sessions-list': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-session-revoke': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  // Ending every session is one deliberate act, not something anybody repeats,
  // and it is the loudest thing a stolen session can do.
  'settings-sessions-revoke-all': {
    limit: 5,
    window: '1 h',
    failClosed: true,
  },
  'account-security-read': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'account-security-write': {
    limit: 20,
    window: '1 m',
    failClosed: true,
  },
  'account-security-verify': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'account-security-recovery': {
    limit: 5,
    window: '1 h',
    failClosed: true,
  },
  'account-security-handoff': {
    limit: 20,
    window: '1 m',
    failClosed: true,
  },
  'account-security-email': {
    limit: 5,
    window: '1 h',
    failClosed: true,
  },
  'settings-account-compromise-read': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-account-compromise-report': {
    limit: 5,
    window: '1 m',
    // Ends every session, so a repeat is never a way to reach anything.
    failClosed: true,
  },
  'settings-account-compromise-resolve': {
    limit: 5,
    window: '1 m',
    // Lifts a lockdown, so a limiter outage must not turn it into a free retry.
    failClosed: true,
  },
  'settings-identities-list': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-identity-unlink': {
    limit: 10,
    window: '1 m',
    // Removes a way into the account, so a limiter outage must not open it.
    failClosed: true,
  },
  'settings-audit-logs': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'settings-audit-actions': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'api-keys-list': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'api-keys-create': {
    limit: 5,
    window: '1 h',
    failClosed: true,
  },
  'api-keys-delete': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'developer-console': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'developer-console-write': {
    limit: 20,
    window: '1 m',
    failClosed: false,
  },
  'usage-analytics': {
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'billing-invoices': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'billing-payment-methods': {
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  'client-telemetry': {
    limit: 30,
    window: '1 m', // a browser reports a handful of render faults per session, not a stream
    failClosed: true, // the payload is authored in a browser; unmetered ingest is the risk
  },
  waitlist: {
    limit: 5,
    window: '1 h', // 5 signups per hour per IP to prevent enumeration and spam
    failClosed: true, // Block if Redis unavailable: this endpoint stores PII
  },
  scim: {
    limit: 600,
    window: '1 m',
    failClosed: true, // Credential-verifying endpoint: block if Redis is down.
  },
  'scim-token-mint': {
    limit: 10,
    window: '1 m',
    failClosed: true,
  },
  'scim-token-manage': {
    limit: 30,
    window: '1 m',
    failClosed: true,
  },
  'support-handoff-create': {
    limit: 5,
    window: '1 h', // Each escalation sends an email and stores a transcript.
    failClosed: true, // Unauthenticated PII intake + outbound mail: block if Redis is down.
  },
  'support-account-context': {
    limit: 30,
    window: '1 m',
    failClosed: true,
  },
  'support-action-propose': {
    limit: 20,
    window: '1 h',
    failClosed: true,
  },
  'support-action-issue': {
    limit: 30,
    window: '1 h', // Re-minting a token for a card already in the thread; never runs the action.
    failClosed: true,
  },
  'support-action-confirm': {
    limit: 10,
    window: '1 h',
    failClosed: true,
  },
  'support-agent-anon-day': {
    limit: 25,
    window: '1 d', // IP-bucketed. Counts model calls only, not refusals or cache hits.
    failClosed: true,
  },
  'support-agent-user-day': {
    limit: 100,
    window: '1 d', // Per account. Counts model calls only.
    failClosed: true,
  },
  'support-agent-anon-global-day': {
    limit: 3000,
    window: '1 d', // The signed-out share of the deployment ceiling; the limit per call comes from support_anonymous_model_share_percent.
    failClosed: true,
  },
  'support-agent-global-day': {
    limit: 3000,
    window: '1 d', // One bucket for the deployment: the ceiling on support model spend.
    failClosed: true,
  },
  'support-conversation-read': {
    limit: 240,
    window: '1 m', // The messenger and the history list poll every few seconds while open.
    failClosed: false, // Blocking the poll would hide a specialist's reply; reads are owner-scoped.
  },
  'support-conversation-create': {
    limit: 20,
    window: '1 h',
    failClosed: true, // Each start stores a row; signed out it is IP-bucketed.
  },
  'support-conversation-message': {
    limit: 30,
    window: '10 m', // Each message can start an assistant turn; model spend has its own daily gate.
    failClosed: true,
  },
  'support-conversation-escalate': {
    limit: 10,
    window: '1 h', // Opens a case and queues staff notification email.
    failClosed: true,
  },
  'support-conversation-feedback': {
    limit: 60,
    window: '1 h',
    failClosed: false,
  },
  'support-conversation-claim': {
    limit: 30,
    window: '1 h', // Moves a signed-out conversation into the signed-in account.
    failClosed: true,
  },
  'support-conversation-close': {
    limit: 30,
    window: '1 h',
    failClosed: false,
  },
  'support-desk': {
    limit: 120,
    window: '1 m', // One specialist: an open case polled every 5 s, inbox and live list, plus writes.
    failClosed: true, // Staff surface over customer data: block if the limiter cannot count.
  },
  'admin-improvement': {
    limit: 120,
    window: '1 m', // One person: the open list polled every 15 s, an open problem every 5 s, plus writes.
    failClosed: true, // Staff surface that can merge and deploy: block if the limiter cannot count.
  },
  'improvement-reading-account-day': {
    limit: 20,
    window: '1 d', // One account's reports read by a paid model. The rest are stored and wait.
    failClosed: true,
  },
  'improvement-reading-signed-out-day': {
    limit: 200,
    window: '1 d', // Everybody without an account together, so a flood never takes the day of the rest.
    failClosed: true,
  },
  'improvement-runner': {
    limit: 240,
    window: '1 m', // One runner: a claim or watch every 30 s, a heartbeat every 20 s, steps and history.
    failClosed: true, // Machine surface that changes engineering state.
  },
  'support-tickets-read': {
    limit: 120,
    window: '1 h',
    failClosed: true,
  },
  'support-tickets-write': {
    limit: 20,
    window: '1 h',
    failClosed: true,
  },
  'help-search': {
    limit: 60,
    window: '1 m',
    // Deterministic BM25 over a corpus already served as public pages: no model
    // call, no per-request cost, and nothing it can return that the site does
    // not already publish. Failing open keeps the help page usable when the
    // limiter's backing store is down, which a lookup over public content can
    // afford and a completion cannot.
    failClosed: false,
  },
  'ads-decision': {
    // One decision per finished answer, and a decision that passes every cheap
    // check spends a model call, so a runaway client must not buy them in bulk.
    // Refusing one costs one missing card, never an answer.
    limit: 20,
    window: '1 m',
    failClosed: true,
  },
  'ads-event': {
    // Impression, click, hide and report: a handful per card.
    limit: 60,
    window: '1 m',
    failClosed: false,
  },
  'ads-controls': {
    // The Ads controls page reads and edits one person's own rows.
    limit: 30,
    window: '1 m',
    failClosed: false,
  },
  default: {
    limit: 100,
    window: '1 m', // 100 requests per minute
    failClosed: false,
  },
} as const;

const inMemoryStore = new Map<string, { count: number; resetTime: number }>();

const IN_MEMORY_MAX_ENTRIES = 10000;
const IN_MEMORY_CLEANUP_INTERVAL_MS = 60000;
let lastCleanupTime = Date.now();

if (process.env.NODE_ENV === 'production' && !getKeyValueRateLimiter()) {
  logger.error(
    {},
    'SECURITY WARNING: Redis not configured in production environment. ' +
      'In-memory rate limiting is NOT effective in serverless/distributed deployments. ' +
      'Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN environment variables.',
  );
}

function parseWindow(window: string): number {
  const match = window.match(/^(\d+)\s*(s|m|h|d)$/);
  if (!match) return 60000;
  const value = parseInt(match[1]!, 10);
  const unit = match[2];
  switch (unit) {
    case 's':
      return value * 1000;
    case 'm':
      return value * 60 * 1000;
    case 'h':
      return value * 60 * 60 * 1000;
    case 'd':
      return value * 24 * 60 * 60 * 1000;
    default:
      return 60000;
  }
}

function cleanupInMemoryStore(): void {
  const now = Date.now();

  const entries = Array.from(inMemoryStore.entries());
  for (const [k, v] of entries) {
    if (v.resetTime < now) {
      inMemoryStore.delete(k);
    }
  }

  if (inMemoryStore.size > IN_MEMORY_MAX_ENTRIES) {
    const sortedEntries = Array.from(inMemoryStore.entries()).sort(
      (a, b) => a[1].resetTime - b[1].resetTime,
    );

    const toRemove = sortedEntries.length - IN_MEMORY_MAX_ENTRIES;
    for (let i = 0; i < toRemove; i++) {
      inMemoryStore.delete(sortedEntries[i]![0]);
    }

    logger.warn(
      { removed: toRemove, remaining: inMemoryStore.size },
      'In-memory rate limit store exceeded max entries, removed oldest entries',
    );
  }

  lastCleanupTime = now;
}

function inMemoryRateLimit(
  id: string,
  limit: number,
  windowMs: number,
): { success: boolean; remaining: number; reset: number } {
  const now = Date.now();
  const entry = inMemoryStore.get(id);

  if (now - lastCleanupTime > IN_MEMORY_CLEANUP_INTERVAL_MS) {
    cleanupInMemoryStore();
  }

  if (!entry || entry.resetTime < now) {
    const resetTime = now + windowMs;
    inMemoryStore.set(id, { count: 1, resetTime });
    return { success: true, remaining: limit - 1, reset: resetTime };
  }

  if (entry.count >= limit) {
    return { success: false, remaining: 0, reset: entry.resetTime };
  }

  entry.count++;
  return { success: true, remaining: limit - entry.count, reset: entry.resetTime };
}

export type RateLimitKey = keyof typeof rateLimitConfigs;

const TIER_SCALED_KEYS: ReadonlySet<RateLimitKey> = new Set<RateLimitKey>([
  'llm-completion',
  'quick-write',
  'chat-message',
  'chat-conversation',
  'chat-conversation-read',
  'chat-conversation-list',
  'image-generation',
  'video-generation',
  'audio-transcription',
  'voice-speech',
  'voice-live-session',
]);

const MAX_TIER_CONCURRENCY = Math.max(
  1,
  ...Object.values(BILLING_PLAN_PRODUCT_LIMITS).map((limits) =>
    typeof limits.maxConcurrentTurns === 'number' ? limits.maxConcurrentTurns : 0,
  ),
);

function tierConcurrency(planTier: string | null | undefined): number {
  if (!planTier) return 1;
  const advertised = getPlanMaxConcurrentTurns(planTier);
  if (advertised === null) return MAX_TIER_CONCURRENCY;
  return advertised > 0 ? advertised : 1;
}

export function resolveTierRateLimit(key: RateLimitKey, planTier?: string | null): number {
  const base = rateLimitConfigs[key].limit;
  if (!TIER_SCALED_KEYS.has(key)) {
    return STATED_TO_THE_CALLER_KEYS.has(key) ? base : base * rateLimitScale;
  }
  const concurrency = tierConcurrency(planTier);
  return Math.max(base * concurrency, concurrency) * rateLimitScale;
}

const PLAN_TIER_CACHE_TTL_MS = 60_000;
const PLAN_TIER_FAILURE_TTL_MS = 5_000;
const PLAN_TIER_CACHE_LIMIT = 5_000;
const PLAN_TIER_LOOKUP_TIMEOUT_MS = 500;
const USER_BUCKET_PREFIX = 'user:';

const planTierCache = new Map<string, { planTier: string | null; expiresAt: number }>();
const planTierLookups = new Map<string, Promise<string | null>>();

async function lookupBucketPlanTier(subject: string): Promise<string | null> {
  const now = Date.now();
  const cached = planTierCache.get(subject);
  if (cached && cached.expiresAt > now) return cached.planTier;

  const pending = planTierLookups.get(subject);
  if (pending) return pending;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const lookup = Promise.race([
    import('./server/entitled-plan-tier').then(({ readEntitledPlanTier }) =>
      readEntitledPlanTier(subject),
    ),
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('rate-limit plan lookup timeout')),
        PLAN_TIER_LOOKUP_TIMEOUT_MS,
      );
    }),
  ])
    .then((planTier) => {
      rememberPlanTier(subject, planTier, PLAN_TIER_CACHE_TTL_MS);
      return planTier;
    })
    .catch((error: unknown) => {
      // The plan only ever raises a ceiling, so an unreadable one holds the caller at the base
      // ceiling rather than failing the request, and is retried shortly.
      logger.warn({ error }, 'Rate limit plan lookup failed; applying the base ceiling');
      rememberPlanTier(subject, null, PLAN_TIER_FAILURE_TTL_MS);
      return null;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      planTierLookups.delete(subject);
    });
  planTierLookups.set(subject, lookup);
  return lookup;
}

function rememberPlanTier(subject: string, planTier: string | null, ttlMs: number): void {
  if (planTierCache.size >= PLAN_TIER_CACHE_LIMIT) {
    const oldest = planTierCache.keys().next().value;
    if (oldest !== undefined) planTierCache.delete(oldest);
  }
  planTierCache.set(subject, { planTier, expiresAt: Date.now() + ttlMs });
}

/**
 * A caller that names a plan keeps it. Otherwise the plan scales only the keys that advertise a
 * per-plan ceiling, and only for a signed-in bucket: an IP or guest bucket has no plan.
 */
async function resolveCallerPlanTier(
  key: RateLimitKey,
  id: string,
  planTier: string | null | undefined,
): Promise<string | null | undefined> {
  if (planTier !== undefined) return planTier;
  if (!TIER_SCALED_KEYS.has(key) || !id.startsWith(USER_BUCKET_PREFIX)) return undefined;
  return lookupBucketPlanTier(id.slice(USER_BUCKET_PREFIX.length));
}

const RATE_LIMIT_KEY_PREFIX = 'agi-rl';

/**
 * The budget the caller's fail-open or fail-closed decision is raced against.
 * A limiter that has not answered by then is treated as unavailable rather than
 * held open while the request stalls.
 */
const SHARED_LIMITER_TIMEOUT_MS = 800;

function rateLimitNamespace(key: RateLimitKey): string {
  return `${RATE_LIMIT_KEY_PREFIX}:${key}`;
}

const CLIENT_IP_SOURCE_ENV = 'AGI_RATE_LIMIT_CLIENT_IP_SOURCE';

type ClientIpSource =
  { mode: 'x-real-ip' } | { mode: 'xff-rightmost' } | { mode: 'xff-hop'; hops: number };

function parseClientIpSource(raw: string | undefined): ClientIpSource {
  const value = raw?.trim().toLowerCase();
  if (!value || value === 'x-real-ip') return { mode: 'x-real-ip' };
  if (value === 'xff-rightmost') return { mode: 'xff-rightmost' };
  const hopMatch = /^xff-hop:(\d{1,2})$/.exec(value);
  if (hopMatch) {
    const hops = Number.parseInt(hopMatch[1]!, 10);
    if (hops >= 1) return { mode: 'xff-hop', hops };
  }
  logger.error(
    { [CLIENT_IP_SOURCE_ENV]: raw },
    'GOV-17: unrecognised client-IP source; falling back to the x-real-ip default',
  );
  return { mode: 'x-real-ip' };
}

const clientIpSource = parseClientIpSource(process.env[CLIENT_IP_SOURCE_ENV]);

function forwardedForChain(request: NextRequest): string[] {
  const xff = request.headers.get('x-forwarded-for');
  if (!xff) return [];
  return xff
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function getClientIpForRateLimit(request: NextRequest): string {
  const chain = forwardedForChain(request);

  switch (clientIpSource.mode) {
    case 'xff-rightmost':
      return chain.at(-1) ?? 'unknown';
    case 'xff-hop': {
      return chain.at(-clientIpSource.hops) ?? chain.at(0) ?? 'unknown';
    }
    case 'x-real-ip':
    default:
      return request.headers.get('x-real-ip') ?? chain.at(-1) ?? 'unknown';
  }
}

const IP_IDENTIFIER_PREFIX = 'ip:';

export function clientIpRateLimitIdentifier(request: NextRequest): string {
  return `${IP_IDENTIFIER_PREFIX}${getClientIpForRateLimit(request)}`;
}

async function resolveVerifiedUserBucket(request: NextRequest): Promise<string | null> {
  const authHeader = request.headers.get('authorization');

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token || token.startsWith('sk_live_') || token.startsWith('sk_test_')) return null;

    try {
      const { verifyDeveloperTokenSignature } = await import('./server/developer-token');
      const developer = verifyDeveloperTokenSignature(token);
      if (developer) return `user:${developer.userId}`;
      const { verifyRequestSessionToken } = await import('./server/native-session-token');
      const claims = await verifyRequestSessionToken(request, token);
      return claims ? `user:${claims.subject}` : null;
    } catch {
      return null;
    }
  }

  try {
    const { getRequestIdentity } = await import('./server/identity');
    const { subject } = await getRequestIdentity();
    return subject ? `user:${subject}` : null;
  } catch {
    return null;
  }
}

async function resolveRateLimitIdentifier(
  request: NextRequest | null,
  identifier?: string,
): Promise<string> {
  if (identifier) return identifier;
  if (!request) throw new Error('a limit without a request must name whose it is');
  const verified = await resolveVerifiedUserBucket(request);
  if (verified) return verified;
  return clientIpRateLimitIdentifier(request);
}

export interface RateLimitInfo {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
  headers: Record<string, string>;
  identifier: string;
  /**
   * Set only when the shared store counted this request. An in-memory count,
   * a quota-exhausted fallback or a fail-open pass leaves it unset, so a caller
   * whose ceiling must hold across every instance refuses whatever lacks it.
   */
  countedBySharedStore?: true;
}

type RateLimitConfigEntry = (typeof rateLimitConfigs)[RateLimitKey];

/** Whether every instance of the deployment counts against the same buckets. */
function isSharedAcrossInstances(provider: KeyValueProvider): boolean {
  switch (provider) {
    case 'upstash':
    case 'redis':
      return true;
    case 'memory':
    case 'none':
      return false;
  }
}

function inMemoryRateLimitInfo(
  key: RateLimitKey,
  id: string,
  effectiveLimit: number,
  config: RateLimitConfigEntry,
  extraHeaders: Record<string, string>,
): RateLimitInfo {
  const windowMs = parseWindow(config.window);
  const result = inMemoryRateLimit(`${key}:${id}`, effectiveLimit, windowMs);

  const headers: Record<string, string> = {
    'X-RateLimit-Limit': effectiveLimit.toString(),
    'X-RateLimit-Remaining': result.remaining.toString(),
    'X-RateLimit-Reset': new Date(result.reset).toISOString(),
    ...extraHeaders,
  };

  if (!result.success) {
    headers['Retry-After'] = Math.ceil((result.reset - Date.now()) / 1000).toString();
  }

  return {
    success: result.success,
    limit: effectiveLimit,
    remaining: result.remaining,
    reset: result.reset,
    headers,
    identifier: id,
  };
}

export async function checkRateLimit(
  /** Null for work no request carries, such as a background job, which names its bucket. */
  request: NextRequest | null,
  key: RateLimitKey,
  identifier?: string,
  planTier?: string | null,
  /** A limit read from a governed setting for this call; the key's window still applies. */
  limitOverride?: number,
): Promise<RateLimitInfo> {
  const config = rateLimitConfigs[key];
  const id = await resolveRateLimitIdentifier(request, identifier);
  const effectiveLimit =
    limitOverride ?? resolveTierRateLimit(key, await resolveCallerPlanTier(key, id, planTier));
  const rateLimiter = getKeyValueRateLimiter();

  if (!rateLimiter) {
    const policy = resolveRedisOutagePolicy();

    if (process.env.NODE_ENV === 'production') {
      logger.error(
        { key, failClosed: config.failClosed, policy },
        'SECURITY: Redis not configured in production - in-memory rate limiting is ineffective in distributed/serverless deployments',
      );
    }

    if (config.failClosed && policy === 'fail-closed') {
      logger.warn(
        { key, identifier, policy },
        'Blocking request to a fail-closed endpoint - the shared rate limiter is unavailable',
      );
      return {
        success: false,
        limit: effectiveLimit,
        remaining: 0,
        reset: Date.now() + 60000,
        headers: {
          'Retry-After': '60',
          'X-RateLimit-Error': 'rate-limiter-unavailable',
        },
        identifier: id,
      };
    }

    return inMemoryRateLimitInfo(key, id, effectiveLimit, config, {});
  }

  try {
    let limitTimer: ReturnType<typeof setTimeout> | undefined;
    const { success, limit, remaining, resetAtMs } = await Promise.race([
      rateLimiter
        .limit(rateLimitNamespace(key), id, { limit: effectiveLimit, window: config.window })
        .finally(() => {
          if (limitTimer) clearTimeout(limitTimer);
        }),
      new Promise<never>((_, reject) => {
        limitTimer = setTimeout(
          () => reject(new Error('rate-limit shared limiter timeout')),
          SHARED_LIMITER_TIMEOUT_MS,
        );
      }),
    ]);

    const headers: Record<string, string> = {
      'X-RateLimit-Limit': limit.toString(),
      'X-RateLimit-Remaining': remaining.toString(),
      'X-RateLimit-Reset': new Date(resetAtMs).toISOString(),
    };

    if (!success) {
      headers['Retry-After'] = Math.ceil((resetAtMs - Date.now()) / 1000).toString();
    }

    return {
      success,
      limit,
      remaining,
      reset: resetAtMs,
      headers,
      identifier: id,
      ...(isSharedAcrossInstances(getKeyValueProvider()) ? { countedBySharedStore: true } : {}),
    };
  } catch (error) {
    logger.error({ error, key, identifier }, 'Rate limiting check error');

    if (isSharedStoreQuotaExhausted(error)) {
      logger.warn(
        { key, identifier },
        'Shared rate limit store quota exhausted; limiting per instance until it resets',
      );
      return inMemoryRateLimitInfo(key, id, effectiveLimit, config, {
        [DEGRADED_HEADER]: DEGRADED_SHARED_STORE_QUOTA,
      });
    }

    const policy = resolveRedisOutagePolicy();

    if (config.failClosed && policy === 'fail-closed') {
      logger.warn(
        { key, identifier, policy },
        'Rate limit check failed for security-sensitive endpoint, blocking request',
      );
      return {
        success: false,
        limit: effectiveLimit,
        remaining: 0,
        reset: Date.now() + 60000,
        headers: {
          'Retry-After': '60',
        },
        identifier: id,
      };
    }

    logger.warn(
      { key, identifier, policy },
      'Rate limit check failed, allowing request (fail-open)',
    );
    return {
      success: true,
      limit: effectiveLimit,
      remaining: effectiveLimit,
      reset: Date.now() + 60000,
      headers: {},
      identifier: id,
    };
  }
}

export async function withRateLimit(
  request: NextRequest,
  key: RateLimitKey,
  identifier?: string,
  planTier?: string | null,
): Promise<NextResponse | null> {
  const info = await checkRateLimit(request, key, identifier, planTier);

  if (!info.success) {
    logger.warn(
      {
        key,
        limit: info.limit,
        remaining: info.remaining,
        reset: info.reset,
      },
      'Rate limit exceeded',
    );

    const userId = info.identifier.startsWith('user:')
      ? info.identifier.slice('user:'.length)
      : undefined;

    const reason = `rate_limit:${key}`;
    await logRateLimitExceeded(request, info.identifier, userId, reason);

    const retryAfterSeconds = Math.max(0, Math.ceil((info.reset - Date.now()) / 1000));
    const resetAtIso = new Date(info.reset).toISOString();

    return NextResponse.json(
      {
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please wait before trying again.',
          reason,
          appeal_path: BLOCK_APPEAL_PATH,
          retry_after_seconds: retryAfterSeconds,
          reset_at: resetAtIso,
        },
        rateLimit: {
          limit: info.limit,
          remaining: 0,
          reset: resetAtIso,
          reset_at: resetAtIso,
          retry_after_seconds: retryAfterSeconds,
        },
      },
      {
        status: 429,
        headers: info.headers,
      },
    );
  }

  recordAdmittedRateLimit(request, info.headers);
  return null;
}

const MANAGED_TURN_SLOT_OLDEST_SCORE = 0;
const MILLISECONDS_PER_SECOND = 1_000;

export interface ManagedTurnSlot {
  release(): Promise<void>;
}

export type ManagedTurnDenial = 'plan-excluded' | 'ceiling-reached' | 'limiter-unavailable';

export interface ManagedTurnSlotResult {
  admitted: boolean;
  limit: number | null;
  active: number;
  slot: ManagedTurnSlot | null;
  denial?: ManagedTurnDenial;
}

const NOOP_SLOT: ManagedTurnSlot = { release: async () => {} };

/**
 * What a turn does when the slot store cannot answer. `policy` follows the
 * deployment's Redis outage policy, as chat does. `refuse` denies the turn
 * whatever that policy says and even when the store's quota is exhausted, for
 * callers whose fan-out this slot is the only bound on.
 */
export type ManagedTurnSlotOutage = 'policy' | 'refuse';

function unavailableTurnSlot(
  userId: string,
  limit: number,
  reason: 'redis-not-configured' | 'redis-error' | 'redis-quota-exhausted',
  outage: ManagedTurnSlotOutage,
): ManagedTurnSlotResult {
  const policy = outage === 'refuse' ? 'fail-closed' : resolveRedisOutagePolicy();

  if (policy === 'fail-open') {
    logger.warn(
      { userId, limit, reason, policy },
      'GOV-3: concurrent-turn ceiling unenforceable; admitting under the configured fail-open policy',
    );
    return { admitted: true, limit, active: 0, slot: NOOP_SLOT };
  }

  logger.error(
    { userId, limit, reason, policy },
    'GOV-3: concurrent-turn ceiling unenforceable; refusing the turn (fail-closed)',
  );
  return { admitted: false, limit, active: 0, slot: null, denial: 'limiter-unavailable' };
}

function sortedMemberCount(reply: unknown): number {
  return Array.isArray(reply) ? reply.length : 0;
}

interface HeldTurn {
  userId: string;
  turnId: string;
}

function recordTurn(store: KeyValueStore, { userId, turnId }: HeldTurn): KeyValueBatch {
  const key = managedTurnSlotKey(userId);
  const now = Date.now();
  const batch = store.batch();
  batch.sortedRemoveByScore(
    key,
    MANAGED_TURN_SLOT_OLDEST_SCORE,
    now - MANAGED_TURN_SLOT_TTL_SECONDS * MILLISECONDS_PER_SECOND,
  );
  batch.sortedAdd(key, { score: now, member: turnId });
  batch.expire(key, MANAGED_TURN_SLOT_TTL_SECONDS);
  return batch;
}

function recordedTurnSlot(store: KeyValueStore, { userId, turnId }: HeldTurn): ManagedTurnSlot {
  let released = false;
  return {
    release: async () => {
      if (released) return;
      released = true;
      try {
        await store.sortedRemove(managedTurnSlotKey(userId), turnId);
      } catch (error) {
        logger.warn(
          { error, userId },
          'GOV-3: concurrent-turn slot release failed; it will age out',
        );
      }
    },
  };
}

/** A plan without a ceiling still has its turns on record: an open stream says the turn is read. */
async function recordUncappedTurn(turn: HeldTurn): Promise<ManagedTurnSlot> {
  const store = getKeyValueStore();
  if (!store) return NOOP_SLOT;
  try {
    await recordTurn(store, turn).exec();
    return recordedTurnSlot(store, turn);
  } catch (error) {
    logger.warn({ error, userId: turn.userId }, 'An uncapped turn could not be recorded');
    return NOOP_SLOT;
  }
}

export async function acquireManagedTurnSlot(input: {
  userId: string;
  planTier: string | null | undefined;
  turnId: string;
  outage?: ManagedTurnSlotOutage;
}): Promise<ManagedTurnSlotResult> {
  const limit = getPlanMaxConcurrentTurns(input.planTier);
  const outage = input.outage ?? 'policy';

  if (limit === null) {
    return { admitted: true, limit: null, active: 0, slot: await recordUncappedTurn(input) };
  }
  if (limit <= 0) {
    return { admitted: false, limit, active: 0, slot: null, denial: 'plan-excluded' };
  }
  const store = getKeyValueStore();
  if (!store) {
    return unavailableTurnSlot(input.userId, limit, 'redis-not-configured', outage);
  }

  const key = managedTurnSlotKey(input.userId);

  try {
    const admission = recordTurn(store, input);
    admission.sortedRangeByScore(key, MANAGED_TURN_SLOT_OLDEST_SCORE, Number.POSITIVE_INFINITY);
    const replies = await admission.exec();
    const active = sortedMemberCount(replies[replies.length - 1]);
    if (active > limit) {
      await store.sortedRemove(key, input.turnId);
      return { admitted: false, limit, active: active - 1, slot: null, denial: 'ceiling-reached' };
    }

    return { admitted: true, limit, active, slot: recordedTurnSlot(store, input) };
  } catch (error) {
    logger.error(
      { error, userId: input.userId, limit },
      'GOV-3: concurrent-turn slot check failed',
    );
    if (isSharedStoreQuotaExhausted(error)) {
      if (outage === 'refuse') {
        return unavailableTurnSlot(input.userId, limit, 'redis-quota-exhausted', outage);
      }
      logger.warn(
        { userId: input.userId, limit },
        'GOV-3: shared store quota exhausted; admitting the turn without a recorded slot',
      );
      return { admitted: true, limit, active: 0, slot: NOOP_SLOT };
    }
    return unavailableTurnSlot(input.userId, limit, 'redis-error', outage);
  }
}

export async function readManagedTurnSlots(input: {
  userId: string;
  planTier: string | null | undefined;
}): Promise<ManagedTurnSlotReading | null> {
  const limit = getPlanMaxConcurrentTurns(input.planTier);
  if (limit === null || limit <= 0) return null;
  const store = getKeyValueStore();
  if (!store) return null;
  const reading = store.batch();
  reading.sortedRangeByScore(
    managedTurnSlotKey(input.userId),
    Date.now() - MANAGED_TURN_SLOT_TTL_SECONDS * MILLISECONDS_PER_SECOND,
    Number.POSITIVE_INFINITY,
  );
  const [members] = await reading.exec();
  return { limit, active: Math.min(limit, sortedMemberCount(members)) };
}

export function withRateLimitHandler<T extends unknown[]>(
  handler: (...args: T) => Promise<NextResponse>,
  key: RateLimitKey,
  getIdentifier?: (request: NextRequest) => string | undefined,
  getPlanTier?: (request: NextRequest) => string | null | undefined,
) {
  return async (...args: T): Promise<NextResponse> => {
    const request = args[0] as NextRequest;
    const identifier = getIdentifier?.(request);

    const rateLimitResponse = await withRateLimit(request, key, identifier, getPlanTier?.(request));
    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    return handler(...args);
  };
}
