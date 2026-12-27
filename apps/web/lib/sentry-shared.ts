import {
  withStaticSpan,
  type Breadcrumb,
  type ErrorEvent,
  type Event,
  type EventHint,
  type init,
  type spanToStaticSpanJSON,
} from '@sentry/nextjs';
import { createSentryDataCollectionOptions } from '@agiworkforce/observability';

import {
  isTraceId,
  maskSecretText,
  redactDeepValue,
  redactPathTokens,
} from '@/lib/observability/redact';

export type SpanJSON = ReturnType<typeof spanToStaticSpanJSON>;
export type TransactionEvent = Event & { type: 'transaction' };

type SpanAttributes = SpanJSON['data'];

export function getSentryDsn(): string | undefined {
  return process.env['NEXT_PUBLIC_SENTRY_DSN'] || process.env['SENTRY_DSN'] || undefined;
}

export function isSentryConfigured(): boolean {
  return process.env.NODE_ENV === 'production' && !!getSentryDsn();
}

/**
 * The build an event came from.
 *
 * Without it every production stack frame is minified for good: Sentry matches
 * uploaded source maps to a release, and an event with no release matches
 * nothing. The commit SHA is what Vercel already brands the build with, so it
 * is the same identifier the deploy, the CI run and the git log use.
 *
 * `NEXT_PUBLIC_` variants come first because only those are inlined into the
 * browser bundle; the bare ones are read on the server, where the whole
 * environment is present. An explicit `SENTRY_RELEASE` overrides both, for a
 * build that is not deployed from git. Returning undefined is correct when
 * nothing identifies the build: a made-up release is worse than none, because
 * it silently attaches events to a version that was never shipped.
 */
export function getSentryRelease(): string | undefined {
  return (
    process.env['NEXT_PUBLIC_SENTRY_RELEASE'] ||
    process.env['SENTRY_RELEASE'] ||
    process.env['NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA'] ||
    process.env['VERCEL_GIT_COMMIT_SHA'] ||
    undefined
  );
}

/**
 * Preview deployments build with NODE_ENV=production, so tagging events with
 * NODE_ENV alone filed every preview error under `production` and made the
 * production error rate unreadable. `VERCEL_ENV` is the distinction, and is
 * what the rest of this app already reads for the same question.
 */
export function getSentryEnvironment(): string {
  return (
    process.env['NEXT_PUBLIC_VERCEL_ENV'] ||
    process.env['VERCEL_ENV'] ||
    process.env.NODE_ENV ||
    'unknown'
  );
}

export const TELEMETRY_CONSENT_STORAGE_KEY = 'agi.privacy.shareTelemetry';
const TELEMETRY_PENDING_OPT_OUT_KEY = 'agi.privacy.pendingTelemetryOptOut';
// Writes can fail while old consent stays readable. This module/page latch does
// not survive reloads, order cross-tab changes, or stop post-init delivery.
let pageTelemetryRefused = false;

export function hasPendingTelemetryOptOut(): boolean {
  if (typeof window === 'undefined') return false;
  if (pageTelemetryRefused) return true;
  try {
    return window.localStorage.getItem(TELEMETRY_PENDING_OPT_OUT_KEY) === 'true';
  } catch {
    return true;
  }
}

export function requestTelemetryOptOut(): void {
  if (typeof window === 'undefined') return;
  pageTelemetryRefused = true;
  try {
    window.localStorage.setItem(TELEMETRY_PENDING_OPT_OUT_KEY, 'true');
    window.localStorage.setItem(TELEMETRY_CONSENT_STORAGE_KEY, 'false');
  } catch {
    // Reads can still return old consent when storage writes are refused.
  }
}

export function confirmTelemetryConsent(value: boolean): void {
  if (!value) {
    requestTelemetryOptOut();
    return;
  }
  if (typeof window === 'undefined') return;
  pageTelemetryRefused = true;
  try {
    window.localStorage.setItem(TELEMETRY_CONSENT_STORAGE_KEY, 'true');
    window.localStorage.removeItem(TELEMETRY_PENDING_OPT_OUT_KEY);
    pageTelemetryRefused = false;
  } catch {
    // Keep the prior denial when consent cannot be persisted locally.
  }
}

export function hasTelemetryConsent(): boolean {
  if (typeof window === 'undefined' || hasPendingTelemetryOptOut()) return false;
  try {
    return window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setTelemetryConsentCache(value: boolean): void {
  if (typeof window === 'undefined') return;
  if (!value) pageTelemetryRefused = true;
  try {
    if (value && hasPendingTelemetryOptOut()) return;
    window.localStorage.setItem(TELEMETRY_CONSENT_STORAGE_KEY, value ? 'true' : 'false');
    if (!value) {
      window.localStorage.removeItem(TELEMETRY_PENDING_OPT_OUT_KEY);
      pageTelemetryRefused = false;
    }
  } catch {
    // noop
  }
}

export const TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE = 'data-telemetry-consent';

export function readDocumentTelemetryConsent(): boolean | null {
  if (typeof document === 'undefined') return null;
  const raw = document.documentElement.getAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return null;
}

export function shouldInitializeSentry(): boolean {
  if (!isSentryConfigured()) return false;
  const documentConsent = readDocumentTelemetryConsent();
  if (documentConsent !== null) setTelemetryConsentCache(documentConsent);
  if (hasPendingTelemetryOptOut()) return false;
  return documentConsent ?? hasTelemetryConsent();
}

const SENSITIVE_KEY =
  /(authorization|cookie|set-cookie|x-api-key|api[_-]?key|apikey|secret|password|passwd|token|jwt|bearer|session|credential|private[_-]?key|prompt|message|content|conversation|completion|transcript|attachment|upload|email|phone|ssn)/i;

const REDACTED = '[redacted]';

export function redactDeep(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[redacted:depth]';
  if (typeof value === 'string') return maskSecretText(value);
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(k)) out[k] = REDACTED;
      else out[k] = isTraceId(k, v) ? v : redactDeep(v, depth + 1);
    }
    return out;
  }
  return value;
}

type ExceptionValue = NonNullable<NonNullable<ErrorEvent['exception']>['values']>[number];
type StackFrame = NonNullable<NonNullable<ExceptionValue['stacktrace']>['frames']>[number];

const FRAME_TEXT_KEYS = ['filename', 'abs_path', 'module', 'function', 'context_line'] as const;
const FRAME_SOURCE_KEYS = ['pre_context', 'post_context'] as const;

function scrubFrame(frame: StackFrame): StackFrame {
  for (const key of FRAME_TEXT_KEYS) {
    const value = frame[key];
    if (typeof value === 'string') frame[key] = maskSecretText(value);
  }
  for (const key of FRAME_SOURCE_KEYS) {
    const lines = frame[key];
    if (Array.isArray(lines)) {
      frame[key] = lines.map((line) => (typeof line === 'string' ? maskSecretText(line) : line));
    }
  }
  if (frame.vars) frame.vars = redactDeepValue(frame.vars) as StackFrame['vars'];
  return frame;
}

function scrubUrlLike(value: string): string {
  const cut = value.search(/[?#]/u);
  return maskSecretText(redactPathTokens(cut === -1 ? value : value.slice(0, cut)));
}

function scrubException(exception: ExceptionValue): ExceptionValue {
  if (typeof exception.value === 'string') exception.value = maskSecretText(exception.value);
  if (exception.mechanism?.data) {
    const data = redactDeepValue(exception.mechanism.data) as NonNullable<
      ExceptionValue['mechanism']
    >['data'];
    if (data && typeof data['url'] === 'string') data['url'] = scrubUrlLike(data['url']);
    exception.mechanism.data = data;
  }
  const frames = exception.stacktrace?.frames;
  if (frames) exception.stacktrace!.frames = frames.map(scrubFrame);
  return exception;
}

function scrubRequest(request: NonNullable<Event['request']>): void {
  delete request.cookies;
  delete request.data;
  delete request.query_string;
  if (request.headers) request.headers = {};
  // request.url repeats the raw query string, so deleting query_string alone still
  // ships OAuth codes and magic-link tokens to Sentry.
  if (typeof request.url === 'string') request.url = scrubUrlLike(request.url);
}

const SPAN_QUERY_ATTRIBUTE = /(?:^|\.)(?:query|query_string|search|fragment)$/iu;
const SPAN_URL_ATTRIBUTE = /(?:^|\.)(?:url|uri|href|target|location)(?:\.(?:full|path))?$/iu;
const SPAN_PAYLOAD_ATTRIBUTE = /^http\.(?:request|response)\.(?:header|body)\./iu;

type SpanAttribute = NonNullable<SpanAttributes[string]>;

function scrubSpanAttributes(data: SpanAttributes): SpanAttributes {
  const out: SpanAttributes = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (
      SPAN_QUERY_ATTRIBUTE.test(key) ||
      SPAN_PAYLOAD_ATTRIBUTE.test(key) ||
      SENSITIVE_KEY.test(key)
    ) {
      out[key] = REDACTED;
    } else if (typeof value === 'string') {
      out[key] = SPAN_URL_ATTRIBUTE.test(key) ? scrubUrlLike(value) : maskSecretText(value);
    } else if (Array.isArray(value)) {
      out[key] = value.map((entry) =>
        typeof entry === 'string' ? maskSecretText(entry) : entry,
      ) as SpanAttribute;
    } else {
      out[key] = value;
    }
  }
  return out;
}

// Only cut at a "?" when the description really is a url or a method + route, so a
// parameterised db statement keeps its placeholders.
const URL_LIKE_DESCRIPTION = /^(?:[A-Z]+ )?(?:https?:\/\/|\/)/u;

/**
 * Runs for every root, child and standalone span. requestDataIntegration copies the
 * raw request url, query string, cookies and headers onto the segment span, none of
 * which pass through beforeSend.
 */
export function scrubSpan(span: SpanJSON): SpanJSON {
  if (typeof span.description === 'string' && URL_LIKE_DESCRIPTION.test(span.description)) {
    span.description = scrubUrlLike(span.description);
  }
  if (span.data) span.data = scrubSpanAttributes(span.data);
  return span;
}

// captureRequestError stores the raw request target in contexts.nextjs.request_path,
// which no sensitive-key or secret-shape rule matches, so the query string survives
// redactDeep unless every url/path-like context string is cut at "?" as well.
const URL_LIKE_CONTEXT_KEY =
  /(?:^|[._-])(?:url|uri|href|path|pathname|route|location|referrer|target)$/iu;

function scrubContextUrls(value: unknown, depth = 0): unknown {
  if (depth > 8 || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((entry) => scrubContextUrls(entry, depth + 1));
  const record = value as Record<string, unknown>;
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry === 'string') {
      if (URL_LIKE_CONTEXT_KEY.test(key)) record[key] = scrubUrlLike(entry);
    } else {
      record[key] = scrubContextUrls(entry, depth + 1);
    }
  }
  return record;
}

function scrubSharedEventFields(event: Event): void {
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null);
  }
  if (event.request) scrubRequest(event.request);
  if (typeof event.transaction === 'string') event.transaction = scrubUrlLike(event.transaction);
  // The server and edge runtimes initialise Sentry per request and cannot read
  // the per-user telemetry preference, so hasTelemetryConsent() is false there
  // and no stable identifier is ever attached to a server event. On the client
  // it also re-checks opt-out made after init.
  if (event.user) {
    const id = hasTelemetryConsent() ? event.user.id : undefined;
    if (id) event.user = { id: String(id) };
    else delete event.user;
  }
  if (event.extra) event.extra = redactDeep(event.extra) as Record<string, unknown>;
  if (event.contexts) {
    event.contexts = scrubContextUrls(redactDeep(event.contexts)) as typeof event.contexts;
    const traceData = event.contexts.trace?.data;
    if (traceData) event.contexts.trace!.data = scrubSpanAttributes(traceData);
  }
  if (event.tags) {
    for (const [k, v] of Object.entries(event.tags)) {
      if (SENSITIVE_KEY.test(k)) event.tags[k] = REDACTED;
      else if (typeof v === 'string') {
        event.tags[k] = URL_LIKE_CONTEXT_KEY.test(k)
          ? scrubUrlLike(v)
          : maskSecretText(redactPathTokens(v));
      }
    }
  }
}

/**
 * Strip all request PII and redact sensitive keys before an event leaves the
 * process. Exported (and pure-ish) so it can be unit-tested directly.
 */
export function scrubEvent(event: ErrorEvent, _hint?: EventHint): ErrorEvent | null {
  if (event.exception?.values) event.exception.values = event.exception.values.map(scrubException);
  if (typeof event.message === 'string') event.message = maskSecretText(event.message);
  if (event.logentry?.message) event.logentry.message = maskSecretText(event.logentry.message);
  if (event.logentry?.params) {
    event.logentry.params = redactDeepValue(event.logentry.params) as NonNullable<
      ErrorEvent['logentry']
    >['params'];
  }
  if (event.threads?.values) {
    for (const thread of event.threads.values) {
      const frames = thread.stacktrace?.frames;
      if (frames) thread.stacktrace!.frames = frames.map(scrubFrame);
    }
  }
  scrubSharedEventFields(event);
  return event;
}

/**
 * beforeSend is only consulted for error events, so transaction events would
 * otherwise leave with the request url, query string, cookies and headers that
 * scrubEvent removes.
 */
export function scrubTransactionEvent(
  event: TransactionEvent,
  _hint?: EventHint,
): TransactionEvent | null {
  if (event.spans) event.spans = event.spans.map(scrubSpan);
  scrubSharedEventFields(event);
  return event;
}

const URL_BEARING_BREADCRUMB_KEYS = ['url', 'href', 'to', 'from', 'location', 'referrer'] as const;

const CONSOLE_BREADCRUMB_CATEGORY = 'console';

/**
 * A console breadcrumb repeats whatever the page or server printed, which can
 * be a prompt, a reply or a file's text; no key or pattern rule can tell those
 * from a debug line, so the whole category is dropped (returning null is how
 * Sentry's beforeBreadcrumb discards one). Structured logs go through the
 * logger's own redaction instead.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === CONSOLE_BREADCRUMB_CATEGORY) return null;
  if (breadcrumb.data) {
    const data = redactDeep(breadcrumb.data) as Record<string, unknown>;
    for (const key of URL_BEARING_BREADCRUMB_KEYS) {
      const value = data[key];
      if (typeof value === 'string') data[key] = scrubUrlLike(value);
    }
    breadcrumb.data = data;
  }
  if (typeof breadcrumb.message === 'string') {
    breadcrumb.message = maskSecretText(breadcrumb.message);
  }
  return breadcrumb;
}

export interface TenantTaggedEvent {
  tags?: Record<string, unknown>;
}

export const DEFAULT_TRACES_SAMPLE_RATE = 0.1;

export interface CommonInitOptions {
  tenantTagHook?: (event: TenantTaggedEvent) => void;
  tracesSampleRate?: number;
  enableOpenTelemetrySetup?: boolean;
}

function scrubAndTagEvent(hook: (event: TenantTaggedEvent) => void) {
  return (event: ErrorEvent, hint?: EventHint): ErrorEvent | null => {
    const scrubbed = scrubEvent(event, hint);
    if (scrubbed) hook(scrubbed);
    return scrubbed;
  };
}

function scrubAndTagTransaction(hook: (event: TenantTaggedEvent) => void) {
  return (event: TransactionEvent, hint?: EventHint): TransactionEvent | null => {
    const scrubbed = scrubTransactionEvent(event, hint);
    if (scrubbed) hook(scrubbed);
    return scrubbed;
  };
}

type SentryInitOptions = NonNullable<Parameters<typeof init>[0]>;
type SharedInitOptions = Pick<
  SentryInitOptions,
  'dsn' | 'enabled' | 'environment' | 'release' | 'dataCollection' | 'tracesSampleRate'
> & {
  traceLifecycle: 'static';
  enableOpenTelemetrySetup?: CommonInitOptions['enableOpenTelemetrySetup'];
  beforeSend: typeof scrubEvent;
  beforeSendTransaction: typeof scrubTransactionEvent;
  beforeSendSpan: ReturnType<typeof withStaticSpan>;
  beforeBreadcrumb: typeof scrubBreadcrumb;
};

export function commonInitOptions(options: CommonInitOptions = {}): SharedInitOptions {
  const { tenantTagHook, tracesSampleRate, enableOpenTelemetrySetup } = options;
  const release = getSentryRelease();
  return {
    dsn: getSentryDsn(),
    enabled: isSentryConfigured(),
    environment: getSentryEnvironment(),
    ...(release ? { release } : {}),
    dataCollection: createSentryDataCollectionOptions(),
    traceLifecycle: 'static' as const,
    tracesSampleRate: tracesSampleRate ?? DEFAULT_TRACES_SAMPLE_RATE,
    ...(enableOpenTelemetrySetup === undefined ? {} : { enableOpenTelemetrySetup }),
    beforeSend: tenantTagHook ? scrubAndTagEvent(tenantTagHook) : scrubEvent,
    beforeSendTransaction: tenantTagHook
      ? scrubAndTagTransaction(tenantTagHook)
      : scrubTransactionEvent,
    beforeSendSpan: withStaticSpan(scrubSpan),
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
