export type Log = (message: string) => void;

/**
 * One line per event. The log of a scheduled run may be public, so it names tasks, steps and
 * results, and never the text of an issue or an answer of the model.
 */
export const log: Log = (message) => {
  process.stderr.write(`${new Date().toISOString()} ${message}\n`);
};
