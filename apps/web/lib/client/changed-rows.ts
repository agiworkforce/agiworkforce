export interface NamedRow {
  id: string;
  title: string;
  updatedAt: string;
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
}

function isOlder(row: NamedRow, than: NamedRow): boolean {
  return Date.parse(row.updatedAt) < Date.parse(than.updatedAt);
}

/**
 * The rows of one list that were changed here. The server answers in any order, so an answer it
 * read before a change can arrive after it; such an answer never brings the old state back.
 */
export function createChangedRows<T extends NamedRow>() {
  const changed = new Map<string, ChangedRow<T>>();

  const entry = (id: string): ChangedRow<T> => {
    const known = changed.get(id);
    if (known) return known;
    const added: ChangedRow<T> = { row: undefined, savedTitle: undefined, sent: [] };
    changed.set(id, added);
    return added;
  };

  const shownTitle = ({ sent, savedTitle }: ChangedRow<T>) => sent.at(-1)?.title ?? savedTitle;

  /** What to show for a row as the server gave it. */
  const read = (row: T): T => {
    const change = changed.get(row.id);
    if (!change) return row;
    const newest = change.row && isOlder(row, change.row) ? { ...row, ...change.row } : row;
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
      entry(row.id);
      return read(row);
    },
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
