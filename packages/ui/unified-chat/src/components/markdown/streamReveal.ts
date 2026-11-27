const LINE_FEED = '\n';
const BACKTICK = '`';
const BACKSLASH = '\\';
const DOLLAR = '$';

const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;
const DISPLAY_MATH_DOLLAR_LINE = /^ {0,3}\$\$/;
const DISPLAY_MATH_BRACKET_LINE = /^ {0,3}\\\[/;
const TABLE_ROW_LINE = /^ {0,3}\|/;
const BREAK_OR_UNDERLINE_LINE = /^ {0,3}(?:[-*_=])(?:[ \t]*[-*_=])*[ \t]*$/;
const LINE_MARKERS =
  /^[ \t]*(?:>[ \t]?)*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:#{1,6}[ \t]+)?/;
const SENTENCE_END = /[.!?…。！？]/;
const CLAUSE_END = /[,;:)\]\u{2014}–、，；：]/u;
const CLOSING_MARKS = /["'”’)\]*_`]/;
const WHITESPACE = /[ \t]/;
const WORD_START = /[^\s\d$]/;

export type RevealBoundary = 'sentence' | 'clause' | 'word';

export interface RevealCuts {
  readonly sentence: number;
  readonly clause: number;
  readonly word: number;
  readonly unbalancedWord: number;
}

interface OpenFence {
  readonly marker: string;
  readonly length: number;
}

interface InlineState {
  codeRun: number;
  strong: boolean;
  strike: boolean;
  emphasis: string;
  labelDepth: number;
  destinationDepth: number;
  math: boolean;
  bracketMath: boolean;
  tag: boolean;
}

function freshInline(): InlineState {
  return {
    codeRun: 0,
    strong: false,
    strike: false,
    emphasis: '',
    labelDepth: 0,
    destinationDepth: 0,
    math: false,
    bracketMath: false,
    tag: false,
  };
}

function inlineSettled(state: InlineState): boolean {
  return (
    state.codeRun === 0 &&
    !state.strong &&
    !state.strike &&
    state.emphasis === '' &&
    state.labelDepth === 0 &&
    state.destinationDepth === 0 &&
    !state.math &&
    !state.bracketMath &&
    !state.tag
  );
}

function runLength(text: string, start: number, end: number, char: string): number {
  let index = start;
  while (index < end && text[index] === char) index += 1;
  return index - start;
}

function readFence(line: string): OpenFence | null {
  const run = FENCE_LINE.exec(line)?.[1];
  return run ? { marker: run.charAt(0), length: run.length } : null;
}

function closesFence(line: string, open: OpenFence): boolean {
  const fence = readFence(line);
  return (
    fence !== null &&
    fence.marker === open.marker &&
    fence.length >= open.length &&
    line.trim().length === fence.length
  );
}

function isSpace(char: string | undefined): boolean {
  return char === undefined || /\s/.test(char);
}

function boundaryBefore(text: string, start: number, end: number): RevealBoundary {
  let index = end - 1;
  while (index > start && CLOSING_MARKS.test(text[index] ?? '')) index -= 1;
  const char = text[index] ?? '';
  if (SENTENCE_END.test(char)) return 'sentence';
  if (CLAUSE_END.test(char)) return 'clause';
  return 'word';
}

function stepInline(text: string, index: number, end: number, state: InlineState): number {
  const char = text[index];
  const next = text[index + 1];

  if (char === BACKTICK) {
    const run = runLength(text, index, end, BACKTICK);
    if (state.codeRun === 0) state.codeRun = run;
    else if (state.codeRun === run) state.codeRun = 0;
    return index + run;
  }
  if (state.codeRun > 0) return index + 1;

  if (state.tag) {
    if (char === '>') state.tag = false;
    return index + 1;
  }

  if (char === BACKSLASH) {
    if (next === '(' && !state.math) state.bracketMath = true;
    else if (next === ')' && state.bracketMath) state.bracketMath = false;
    return index + 2;
  }
  if (state.bracketMath) return index + 1;

  if (char === DOLLAR) {
    const run = runLength(text, index, end, DOLLAR);
    if (run >= 2) {
      state.math = !state.math;
      return index + run;
    }
    if (state.math) {
      if (!isSpace(text[index - 1])) state.math = false;
    } else if (next !== undefined && WORD_START.test(next)) {
      state.math = true;
    }
    return index + 1;
  }
  if (state.math) return index + 1;

  if (state.destinationDepth > 0) {
    if (char === '(') state.destinationDepth += 1;
    else if (char === ')') state.destinationDepth -= 1;
    return index + 1;
  }

  if (char === '<' && next !== undefined && /[A-Za-z/!]/.test(next)) {
    state.tag = true;
    return index + 1;
  }
  if (char === '[') {
    state.labelDepth += 1;
    return index + 1;
  }
  if (char === ']' && state.labelDepth > 0) {
    state.labelDepth -= 1;
    if (state.labelDepth === 0 && next === '(') {
      state.destinationDepth = 1;
      return index + 2;
    }
    return index + 1;
  }

  if ((char === '*' || char === '_') && next === char) {
    if (char === '_' && !isSpace(text[index - 1]) && !isSpace(text[index + 2])) return index + 2;
    state.strong = !state.strong;
    return index + 2;
  }
  if (char === '~' && next === '~') {
    state.strike = !state.strike;
    return index + 2;
  }
  if (char === '*' || char === '_') {
    const before = text[index - 1];
    if (state.emphasis === char) {
      if (!isSpace(before)) state.emphasis = '';
    } else if (
      state.emphasis === '' &&
      !isSpace(next) &&
      (isSpace(before) || /\p{P}/u.test(before ?? ''))
    ) {
      state.emphasis = char;
    }
    return index + 1;
  }
  return index + 1;
}

export function findRevealCuts(text: string, from: number): RevealCuts {
  let sentence = -1;
  let clause = -1;
  let word = -1;
  let unbalancedWord = -1;
  const record = (cut: number, boundary: RevealBoundary) => {
    if (cut <= from) return;
    if (boundary === 'sentence') sentence = cut;
    else if (boundary === 'clause') clause = cut;
    word = cut;
  };

  let fence: OpenFence | null = null;
  let displayMath: 'dollar' | 'bracket' | null = null;
  let lineStart = 0;

  while (lineStart < text.length) {
    const newline = text.indexOf(LINE_FEED, lineStart);
    const complete = newline !== -1;
    const lineEnd = complete ? newline : text.length;
    const afterLine = lineEnd + 1;
    const line = text.slice(lineStart, lineEnd);

    if (fence) {
      if (complete) {
        if (closesFence(line, fence)) fence = null;
        record(afterLine, 'sentence');
      }
      lineStart = afterLine;
      continue;
    }

    if (displayMath) {
      const closed =
        displayMath === 'dollar'
          ? line.trimEnd().endsWith('$$')
          : line.trimEnd().endsWith(`${BACKSLASH}]`);
      if (complete && closed) {
        displayMath = null;
        record(afterLine, 'sentence');
      }
      lineStart = afterLine;
      continue;
    }

    const opening = readFence(line);
    if (opening) {
      if (complete) {
        fence = opening;
        record(afterLine, 'sentence');
      }
      lineStart = afterLine;
      continue;
    }

    if (DISPLAY_MATH_DOLLAR_LINE.test(line) || DISPLAY_MATH_BRACKET_LINE.test(line)) {
      const dollar = DISPLAY_MATH_DOLLAR_LINE.test(line);
      const body = line.trim().slice(2);
      const closedOnLine = dollar
        ? body.trimEnd().endsWith('$$')
        : body.trimEnd().endsWith(`${BACKSLASH}]`);
      if (complete) {
        if (closedOnLine) record(afterLine, 'sentence');
        else displayMath = dollar ? 'dollar' : 'bracket';
      }
      lineStart = afterLine;
      continue;
    }

    if (TABLE_ROW_LINE.test(line) || BREAK_OR_UNDERLINE_LINE.test(line)) {
      if (complete) record(afterLine, 'sentence');
      lineStart = afterLine;
      continue;
    }

    const markers = LINE_MARKERS.exec(line)?.[0].length ?? 0;
    const contentStart = lineStart + markers;
    const state = freshInline();
    let index = contentStart;
    while (index < lineEnd) {
      const char = text[index];
      if (
        char !== undefined &&
        WHITESPACE.test(char) &&
        index > contentStart &&
        !isSpace(text[index - 1])
      ) {
        if (inlineSettled(state)) record(index, boundaryBefore(text, contentStart, index));
        else if (index > from) unbalancedWord = index;
      }
      index = stepInline(text, index, lineEnd, state);
    }
    if (complete && inlineSettled(state)) record(afterLine, 'sentence');
    lineStart = afterLine;
  }

  return { sentence, clause, word, unbalancedWord };
}

export function nextRevealCut(
  text: string,
  from: number,
  preferredShare: number,
  maxHoldChars: number,
): number {
  const cuts = findRevealCuts(text, from);
  if (cuts.unbalancedWord - Math.max(from, cuts.word) > maxHoldChars) return cuts.unbalancedWord;
  if (cuts.word <= from) return from;
  const reach = cuts.word - from;
  if (cuts.sentence > from && cuts.sentence - from >= reach * preferredShare) return cuts.sentence;
  const clause = Math.max(cuts.clause, cuts.sentence);
  if (clause > from && clause - from >= reach * preferredShare) return clause;
  return cuts.word;
}
