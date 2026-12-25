import { Fragment, type ReactNode } from 'react';

export type CodeLanguage = 'typescript' | 'python' | 'shell' | 'json';
type TokenKind = 'comment' | 'string' | 'number' | 'keyword' | 'function' | 'type';

const KEYWORDS = new Set(
  'as async await const curl def export false for from function if import in let new null print return true with DELETE GET PATCH POST PUT False None True expect it'.split(
    ' ',
  ),
);
const TYPES = new Set(['string', 'number', 'boolean', 'void']);
const COMMENT_START: Partial<Record<CodeLanguage, RegExp>> = {
  shell: /(^|\s)#/u,
  python: /(^|\s)#/u,
  typescript: /(^|\s)(\/\/|\/\*\*|\*(?=[\s/]))/u,
};
const TOKEN =
  /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)(\()?/gu;

interface Token {
  text: string;
  kind?: TokenKind;
}

export function tokenize(line: string, language: CodeLanguage): Token[] {
  const comment = COMMENT_START[language]?.exec(line);
  const commentAt = comment ? comment.index + comment[1]!.length : -1;
  const code = commentAt >= 0 ? line.slice(0, commentAt) : line;
  const tokens: Token[] = [];
  let cursor = 0;
  for (const match of code.matchAll(TOKEN)) {
    const [, quoted, numeric, word, call] = match;
    if (match.index > cursor) tokens.push({ text: code.slice(cursor, match.index) });
    if (quoted) tokens.push({ text: quoted, kind: 'string' });
    else if (numeric)
      tokens.push(language === 'shell' ? { text: numeric } : { text: numeric, kind: 'number' });
    else if (word) {
      const kind = KEYWORDS.has(word)
        ? 'keyword'
        : call
          ? 'function'
          : language === 'typescript' && TYPES.has(word)
            ? 'type'
            : undefined;
      tokens.push(kind ? { text: word, kind } : { text: word });
      if (call) tokens.push({ text: call });
    }
    cursor = match.index + match[0].length;
  }
  if (cursor < code.length) tokens.push({ text: code.slice(cursor) });
  if (commentAt >= 0) tokens.push({ text: line.slice(commentAt), kind: 'comment' });
  return tokens;
}

export function CodeLine({ line, language }: { line: string; language: CodeLanguage }): ReactNode {
  if (!line) return ' ';
  return tokenize(line, language).map((token, index) =>
    token.kind ? (
      <span data-token={token.kind} key={`${index}-${token.text}`}>
        {token.text}
      </span>
    ) : (
      <Fragment key={`${index}-${token.text}`}>{token.text}</Fragment>
    ),
  );
}
