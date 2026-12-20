/**
 * Untrusted text (help articles, account check values, thread messages) made
 * safe to place inside a prompt fence: normalised, stripped of invisible and
 * control characters, and unable to open or close a fence.
 */

const INVISIBLE_CHARS = new RegExp(
  '[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\u2066-\\u2069\\uFEFF]',
  'g',
);

function stripControlCharacters(value: string): string {
  let cleaned = '';
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (
      codePoint !== undefined &&
      (codePoint <= 0x08 ||
        (codePoint >= 0x0b && codePoint <= 0x1f) ||
        (codePoint >= 0x7f && codePoint <= 0x9f))
    ) {
      continue;
    }
    cleaned += character;
  }
  return cleaned;
}

export function sanitizeUntrustedText(value: string): string {
  return stripControlCharacters(value.normalize('NFKC').replace(INVISIBLE_CHARS, ''))
    .replace(/<<<+\s*AGI_SUPPORT_DOC[A-Z_]*\s*>>>+/gi, '[removed]')
    .replace(/<{3,}/g, '(')
    .replace(/>{3,}/g, ')')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
