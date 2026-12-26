/**
 * Whether an edit to a test file makes it prove less. It reads the text, not the syntax tree,
 * because the files are in several languages; both sides are read the same way, so what it
 * cannot see in one it cannot see in the other.
 */

const STRINGS_AND_COMMENTS =
  /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

const CASES =
  /(?<![\w.$])(?:it|test)(?:\.(?:concurrent|sequential|each|for|fails))*\s*(?=[('<])|#\[(?:\w+::)?test\b|^\s*(?:async\s+)?def\s+test_|\bfunc\s+test[A-Z_]\w*\s*\(|@Test\b/gm;

const SWITCHED_OFF =
  /(?<![\w.$])(?:it|test|describe|suite)(?:\.\w+)*\.(?:skip|only|todo|skipIf|runIf|failing|fails)\b|(?<![\w.$])(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(|#\[ignore\b|@(?:pytest\.mark\.)?(?:skip|xfail)|@(?:Ignore|Disabled)\b|\bXCTSkip/g;

const ASSERTIONS =
  /(?<![\w$])(?:expect|assert\w*|XCTAssert\w*|t\.(?:is|ok|equal\w*|deepEqual))\s*[.!(]/g;

function readable(source: string): string {
  return source.replace(STRINGS_AND_COMMENTS, (match) => (match.startsWith('/') ? '' : "''"));
}

function count(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

export function weakenedTest(before: string, after: string): string | null {
  const old = readable(before);
  const now = readable(after);
  if (count(now, SWITCHED_OFF) > count(old, SWITCHED_OFF)) {
    return 'would skip a test, or run only some of them';
  }
  const lostCases = count(old, CASES) - count(now, CASES);
  if (lostCases > 0) return `would lose ${lostCases} of its test cases`;
  const lostAssertions = count(old, ASSERTIONS) - count(now, ASSERTIONS);
  if (lostAssertions > 0) return `would check less than before (${lostAssertions} assertions gone)`;
  return null;
}
