/** The words of the turn summary, its steps and the change chip. */
export const CODE_TURN_COPY = Object.freeze({
  openFile: (path: string): string => `Open ${path}`,
  exitCode: (code: string): string => `Exit code ${code}`,
  changesLabel: 'Changes from this turn',
  undo: 'Undo',
  undoing: 'Undoing',
  undone: 'Undone',
  undoFailed: 'Could not undo',
  deleted: 'deleted',
  moreFiles: (count: number): string =>
    count === 1 ? 'and 1 more file' : `and ${count} more files`,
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

function listed(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
