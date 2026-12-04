export interface RunawayLimits {
  /** Shortest repeated tail, in characters, that counts as a loop. */
  minLoopChars: number;
  /** Longest repeating unit, in characters, the loop check looks for. */
  maxUnitChars: number;
  /** Fewest copies of a unit that count as a loop, whatever its length. */
  minRepeats: number;
  /** Fewest copies of a unit that spans a line break: code and tables repeat whole lines. */
  minLineRepeats: number;
  /** Most characters one answer may stream, reasoning included. */
  maxOutputChars: number;
}

export const LOCAL_OUTPUT_LIMITS: RunawayLimits = {
  minLoopChars: 200,
  maxUnitChars: 160,
  minRepeats: 3,
  minLineRepeats: 32,
  maxOutputChars: 16_000,
};

const LETTER = /\p{L}/u;
const WHITESPACE = /\s/;
const FULL_WIDTH_SENTENCE_END = /[\u3002\uFF01\uFF1F]/;
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/gm;
const CAP_BOUNDARY_SEARCH_CHARS = 200;

/** Start of the repeating tail with period `unit`, or null when it is shorter than `need`. */
function periodicTailStart(text: string, unit: number, need: number): number | null {
  let i = text.length - 1;
  while (i >= unit && text[i] === text[i - unit]) i -= 1;
  const start = i + 1 - unit;
  return text.length - start >= need ? start : null;
}

function loopKeepLength(text: string, limits: RunawayLimits): number | null {
  for (let unit = 1; unit <= limits.maxUnitChars; unit += 1) {
    const need = Math.max(limits.minLoopChars, unit * limits.minRepeats);
    if (text.length < need) break;
    const start = periodicTailStart(text, unit, need);
    if (start === null) continue;
    const firstCopyEnd = start + unit;
    const firstCopy = text.slice(start, firstCopyEnd);
    if (firstCopy.includes('\n') && text.length - start < unit * limits.minLineRepeats) continue;
    const keepsCopy = LETTER.test(firstCopy) || text.slice(0, start).trim().length === 0;
    return keepsCopy ? toCopyEnd(text, firstCopyEnd, unit) : start;
  }
  return null;
}

/**
 * The loop's first copy can start mid-word, so finish the word it ends in. Text
 * without spaces between words ends at a full-width full stop, exclamation or question mark.
 */
function toCopyEnd(text: string, end: number, unit: number): number {
  for (let i = end; i < end + unit; i += 1) {
    const previous = text[i - 1] ?? '';
    if (
      WHITESPACE.test(previous) ||
      FULL_WIDTH_SENTENCE_END.test(previous) ||
      WHITESPACE.test(text[i] ?? '')
    ) {
      return i;
    }
  }
  return end;
}

/** A cut inside a code block would leave the rest of the chat rendered as code. */
function closeOpenFence(text: string): string {
  let open: string | null = null;
  for (const [, marker = '', rest = ''] of text.matchAll(FENCE_LINE)) {
    if (open === null) {
      open = marker;
    } else if (marker[0] === open[0] && marker.length >= open.length && rest.trim() === '') {
      open = null;
    }
  }
  return open === null ? text : `${text}\n${open}`;
}

function digitRunKeepLength(text: string, limits: RunawayLimits): number | null {
  let start = text.length;
  while (start > 0 && text.charCodeAt(start - 1) >= 48 && text.charCodeAt(start - 1) <= 57) {
    start -= 1;
  }
  if (text.length - start < limits.minLoopChars) return null;
  return text.slice(0, start).trim().length > 0 ? start : null;
}

function capKeepLength(text: string, limits: RunawayLimits): number | null {
  const max = limits.maxOutputChars;
  if (text.length <= max) return null;
  const floor = Math.max(0, max - CAP_BOUNDARY_SEARCH_CHARS);
  for (let i = max; i > floor; i -= 1) {
    if (WHITESPACE.test(text[i] ?? '')) return i;
  }
  return max;
}

/**
 * How much of `text` to keep when its tail has run away: a flood of digits
 * after an answer, a loop of the same characters, or more than the output cap.
 * Null while the text is still sound. A loop keeps its first copy only when
 * that copy has a letter in it, or when nothing came before the loop.
 */
export function runawayKeepLength(text: string): number | null {
  const limits = LOCAL_OUTPUT_LIMITS;
  return (
    digitRunKeepLength(text, limits) ?? loopKeepLength(text, limits) ?? capKeepLength(text, limits)
  );
}

/**
 * Watches one local generation. Once the streamed text runs away, it refuses
 * every later chunk so the caller can stop the runtime, and `finalText` returns
 * the sound part of the answer instead of the loop.
 */
export class RunawayOutputGuard {
  private streamed = '';
  private keep: number | null = null;

  /** True when the chunk may be shown; false once the output has run away. */
  accept(chunk: string): boolean {
    if (this.keep !== null) return false;
    this.streamed += chunk;
    this.keep = runawayKeepLength(this.streamed);
    return this.keep === null;
  }

  finalText(runtimeText: string): string {
    const text = this.keep === null ? runtimeText : this.streamed;
    const keep = this.keep ?? runawayKeepLength(runtimeText);
    return keep === null ? runtimeText : closeOpenFence(text.slice(0, keep).trimEnd());
  }
}
