import {
  MAX_CONTEXT_HTML_CHARS,
  MAX_SELECTOR_LENGTH,
  MAX_VALUE_LENGTH,
} from '../../background/policy';
import { MAX_FILL_FIELDS } from './pageElements';

export interface FormFillPlan {
  fields: Record<string, string | boolean>;
  replaceExisting?: boolean;
}

export const FORM_FIELDS_PARAMETERS = {
  type: 'object',
  description: 'CSS selectors to text or checked boolean.',
  additionalProperties: { type: ['string', 'boolean'] },
  minProperties: 1,
  maxProperties: MAX_FILL_FIELDS,
};

export function hasDisallowedControls(text: string, multiline = false): boolean {
  return Array.from(text).some((character) => {
    const code = character.charCodeAt(0);
    return code === 127 || (code < 32 && !(multiline && ['\n', '\r', '\t'].includes(character)));
  });
}

export function parseFormFillPlan(value: unknown): FormFillPlan | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => key !== 'fields' && key !== 'replaceExisting') ||
    (record['replaceExisting'] !== undefined && typeof record['replaceExisting'] !== 'boolean')
  )
    return null;
  const fields = record['fields'];
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return null;
  const entries = Object.entries(fields);
  if (!entries.length || entries.length > MAX_FILL_FIELDS) return null;
  let size = 0;
  for (const [selector, answer] of entries) {
    if (
      !selector.trim() ||
      selector.length > MAX_SELECTOR_LENGTH ||
      hasDisallowedControls(selector)
    )
      return null;
    if (
      typeof answer !== 'boolean' &&
      (typeof answer !== 'string' ||
        answer.length > MAX_VALUE_LENGTH ||
        hasDisallowedControls(answer, true))
    )
      return null;
    size += selector.length + String(answer).length;
    if (size > MAX_CONTEXT_HTML_CHARS) return null;
  }
  return {
    fields: Object.fromEntries(entries),
    ...(record['replaceExisting'] === true ? { replaceExisting: true } : {}),
  };
}

/**
 * A field's name for a person, from a CSS selector alone: the id or name in it, in words ("#custEmail" is
 * "Cust email", `input[name="home_phone"]` is "Home phone"). A selector never reaches a card; when
 * nothing readable is in it the field is only numbered.
 */
export function humanizeSelector(selector: string, position = 0): string {
  const attribute =
    /\[\s*(?:name|id|aria-label|placeholder)\s*=\s*["']?([^"'\]]+)["']?\s*\]/iu.exec(selector);
  const hash = /#([\w-]+)/u.exec(selector);
  const last = selector
    .split(/[\s>+~]+/u)
    .pop()
    ?.replace(/\[[^\]]*\]|:[\w-]+(?:\([^)]*\))?/gu, '')
    .replace(/^[a-z]+(?=[#.])/iu, '')
    .replace(/^[#.]/u, '');
  const raw = attribute?.[1] ?? hash?.[1] ?? last ?? '';
  const words = raw
    .replace(/([a-z0-9])([A-Z])/gu, '$1 $2')
    .replace(/[_\-.]+/gu, ' ')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
  if (!/\p{L}/u.test(words) || /^(?:input|textarea|select|div|span|form|button)$/iu.test(words))
    return `Field ${position + 1}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The plan in words a person can read before agreeing to it: one line per field, its name and what will be
 * put in it ("Email: person@example.org"), never a selector. `labels` are the names the page itself gives
 * the fields, when they could be read.
 */
export function plainFillPlan(
  fields: Readonly<Record<string, string | boolean>>,
  labels: Readonly<Record<string, string>> = {},
): string {
  return Object.entries(fields)
    .map(([selector, value], position) => {
      const name =
        (labels[selector] ?? '').replace(/\s+/gu, ' ').trim() ||
        humanizeSelector(selector, position);
      const shown =
        typeof value === 'boolean'
          ? value
            ? 'tick'
            : 'untick'
          : value.replace(/\s+/gu, ' ').trim().slice(0, 80) || '(empty)';
      return `• ${name.slice(0, 60)}: ${shown}`;
    })
    .join('\n');
}

/** A saved profile in the same words: the field names it has (firstName is "First name") and their values. */
export function plainProfile(profile: Readonly<Record<string, unknown>>): string {
  const fields: Record<string, string | boolean> = {};
  for (const [key, value] of Object.entries(profile)) {
    if (typeof value === 'string' && value.trim()) fields[`#${key}`] = value;
    else if (typeof value === 'boolean') fields[`#${key}`] = value;
  }
  return plainFillPlan(fields);
}
