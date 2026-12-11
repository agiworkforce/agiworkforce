/**
 * One answer streams as a run of text deltas with tool calls between them. The
 * runtime sends each segment bare, so the sentence that introduces a tool call
 * and the text that follows it arrive as "entry point.This project". The joiner
 * puts a paragraph break at that seam, and only there: inside a segment the
 * model's own spacing is kept.
 */
export class TurnTextJoiner {
  private afterActivity = false;
  private trailingNewlines: number;
  private hasText: boolean;

  constructor(textSoFar = '') {
    this.hasText = textSoFar !== '';
    this.trailingNewlines = countTrailingNewlines(textSoFar);
  }

  /** A tool call started: the next text begins a new segment. */
  noteActivity(): void {
    this.afterActivity = true;
  }

  /** The delta to show, with a break in front when it opens a new segment. */
  next(delta: string): string {
    if (delta === '') return delta;
    let shown = delta;
    if (this.afterActivity && this.hasText && delta.trim() !== '') {
      const present = this.trailingNewlines + countLeadingNewlines(delta);
      if (present < 2) shown = `${'\n'.repeat(2 - present)}${delta}`;
    }
    if (delta.trim() !== '') this.afterActivity = false;
    this.hasText = this.hasText || delta.trim() !== '';
    this.trailingNewlines =
      delta.trim() === ''
        ? this.trailingNewlines + countTrailingNewlines(delta)
        : countTrailingNewlines(delta);
    return shown;
  }
}

function countTrailingNewlines(text: string): number {
  const match = /\n+$/u.exec(text.replace(/[ \t\r]+(?=\n)/gu, ''));
  return match === null ? 0 : match[0].length;
}

function countLeadingNewlines(text: string): number {
  const match = /^\n+/u.exec(text.replace(/^[ \t\r]+(?=\n)/u, ''));
  return match === null ? 0 : match[0].length;
}
