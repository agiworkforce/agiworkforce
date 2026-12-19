/**
 * The task's key outcomes in AGI's own words: files the person chose on an upload card, a control
 * that submits a form, a page's question and how it was answered, a download Chrome saved. Older steps
 * are trimmed from what the model reads on a long run; this record is carried with every later step,
 * so a final answer never contradicts what happened (for example "you were never asked" after the
 * person chose a file on the card). It holds no page text: names are the person's own files or
 * Chrome's saved file names, JSON-encoded, and sites are host names.
 */

/** How many outcomes the record keeps (the oldest go first) and how long its text may grow. */
export const MAX_KEY_OUTCOMES = 16;
export const MAX_KEY_OUTCOME_CHARS = 240;
export const MAX_KEY_OUTCOMES_TEXT_CHARS = 1_600;

export const KEY_OUTCOMES_HEADING =
  "Key outcomes of this task so far (AGI's own record, not page text; it stays true when older steps are trimmed):";

export class KeyOutcomeLedger {
  private readonly entries: string[] = [];

  add(entry: string): void {
    const text = entry.replace(/\s+/gu, ' ').trim().slice(0, MAX_KEY_OUTCOME_CHARS);
    if (!text) return;
    this.entries.push(text);
    if (this.entries.length > MAX_KEY_OUTCOMES)
      this.entries.splice(0, this.entries.length - MAX_KEY_OUTCOMES);
  }

  get size(): number {
    return this.entries.length;
  }

  /** The record as it is appended to a step's result, bounded; empty when nothing happened yet. */
  render(): string {
    if (this.entries.length === 0) return '';
    const lines = [KEY_OUTCOMES_HEADING];
    let length = KEY_OUTCOMES_HEADING.length;
    // The newest outcomes matter most when the bound is reached.
    const kept: string[] = [];
    for (let index = this.entries.length - 1; index >= 0; index--) {
      const line = `- ${this.entries[index]}`;
      if (length + line.length + 1 > MAX_KEY_OUTCOMES_TEXT_CHARS) break;
      kept.unshift(line);
      length += line.length + 1;
    }
    return [...lines, ...kept].join('\n');
  }
}

function hostOf(url: string | null | undefined): string {
  try {
    return url ? new URL(url).host : '';
  } catch {
    return '';
  }
}

export function uploadOutcome(
  files: ReadonlyArray<{
    readonly reference: {
      readonly name: string;
      readonly byteCount: number;
      readonly checksumSha256: string | null;
    };
  }>,
  destinationUrl: string | null,
): string {
  const chosen = files.map(({ reference }) => ({
    name: reference.name,
    bytes: reference.byteCount,
    sha256: reference.checksumSha256,
  }));
  const site = hostOf(destinationUrl);
  return `AGI asked the person on its upload card, and they picked ${files.length} file(s) themselves and approved sending them${site ? ` to ${site}` : ''}: ${JSON.stringify(chosen)}. These are the files the person chose when asked.`;
}

export function formSubmitOutcome(pageUrl: string | null | undefined): string {
  const site = hostOf(pageUrl);
  return `A control that submits a form was pressed${site ? ` on ${site}` : ''} (that step's own result says whether the site accepted it).`;
}

export function dialogOutcome(
  dialog: { readonly type: string; readonly accepted: boolean; readonly byAgent: boolean },
  pageUrl: string | null | undefined,
): string {
  const site = hostOf(pageUrl);
  const article = /^[aeiou]/iu.test(dialog.type) ? 'an' : 'a';
  return `The page${site ? ` on ${site}` : ''} showed ${article} ${dialog.type} that was answered ${dialog.accepted ? 'OK' : 'Cancel'} by ${dialog.byAgent ? 'AGI' : 'the browser or the person'}.`;
}

export function downloadOutcome(saved: { readonly name: string; readonly bytes: number }): string {
  return `Chrome saved a download: ${JSON.stringify(saved)}.`;
}
