import { formatElapsed } from './code-surface';

/** The words of a turn: what it is doing, its folded line, its steps and its changes. */
export const CODE_TURN_COPY = Object.freeze({
  worked: 'Worked',
  workedUnderASecond: 'Worked for less than a second',
  workedFor: (elapsed: string): string => `Worked for ${elapsed}`,
  failed: 'Failed',
  failedWithExit: (code: string): string => `Failed, exit code ${code}`,
  moreFailed: (count: number): string =>
    count === 1 ? '1 more step failed' : `${count} more steps failed`,
  changedFiles: (count: number): string =>
    count === 1 ? 'Changed 1 file' : `Changed ${count} files`,
  ago: (age: string): string => (age === 'now' ? 'Just now' : `${age} ago`),
  openFile: (path: string): string => `Open ${path}`,
  changesLabel: 'Changes from this turn',
  undo: 'Undo',
  undoing: 'Undoing',
  undone: 'Undone',
  undoFailed: 'Could not undo',
  moreFiles: (count: number): string =>
    count === 1 ? 'Show 1 more file' : `Show ${count} more files`,
  undoTitle: (count: number): string =>
    count === 1 ? 'Undo the changes to this file?' : `Undo the changes to these ${count} files?`,
  undoDescription: (count: number): string =>
    `${count === 1 ? 'The file goes' : 'The files go'} back to the last commit. Earlier edits to ${
      count === 1 ? 'it' : 'them'
    } that were never committed go too, and you cannot get them back.`,
  undoConfirm: 'Undo changes',
  undoCheckpointTitle: (names: string[]): string =>
    names.length === 1
      ? `Undo the changes to ${names[0]}?`
      : `Undo the changes to these ${names.length} files?`,
  undoCheckpointDescription: (names: string[], changedAgain: string[]): string => {
    const files = names.length <= 3 ? listed(names) : `These ${names.length} files`;
    const one = names.length === 1;
    const again =
      changedAgain.length === 0
        ? ''
        : ` ${listed(changedAgain)} ${changedAgain.length === 1 ? 'was' : 'were'} changed again in a later turn, and that change is lost too.`;
    return `${files} ${one ? 'goes' : 'go'} back to how ${one ? 'it was' : 'they were'} before this turn, or ${one ? 'is' : 'are'} deleted if this turn created ${one ? 'it' : 'them'}. Anything written to ${one ? 'it' : 'them'} after this turn is lost too, and you cannot get it back.${again}`;
  },
});

/** A finished turn's line. Without two recorded times in order it claims no length. */
export function workedLabel(milliseconds: number | null): string {
  if (milliseconds === null) return CODE_TURN_COPY.worked;
  if (milliseconds < 1000) return CODE_TURN_COPY.workedUnderASecond;
  return CODE_TURN_COPY.workedFor(formatElapsed(milliseconds));
}

function listed(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
