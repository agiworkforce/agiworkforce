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
});
