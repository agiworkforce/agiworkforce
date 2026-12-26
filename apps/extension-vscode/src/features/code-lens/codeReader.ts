export interface CodeLine {
  /** The line as it stands in the file. */
  readonly text: string;
  /** The line with the characters of strings, comments and patterns replaced by spaces. */
  readonly code: string;
  /** Whether the line starts inside a string or a comment that an earlier line opened. */
  readonly continuesText: boolean;
}

export type CodeReader = (line: number) => CodeLine | undefined;

/** What a scan is inside of. A template holds code again between "${" and its closing brace. */
type Inside =
  | { readonly closedBy: string; readonly escapes: boolean }
  | { readonly inTemplate: true; braces: number };

const SCRIPT = new Set([
  'typescript',
  'typescriptreact',
  'javascript',
  'javascriptreact',
  'vue',
  'svelte',
]);
const HASH_COMMENTS = new Set([
  'python',
  'ruby',
  'php',
  'elixir',
  'perl',
  'r',
  'shellscript',
  'julia',
]);
const TRIPLE_QUOTES = new Set([
  'python',
  'java',
  'kotlin',
  'swift',
  'csharp',
  'scala',
  'elixir',
  'julia',
]);
/** In these a single quote holds one character, or opens a lifetime that nothing closes. */
const SINGLE_CHARACTER = new Set([
  'rust',
  'go',
  'java',
  'kotlin',
  'swift',
  'c',
  'cpp',
  'csharp',
  'scala',
]);
const LONG_STRINGS = new Set(['rust', 'php', 'ruby']);

const CHARACTER = /'(?:\\[^']+|\\'|[^'\\])'/uy;
const PATTERN = /\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/[a-z]*/uy;
/** What stands before a slash that opens a pattern and does not divide. */
const BEFORE_PATTERN =
  /(?:^|[(,=:[!&|?{;+*%~^>-]|\b(?:return|typeof|case|in|of|do|else|void|delete))\s*$/u;

const LOOK_BACK = 24;

function matchAt(pattern: RegExp, text: string, at: number): number {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0].length ?? 0;
}

function opensWord(text: string, at: number): boolean {
  return at === 0 || /\s/u.test(text[at - 1]!);
}

function closingQuote(text: string, from: number, quote: string): number {
  for (let at = from; at < text.length; at++) {
    if (text[at] === '\\') at++;
    else if (text[at] === quote) return at;
  }
  return -1;
}

/**
 * Reads `lines` from `startLine` on, one after another as they are asked for, so that a brace in a
 * string or a comment does not count as code.
 */
export function codeReader(
  lines: readonly string[],
  startLine: number,
  languageId = '',
): CodeReader {
  const read: CodeLine[] = [];
  const inside: Inside[] = [];

  const scan = (text: string): string => {
    let code = '';
    let at = 0;
    const skip = (length: number): void => {
      code += ' '.repeat(length);
      at += length;
    };
    const enter = (length: number, state: Inside): void => {
      inside.push(state);
      skip(length);
    };
    while (at < text.length) {
      const state = inside.at(-1);
      const char = text[at]!;
      if (state !== undefined && 'closedBy' in state) {
        if (state.escapes && char === '\\') skip(Math.min(2, text.length - at));
        else if (state.closedBy === '`' && SCRIPT.has(languageId) && text.startsWith('${', at)) {
          enter(2, { inTemplate: true, braces: 0 });
        } else if (text.startsWith(state.closedBy, at)) {
          inside.pop();
          skip(state.closedBy.length);
        } else skip(1);
        continue;
      }
      const hashComments = HASH_COMMENTS.has(languageId);
      const slashComments = !hashComments || languageId === 'php';
      if (
        (slashComments && text.startsWith('//', at)) ||
        (hashComments && char === '#' && text[at + 1] !== '[' && opensWord(text, at))
      ) {
        skip(text.length - at);
        continue;
      }
      if (slashComments && text.startsWith('/*', at)) {
        enter(2, { closedBy: '*/', escapes: false });
        continue;
      }
      const triple = char.repeat(3);
      if (
        (char === '"' || (char === "'" && languageId === 'python')) &&
        TRIPLE_QUOTES.has(languageId) &&
        text.startsWith(triple, at)
      ) {
        enter(3, { closedBy: triple, escapes: true });
        continue;
      }
      if (char === '`') {
        enter(1, { closedBy: '`', escapes: languageId !== 'go' });
        continue;
      }
      if (char === "'" && SINGLE_CHARACTER.has(languageId)) {
        skip(Math.max(1, matchAt(CHARACTER, text, at)));
        continue;
      }
      if (char === '"' || char === "'") {
        const end = closingQuote(text, at + 1, char);
        if (end !== -1) skip(end + 1 - at);
        else if (char === '"' && LONG_STRINGS.has(languageId)) {
          enter(1, { closedBy: '"', escapes: true });
        } else if (text.endsWith('\\')) {
          enter(text.length - at, { closedBy: char, escapes: true });
        } else skip(1);
        continue;
      }
      if (
        char === '/' &&
        SCRIPT.has(languageId) &&
        BEFORE_PATTERN.test(text.slice(Math.max(0, at - LOOK_BACK), at))
      ) {
        skip(Math.max(1, matchAt(PATTERN, text, at)));
        continue;
      }
      if (state !== undefined) {
        if (char === '{') state.braces++;
        else if (char === '}' && state.braces-- === 0) inside.pop();
        skip(1);
        continue;
      }
      code += char;
      at += 1;
    }
    return code;
  };

  return (line) => {
    for (let next = startLine + read.length; next <= line && next < lines.length; next++) {
      const text = lines[next] ?? '';
      const continuesText = inside.length > 0;
      read.push({ text, code: scan(text), continuesText });
    }
    return read[line - startLine];
  };
}
