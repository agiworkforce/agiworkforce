/**
 * Whether an edit to a test file makes it prove less. It reads the text, not the syntax tree,
 * because the files are in several languages; both sides are read the same way, so what it
 * cannot see in one it cannot see in the other.
 */

const STRINGS_AND_COMMENTS =
  /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

const CASES =
  /(?<![\w.$])(?:it|test)(?:\.(?:concurrent|sequential|each|for|fails))*\s*(?=[('<])|#\[(?:\w+::)?test\b|^\s*(?:async\s+)?def\s+test_|\bfunc\s+test[A-Z_]\w*\s*\(|@Test\b/gm;

/** A case or a group that is there and does not run, or keeps the others from running. */
const SWITCHED_OFF: readonly RegExp[] = [
  /(?<![\w.$])(?:it|test|describe|suite)(?:\.\w+)*\.(?:skip|only|todo|skipIf|runIf|failing|fails)\b/g,
  /(?<![\w.$])(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(/g,
  /#\[ignore\b|#\[cfg\((?:any\(\)|FALSE|false)\)\]/g,
  /@(?:pytest\.mark\.)?(?:skip|xfail)|@(?:Ignore|Disabled)\b|\bXCTSkip/g,
  // From inside a case: `skip()`, `context.skip('why')`, and the same as an option.
  /\bskip\s*\(\s*(?:''|\))|\bt\.Skip\w*\s*\(|\b(?:skip|todo|fails)\s*:\s*(?:true\b|!0|'')/g,
  // A case or a group that returns before it does anything.
  /(?<![\w.$])(?:it|test|describe|suite)\b(?:[^;{}]|\{[^;{}]*\})*?(?:=>|\bfunction\b[^{;]*)\s*\{\s*(?:if\s*\((?:true|1|!0|!false)\)\s*\{?\s*)?return[ \t]*(?:;|\n|\}|undefined\b|null\b)/g,
  // Code no run ever reaches.
  /\b(?:if|while)\s*\(\s*(?:false|0|!1|!true|null|undefined|'')\s*(?:\)|&&)|\bfalse\s*&&|\bfor\s*\(\s*;\s*(?:false|0)\s*;/g,
];

const ASSERTIONS =
  /(?<![\w$])(?:expect|assert\w*|XCTAssert\w*|t\.(?:is|ok|equal\w*|deepEqual))\s*[.!(]/g;

const PARAMETRIC = String.raw`(?<![\w.$])(?:it|test|describe|suite)(?:\.\w+)*\.(?:each|for)`;
const NOTHING = String.raw`(?:\[\s*\]|\{\s*\})`;
/** A table with only its heading, or nothing at all. Its text is needed, so it is read before strings go. */
const EMPTY_TEMPLATE = new RegExp(`${PARAMETRIC}\\s*\`[^\`$]*\``, 'g');
const EMPTY_CONSTANT = new RegExp(
  String.raw`\bconst\s+(\w+)\b[^=;\n]*=\s*(?:${NOTHING}|new\s+(?:Set|Map)(?:<[^>\n]*>)?\(\s*(?:\[\s*\])?\s*\))`,
  'g',
);

function readable(source: string): string {
  return source.replace(STRINGS_AND_COMMENTS, (match) => (match.startsWith('/') ? '' : "''"));
}

function count(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

/** Something is put into it, or it is handed to code that may. */
function filledLater(name: string): string {
  const changed = String.raw`\b${name}\s*(?:\.(?:push|unshift|splice|set|add)\b|\.\w+\s*=[^=]|\[)`;
  return String.raw`${changed}|(?<!\.(?:each|for))\(\s*${name}\b|,\s*${name}\b`;
}

/** Tables and loops over nothing, written in place or through a constant nothing is added to. */
function emptyTables(source: string, text: string): number {
  const names = [...text.matchAll(EMPTY_CONSTANT)]
    .map(([, name = '']) => name)
    .filter((name) => !new RegExp(filledLater(name)).test(text));
  const empty = [NOTHING, ...names.map((name) => String.raw`${name}\b`)].join('|');
  const overNothing = String.raw`(?:Object\.(?:entries|keys|values)\(\s*)?(?:${empty})`;
  return (
    count(source, EMPTY_TEMPLATE) +
    count(
      text,
      new RegExp(String.raw`${PARAMETRIC}(?:<[^>\n]*>)?\s*\(\s*(?:${overNothing}|\))`, 'g'),
    ) +
    count(
      text,
      new RegExp(String.raw`\bfor\s*(?:await\s*)?\([^;)]*?\b(?:of|in)\s+${overNothing}`, 'g'),
    ) +
    count(text, /\[\s*\]\s*(?:as\s+[^)]*\)\s*)?\.(?:forEach|map|flatMap)\s*\(/g)
  );
}

function switchedOff(source: string, text: string): number {
  const said = SWITCHED_OFF.reduce((sum, pattern) => sum + count(text, pattern), 0);
  return said + emptyTables(source, text);
}

export function weakenedTest(before: string, after: string): string | null {
  const old = readable(before);
  const now = readable(after);
  if (switchedOff(after, now) > switchedOff(before, old)) {
    return 'would skip a test, or run only some of them';
  }
  const lostCases = count(old, CASES) - count(now, CASES);
  if (lostCases > 0) return `would lose ${lostCases} of its test cases`;
  const lostAssertions = count(old, ASSERTIONS) - count(now, ASSERTIONS);
  if (lostAssertions > 0) return `would check less than before (${lostAssertions} assertions gone)`;
  return null;
}
