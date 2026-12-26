import { codeReader, type CodeReader } from './codeReader';

export interface DeclarationSpan {
  startLine: number;
  endLine: number;
  endCharacter: number;
}

export function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

/**
 * The lines a declaration covers, or undefined where they cannot be told for certain. A command's
 * answer replaces exactly this span, so ending it inside a parameter list, or before a brace on its
 * own line, would leave the old body behind the new one.
 */
export function declarationSpan(
  lines: readonly string[],
  startLine: number,
  languageId?: string,
): DeclarationSpan | undefined {
  const baseIndent = indentOf(lines[startLine] ?? '');
  const read = codeReader(lines, startLine, languageId);
  const header = declarationHeader(read, startLine, baseIndent);
  if (header === undefined) return undefined;
  const endLine = header.opensBlock
    ? closingLine(read, startLine, header.endLine, baseIndent)
    : indentedEnd(read, startLine, header.endLine, baseIndent);
  if (endLine === undefined || goesOnAfter(lines, endLine, baseIndent)) return undefined;
  return { startLine, endLine, endCharacter: (lines[endLine] ?? '').length };
}

/** Text still indented under the declaration means that its real end lies further down. */
function goesOnAfter(lines: readonly string[], endLine: number, baseIndent: number): boolean {
  let next = endLine + 1;
  while (next < lines.length && isBlank(lines[next] ?? '')) next++;
  return next < lines.length && indentOf(lines[next] ?? '') > baseIndent;
}

/** Whether `line` stands further left than the declaration, which nothing inside it does. */
function leavesDeclaration(line: string, baseIndent: number): boolean {
  return !isBlank(line) && indentOf(line) < baseIndent && !line.trimStart().startsWith('#');
}

/** Past a parameter list that spans lines, to the line that closes it or opens the body. */
function declarationHeader(
  read: CodeReader,
  startLine: number,
  baseIndent: number,
): { endLine: number; opensBlock: boolean } | undefined {
  let parens = 0;
  for (let i = startLine; ; i++) {
    const line = read(i);
    if (line === undefined || leavesDeclaration(line.code, baseIndent)) return undefined;
    for (const char of line.code) {
      if (char === '(') parens++;
      else if (char === ')') parens--;
      else if (char === '{' && parens <= 0) return { endLine: i, opensBlock: true };
    }
    if (parens <= 0) return { endLine: i, opensBlock: false };
  }
}

function closingLine(
  read: CodeReader,
  startLine: number,
  bodyLine: number,
  baseIndent: number,
): number | undefined {
  let depth = 0;
  for (let i = startLine; ; i++) {
    const line = read(i);
    if (line === undefined || leavesDeclaration(line.code, baseIndent)) return undefined;
    for (const char of line.code) {
      if (char === '{') depth++;
      else if (char === '}') depth--;
    }
    if (i >= bodyLine && depth <= 0) return depth === 0 ? i : undefined;
  }
}

/** The end of a body that its indentation shows, or of the braces that open on the next line. */
function indentedEnd(
  read: CodeReader,
  startLine: number,
  headerEnd: number,
  baseIndent: number,
): number | undefined {
  let endLine = headerEnd;
  for (let i = headerEnd + 1; ; i++) {
    const line = read(i);
    if (line === undefined) return endLine;
    if (line.continuesText) {
      if (endLine === i - 1) endLine = i;
      continue;
    }
    if (isBlank(line.code)) {
      if (!isBlank(line.text) && indentOf(line.text) > baseIndent) endLine = i;
      continue;
    }
    const indent = indentOf(line.text);
    if (indent > baseIndent) {
      endLine = i;
      continue;
    }
    if (indent < baseIndent) return endLine;
    if (line.code.trimStart().startsWith('{') && i === endLine + 1) {
      return closingLine(read, startLine, i, baseIndent);
    }
    return /^\s*(?:[}\])]|end\b)/u.test(line.code) && endLine > headerEnd ? i : endLine;
  }
}
