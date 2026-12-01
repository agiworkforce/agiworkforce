/**
 * The first index at or after `from` that `boundary` (a global pattern) matches, or the text's
 * length when none does. A scan that asks only for later and later positions reads the text
 * once, however many candidates it tries, because the answer is kept until it is passed.
 */
export function forwardBoundary(text: string, boundary: RegExp): (from: number) => number {
  let known = -1;
  return (from) => {
    if (known < from) {
      boundary.lastIndex = from;
      known = boundary.exec(text)?.index ?? text.length;
    }
    return known;
  };
}
