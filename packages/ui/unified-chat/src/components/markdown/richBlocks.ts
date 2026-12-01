import { ANSWER_SURFACE_LANGUAGES, answerSurfacePlainText } from './answerSurfaces';

export const EMAIL_BLOCK_LANGUAGE = 'email';
export const WRITING_BLOCK_LANGUAGE = 'writing';
export const WRITING_KIND_LANGUAGES: ReadonlySet<string> = new Set([
  WRITING_BLOCK_LANGUAGE,
  'message',
  'document',
  'post',
  'snippet',
]);

export function isEditableAssistantFenceLanguage(language: string): boolean {
  return (
    language === EMAIL_BLOCK_LANGUAGE ||
    language === 'prompt' ||
    WRITING_KIND_LANGUAGES.has(language)
  );
}

const RICH_BLOCK_LANGUAGES: ReadonlySet<string> = new Set([
  EMAIL_BLOCK_LANGUAGE,
  ...WRITING_KIND_LANGUAGES,
  ...ANSWER_SURFACE_LANGUAGES,
]);

export function isRichBlockLanguage(language: string): boolean {
  return RICH_BLOCK_LANGUAGES.has(language);
}

const CHART_FENCE_LANGUAGE = 'chart';

function copiesAsReaderText(language: string): boolean {
  return isRichBlockLanguage(language) || language === CHART_FENCE_LANGUAGE;
}

export type EmailField = 'to' | 'cc' | 'bcc' | 'subject';

export interface EmailDraft {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
}

export interface ParsedEmailBlock {
  draft: EmailDraft;
  headerFields: readonly EmailField[];
}

const HEADER_FIELDS: Readonly<Record<string, EmailField>> = {
  to: 'to',
  cc: 'cc',
  bcc: 'bcc',
  subject: 'subject',
};

const BLANK_LINE_PATTERN = /^\s*$/;
const LINE_BREAK_PATTERN = /\r?\n/;
const HEADER_NAME_PREFIX_PATTERN = /^\s*\**[A-Za-z]*$/;
const RECIPIENT_SEPARATOR_PATTERN = /[,;]/;

function isHeaderSpace(char: string): boolean {
  return (
    char === ' ' ||
    char === '\t' ||
    char === '\f' ||
    char === '\n' ||
    char === '\r' ||
    char === '\v'
  );
}

function isHeaderLetter(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function skipHeader(line: string, index: number, accept: (char: string) => boolean): number {
  let cursor = index;
  while (cursor < line.length && accept(line[cursor] ?? '')) cursor += 1;
  return cursor;
}

function headerField(line: string): { field: EmailField; value: string } | null {
  let index = skipHeader(line, 0, isHeaderSpace);
  index = skipHeader(line, index, (char) => char === '*');
  const nameStart = index;
  index = skipHeader(line, index, isHeaderLetter);
  if (index === nameStart) return null;
  const name = line.slice(nameStart, index).toLowerCase();
  index = skipHeader(line, index, (char) => char === '*');
  index = skipHeader(line, index, isHeaderSpace);
  if (line[index] !== ':') return null;
  index = skipHeader(line, index + 1, (char) => isHeaderSpace(char) || char === '*');
  const field = HEADER_FIELDS[name];
  return field ? { field, value: line.slice(index).trim() } : null;
}

function isPartialHeaderName(line: string): boolean {
  if (!HEADER_NAME_PREFIX_PATTERN.test(line)) return false;
  const name = line.replace(/[\s*]/g, '').toLowerCase();
  return Object.keys(HEADER_FIELDS).some((field) => field.startsWith(name));
}

function trimBlankEdges(lines: readonly string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && BLANK_LINE_PATTERN.test(lines[start] ?? '')) start += 1;
  while (end > start && BLANK_LINE_PATTERN.test(lines[end - 1] ?? '')) end -= 1;
  return lines.slice(start, end).join('\n');
}

/**
 * Reads an ```email fence: `To:`, `Cc:`, `Bcc:` and `Subject:` lines, a blank
 * line, then the body. A finished block needs a recipient or a subject and a
 * body; anything else is returned as null so the caller renders the text as
 * ordinary markdown. While the fence is still streaming, a block that has only
 * begun its headers is accepted so the card does not flicker into prose.
 */
export function parseEmailBlock(source: string, streaming = false): ParsedEmailBlock | null {
  const lines = source.split(LINE_BREAK_PATTERN);
  const draft: EmailDraft = { to: '', cc: '', bcc: '', subject: '', body: '' };
  const headerFields: EmailField[] = [];
  let index = 0;
  while (index < lines.length && BLANK_LINE_PATTERN.test(lines[index] ?? '')) index += 1;

  for (; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (BLANK_LINE_PATTERN.test(line)) {
      index += 1;
      break;
    }
    const header = headerField(line);
    if (!header) {
      const isTail = index === lines.length - 1;
      if (streaming && isTail && isPartialHeaderName(line)) return { draft, headerFields };
      break;
    }
    if (!headerFields.includes(header.field)) headerFields.push(header.field);
    draft[header.field] = draft[header.field]
      ? `${draft[header.field]}, ${header.value}`
      : header.value;
  }

  draft.body = trimBlankEdges(lines.slice(index));
  if (headerFields.length === 0) return null;
  if (streaming) return { draft, headerFields };
  const addressed = draft.to.trim() !== '' || draft.subject.trim() !== '';
  return addressed && draft.body !== '' ? { draft, headerFields } : null;
}

export function emailRecipients(field: string): string[] {
  return field
    .split(RECIPIENT_SEPARATOR_PATTERN)
    .map((recipient) => recipient.trim())
    .filter(Boolean);
}

export function emailPlainText(draft: EmailDraft): string {
  const headers = [
    draft.to.trim() ? `To: ${draft.to.trim()}` : null,
    draft.cc.trim() ? `Cc: ${draft.cc.trim()}` : null,
    draft.bcc.trim() ? `Bcc: ${draft.bcc.trim()}` : null,
    draft.subject.trim() ? `Subject: ${draft.subject.trim()}` : null,
  ].filter((line): line is string => line !== null);
  return headers.length > 0 ? `${headers.join('\n')}\n\n${draft.body}` : draft.body;
}

/**
 * Windows hands a mailto link to the mail client through a command line that
 * stops near 2,048 characters, and several clients cut there too, so a longer
 * link loses the end of the body without saying so.
 */
export const MAILTO_MAX_LENGTH = 2000;

export interface MailtoLink {
  href: string;
  bodyIncluded: boolean;
}

function mailtoHref(draft: EmailDraft, includeBody: boolean): string {
  const recipients = emailRecipients(draft.to).map(encodeURIComponent).join(',');
  const params: string[] = [];
  const cc = emailRecipients(draft.cc);
  const bcc = emailRecipients(draft.bcc);
  if (cc.length > 0) params.push(`cc=${cc.map(encodeURIComponent).join(',')}`);
  if (bcc.length > 0) params.push(`bcc=${bcc.map(encodeURIComponent).join(',')}`);
  if (draft.subject.trim()) params.push(`subject=${encodeURIComponent(draft.subject.trim())}`);
  if (includeBody && draft.body) {
    params.push(`body=${encodeURIComponent(draft.body.replace(/\r?\n/g, '\r\n'))}`);
  }
  return `mailto:${recipients}${params.length > 0 ? `?${params.join('&')}` : ''}`;
}

export function emailMailtoLink(draft: EmailDraft): MailtoLink {
  const full = mailtoHref(draft, true);
  if (full.length <= MAILTO_MAX_LENGTH || !draft.body) return { href: full, bodyIncluded: true };
  return { href: mailtoHref(draft, false), bodyIncluded: false };
}

const FENCE_MAX_INDENT = 3;
const FENCE_MIN_LENGTH = 3;

interface OpenFence {
  marker: string;
  length: number;
  language: string;
  start: number;
}

function opensFence(line: string, start: number): OpenFence | null {
  let indent = 0;
  while (indent < FENCE_MAX_INDENT && line[indent] === ' ') indent += 1;
  const marker = line[indent];
  if (marker !== '`' && marker !== '~') return null;
  let end = indent;
  while (line[end] === marker) end += 1;
  const length = end - indent;
  const info = line.slice(end);
  if (length < FENCE_MIN_LENGTH || info.includes('`')) return null;
  const language = info.trimStart().split(/\s/, 1)[0] ?? '';
  return { marker, length, language: language.toLowerCase(), start };
}

function closesFence(line: string, fence: OpenFence): boolean {
  const trimmed = line.trim();
  return (
    trimmed.length >= fence.length &&
    trimmed[0] === fence.marker &&
    [...trimmed].every((character) => character === fence.marker)
  );
}

function richBlockText(language: string, source: string): string {
  if (language === EMAIL_BLOCK_LANGUAGE) {
    const parsed = parseEmailBlock(source);
    return parsed ? emailPlainText(parsed.draft) : source;
  }
  if (ANSWER_SURFACE_LANGUAGES.has(language) || language === CHART_FENCE_LANGUAGE) {
    return answerSurfacePlainText(language, source);
  }
  return source;
}

/**
 * The message as a reader sees it: each email and writing fence becomes the
 * text its card copies, and every other fence is left exactly as written.
 */
export function richBlocksAsPlainText(markdown: string): string {
  const lines = markdown.split('\n');
  const output: string[] = [];
  let fence: OpenFence | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (fence === null) {
      fence = opensFence(line, index);
      if (!fence || !copiesAsReaderText(fence.language)) output.push(line);
      continue;
    }
    const rich = copiesAsReaderText(fence.language);
    if (closesFence(line, fence)) {
      output.push(
        rich ? richBlockText(fence.language, lines.slice(fence.start + 1, index).join('\n')) : line,
      );
      fence = null;
      continue;
    }
    if (!rich) output.push(line);
  }

  if (fence !== null && copiesAsReaderText(fence.language)) {
    output.push(richBlockText(fence.language, lines.slice(fence.start + 1).join('\n')));
  }
  return output.join('\n');
}

const PROSE_SUBJECT_OPENING = /^\s*(?:\*\*|__)?Subject:/i;
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

function startsEmphasisMarker(text: string, at: number): boolean {
  return text.startsWith('**', at) || text.startsWith('__', at);
}

/**
 * The text of a `Subject:` line after its opening. It is the shortest non-empty run, on one
 * line, that leaves only whitespace and one closing `**` or `__` behind it, starting after the
 * widest gap of spaces. The ends are found by trimming rather than by a pattern, so a long
 * run of spaces is read once.
 */
function proseSubjectIn(text: string): string | null {
  const bodyEnd = text.trimEnd().length;
  const closingAt = bodyEnd >= 2 && startsEmphasisMarker(text, bodyEnd - 2) ? bodyEnd - 2 : -1;
  const gapStart = closingAt === -1 ? bodyEnd : text.slice(0, closingAt).trimEnd().length;
  for (let start = text.length - text.trimStart().length; start >= 0; start -= 1) {
    const end =
      closingAt !== -1 && start < closingAt
        ? Math.max(start + 1, gapStart)
        : Math.max(start + 1, bodyEnd);
    if (end > text.length) continue;
    const subject = text.slice(start, end);
    if (!LINE_TERMINATOR.test(subject)) return subject;
    if (end > start + 1) return null;
  }
  return null;
}

/** What a `Subject: ...` line holds, or null when the line is not one. */
function proseSubject(line: string): string | null {
  const opening = PROSE_SUBJECT_OPENING.exec(line);
  if (!opening) return null;
  const rest = line.slice(opening[0].length);
  if (startsEmphasisMarker(rest, 0)) {
    const subject = proseSubjectIn(rest.slice(2));
    if (subject !== null) return subject;
  }
  return proseSubjectIn(rest);
}
const PROSE_GREETING_LINE =
  /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|greetings)\b[^\n]{0,80}[,!:]?\s*$/i;
const PROSE_SIGN_OFF_LINE =
  /^\s*(?:thanks(?: so much| again)?|thank you(?: so much| again)?|many thanks|with thanks|best|best regards|best wishes|kind regards|warm regards|warmest regards|regards|sincerely|sincerely yours|yours sincerely|yours truly|yours faithfully|respectfully yours|cheers|all the best|warmly|respectfully|take care)[,.!]?\s*$/i;

const PROSE_LABEL_LINE =
  /^\s*(?:#{1,6}\s|(?:\*\*|__)[^*_]+(?:\*\*|__)\s*:?\s*$|\d+\.\s+(?:\*\*|__))/;
const PROSE_NAME_MAX_LENGTH = 60;
const PROSE_NAME_MAX_LINES = 4;
const PROSE_GREETING_LOOKAHEAD = 3;

function linesInsideFences(lines: readonly string[]): boolean[] {
  const inside: boolean[] = [];
  let fence: OpenFence | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (fence === null) {
      fence = opensFence(line, index);
      inside.push(fence !== null);
      continue;
    }
    inside.push(true);
    if (closesFence(line, fence)) fence = null;
  }
  return inside;
}

function proseDraftAt(
  lines: readonly string[],
  subjectAt: number,
  inFence: readonly boolean[],
): { fence: string; end: number } | null {
  let greetingAt = -1;
  for (
    let i = subjectAt + 1;
    i < Math.min(lines.length, subjectAt + PROSE_GREETING_LOOKAHEAD + 1);
    i += 1
  ) {
    if (inFence[i]) return null;
    if (lines[i]!.trim() === '') continue;
    if (PROSE_GREETING_LINE.test(lines[i]!)) greetingAt = i;
    break;
  }
  if (greetingAt < 0) return null;
  let limit = lines.length;
  for (let i = greetingAt + 1; i < lines.length; i += 1) {
    if (inFence[i] || proseSubject(lines[i]!) !== null) {
      limit = i;
      break;
    }
  }
  let signOffAt = -1;
  for (let i = greetingAt + 2; i < limit; i += 1) {
    if (PROSE_SIGN_OFF_LINE.test(lines[i]!)) {
      signOffAt = i;
      break;
    }
  }
  if (signOffAt < 0) return null;
  let nameLimit = limit;
  if (limit < lines.length && proseSubject(lines[limit]!) !== null) {
    while (nameLimit > signOffAt + 1 && lines[nameLimit - 1]!.trim() === '') nameLimit -= 1;
    nameLimit -= 1;
  }
  let end = signOffAt;
  for (
    let i = signOffAt + 1;
    i < Math.min(nameLimit, signOffAt + PROSE_NAME_MAX_LINES + 1);
    i += 1
  ) {
    const line = lines[i]!.trim();
    if (line === '' || line.length > PROSE_NAME_MAX_LENGTH || PROSE_LABEL_LINE.test(line)) break;
    end = i;
  }
  const subject = proseSubject(lines[subjectAt]!)!
    .replace(/\*\*|__/g, '')
    .trim();
  const body = lines
    .slice(greetingAt, end + 1)
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  if (body.includes('```')) return null;
  return { fence: ['```email', 'To:', `Subject: ${subject}`, '', body, '```'].join('\n'), end };
}

/**
 * An email the model drafted as plain prose ("Subject: ..." then a greeting,
 * the body and a sign-off) is rewritten as an ```email fence, so it shows as
 * the email card the user can edit, copy or open in their mail app. Every such
 * draft in the answer is promoted, beside any the model already fenced, and
 * the label lines between drafts ("Formal", "Friendly") stay as written.
 */
export function promoteProseEmailDraft(markdown: string): string {
  if (!/Subject:/i.test(markdown)) return markdown;
  const lines = markdown.split('\n');
  const inFence = linesInsideFences(lines);
  const output: string[] = [];
  let promoted = false;
  for (let index = 0; index < lines.length; index += 1) {
    const draft =
      !inFence[index] && proseSubject(lines[index]!) !== null
        ? proseDraftAt(lines, index, inFence)
        : null;
    if (draft) {
      output.push(draft.fence);
      index = draft.end;
      promoted = true;
      continue;
    }
    output.push(lines[index]!);
  }
  return promoted ? output.join('\n').trim() : markdown;
}
