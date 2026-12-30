import {
  REDACTION_POLICIES,
  redactWithSteps,
  type RedactionStep,
} from '@agiworkforce/utils/secret-redaction';
import { FIELDS_NEVER_LOGGED } from '@/lib/identity/log-hygiene';
import { deniedValueSurvives, isDeniedFieldName, neverLoggedSet } from './log-field-policy';

export const REDACTED = '[redacted]';

export const MAX_ATTRIBUTE_LENGTH = 256;

// Addresses are personal data and not a credential, so they are the one thing masked here and not
// by the secret registry. The address is optional so that a run of characters without one is read
// once and passed over; tried from each of its characters in turn, a run of n of them costs n * n.
const ADDRESS_OR_RUN = /[A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?/gu;

function withoutAddresses(text: string): string {
  if (!text.includes('@')) return text;
  return text.replace(ADDRESS_OR_RUN, (run) => (run.includes('@') ? REDACTED : run));
}

// A connection string ends in `password@host`, which the address pattern would read as an
// address and cut in the middle, leaving the front of the password behind. Its rules run first.
const URL_CREDENTIAL_RULES: ReadonlySet<string> = new Set([
  'database-url-credentials',
  'url-credentials',
]);
const WEB_LOG_POLICY: readonly RedactionStep[] = REDACTION_POLICIES.webLog;
const URL_CREDENTIAL_STEPS = WEB_LOG_POLICY.filter((step) => URL_CREDENTIAL_RULES.has(step.rule));
const SECRET_STEPS = WEB_LOG_POLICY.filter((step) => !URL_CREDENTIAL_RULES.has(step.rule));

// The same list scripts/check-llm-log-hygiene.mjs refuses at build time. A
// camel-cased name like systemPrompt survives the segment rules in the policy.
const NEVER_LOGGED_KEYS = neverLoggedSet(FIELDS_NEVER_LOGGED);

export function isDeniedKey(key: string): boolean {
  return isDeniedFieldName(key, NEVER_LOGGED_KEYS);
}

/**
 * Mask secret-shaped substrings and clamp length. Exported for call sites that
 * build a free-text field (an error message) outside an attribute bag.
 */
export function maskSecretText(value: string): string {
  return redactWithSteps(
    withoutAddresses(redactWithSteps(value, URL_CREDENTIAL_STEPS)),
    SECRET_STEPS,
  );
}

export function redactValue(value: string): string {
  const out = maskSecretText(value);
  return out.length > MAX_ATTRIBUTE_LENGTH ? `${out.slice(0, MAX_ATTRIBUTE_LENGTH)}…` : out;
}

/**
 * Routes whose path is itself a bearer credential: holding the URL is enough to
 * open what it names. Every bracketed segment is replaced wherever one of these
 * paths reaches a log line, a span or an error report. The list is static
 * because this module also runs in the browser and edge bundles; a test walks
 * `app` and the redirects and fails on a token-bearing route missing here.
 */
export const PATH_TOKEN_ROUTES: readonly string[] = [
  '/api/artifacts/publish/[token]',
  '/api/artifacts/runtime/[token]',
  '/api/code/shared/[token]',
  '/api/schedule-shares/[token]',
  '/api/share/[token]',
  '/chat/from-share/[token]',
  '/chat/sites/[token]',
  '/code/shared/[token]',
  '/pair/[code]',
  '/r/[code]',
  '/share/[token]',
  '/share/schedules/[token]',
  '/shared-artifact/[token]',
  '/sites/[token]',
];

const PATH_SEGMENT = '[^/?#\\s]+';
// A path counts only from its root: the start of the text, after whitespace (a
// span name such as `GET /share/x`), or straight after a URL's origin.
const PATH_ROOT = '(^|\\s|[A-Za-z][A-Za-z0-9+.-]*://[^/?#\\s]*)';
const ALREADY_TEMPLATED = /^\[[^\]]+\]$/u;

function escapeForPattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

const ROUTE_SEGMENTS: readonly (readonly string[])[] = PATH_TOKEN_ROUTES.map((route) =>
  route.split('/').slice(1),
);

function isParamSegment(segment: string): boolean {
  return segment.startsWith('[');
}

// A static route beside a dynamic one wins in Next.js routing, so `/share/[token]`
// must not read the `schedules` of `/share/schedules/[token]` as a token.
function staticSiblings(prefix: readonly string[]): string[] {
  const siblings = new Set<string>();
  for (const segments of ROUTE_SEGMENTS) {
    const next = segments[prefix.length];
    if (next === undefined || isParamSegment(next)) continue;
    if (prefix.every((segment, index) => segments[index] === segment)) siblings.add(next);
  }
  return [...siblings];
}

function segmentPattern(segments: readonly string[], index: number): string {
  const segment = segments[index]!;
  if (!isParamSegment(segment)) return `(${escapeForPattern(segment)})`;
  const siblings = staticSiblings(segments.slice(0, index));
  const notSibling = siblings.length
    ? `(?!(?:${siblings.map(escapeForPattern).join('|')})(?:[/?#\\s]|$))`
    : '';
  return `${notSibling}(${PATH_SEGMENT})`;
}

const PATH_TOKEN_PATTERNS: readonly RegExp[] = ROUTE_SEGMENTS.map((segments) => {
  const body = segments.map((_, index) => segmentPattern(segments, index)).join('/');
  return new RegExp(`${PATH_ROOT}/${body}(?=[/?#\\s]|$)`, 'gu');
});

/**
 * Replace the credential segment of a token-bearing route path with
 * `[redacted]`. Works on a bare path, a full URL or a span name, and leaves a
 * route template such as `/api/share/[token]` as it is.
 */
export function redactPathTokens(value: string): string {
  if (!value.includes('/')) return value;
  let out = value;
  PATH_TOKEN_PATTERNS.forEach((pattern, index) => {
    const route = ROUTE_SEGMENTS[index]!;
    pattern.lastIndex = 0;
    out = out.replace(pattern, (...match: unknown[]) => {
      const root = match[1] as string;
      const segments = route.map((template, position) => {
        const segment = match[position + 2] as string;
        return isParamSegment(template) && !ALREADY_TEMPLATED.test(segment) ? REDACTED : segment;
      });
      return `${root}/${segments.join('/')}`;
    });
  });
  return out;
}

const MAX_REDACTION_DEPTH = 8;

const MAX_BUNDLED_ERRORS = 5;

/** A refused connection is an AggregateError without words of its own: they are in its parts. */
function errorText(error: Error): string {
  if (error.message || !(error instanceof AggregateError)) return error.message;
  return error.errors
    .slice(0, MAX_BUNDLED_ERRORS)
    .map((part: unknown) => (part instanceof Error ? part.message : String(part)))
    .join('; ');
}

function redactErrorLike(error: Error): Record<string, unknown> {
  return {
    type: error.constructor?.name ?? error.name,
    message: maskSecretText(errorText(error)),
    ...(error.stack ? { stack: maskSecretText(error.stack) } : {}),
  };
}

// An id made of digits alone reads like a payment card, and a masked id ties no lines together.
const TRACE_ID_FIELDS: ReadonlyMap<string, RegExp> = new Map([
  ['trace_id', /^[0-9a-f]{32}$/u],
  ['span_id', /^[0-9a-f]{16}$/u],
  ['parent_span_id', /^[0-9a-f]{16}$/u],
]);

export function isTraceId(key: string, value: unknown): boolean {
  return typeof value === 'string' && TRACE_ID_FIELDS.get(key)?.test(value) === true;
}

export function redactDeepValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return maskSecretText(value);
  if (value instanceof Error) return redactErrorLike(value);
  if (value instanceof Date) return value;
  if (depth >= MAX_REDACTION_DEPTH) return REDACTED;
  if (Array.isArray(value)) return value.map((entry) => redactDeepValue(entry, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (!isDeniedKey(key)) {
        out[key] = isTraceId(key, entry) ? entry : redactDeepValue(entry, depth + 1);
        continue;
      }
      out[key] = deniedValueSurvives(key, entry) ? entry : REDACTED;
    }
    return out;
  }
  return value;
}

export function redactLogRecord(record: Record<string, unknown>): Record<string, unknown> {
  return redactDeepValue(record) as Record<string, unknown>;
}

export type SpanAttributeValue = string | number | boolean;

export function redactAttributes(
  attributes: Readonly<Record<string, unknown>> | undefined,
): Record<string, SpanAttributeValue> {
  const out: Record<string, SpanAttributeValue> = {};
  if (!attributes) return out;
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null) continue;
    if (isDeniedKey(key)) {
      if (deniedValueSurvives(key, value)) out[key] = value as SpanAttributeValue;
      else out[key] = REDACTED;
      continue;
    }
    if (typeof value === 'string') {
      out[key] = redactValue(value);
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === 'boolean') {
      out[key] = value;
    }
    // Objects, arrays, functions and symbols are dropped on purpose.
  }
  return out;
}
