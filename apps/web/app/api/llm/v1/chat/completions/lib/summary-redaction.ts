import 'server-only';

import { redactWithSteps, type RedactionStep } from '@agiworkforce/utils/secret-redaction';
import { redactAuditedSecrets } from '@/lib/security/secrets-audit';

const REDACTED = '[REDACTED]';

function hasMixedCharacterClasses(token: string): boolean {
  return /[a-z]/.test(token) && /[A-Z]/.test(token) && /[0-9]/.test(token);
}

/**
 * A long token with mixed cases and digits, judged a slash-separated segment
 * at a time: `apps/web/…/v1/…/requestProcessor` mixes them only across its
 * segments, while a key that happens to hold a `/` keeps a long mixed run.
 */
function looksLikeKey(token: string): boolean {
  return token
    .split('/')
    .some((segment) => segment.length >= 16 && hasMixedCharacterClasses(segment));
}

/**
 * The registry rules a summary's input and output pass through before the
 * audited detection set. A summary is told to copy codes and keys exactly and
 * outlives the chat it was written from, so the detection set alone, which
 * left provider tokens, URL credentials, spaced AWS assignments and private
 * key bodies in place, is not enough (CHAT-SUMMARY-SECRET-COVERAGE-01).
 *
 * The whole-block private key rule runs first: the detection set replaces only
 * a key's BEGIN line, after which the block no longer matches and its body
 * would pass. Rules that match inside ordinary words (`sk-` or `sk_` within
 * `task-…` or `disk_…`, `basic` or `digest` before any word) or run to the end
 * of a line, which in a one-paragraph summary is the rest of it, are left out, and
 * every assignment rule kept either skips an existing `[REDACTED]` or rewrites
 * it to itself, so a summary fed back in as the prior record is unchanged.
 * Unrecognised long tokens go only when they mix cases and digits, which is
 * what keys look like and what prose, hashes and snake_case names do not.
 */
const SUMMARY_REDACTION_STEPS: readonly RedactionStep[] = [
  { rule: 'private-key-any-type', replacement: '[REDACTED PRIVATE KEY]' },
  { rule: 'aws-secret-assignment', replacement: `$1=${REDACTED}` },
  { rule: 'database-url-credentials', replacement: `$1://${REDACTED}@` },
  { rule: 'url-credentials', replacement: `$1://${REDACTED}@` },
  { rule: 'anthropic-api-key', replacement: REDACTED },
  { rule: 'openai-project-key', replacement: REDACTED },
  { rule: 'generic-api-key-alphanumeric', replacement: REDACTED },
  { rule: 'groq-api-key', replacement: REDACTED },
  { rule: 'xai-api-key', replacement: REDACTED },
  { rule: 'slack-token', replacement: REDACTED },
  { rule: 'github-token-any', replacement: REDACTED },
  { rule: 'stripe-key-16', replacement: REDACTED },
  { rule: 'google-api-key-20', replacement: REDACTED },
  { rule: 'aws-access-key', replacement: REDACTED },
  { rule: 'jwt-short-signature', replacement: REDACTED },
  { rule: 'bearer-token', replacement: `Bearer ${REDACTED}` },
  { rule: 'named-secret', replacement: `$1=${REDACTED}` },
  { rule: 'compound-named-secret', replacement: `$1$2=${REDACTED}` },
  { rule: 'named-credential-assignment', replacement: `$1=${REDACTED}` },
  {
    rule: 'opaque-token',
    replacement: (token: string) => (looksLikeKey(token) ? REDACTED : token),
  },
];

/**
 * Removes credentials from text a chat summary is written from, and from the
 * summary itself before it is stored or reaches another prompt.
 */
export function redactSummaryText(text: string): string {
  return redactAuditedSecrets(redactWithSteps(text, SUMMARY_REDACTION_STEPS));
}
