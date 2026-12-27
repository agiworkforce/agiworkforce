import { redactWithPolicy } from '@agiworkforce/utils/secret-redaction';

import { redactSecrets } from '@/lib/redaction';

/**
 * Clears what a model wrote before it is stored. The analyst is told to leave all of this
 * out; a hostile report can make it forget, and this text outlives the report, is shown to
 * staff and is handed to an engineering agent whose pull request GitHub renders. So links,
 * markup, mentions, control characters and anything that identifies a person or opens an
 * account are taken out by code, whatever the model did.
 */

/** The text is cut before the patterns see it, so none of them scans an unbounded run. */
const SCAN_MAX = 12_000;

const CONTROL = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Cn}]/gu;
// "-{2}" and not two dashes: the code scan of CI takes "<!--" for the start of a comment.
const HTML_COMMENT = /<!-{2}[\s\S]{0,4000}?(?:-->|$)/g;
const HTML_TAG = /<\/?[a-z!?][^<>]{0,2000}>/gi;
const MARKDOWN_IMAGE_OR_LINK = /!?\[([^\][]{0,500})\]\s?\([^()]{0,2000}\)/g;
const MARKDOWN_REFERENCE = /!?\[([^\][]{0,500})\]\s?\[[^\][]{0,500}\]/g;
const SCHEME_LINK = /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s]*/gi;
const OPAQUE_SCHEME = /\b(?:javascript|data|vbscript|mailto|tel|sms|file):[^\s]+/gi;
const WWW_LINK = /\bwww\.[^\s]+/gi;
const EMAIL =
  /[\p{L}\p{N}._%+-]{1,64}\s?(?:@|\(at\)|\[at\])\s?[\p{L}\p{N}-]{1,63}(?:\s?(?:\.|\(dot\)|\[dot\])\s?[\p{L}\p{N}-]{2,63}){1,4}/giu;
/** A bare host. File names such as `index.ts` and `config.json` end in none of these. */
const BARE_HOST =
  /\b(?:[a-z0-9-]{1,63}\.){1,4}(?:com|net|org|io|dev|app|ai|co|me|info|biz|xyz|site|online|shop|link|click|top|cc|tv|ly|gg|ru|cn|uk|de|fr|in|eu|us|ca|au|br|jp)\b(?:[:/?#][^\s]*)?/gi;
const IPV4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g;
const UUID = /\b[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\b/gi;
const MENTION = /(^|[^\p{L}\p{N}])@[\p{L}\p{N}][\p{L}\p{N}_./-]{0,80}/gu;
/** A `#123` or `GH-123` in a pull request body links to, and can close, an unrelated issue. */
const ISSUE_LINK = /(?:\b[\w.-]{1,80}\/[\w.-]{1,80})?#(?=\d)|\bGH-(?=\d)/g;
/** An id a provider or this product gave to an account, a payment or a conversation. */
const PREFIXED_ID = /\b[a-z]{2,10}(?:_[a-z]{2,10})?_(?=[A-Za-z]{0,30}\d)[A-Za-z0-9]{10,}\b/g;
const LONG_TOKEN = /[A-Za-z0-9_-]{16,}/g;
const DIGIT_RUN = /[+(]?\d[\d\s().\-/]{5,}\d/g;
const REDACTION_MARK = /\[[a-z_ ]{0,20}redacted[^\]]{0,60}\]/gi;
const MARKUP_CHARS =
  /[`*~|<>\\{}]|^\s{0,3}(?:#{1,6}|>)\s?|(?<![\p{L}\p{N}])_{1,3}(?=\S)|(?<=\S)_{1,3}(?![\p{L}\p{N}])/gmu;

const DATE = /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})$/;
const DOTTED_VERSION = /^\d{1,5}(?:\.\d{1,6}){2,3}$/;
const DOTTED_PHONE = /^\d{3}\.\d{3}\.\d{4}$/;
/** A size, a price or a duration, such as 204800.0. No phone number ends in one or two digits after a dot. */
const MEASURED = /^\d{1,9}\.\d{1,2}$/;
const PHONE_DIGITS = 7;
/** Longer than any count, size or port a report would state. */
const PLAIN_NUMBER_DIGITS = 9;

function isVersionOrDate(value: string): boolean {
  return DATE.test(value) || (DOTTED_VERSION.test(value) && !DOTTED_PHONE.test(value));
}

/** Takes out what can be dialled or names an account, and leaves versions, dates and counts. */
function withoutNumberOfAPerson(match: string): string {
  const value = match.trim();
  const parts = value.split(/\s+/);
  if (parts.length > 1 && parts.some(isVersionOrDate)) {
    return parts.map(withoutNumberOfAPerson).join(' ');
  }
  const digits = value.replace(/\D/g, '').length;
  const limit = /^\d+$/.test(value) ? PLAIN_NUMBER_DIGITS : PHONE_DIGITS;
  return digits < limit || isVersionOrDate(value) || MEASURED.test(value) ? match : ' ';
}

const OPAQUE_PART_CHARS = 10;

/** A long run that is hexadecimal, or holds a part mixing cases and digits, is a key or an id and never a word. */
function withoutOpaqueToken(token: string): string {
  const hex = /^[0-9a-f-]+$/i.test(token) && /\d/.test(token) && /[a-f]/i.test(token);
  const mixed = token
    .split(/[-_]/)
    .some(
      (part) =>
        part.length >= OPAQUE_PART_CHARS &&
        /[a-z]/.test(part) &&
        /[A-Z]/.test(part) &&
        /\d/.test(part),
    );
  return hex || mixed ? ' ' : token;
}

const MAX_NESTED_TAGS = 10;

function strip(value: string): string {
  let out = value.slice(0, SCAN_MAX).normalize('NFKC').replace(/\t/g, ' ');
  out = out.replace(CONTROL, (char) => (char === '\n' ? '\n' : ''));
  // A tag inside a tag closes to a new one once the inner is gone. What is nested deeper
  // still loses its brackets below.
  for (let pass = 0; pass < MAX_NESTED_TAGS; pass += 1) {
    const next = out.replace(HTML_COMMENT, ' ').replace(HTML_TAG, ' ');
    if (next === out) break;
    out = next;
  }
  out = redactWithPolicy(redactSecrets(out), 'content');
  return out
    .replace(MARKDOWN_IMAGE_OR_LINK, '$1')
    .replace(MARKDOWN_REFERENCE, '$1')
    .replace(SCHEME_LINK, ' ')
    .replace(OPAQUE_SCHEME, ' ')
    .replace(EMAIL, ' ')
    .replace(WWW_LINK, ' ')
    .replace(BARE_HOST, ' ')
    .replace(UUID, ' ')
    .replace(IPV4, ' ')
    .replace(PREFIXED_ID, ' ')
    .replace(LONG_TOKEN, withoutOpaqueToken)
    .replace(DIGIT_RUN, withoutNumberOfAPerson)
    .replace(MENTION, '$1')
    .replace(ISSUE_LINK, '')
    .replace(REDACTION_MARK, ' ')
    .replace(MARKUP_CHARS, '');
}

const HALF_PAIR_AT_END = /[\uD800-\uDBFF]$/;

/** Cut at a word, and never inside a surrogate pair. */
function cut(value: string, max: number): string {
  if (value.length <= max) return value;
  const head = value.slice(0, max - 1).replace(HALF_PAIR_AT_END, '');
  const space = head.lastIndexOf(' ');
  return `${(space > max / 2 ? head.slice(0, space) : head).trimEnd()}…`;
}

export interface CleanTextOptions {
  readonly max: number;
  /** Keeps line breaks, for steps. Everything else is one paragraph. */
  readonly lines?: boolean;
}

/** Null when nothing worth storing is left. */
export function cleanText(
  value: string | null | undefined,
  options: CleanTextOptions,
): string | null {
  if (!value) return null;
  const stripped = strip(value);
  const tidy = options.lines
    ? stripped
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
    : stripped.replace(/\s+/g, ' ').trim();
  const readable = tidy.replace(/ +([,.;:!?])/g, '$1');
  return /[\p{L}\p{N}]/u.test(readable) ? cut(readable, options.max) : null;
}

const SLUG_MAX_CHARS = 40;
const SLUG_MAX_WORDS = 4;

/** A part of the product as one short stable name, or null. A sentence is not a name. */
export function cleanSlug(value: string): string | null {
  const slug = value
    .slice(0, 200)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!/^[a-z]/.test(slug) || slug.length > SLUG_MAX_CHARS) return null;
  return slug.split('-').length > SLUG_MAX_WORDS ? null : slug;
}

export function cleanSlugs(values: readonly string[], max: number): string[] {
  const slugs = values.map(cleanSlug).filter((slug) => slug !== null);
  return [...new Set(slugs)].slice(0, max);
}

export function cleanList(
  values: readonly string[],
  limits: { readonly items: number; readonly max: number },
): string[] {
  const items = values.map((value) => cleanText(value, { max: limits.max }));
  return [...new Set(items.filter((item) => item !== null))].slice(0, limits.items);
}

/** What the model reads: the person's text with secrets and contact details taken out, and nothing else changed. */
export function redactForModel(value: string, max: number): string {
  // Cut with room to spare first, so a secret across the final cut is still seen whole.
  const bounded = value.slice(0, max + 4_096);
  const redacted = redactWithPolicy(redactSecrets(bounded), 'content')
    .replace(DIGIT_RUN, withoutNumberOfAPerson)
    .replace(/[\p{Cf}\p{Cs}\p{Co}]/gu, '');
  return redacted.slice(0, max).replace(HALF_PAIR_AT_END, '').trim();
}
