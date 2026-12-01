/**
 * File mentions in an agent's reply that point at a file the session touched,
 * turned into links the transcript can open. Only a path some step really
 * wrote is linked, so a mention of a file that is not there never becomes a
 * dead link.
 */
export const CODE_FILE_LINK_PREFIX = '#agi-code-file=';

const LEADING_CURRENT_DIRECTORY = /^\.\//;
const OTHER_URL_SCHEME = /^(?!sandbox:|file:)[a-z][a-z0-9+.-]*:/i;
const FILE_URL_PREFIX = /^(?:sandbox:|file:\/\/)/i;
const FENCE = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:\n\2[^\n]*(?=\n|$)|$)/g;
// A markdown link, an inline code span, or a bare path. Links and code come first so a path
// inside either is handled by that branch rather than linked twice.
const MENTION =
  /(\[[^\]\n]*\]\([^)\s]*\))|(`[^`\n]+`)|(?<![\w/:.@-])(\/?(?:[\w.@-]+\/)*[\w.@-]+\.[A-Za-z0-9]{1,8})(?![\w/-])/g;
const LINK_PARTS = /^\[([^\]\n]*)\]\(([^)\s]*)\)$/;

export function codeFileHref(path: string): string {
  return `${CODE_FILE_LINK_PREFIX}${encodeURIComponent(path)}`;
}

export function codeFilePathFromHref(href: string | null | undefined): string | null {
  if (!href?.startsWith(CODE_FILE_LINK_PREFIX)) return null;
  try {
    return decodeURIComponent(href.slice(CODE_FILE_LINK_PREFIX.length));
  } catch {
    return null;
  }
}

function plain(path: string): string {
  return path.replace(FILE_URL_PREFIX, '').replace(LEADING_CURRENT_DIRECTORY, '');
}

/** The touched path a mention names: the same path, or the same file named by a shorter or a longer path. */
export function touchedPathForMention(mention: string, touched: readonly string[]): string | null {
  if (OTHER_URL_SCHEME.test(mention)) return null;
  const named = plain(mention);
  if (named === '') return null;
  const normalized = touched.map((path) => ({ path, plain: plain(path) }));
  const exact = normalized.find((entry) => entry.plain === named);
  if (exact) return exact.path;
  const related = normalized.find(
    (entry) => named.endsWith(`/${entry.plain}`) || entry.plain.endsWith(`/${named}`),
  );
  return related?.path ?? null;
}

function linkMentions(text: string, touched: readonly string[]): string {
  return text.replace(MENTION, (whole, link?: string, code?: string, bare?: string) => {
    if (link) {
      const parts = LINK_PARTS.exec(link);
      const path = parts ? touchedPathForMention(parts[2] ?? '', touched) : null;
      return parts && path ? `[${parts[1]}](${codeFileHref(path)})` : whole;
    }
    if (code) {
      const path = touchedPathForMention(code.slice(1, -1), touched);
      return path ? `[${code}](${codeFileHref(path)})` : whole;
    }
    const path = bare ? touchedPathForMention(bare, touched) : null;
    return path && bare ? `[${bare}](${codeFileHref(path)})` : whole;
  });
}

/** The markdown with each mention of a touched file turned into a link, outside code fences. */
export function linkTouchedFiles(markdown: string, touched: readonly string[]): string {
  if (touched.length === 0) return markdown;
  let output = '';
  let cursor = 0;
  for (const fence of markdown.matchAll(FENCE)) {
    output += linkMentions(markdown.slice(cursor, fence.index), touched) + fence[0];
    cursor = fence.index + fence[0].length;
  }
  return output + linkMentions(markdown.slice(cursor), touched);
}
