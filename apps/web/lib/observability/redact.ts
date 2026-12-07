import {
  REDACTION_POLICIES,
  globalRulePattern,
  type RedactionReplacement,
} from '@agiworkforce/utils/secret-redaction';
import { FIELDS_NEVER_LOGGED } from '@/lib/identity/log-hygiene';
import { deniedValueSurvives, isDeniedFieldName, neverLoggedSet } from './log-field-policy';

export const REDACTED = '[redacted]';

export const MAX_ATTRIBUTE_LENGTH = 256;

// What the web redactor masks that the platform's secret registry does not: addresses, which are
// personal data rather than a credential, and the vendor token shapes that have always come out as
// the plain marker. The registry's log policy runs after these and owns every other secret shape.
const VALUE_PATTERNS: readonly RegExp[] = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gu,
  /\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/giu,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/gu,
  /\b(?:sk|pk|rk|whsec)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{12,}/gu,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/gu,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/gu,
  /\bAIza[A-Za-z0-9_-]{20,}/gu,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/gu,
];

// The log policy minus its whole-line rule: a log message that merely mentions a password, such as
// "Password reset requested", must stay readable, and the key-value and URL rules still remove
// every password that follows a name or sits in a connection string. Compiled once, because this
// runs on every string the logger and the span exporter see.
interface CompiledStep {
  readonly pattern: RegExp;
  readonly replacement: RedactionReplacement;
}

function compile(rules: readonly string[], include: boolean): CompiledStep[] {
  return REDACTION_POLICIES.log
    .filter((step) => step.rule !== 'password-line' && rules.includes(step.rule) === include)
    .map((step) => ({ pattern: globalRulePattern(step.rule), replacement: step.replacement }));
}

// A connection string ends in `password@host`, which the address pattern below would read as an
// address and cut in the middle, leaving the front of the password behind. Its rule runs first.
const URL_CREDENTIAL_RULES = ['database-url-credentials'];
const URL_CREDENTIAL_STEPS = compile(URL_CREDENTIAL_RULES, true);
const LOG_POLICY_STEPS = compile(URL_CREDENTIAL_RULES, false);

function applySteps(text: string, steps: readonly CompiledStep[]): string {
  let out = text;
  for (const { pattern, replacement } of steps) {
    out =
      typeof replacement === 'string'
        ? out.replace(pattern, replacement)
        : out.replace(pattern, replacement);
  }
  return out;
}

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
  let out = applySteps(value, URL_CREDENTIAL_STEPS);
  for (const pattern of VALUE_PATTERNS) {
    pattern.lastIndex = 0;
    out = out.replace(pattern, REDACTED);
  }
  return applySteps(out, LOG_POLICY_STEPS);
}

export function redactValue(value: string): string {
  const out = maskSecretText(value);
  return out.length > MAX_ATTRIBUTE_LENGTH ? `${out.slice(0, MAX_ATTRIBUTE_LENGTH)}…` : out;
}

const MAX_REDACTION_DEPTH = 8;

function redactErrorLike(error: Error): Record<string, unknown> {
  return {
    type: error.constructor?.name ?? error.name,
    message: maskSecretText(error.message),
    ...(error.stack ? { stack: maskSecretText(error.stack) } : {}),
  };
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
        out[key] = redactDeepValue(entry, depth + 1);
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
