export interface NamedRow {
  id: string;
  title: string;
  updatedAt: string;
  /** Raised by every change, a new name too, where `updatedAt` stays at the last use. */
  serverVersion?: string;
}

/** A new name on its way to the server. */
export interface SentName {
  id: string;
  title: string;
}

interface ChangedRow<T> {
  /** The newest state of the row the server has given. */
  row: T | undefined;
  savedTitle: string | undefined;
  sent: SentName[];
  /** The `mark` at which the server last answered a change of this row. */
  answered: number;
}

function isOlder(row: NamedRow, than: NamedRow): boolean {
  if (row.serverVersion !== undefined && than.serverVersion !== undefined) {
    return BigInt(row.serverVersion) < BigInt(than.serverVersion);
  }
  return Date.parse(row.updatedAt) < Date.parse(than.updatedAt);
}

/**
 * The rows of one list that were changed here. The server answers in any order, so an answer it
 * read before a change can arrive after it; such an answer never brings the old state back.
 */
export function createChangedRows<T extends NamedRow>() {
  const changed = new Map<string, ChangedRow<T>>();
  let answers = 0;

  const entry = (id: string): ChangedRow<T> => {
    const known = changed.get(id);
    if (known) return known;
    const added: ChangedRow<T> = { row: undefined, savedTitle: undefined, sent: [], answered: 0 };
    changed.set(id, added);
    return added;
  };

  const shownTitle = ({ sent, savedTitle }: ChangedRow<T>) => sent.at(-1)?.title ?? savedTitle;

  /**
   * What to show for a row as the server gave it. `askedAt` is the `mark` taken before the
   * question, for rows without a version: one asked for before a change was answered may miss it.
   */
  const read = (row: T, askedAt = answers): T => {
    const change = changed.get(row.id);
    if (!change) return row;
    const missesChange =
      row.serverVersion === undefined &&
      askedAt < change.answered &&
      row.updatedAt === change.row?.updatedAt;
    const newest =
      change.row && (missesChange || isOlder(row, change.row)) ? { ...row, ...change.row } : row;
    if (newest === row) {
      change.row = row;
      change.savedTitle = row.title;
    }
    return { ...newest, title: shownTitle(change) ?? newest.title };
  };

  return {
    read,
    /** The server's answer to a change of the row. */
    answer(row: T): T {
      const change = entry(row.id);
      const shown = read(row);
      change.answered = answers += 1;
      return shown;
    },
    /** Where the answers stand now, to be given to `read` with what is asked for next. */
    mark: () => answers,
    send(id: string, title: string, shown: string | undefined): SentName {
      const change = entry(id);
      if (change.sent.length === 0) change.savedTitle = shown;
      const name = { id, title };
      change.sent.push(name);
      return name;
    },
    /** The name is on its way no more. Returns the one to show now. */
    settle(name: SentName): string | undefined {
      const change = entry(name.id);
      change.sent = change.sent.filter((sent) => sent !== name);
      return shownTitle(change);
    },
    clear: () => changed.clear(),
  };
}
