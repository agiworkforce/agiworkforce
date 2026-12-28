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
  /** The `mark` of the newest answer, for rows without a version. */
  askedAt: number;
  /** The `mark` of the last change the server answered. */
  changeAskedAt: number;
}

function isOlder(row: NamedRow, than: NamedRow): boolean {
  if (row.serverVersion !== undefined && than.serverVersion !== undefined) {
    return BigInt(row.serverVersion) < BigInt(than.serverVersion);
  }
  return Date.parse(row.updatedAt) < Date.parse(than.updatedAt);
}

export type ChangedRows<T extends NamedRow> = ReturnType<typeof createChangedRows<T>>;

/**
 * The rows of one list that were changed here. The server answers in any order, so an answer it
 * read before a change can arrive after it; such an answer never brings the old state back.
 */
export function createChangedRows<T extends NamedRow>() {
  const changed = new Map<string, ChangedRow<T>>();
  let marks = 0;
  const mark = () => (marks += 1);

  const entry = (id: string): ChangedRow<T> => {
    const known = changed.get(id);
    if (known) return known;
    const added: ChangedRow<T> = {
      row: undefined,
      savedTitle: undefined,
      sent: [],
      askedAt: 0,
      changeAskedAt: 0,
    };
    changed.set(id, added);
    return added;
  };

  const shownTitle = ({ sent, savedTitle }: ChangedRow<T>) => sent.at(-1)?.title ?? savedTitle;

  const show = (change: ChangedRow<T>, row: T, askedEarlier: boolean): T => {
    const unordered = row.serverVersion === undefined && row.updatedAt === change.row?.updatedAt;
    const older =
      change.row !== undefined && ((unordered && askedEarlier) || isOlder(row, change.row));
    const newest = older ? { ...row, ...change.row } : row;
    if (!older) {
      change.row = row;
      change.savedTitle = row.title;
    }
    return { ...newest, title: shownTitle(change) ?? newest.title };
  };

  /**
   * What to show for a row as the server gave it. `askedAt` is the `mark` taken right before the
   * request, which orders the answers for rows without a version.
   */
  const read = (row: T, askedAt = mark()): T => {
    const change = row.serverVersion === undefined ? entry(row.id) : changed.get(row.id);
    if (!change) return row;
    const shown = show(change, row, askedAt < change.askedAt);
    change.askedAt = Math.max(change.askedAt, askedAt);
    return shown;
  };

  return {
    read,
    /**
     * The server's answer to a change of the row. Only a later change is newer than it: a read
     * asked for after the change was sent may still have missed it, and so may every read that
     * is on its way now.
     */
    answer(row: T, askedAt = mark()): T {
      const change = entry(row.id);
      const shown = show(change, row, askedAt < change.changeAskedAt);
      change.changeAskedAt = Math.max(change.changeAskedAt, askedAt);
      change.askedAt = mark();
      return shown;
    },
    /** The place of the request that is sent next among all of them. */
    mark,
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
